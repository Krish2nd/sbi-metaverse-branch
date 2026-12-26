import * as THREE from "three";
import { overlapsAt, supportHeight, type SpatialHash } from "./physics";
import { groundAt, NORTH, onRoad, SIDE, SOUTH, stayOnLand } from "./roads";
import type { Obstacle } from "./traffic";
import { GRIP_LEFT, GRIP_RIGHT, rimPoint } from "./steering";
import type { Collider } from "./types";

/** A car that the visitor can get into. */
export interface Vehicle {
  name: string;
  /** Moves and turns with the car. Its front is +z. */
  root: THREE.Object3D;
  /** Half the length and half the width in metres. */
  half: number;
  side: number;
  /** What to add to the heading, for models that do not face +z. */
  turn: number;
  /** What to add to the height, for models whose origin is not at the wheels. */
  lift: number;
  paint: number;
  /** Top speed in m/s (the branch default when absent). */
  top?: number;
  /** Acceleration strength (the branch default when absent). */
  accel?: number;
  /** Metres to sink the seated driver so their head stays under a low roof. */
  seatDrop?: number;
  body: Collider;
  /** Comes with the branch, so it has wheels that turn and glass. */
  own: boolean;
  /** One of the luxury collection: gets the touchscreen panel with Autopilot. */
  luxury?: boolean;
  /** Showroom line, in the player's languages. */
  blurb?: readonly [string, string, string];
}

const WHEELBASE = 2.6;
const TOP = 19;
const BACK = 4.5;
const angle = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

export interface DriveInput {
  /** -1 to 1 */
  push: number;
  /** -1 left to 1 right */
  steer: number;
  /** The handbrake. */
  stop: boolean;
}

export type Fault = "red" | "side" | null;

/** One car with its driver: speed, steering, and what stops it. */
export class Drive {
  car: Vehicle | null = null;

  /** How far the seated driver sinks for this car's roof height. */
  get seatDrop(): number {
    return this.car?.seatDrop ?? 0;
  }
  x = 0;
  y = 0;
  z = 0;
  /** 0 faces +z, growing towards +x. */
  yaw = 0;
  speed = 0;
  steer = 0;
  pitch = 0;
  roll = 0;
  /** Low-passed acceleration squat, so bump spikes do not rock the car. */
  private squatSm = 0;
  metres = 0;
  /** Someone stands in front, and the car has stopped for them. */
  waits = false;
  /** Told with the speed when the car strikes something while driving. */
  onThud: ((speed: number) => void) | null = null;
  private wrong = 0;
  private quiet = 0;
  /** Coming to a halt before the driver gets out. */
  leaving = false;

  constructor(private readonly hash: SpatialHash, private readonly ranRed: (x0: number, z0: number, x1: number, z1: number) => boolean) {}

  /** World-space points where the driver's hands hold the steering rim. */
  readonly gripR = new THREE.Vector3();
  readonly gripL = new THREE.Vector3();
  private wheelObj: THREE.Object3D | null = null;
  private wheelR = 0.19;
  /** Lateral seat offset in car space: negative = car's right (India), positive = car's left. */
  seatX = -0.36;

  enter(car: Vehicle): void {
    this.car = car;
    this.wheelObj = (car.root.userData.steerWheel as THREE.Object3D | undefined) ?? null;
    this.wheelR = (car.root.userData.wheelR as number | undefined) ?? 0.19;
    this.seatX = (car.root.userData.seatX as number | undefined) ?? -0.36;
    this.x = car.root.position.x;
    this.z = car.root.position.z;
    this.y = car.root.position.y + car.lift;
    this.yaw = car.root.rotation.y + car.turn;
    this.speed = this.steer = this.metres = this.pitch = this.roll = 0;
    this.leaving = this.waits = false;
    this.wrong = 0;
    this.quiet = 2;
    this.place();
  }

  leave(): void {
    if (this.wheelObj) this.wheelObj.rotation.z = 0;
    this.wheelObj = null;
    this.car = null;
    this.speed = 0;
    this.leaving = false;
  }

