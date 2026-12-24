import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { LEAN, shrink } from "./lean";
import { AvatarAnimator, clipInfo, clipSkeletonFor, loadAvatar, loadClipSet, type Avatar as Rig, type ClipSet } from "rocketbox-threejs";

export type AnimState = "idle" | "walk" | "run" | "sit" | "type" | "talk" | "point" | "wave";
type Role = "guide" | "player" | "staff" | "manager" | "security" | "customer";
type Gender = "female" | "male";

interface AvatarOptions {
  role: Role;
  female: boolean;
  pose?: AnimState;
  seat?: "desk" | "bench";
}

const models = {
  guide: ["Business_Female_01.high"],
  player: ["Business_Male_02.high"],
  femaleStaff: ["Business_Female_02.mid", "Business_Female_04.mid"],
  maleStaff: ["Business_Male_03.mid", "Business_Male_05.mid", "Business_Male_06.mid"],
  femaleSecurity: ["Security_Female_01.mid"],
  maleSecurity: ["Security_Male_01.mid"],
  femaleCustomers: ["Female_Adult_05.mid", "Female_Adult_09.mid"],
  maleCustomers: ["Male_Adult_02.mid", "Male_Adult_04.mid", "Male_Adult_08.mid"],
} as const;

function modelFor({ role, female }: AvatarOptions, seed: number) {
  if (role === "guide" || role === "player") return models[role][0];
  if (role === "security") return (female ? models.femaleSecurity : models.maleSecurity)[0];
  if (role === "manager") return female ? models.femaleStaff[0] : models.maleStaff[0];
  const pool = role === "staff"
    ? (female ? models.femaleStaff : models.maleStaff)
    : (female ? models.femaleCustomers : models.maleCustomers);
  return pool[(Math.floor(seed / 2) + seed % 2) % pool.length];
}

const clipName: Record<AnimState, string> = {
  idle: "idle_breathe", walk: "walk", run: "run", sit: "sit_chair_idle", type: "sit_table_idle",
  talk: "talk", point: "talk", wave: "wave",
};
const visemes = ["AA_VI_01_PP", "AA_VI_02_FF", "AA_VI_10_aa", "AA_VI_11_E", "AA_VI_12_I", "AA_VI_13_O", "AA_VI_14_U"];

function speechShape(c: string): number {
  if ("bmp".includes(c)) return 0;
  if ("fv".includes(c)) return 1;
  if (c === "a") return 2;
  if (c === "e") return 3;
  if ("iy".includes(c)) return 4;
  if (c === "o") return 5;
  if ("uw".includes(c)) return 6;
  return -1;
}

export class Avatar {
  readonly group = new THREE.Group();
  readonly file: string;
  private rig?: Rig;
  private animator?: AvatarAnimator;
  private clips?: ClipSet;
  private action?: THREE.AnimationAction;
  private clipPace = 0;
  private played?: string;
  private head?: THREE.Bone;
  private readonly headUp = new THREE.Vector3();
  private readonly look = new THREE.Quaternion();
  private readonly prevLook = new THREE.Quaternion();
  private yaw = 0;
  private intent: AnimState;
  private line = "";
  private lineStart = 0;
  private lineEnd = 0;
  private jaws = 0;
  private readonly weights = new Float32Array(visemes.length);

  constructor(readonly opts: AvatarOptions, private readonly seed: number) {
    this.file = `${modelFor(opts, seed)}.glb`;
    this.group.name = opts.role;
    this.intent = opts.pose ?? "idle";
  }

  get ready(): boolean { return !!this.rig; }

  /** Skinned meshes of the rig, for shadow/LOD toggles. Empty before load. */
  get meshes(): readonly THREE.SkinnedMesh[] { return this.rig?.skinnedMeshes ?? []; }

  /** Stops drawing this character entirely without freeing its GPU data. */
  set visible(v: boolean) {
    this.group.visible = v;
  }

  attach(rig: Rig, clips: ClipSet, contact: THREE.Mesh | null): void {
    this.animator = new AvatarAnimator(rig, { inPlace: true, fade: 0.24 });
    this.rig = rig;
    this.clips = clips;
    this.head = rig.getBone("Bip01 Head");
    if (this.head) {
      this.headUp.set(0, 1, 0).applyQuaternion(this.head.getWorldQuaternion(new THREE.Quaternion()).invert());
    }
    if (this.opts.seat) rig.scene.position.z = this.opts.seat === "desk" ? -0.035 : 0.01;
    this.group.add(rig.scene);
    try {
      this.update(this.intent, performance.now() / 1000, 0);
      if (contact) this.group.add(contact);
    } catch (error) {
      this.animator.dispose();
      this.animator = this.rig = this.clips = this.action = this.played = undefined;
      throw error;
    }
  }

