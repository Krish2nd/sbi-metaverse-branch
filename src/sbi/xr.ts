import * as THREE from "three";
import { FACE, loadFace } from "./face";
import { ICONS, type IconName } from "./icons";
import { StereoCamera } from "three";
import type { World } from "./world";
import type { Player } from "./player";
import { moveBody, resolveVertical } from "./physics";

export type VRAction = "tour" | "daynight" | "lobby" | "audio" | "exit";

export interface VRCallbacks {
  interactRay: (origin: THREE.Vector3, dir: THREE.Vector3) => boolean;
  onAction: (a: VRAction) => void;
  onStateChange: () => void;
  notice: (msg: string) => void;
}

interface Btn {
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
  icon: IconName;
  action: VRAction;
}

const BUTTONS: Btn[] = [
  { x: 20, y: 62, w: 232, h: 78, label: "Start tour", icon: "flag", action: "tour" },
  { x: 260, y: 62, w: 232, h: 78, label: "Day or night", icon: "sun", action: "daynight" },
  { x: 20, y: 148, w: 232, h: 78, label: "Go to lobby", icon: "door", action: "lobby" },
  { x: 260, y: 148, w: 232, h: 78, label: "Sound", icon: "sound", action: "audio" },
  { x: 20, y: 234, w: 472, h: 66, label: "Leave VR", icon: "close", action: "exit" },
];