  /** The place beside the driver's door. In India the driver sits on the right. */
  door(out: THREE.Vector3): THREE.Vector3 {
    const d = Math.sign(this.seatX || -1) * ((this.car?.side ?? 0.95) + 0.6);
    return out.set(this.x + Math.cos(this.yaw) * d, this.y, this.z - Math.sin(this.yaw) * d);
  }

  /** Cars stay on open ground: not in the branch, not in the sea. */
  private hits(x: number, z: number, yaw: number): boolean {
    const car = this.car!;
    const sx = Math.sin(yaw), cz = Math.cos(yaw);
    const r = car.side * 0.92;
    const reach = Math.max(0, car.half - r);
    const n = Math.max(2, Math.ceil((reach * 2) / (r * 1.4)) + 1);
    car.body.enabled = false;
    let hit = false;
    for (let i = 0; i < n && !hit; i++) {
      const o = -reach + (2 * reach * i) / (n - 1);
      const px = x + sx * o, pz = z + cz * o;
      hit = (Math.abs(px) < 21 && pz > -15.2 && pz < 14) || !!overlapsAt(this.hash, px, this.y, pz, r, 1.3, 0.26);
      if (!hit) {
        const p = { x: px, z: pz };
        stayOnLand(p, 1);
        hit = Math.hypot(p.x - px, p.z - pz) > 0.02;
      }
    }
    car.body.enabled = true;
    return hit;
  }

  /** `people` are those the car must not touch. Returns the rule that was just broken, if any. */
  update(dt: number, input: DriveInput, people: THREE.Vector3[]): Fault {
    const car = this.car;
    if (!car || dt <= 0) return null;
    let { push } = input;
    if (this.leaving) push = 0;
    const v = this.speed;
    const forward = v > 0.15 ? 1 : v < -0.15 ? -1 : 0;

    // Someone on foot in the way: the car stops by itself.
    this.waits = false;
    let limit = Infinity;
    const dir = forward || Math.sign(push);
    if (dir) {
      const sx = Math.sin(this.yaw) * dir, cz = Math.cos(this.yaw) * dir;
      const look = car.half + 1.4 + (v * v) / 12;
      for (const p of people) {
        if (Math.abs(p.y - this.y) > 1.6) continue;
        const rx = p.x - this.x, rz = p.z - this.z;
        const along = rx * sx + rz * cz;
        const bend = (Math.tan(this.steer) / WHEELBASE) * 0.5 * along * along * dir;
        if (along < car.half * 0.5 || along > look || Math.abs(rx * cz - rz * sx - bend * dir) > car.side + 0.45) continue;
        limit = Math.min(limit, Math.max(0, along - car.half - 0.9));
        this.waits = true;
      }
    }

    // Speed (each car has its own pace: a luxury SUV pulls away and tops out faster)
    const top = car.top ?? TOP;
    const accel = car.accel ?? 4.4;
    const brake = input.stop || this.leaving || (push && forward && Math.sign(push) !== forward);
    if (brake) this.speed -= Math.sign(v) * Math.min(Math.abs(v), (input.stop ? 11 : 8.5) * dt);
    else if (push > 0) this.speed = Math.min(top, v + push * accel * (1 - (v / (top + 3)) ** 2) * dt);
    else if (push < 0) this.speed = Math.max(-BACK, v + push * 2.8 * dt);
    else this.speed -= Math.sign(v) * Math.min(Math.abs(v), (0.9 + Math.abs(v) * 0.09) * dt);
    if (limit < Infinity) {
      const top = Math.sqrt(2 * 7 * limit);
      if (Math.abs(this.speed) > top) this.speed = Math.sign(this.speed) * top;
    }

    // Steering gets smaller with speed and centres itself.
    const max = 0.6 / (1 + (v / 9) ** 2);
    const want = -input.steer * max;
    this.steer += THREE.MathUtils.clamp(want - this.steer, -1.7 * dt, 1.7 * dt) * (Math.abs(v) > 0.2 || input.steer ? 1 : 0);

    // Movement, in steps short enough not to pass through a railing
    const x0 = this.x, z0 = this.z;
    const total = this.speed * dt;
    const steps = Math.max(1, Math.ceil(Math.abs(total) / 0.2));
    let stuck = this.hits(this.x, this.z, this.yaw);
    for (let i = 0; i < steps; i++) {
      const s = total / steps;
      const yaw = this.yaw + (Math.tan(this.steer) / WHEELBASE) * s;
      const x = this.x + Math.sin(yaw) * s, z = this.z + Math.cos(yaw) * s;
      const hit = this.hits(x, z, yaw);
      if (hit && !stuck) {
        // Slide along a wall when it is met at a small angle.
        const alongX = Math.abs(Math.sin(yaw)) > 0.8 && !this.hits(x, this.z, this.yaw);
        const alongZ = Math.abs(Math.cos(yaw)) > 0.8 && !this.hits(this.x, z, this.yaw);
        if (alongX) this.x = x;
        else if (alongZ) this.z = z;
        this.speed *= alongX || alongZ ? 0.94 : 0;
        if (!alongX && !alongZ) {
          if (Math.abs(v) > 1.4) this.onThud?.(Math.abs(v));
          break;
        }
        if (Math.abs(v) > 4) this.onThud?.(Math.abs(v) * 0.35);
        continue;
      }
      stuck = hit;
      this.x = x;
      this.z = z;
      this.yaw = angle(yaw);
    }
    const moved = Math.hypot(this.x - x0, this.z - z0);
    this.metres += moved;

    // Height: front and back wheels each find their own ground.
    const sx = Math.sin(this.yaw), cz = Math.cos(this.yaw);
    car.body.enabled = false;
    const h = [1.3, -1.3].map((o) => {
      const px = this.x + sx * o, pz = this.z + cz * o;
      return supportHeight(this.hash, px, pz, this.y, this.y + 0.3, groundAt(px, pz));
    });
    car.body.enabled = true;
    // Settled, not stiff: the old rates chased every ground seam and bump
    // spike, which is the trembling the cabin camera picked up.
    const k = 1 - Math.exp(-dt * 7);
    this.y += ((h[0] + h[1]) / 2 - this.y) * k;
    const squatWant = THREE.MathUtils.clamp((this.speed - v) / Math.max(dt, 1e-4) / 9, -1, 1) * 0.022;
    this.squatSm += (squatWant - this.squatSm) * (1 - Math.exp(-dt * 5));
    this.pitch += (-Math.atan2(h[0] - h[1], 2.6) - this.squatSm - this.pitch) * (1 - Math.exp(-dt * 5));
    this.roll += (THREE.MathUtils.clamp(-Math.tan(this.steer) * this.speed * this.speed * 0.0045, -0.05, 0.05) - this.roll) * (1 - Math.exp(-dt * 4));
    this.place();
    return this.rules(dt, x0, z0);
  }