  speak(text: string, start: number, duration: number): void {
    this.line = text.toLowerCase();
    this.lineStart = start;
    this.lineEnd = start + duration;
  }

  update(state: AnimState, now: number, dt: number, headYaw = 0, speed = 0): void {
    this.intent = state;
    const rig = this.rig, animator = this.animator, clips = this.clips;
    if (!rig || !animator || !clips) return;

    if (this.opts.seat && state !== "type") state = "sit";
    const name = state === "run" && !clips.get("run") ? "walk" : clipName[state];
    if (this.played !== name) {
      const clip = clips.clipFor(name, rig) ?? clips.clipFor("idle_breathe", rig);
      if (clip) {
        const first = !this.action;
        this.action = animator.play(clip, { fade: first ? 0 : 0.24 });
        this.clipPace = clipInfo(clip)?.speed ?? 0;
        if (state === "sit" || state === "type" || (first && state === "idle")) {
          this.action.time = (this.seed * 0.173 % 1) * clip.duration;
        }
      }
      this.played = name;
    }
    if (this.action) this.action.timeScale = this.clipPace && speed > 0 ? THREE.MathUtils.clamp(speed / this.clipPace, 0.5, 2.05) : 1;

    // Add eye contact after the captured motion, without accumulating the previous frame's turn.
    this.head?.quaternion.multiply(this.prevLook.invert());
    animator.update(dt);
    this.yaw = THREE.MathUtils.damp(this.yaw, THREE.MathUtils.clamp(headYaw, -0.62, 0.62), 8, dt);
    this.look.setFromAxisAngle(this.headUp, this.yaw);
    this.head?.quaternion.multiply(this.look);
    this.prevLook.copy(this.look);

    const blinkPhase = ((now + this.seed * 0.719) % 4.37) / 0.17;
    const blink = blinkPhase < 1 ? Math.sin(blinkPhase * Math.PI) ** 1.6 : 0;
    rig.setMorph("AK_09_EyeBlinkLeft", blink);
    rig.setMorph("AK_10_EyeBlinkRight", blink);
    if (this.opts.role === "guide") this.updateGuideFace(rig, now, dt);
  }

  private updateGuideFace(rig: Rig, now: number, dt: number): void {
    const progress = (now - this.lineStart) / (this.lineEnd - this.lineStart);
    const talking = this.line.length > 0 && progress >= 0 && progress < 1;
    const charIndex = talking ? progress * this.line.length : 0;
    const letter = talking ? this.line.charAt(Math.floor(charIndex)) : " ";
    const shape = speechShape(letter);
    const pulse = Math.sin((charIndex % 1) * Math.PI);
    for (let i = 0; i < visemes.length; i++) {
      this.weights[i] = THREE.MathUtils.damp(this.weights[i], shape === i ? 0.2 + 0.46 * pulse : 0, 20, dt);
      rig.setMorph(visemes[i], this.weights[i]);
    }
    this.jaws = THREE.MathUtils.damp(this.jaws, /[a-z]/.test(letter) && shape !== 0 ? 0.08 + pulse * 0.09 : 0, 17, dt);
    rig.setMorph("AK_25_JawOpen", this.jaws);
    rig.setMorph("AK_44_MouthSmileLeft", talking ? 0.06 : 0.2);
    rig.setMorph("AK_45_MouthSmileRight", talking ? 0.06 : 0.19);
  }

  dispose(): void {
    this.animator?.dispose();
    this.rig?.dispose();
    this.group.removeFromParent();
  }
}