function drawMenu(ctx: CanvasRenderingContext2D, w: number, h: number, labels: { audio: string; day: string }): void {
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.roundRect(4, 4, w - 8, h - 8, 28);
  ctx.fill();
  ctx.fillStyle = "#12151c";
  ctx.font = `600 27px ${FACE}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText("SBI Metaverse", 24, 39);
  for (const b of BUTTONS) {
    const main = b.action === "tour";
    ctx.fillStyle = main ? "#1558d6" : "#f1f3f7";
    ctx.beginPath();
    ctx.roundRect(b.x, b.y, b.w, b.h, 18);
    ctx.fill();
    ctx.fillStyle = main ? "#ffffff" : b.action === "exit" ? "#b3261e" : "#12151c";
    const text = b.action === "audio" ? labels.audio : b.action === "daynight" ? labels.day : b.label;
    ctx.font = `600 27px ${FACE}`;
    const left = b.x + (b.w - ctx.measureText(text).width - 42) / 2;
    ctx.save();
    ctx.translate(left, b.y + b.h / 2 - 16);
    ctx.scale(32 / 256, 32 / 256);
    ctx.fill(new Path2D(ICONS[b.icon]));
    ctx.restore();
    ctx.fillText(text, left + 42, b.y + b.h / 2 + 5);
  }
}

/**
 * Immersive experiences for the SBI branch:
 *  1. WebXR immersive-vr (Quest / PCVR) — head pose, thumbstick locomotion, snap turn,
 *     controller-ray interaction and a head-locked in-world menu (DOM UI is invisible in VR).
 *  2. "360° VR" fallback for phones without a headset — fullscreen + gyro look + stereoscopic
 *     side-by-side rendering (cardboard-style) with hold-to-walk and tap-to-interact.
 */
export class VRExperience {
  presenting = false; // WebXR session active
  stereo = false; // 360° gyro + side-by-side active
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private world: World;
  private player: Player;
  private rig = new THREE.Group();
  private cb: VRCallbacks;
  private mount: HTMLElement;

  private raycaster = new THREE.Raycaster();
  private stereoCam = new StereoCamera();
  private headPos = new THREE.Vector3();
  private headQuat = new THREE.Quaternion();
  private headMat = new THREE.Matrix4();
  private tmpV = new THREE.Vector3();
  private tmpV2 = new THREE.Vector3();

  private controllers: THREE.Group[] = [];
  private rays: THREE.Line[] = [];
  private gripDots: THREE.Mesh[] = [];
  private turnLatch = 0;

  private menu: THREE.Mesh;
  private menuTex: THREE.CanvasTexture;
  private menuCtx: CanvasRenderingContext2D;
  private menuVisible = false;
  private menuLabels = { audio: "Sound", day: "Day or night" };

  // 360° gyro mode state
  private gyroAlpha = 0;
  private gyroBeta = 0;
  private gyroGamma = 0;
  private gyroOrient = 0;
  private gyroOn = false;
  private gyroSeen = false;
  private holdWalk = false;
  private touchT = 0;
  private zee = new THREE.Vector3(0, 0, 1);
  private eul = new THREE.Euler();
  private q0 = new THREE.Quaternion();
  private q1 = new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5));

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    world: World,
    player: Player,
    mount: HTMLElement,
    cb: VRCallbacks
  ) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.world = world;
    this.player = player;
    this.mount = mount;
    this.cb = cb;

    renderer.xr.enabled = true;
    renderer.xr.setReferenceSpaceType("local-floor");

    // Rig parent: WebXR composes headset pose with the parent's world matrix,
    // so moving/rotating the rig is how locomotion & snap-turn work in VR.
    scene.add(this.rig);
    this.rig.add(camera);

    // Controllers with aim rays
    for (let i = 0; i < 2; i++) {
      const c = renderer.xr.getController(i);
      const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -1)]);
      const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0x7fc0ff, transparent: true, opacity: 0.85 }));
      line.name = "aimline";
      const dot = new THREE.Mesh(
        new THREE.SphereGeometry(0.012, 10, 8),
        new THREE.MeshBasicMaterial({ color: 0xf2b632 })
      );
      c.add(line, dot);
      c.userData.selectPending = false;
      c.addEventListener("selectstart", () => {
        c.userData.selectPending = true;
      });
      c.addEventListener("connected", () => {
        c.visible = true;
        this.cb.notice("Controller connected — point & trigger to interact");
      });
      c.addEventListener("disconnected", () => {
        c.visible = false;
      });
      c.visible = false;
      scene.add(c);
      this.controllers.push(c);
      this.rays.push(line);
      this.gripDots.push(dot);
    }

    // Head-locked menu panel
    const [mc, mctx] = (() => {
      const c = document.createElement("canvas");
      c.width = 512;
      c.height = 320;
      return [c, c.getContext("2d")!] as const;
    })();
    drawMenu(mctx, 512, 320, this.menuLabels);
    this.menuCtx = mctx;
    this.menuTex = new THREE.CanvasTexture(mc);
    this.menuTex.colorSpace = THREE.SRGBColorSpace;
    this.menu = new THREE.Mesh(
      new THREE.PlaneGeometry(0.42, 0.2625),
      new THREE.MeshBasicMaterial({ map: this.menuTex, transparent: true, side: THREE.DoubleSide, depthTest: true })
    );
    this.menu.visible = false;
    this.menu.name = "vrmenu";
    void loadFace().then(() => this.refreshMenu());
    scene.add(this.menu);

    // Touch: hold to walk, quick tap to interact (360° mode)
    const el = renderer.domElement;
    const tStart = (e: TouchEvent) => {
      if (!this.stereo) return;
      this.holdWalk = true;
      this.touchT = performance.now();
      e.preventDefault();
    };
    const tEnd = (e: TouchEvent) => {
      if (!this.stereo) return;
      this.holdWalk = false;
      if (performance.now() - this.touchT < 300) {
        const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
        this.cb.interactRay(this.camera.position, dir);
      }
      e.preventDefault();
    };
    el.addEventListener("touchstart", tStart, { passive: false });
    el.addEventListener("touchend", tEnd, { passive: false });
    this.cleanupTouch = () => {
      el.removeEventListener("touchstart", tStart);
      el.removeEventListener("touchend", tEnd);
    };

    // Gyro listeners (only active while gyroOn)
    this.onOrientation = (e: DeviceOrientationEvent) => {
      if (e.alpha == null || e.beta == null || e.gamma == null) return;
      this.gyroAlpha = THREE.MathUtils.degToRad(e.alpha);
      this.gyroBeta = THREE.MathUtils.degToRad(e.beta);
      this.gyroGamma = THREE.MathUtils.degToRad(e.gamma);
      const so = (screen.orientation && screen.orientation.angle) || (window as unknown as { orientation?: number }).orientation || 0;
      this.gyroOrient = THREE.MathUtils.degToRad(so);
    this.gyroSeen = true;
    };
    window.addEventListener("deviceorientation", this.onOrientation);
  }

  private cleanupTouch: () => void = () => {};
  private onOrientation: (e: DeviceOrientationEvent) => void = () => {};

  // ---------------- Availability & WebXR session ----------------
  async vrSupported(): Promise<boolean> {
    const xr = (navigator as unknown as { xr?: { isSessionSupported?: (m: string) => Promise<boolean> } }).xr;
    if (!xr || typeof xr.isSessionSupported !== "function") return false;
    try {
      return await xr.isSessionSupported("immersive-vr");
    } catch {
      return false;
    }
  }

  async enterVR(): Promise<boolean> {
    const xr = (navigator as unknown as { xr?: { requestSession: (m: string, o?: object) => Promise<XRSession> } }).xr;
    if (!xr) {
      this.cb.notice("WebXR is not available in this browser — use 360° VR instead");
      return false;
    }
    try {
      const session = await xr.requestSession("immersive-vr", {
        optionalFeatures: ["local-floor", "bounded-floor", "hand-tracking", "layers"],
      });
      session.addEventListener("end", () => this.onSessionEnd());
      await this.renderer.xr.setSession(session);
      this.rig.position.copy(this.player.pos);
      this.rig.rotation.y = 0;
      this.presenting = true;
      this.menuVisible = true;
      this.menu.visible = true;
      if (document.pointerLockElement) document.exitPointerLock();
      this.cb.onStateChange();
      this.cb.notice("VR session started — use thumbsticks to move & snap-turn, trigger to select");
      return true;
    } catch (err) {
      this.cb.notice(`Could not start VR session (${(err as Error).message || "denied"})`);
      return false;
    }
  }

  private onSessionEnd(): void {
    this.presenting = false;
    this.menu.visible = false;
    // Return camera to normal scene (rig no longer drives it)
    this.rig.position.set(0, 0, 0);
    this.rig.rotation.y = 0;
    this.camera.position.set(this.player.pos.x, this.player.pos.y + this.player.eye, this.player.pos.z);
    this.camera.rotation.set(this.player.pitch, this.player.yaw, 0, "YXZ");
    this.cb.onStateChange();
    this.cb.notice("VR session ended");
  }

  // ---------------- 360° gyro + stereoscopic mode ----------------
  async startStereo360(): Promise<boolean> {
    const el = this.mount as HTMLElement & { requestFullscreen?: () => Promise<void>; webkitRequestFullscreen?: () => void };
    try {
      if (el.requestFullscreen) await el.requestFullscreen();
      else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen();
    } catch {
      /* fullscreen may be denied — gyro still works in-tab */
    }
    const DOE = window.DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> } | undefined;
    if (DOE && typeof DOE.requestPermission === "function") {
      try {
        const res = await DOE.requestPermission();
        if (res !== "granted") {
          this.cb.notice("Gyro permission denied — 360° look unavailable");
          return false;
        }
      } catch {
        this.cb.notice("Gyro permission unavailable on this browser");
        return false;
      }
    }
    this.gyroOn = true;
    this.gyroSeen = false;
    this.stereo = true;
    this.holdWalk = false;
    if (document.pointerLockElement) document.exitPointerLock();
    this.cb.onStateChange();
    this.cb.notice("360° VR on — hold screen to walk, tap to interact, look around to turn");
    return true;
  }

  stopStereo360(): void {
    if (!this.stereo) return;
    this.stereo = false;
    this.gyroOn = false;
    this.holdWalk = false;
    if (document.fullscreenElement) {
      try {
        document.exitFullscreen();
      } catch {
        /* ignore */
      }
    }
    this.cb.onStateChange();
  }

  exitImmersive(): void {
    if (this.presenting) {
      const s = this.renderer.xr.getSession();
      if (s) void s.end();
    }
    this.stopStereo360();
  }

  get active(): boolean {
    return this.presenting || this.stereo;
  }

  // ---------------- Per-frame update ----------------
  update(dt: number): void {
    if (this.presenting) this.updateXR(dt);
    else if (this.stereo) this.updateStereo(dt);
  }

  private updateXR(dt: number): void {
    const xrCam = this.renderer.xr.getCamera();
    xrCam.updateMatrixWorld();
    this.headMat.copy(xrCam.matrixWorld);
    this.headPos.setFromMatrixPosition(this.headMat);
    this.headQuat.setFromRotationMatrix(this.headMat);

    // --- thumbstick input from all input sources ---
    let mx = 0;
    let my = 0;
    let turn = 0;
    const session = this.renderer.xr.getSession();
    if (session) {
      for (const src of Array.from(session.inputSources)) {
        const gp = src.gamepad;
        if (!gp || !gp.axes || gp.axes.length < 2) continue;
        const ax = Array.from(gp.axes);
        const vx = ax.length > 3 ? ax[2] : ax[0];
        const vy = ax.length > 3 ? ax[3] : ax[1];
        const dz = (v: number) => (Math.abs(v) > 0.16 ? v : 0);
        if (src.handedness === "left") {
          mx = dz(vx);
          my = dz(vy);
        } else if (src.handedness === "right") {
          turn = dz(vx);
        }
      }
    }

    // --- snap turn (45°) with hysteresis, pivoting around the head ---
    if (Math.abs(turn) > 0.6 && this.turnLatch <= 0) {
      this.turnLatch = 0.35;
      const a = -Math.sign(turn) * (Math.PI / 4);
      const px = this.headPos.x;
      const pz = this.headPos.z;
      const dx = this.rig.position.x - px;
      const dz = this.rig.position.z - pz;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      this.rig.position.x = px + dx * ca - dz * sa;
      this.rig.position.z = pz + dx * sa + dz * ca;
      this.rig.rotation.y += a;
      this.player.pos.copy(this.rig.position);
      this.player.yaw += a;
    }
    this.turnLatch = Math.max(0, this.turnLatch - dt);

    // --- smooth locomotion in the direction the head is looking ---
    if (mx !== 0 || my !== 0) {
      const fwd = this.tmpV.set(0, 0, -1).applyQuaternion(this.headQuat);
      fwd.y = 0;
      fwd.normalize();
      const right = this.tmpV2.set(1, 0, 0).applyQuaternion(this.headQuat);
      right.y = 0;
      right.normalize();
      const speed = 3.4;
      const vx = (fwd.x * -my + right.x * mx) * speed * dt;
      const vz = (fwd.z * -my + right.z * mx) * speed * dt;
      moveBody(this.world.spatial, this.player.body, vx, vz, this.world.baseGround, { stepHeight: 0.25, snapDown: 0.4 });
    }
    this.player.space.apply(this.world.spatial, this.player.body, dt, mx !== 0 || my !== 0, this.world.baseGround, { stepHeight: 0.25, snapDown: 0.4 });
    resolveVertical(this.world.spatial, this.player.body, dt, this.world.baseGround, { stepHeight: 0.25, snapDown: 0.5 });
    this.rig.position.copy(this.player.pos);
    // Keep FP yaw roughly aligned with where the headset looks (clean exit from VR)
    const headYaw = new THREE.Euler().setFromQuaternion(this.headQuat, "YXZ").y;
    this.player.yaw = headYaw;

    // --- head-locked menu ---
    if (this.menuVisible) {
      const off = this.tmpV.set(-0.3, -0.26, -0.62).applyQuaternion(this.headQuat);
      this.menu.position.copy(this.headPos).add(off);
      this.menu.quaternion.copy(this.headQuat);
      this.menu.visible = true;
    }

    // --- controller aim rays + trigger selection ---
    for (let i = 0; i < this.controllers.length; i++) {
      const c = this.controllers[i];
      if (!c.visible) continue;
      c.updateMatrixWorld();
      const origin = this.tmpV.setFromMatrixPosition(c.matrixWorld);
      const dir = this.tmpV2.set(0, 0, -1).applyQuaternion(c.getWorldQuaternion(new THREE.Quaternion()));
      // aim line endpoint: menu hit, else interactable hit, else 4m
      let end = 4;
      const menuHit = this.rayMenu(origin, dir);
      if (menuHit) end = menuHit.dist;
      else {
        this.raycaster.set(origin, dir);
        this.raycaster.far = 4.5;
        const hits = this.raycaster.intersectObjects(this.world.interactables, false);
        if (hits.length) end = hits[0].distance;
      }
      const line = this.rays[i];
      const pos = line.geometry.getAttribute("position") as THREE.BufferAttribute;
      pos.setXYZ(0, 0, 0, 0);
      pos.setXYZ(1, dir.x * end, dir.y * end, dir.z * end);
      pos.needsUpdate = true;
      this.gripDots[i].position.set(0, 0, 0);

      if (c.userData.selectPending) {
        c.userData.selectPending = false;
        const mh = this.rayMenu(origin, dir);
        if (mh) {
          this.cb.onAction(mh.action);
          this.menuLabels = { ...this.menuLabels };
          this.refreshMenu();
        } else {
          this.cb.interactRay(origin.clone(), dir.clone());
        }
      }
    }
  }

  private rayMenu(origin: THREE.Vector3, dir: THREE.Vector3): { action: VRAction; dist: number } | null {
    if (!this.menu.visible) return null;
    this.raycaster.set(origin, dir);
    this.raycaster.far = 2.2;
    const hit = this.raycaster.intersectObject(this.menu, false)[0];
    if (!hit || !hit.uv) return null;
    const px = hit.uv.x * 512;
    const py = (1 - hit.uv.y) * 320;
    for (const b of BUTTONS) {
      if (px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h) {
        return { action: b.action, dist: hit.distance };
      }
    }
    return null;
  }

  refreshMenu(labels?: Partial<{ audio: string; day: string }>): void {
    if (labels) this.menuLabels = { ...this.menuLabels, ...labels };
    drawMenu(this.menuCtx, 512, 320, this.menuLabels);
    this.menuTex.needsUpdate = true;
  }

  private updateStereo(dt: number): void {
    // Gyro look (only once real sensor data exists — desktop keeps first-person pose)
    if (this.gyroOn && this.gyroSeen) {
      this.setCameraQuaternionFromGyro();
      this.player.yaw = new THREE.Euler().setFromQuaternion(this.camera.quaternion, "YXZ").y;
      this.player.pitch = 0;
    } else {
      this.camera.rotation.set(this.player.pitch, this.player.yaw, 0, "YXZ");
    }
    // Hold-to-walk in the direction you are looking
    if (this.holdWalk) {
      const dir = this.tmpV.set(0, 0, -1).applyQuaternion(this.camera.quaternion);
      dir.y = 0;
      if (dir.lengthSq() > 0.001) dir.normalize();
      const speed = 3.1;
      moveBody(this.world.spatial, this.player.body, dir.x * speed * dt, dir.z * speed * dt, this.world.baseGround, {
        stepHeight: 0.25,
        snapDown: 0.4,
      });
    }
    this.player.space.apply(this.world.spatial, this.player.body, dt, this.holdWalk, this.world.baseGround, { stepHeight: 0.25, snapDown: 0.4 });
    resolveVertical(this.world.spatial, this.player.body, dt, this.world.baseGround, { stepHeight: 0.25, snapDown: 0.5 });
    // Camera = player eyes (position), gyro drives orientation
    this.camera.position.set(this.player.pos.x, this.player.pos.y + this.player.eye, this.player.pos.z);
    this.camera.updateMatrixWorld(true);
  }

  private setCameraQuaternionFromGyro(): void {
    const e = this.eul.set(this.gyroBeta, this.gyroAlpha, -this.gyroGamma, "YXZ");
    this.camera.quaternion.setFromEuler(e);
    this.camera.quaternion.multiply(this.q1); // landscape device held upright
    this.camera.quaternion.multiply(this.q0.setFromAxisAngle(this.zee, -this.gyroOrient));
  }

  /**
   * Render the frame. Returns true if it handled rendering itself (stereo split);
   * otherwise the caller should do a normal renderer.render().
   */
  render(cssW: number, cssH: number): boolean {
    if (this.presenting) return false; // three's renderer.render() drives the XR frame
    if (!this.stereo) return false;
    this.camera.updateMatrixWorld(true);
    this.stereoCam.update(this.camera);
    const half = Math.max(1, Math.floor(cssW / 2));
    const r = this.renderer;
    r.setScissorTest(true);
    r.setViewport(0, 0, half, cssH);
    r.setScissor(0, 0, half, cssH);
    r.render(this.scene, this.stereoCam.cameraL);
    r.setViewport(half, 0, cssW - half, cssH);
    r.setScissor(half, 0, cssW - half, cssH);
    r.render(this.scene, this.stereoCam.cameraR);
    r.setScissorTest(false);
    r.setViewport(0, 0, cssW, cssH);
    return true;
  }

  dispose(): void {
    this.cleanupTouch();
    window.removeEventListener("deviceorientation", this.onOrientation);
    if (this.presenting) void this.renderer.xr.getSession()?.end();
    this.scene.remove(this.rig);
    for (const c of this.controllers) this.scene.remove(c);
    this.scene.remove(this.menu);
    this.menuTex.dispose();
  }
}