  place(): void {
    const car = this.car!;
    car.root.position.set(this.x, this.y - car.lift, this.z);
    car.root.rotation.set(car.turn ? 0 : this.pitch, this.yaw - car.turn, car.turn ? 0 : this.roll, "YXZ");
    if (this.wheelObj) {
      // The wheel turns with the steering (as the cockpit wheel does), and
      // the driver's hands stay glued to the rim.
      this.wheelObj.rotation.z = -this.steer * 4.2;
      car.root.updateMatrixWorld(true);
      rimPoint(this.wheelObj, this.wheelR, GRIP_RIGHT, this.gripR);
      rimPoint(this.wheelObj, this.wheelR, GRIP_LEFT, this.gripL);
    }
    boxOf(car, this.x, this.y, this.z, this.yaw);
  }

  /** What other drivers stop for. */
  spots(out: Obstacle[]): void {
    if (!this.car) return;
    const sx = Math.sin(this.yaw), cz = Math.cos(this.yaw);
    for (const o of [-1, 0, 1]) out.push({ x: this.x + sx * o * (this.car.half - 0.9), y: this.y, z: this.z + cz * o * (this.car.half - 0.9), r: 0.9 });
  }

  private rules(dt: number, x0: number, z0: number): Fault {
    this.quiet = Math.max(0, this.quiet - dt);
    const sx = Math.sin(this.yaw), cz = Math.cos(this.yaw);
    const nose = this.car!.half;
    if (this.speed > 0.5 && this.ranRed(x0 + sx * nose, z0 + cz * nose, this.x + sx * nose, this.z + cz * nose)) return "red";
    // Driving on the right for a while, on the roads around the branch
    let off = 0;
    if (Math.abs(sx) > 0.9 && Math.abs(this.z - SOUTH) < 6.6 && onRoad(this.x, this.z)) off = (this.z - SOUTH) * Math.sign(sx);
    else if (Math.abs(sx) > 0.9 && Math.abs(this.z - NORTH) < 5.6 && onRoad(this.x, this.z)) off = (this.z - NORTH) * Math.sign(sx);
    else if (Math.abs(cz) > 0.9 && Math.abs(Math.abs(this.x) - SIDE) < 5.6 && this.z > -22 && this.z < 24) off = -(this.x - Math.sign(this.x) * SIDE) * Math.sign(cz);
    this.wrong = off > 0.8 && this.speed > 2 ? this.wrong + dt : 0;
    if (this.wrong > 2.2 && !this.quiet) {
      this.quiet = 14;
      return "side";
    }
    return null;
  }
}