function contactMaterial(): THREE.MeshBasicMaterial {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext("2d")!;
  const gradient = ctx.createRadialGradient(32, 32, 2, 32, 32, 31.5);
  gradient.addColorStop(0, "rgba(12,20,31,0.32)");
  gradient.addColorStop(0.55, "rgba(12,20,31,0.15)");
  gradient.addColorStop(1, "rgba(12,20,31,0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(canvas), transparent: true, depthWrite: false });
}

export class AvatarLibrary {
  private readonly loader = new GLTFLoader();
  private readonly abort = new AbortController();
  private readonly actors: Avatar[] = [];
  private readonly templates = new Map<string, Rig>();
  private readonly motion = new Map<Gender, Promise<ClipSet>>();
  private readonly shadowGeometry = new THREE.PlaneGeometry(0.9, 0.84).rotateX(-Math.PI / 2);
  private readonly shadowMaterial = contactMaterial();
  private inFlight?: Promise<number>;
  private batch = new Set<Avatar>();

  create(opts: AvatarOptions, seed: number): Avatar {
    const avatar = new Avatar(opts, seed);
    this.actors.push(avatar);
    return avatar;
  }

  /** Takes one character away. Its shared model stays loaded for the others. */
  remove(avatar: Avatar): void {
    const i = this.actors.indexOf(avatar);
    if (i >= 0) this.actors.splice(i, 1);
    avatar.dispose();
  }

  load(): Promise<number> {
    if (!this.inFlight) this.inFlight = this.loadMissing().finally(() => { this.inFlight = undefined; });
    // Someone who arrives while others load gets a turn of their own afterwards.
    else if (this.actors.some((a) => !a.ready && !this.batch.has(a))) return this.inFlight.then(() => this.load());
    return this.inFlight;
  }

  private url(file: string): string {
    return new URL(`./models/people/${file}`, document.baseURI).href;
  }

  private clips(gender: Gender): Promise<ClipSet> {
    const cached = this.motion.get(gender);
    if (cached) return cached;
    const pending = loadClipSet(this.url(`rocketbox-anims-${gender}.glb`), { loader: this.loader, signal: this.abort.signal })
      .catch((error: unknown) => { this.motion.delete(gender); throw error; });
    this.motion.set(gender, pending);
    return pending;
  }

  private async loadMissing(): Promise<number> {
    this.batch = new Set(this.actors);
    const byFile = new Map<string, Avatar[]>();
    for (const actor of this.actors) {
      if (actor.ready) continue;
      const actors = byFile.get(actor.file) ?? [];
      actors.push(actor);
      byFile.set(actor.file, actors);
    }
    const queue = [...byFile];
    // The guide and player go first; each loaded template is shared by all of its instances.
    await Promise.all(Array.from({ length: Math.min(LEAN ? 2 : 3, queue.length) }, async () => {
      while (queue.length && !this.abort.signal.aborted) {
        const [file, actors] = queue.shift()!;
        try {
          let template = this.templates.get(file);
          if (!template) {
            template = await loadAvatar(this.url(file), { loader: this.loader, signal: this.abort.signal, castShadow: true, receiveShadow: true });
            if (this.abort.signal.aborted || !template.skeleton) {
              template.dispose();
              if (this.abort.signal.aborted) return;
              throw new Error("The GLB does not contain a skinned character.");
            }
            // Phones close pages that use much memory, so the crowd gets smaller pictures there.
            const lead = actors.some((a) => a.opts.role === "guide" || a.opts.role === "player");
            if (LEAN) await shrink(template.scene, lead ? 1024 : 512, lead ? 512 : 256);
            this.templates.set(file, template);
          }
          const gender = clipSkeletonFor(template) ?? (actors[0].opts.female ? "female" : "male");
          const clips = await this.clips(gender);
          if (this.abort.signal.aborted) return;
          for (const actor of actors) {
            if (!this.actors.includes(actor)) continue; // left while loading
            const shadow = actor.opts.seat ? null : new THREE.Mesh(this.shadowGeometry, this.shadowMaterial);
            if (shadow) shadow.position.y = 0.015;
            const rig = template.clone();
            try {
              actor.attach(rig, clips, shadow);
            } catch (error) {
              rig.dispose();
              throw error;
            }
          }
        } catch (error) {
          if (!this.abort.signal.aborted) console.warn(`Character asset unavailable: ${file}`, error);
        }
      }
    }));
    return this.actors.filter(actor => !actor.ready).length;
  }

  dispose(): void {
    this.abort.abort();
    for (const actor of this.actors) actor.dispose();
    for (const template of this.templates.values()) template.dispose();
    this.actors.length = 0;
    this.templates.clear();
    this.motion.clear();
    this.shadowGeometry.dispose();
    this.shadowMaterial.map?.dispose();
    this.shadowMaterial.dispose();
  }
}