/** Fits the box of a car to where it stands. */
export function boxOf(car: Vehicle, x: number, y: number, z: number, yaw: number): void {
  const sn = Math.abs(Math.sin(yaw)), cs = Math.abs(Math.cos(yaw));
  const hx = sn * car.half + cs * car.side, hz = cs * car.half + sn * car.side;
  car.body.min.set(x - hx, y - 0.2, z - hz);
  car.body.max.set(x + hx, y + 1.45, z + hz);
}

/** What the driver sees around the windscreen: bonnet, dashboard, wheel, pillars and roof. */
export class Cockpit {
  readonly group = new THREE.Group();
  private readonly wheel = new THREE.Group();
  private readonly needle: THREE.Mesh;
  private readonly needle2: THREE.Mesh;
  private readonly dashCtx: CanvasRenderingContext2D;
  private readonly dashTex: THREE.CanvasTexture;
  private lastKmh = -1;
  private readonly bonnet: THREE.MeshStandardMaterial;
  private readonly own: { dispose(): void }[] = [];

  constructor() {
    const keep = <T extends { dispose(): void }>(o: T): T => (this.own.push(o), o);
    const dark = keep(new THREE.MeshStandardMaterial({ color: 0x24272b, roughness: 0.85 }));
    const trim = keep(new THREE.MeshStandardMaterial({ color: 0x3a3e44, roughness: 0.55 }));
    const metal = keep(new THREE.MeshStandardMaterial({ color: 0xaab0b6, roughness: 0.35, metalness: 0.8 }));
    const glow = keep(new THREE.MeshBasicMaterial({ color: 0x9fd0ff }));
    const red = keep(new THREE.MeshBasicMaterial({ color: 0xff5340 }));
    this.bonnet = keep(new THREE.MeshStandardMaterial({ roughness: 0.32, metalness: 0.25 }));
    const box = (mat: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number, rx = 0, rz = 0): void => {
      const m = new THREE.Mesh(keep(new THREE.BoxGeometry(w, h, d)), mat);
      m.position.set(x, y, z);
      m.rotation.set(rx, 0, rz);
      this.group.add(m);
    };
    // The eye is at (-0.36, 1.18, 0) looking along +z.
    const hood = keep(new THREE.CylinderGeometry(1.7, 1.7, 1.15, 20, 1, true, -0.5, 1).rotateX(Math.PI / 2));
    const lid = new THREE.Mesh(hood, this.bonnet);
    this.bonnet.side = THREE.DoubleSide;
    lid.rotation.z = Math.PI;
    lid.position.set(0, 2.52, 1.62);
    lid.rotation.x = 0.07;
    lid.scale.y = -1;
    box(dark, 1.6, 0.1, 0.5, 0, 0.86, 0.72, 0.12);
    box(trim, 1.6, 0.34, 0.08, 0, 0.72, 0.5, -0.25);
    box(dark, 0.42, 0.13, 0.2, -0.36, 0.93, 0.6, 0.15); // over the dials
    for (const s of [-1, 1]) {
      box(dark, 0.07, 0.95, 0.07, s * 0.76, 1.3, 0.62, -0.62, s * 0.12); // pillars
      box(trim, 0.08, 0.32, 1.2, s * 0.8, 0.86, 0.05); // doors
      box(dark, 0.2, 0.13, 0.08, s * 0.98, 1.0, 0.62); // mirrors
      box(metal, 0.16, 0.095, 0.01, s * 0.98, 1.0, 0.575);
    }
    box(dark, 1.5, 0.05, 0.4, 0, 1.63, 0.2);
    box(dark, 0.24, 0.065, 0.03, 0, 1.5, 0.42);
    box(metal, 0.22, 0.05, 0.005, 0, 1.5, 0.402);
    // The dials: speed on the left, rev counter on the right, digital readout between
    const mkDial = (x: number): THREE.Mesh => {
      const ring = new THREE.Mesh(keep(new THREE.RingGeometry(0.062, 0.07, 28)), glow);
      ring.position.set(x, 0.905, 0.478);
      ring.rotation.y = Math.PI;
      const n = new THREE.Mesh(keep(new THREE.PlaneGeometry(0.006, 0.056).translate(0, 0.027, 0)), red);
      n.position.set(x, 0.905, 0.474);
      n.rotation.y = Math.PI;
      this.group.add(ring, n);
      return n;
    };
    this.needle = mkDial(-0.47);
    this.needle2 = mkDial(-0.25);
    // Digital speed in the instrument cluster, so the meter lives in the car.
    const cnv = document.createElement("canvas");
    cnv.width = 256;
    cnv.height = 112;
    this.dashCtx = cnv.getContext("2d")!;
    this.dashTex = keep(new THREE.CanvasTexture(cnv));
    this.dashTex.colorSpace = THREE.SRGBColorSpace;
    const disp = new THREE.Mesh(
      keep(new THREE.PlaneGeometry(0.2, 0.088)),
      keep(new THREE.MeshBasicMaterial({ map: this.dashTex }))
    );
    disp.position.set(-0.36, 0.81, 0.452);
    disp.rotation.set(0.18, Math.PI, 0);
    this.group.add(lid, disp);
    // The wheel
    this.wheel.position.set(-0.36, 0.84, 0.4);
    this.wheel.rotation.x = 0.42;
    const rim = new THREE.Mesh(keep(new THREE.TorusGeometry(0.172, 0.0165, 10, 36)), dark);
    const hub = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.052, 0.052, 0.035, 18).rotateX(Math.PI / 2)), trim);
    const bars = [0, Math.PI, -Math.PI / 2].map((a) => {
      const b = new THREE.Mesh(keep(new THREE.BoxGeometry(0.14, 0.024, 0.014).translate(0.1, 0, 0)), trim);
      b.rotation.z = a;
      return b;
    });
    this.wheel.add(rim, hub, ...bars);
    this.group.add(this.wheel);
    this.group.visible = false;
    this.group.traverse((o) => ((o as THREE.Mesh).castShadow = false));
  }

  show(on: boolean, paint = 0x888888): void {
    this.group.visible = on;
    this.bonnet.color.setHex(paint);
  }

  update(steer: number, speed: number, top = 22): void {
    this.wheel.rotation.z = -steer * 4.2;
    const v = Math.abs(speed);
    this.needle.rotation.z = 2.2 - Math.min(1, v / Math.max(10, top)) * 4.4;
    // Rev counter sweeps each gear: four gears to the car's top speed.
    const gear = Math.min(0.999, v / Math.max(10, top / 4));
    this.needle2.rotation.z = 2.2 - (0.12 + 0.88 * (gear - Math.floor(gear))) * 4.4;
    const kmh = Math.round(v * 3.6);
    if (kmh !== this.lastKmh) {
      this.lastKmh = kmh;
      const c = this.dashCtx;
      c.fillStyle = "#0b0f14";
      c.fillRect(0, 0, 256, 112);
      c.strokeStyle = "#2b6a8a";
      c.lineWidth = 4;
      c.strokeRect(4, 4, 248, 104);
      c.fillStyle = "#7fd4ff";
      c.font = "700 58px 'Anek', sans-serif";
      c.textAlign = "center";
      c.fillText(String(kmh), 128, 64);
      c.font = "600 26px 'Anek', sans-serif";
      c.fillStyle = "#9fb4c8";
      c.fillText("km/h", 128, 98);
      this.dashTex.needsUpdate = true;
    }
  }

  dispose(): void {
    for (const o of this.own) o.dispose();
  }
}
