import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { LEAN, shrink } from "./lean";
import { ArmLayer, reach } from "./limbs";
import { CAST, loadWear, Wardrobe, type Look } from "./look";
import { AvatarAnimator, clipInfo, clipSkeletonFor, loadAvatar, loadClipSet, type Avatar as Rig, type ClipSet } from "rocketbox-threejs";

/** What the arms do on top of the body: greet, offer/point while speaking, hold something, or work at a desk. */
export type ArmState = "wave" | "talk" | "hold" | "read" | "drink" | "stamp" | "count" | "namaste" | "offer" | "point" | "explain" | "drive" | null;
/** A spoken line's planned gesture. Chosen from the words, never picked at random. */
export type PlannedGesture = Exclude<ArmState, "talk" | "hold" | "read" | "drink" | null>;

/** The gesture a line calls for: greeting, offering, pointing at a place/paper, counting cash, stamping, or explaining. */
export function gestureFor(role: string, text: string): PlannedGesture {
  const t = text.toLowerCase();
  if (/\b(hi|hello|namaste|namaskar|good morning|good afternoon|good evening|welcome)\b|नमस्ते|नमस्कार|स्वागत/.test(t)) {
    return role === "customer" || role === "security" ? "wave" : "namaste";
  }
  if (role === "staff" || role === "manager") {
    if (/stamp|sealed|muहर|मुहर|शिक्का|मुद्रांक/.test(t)) return "stamp";
    if (/counted|counting|notes|cash|rupees|₹|balance|amount|गिने|नकद|रोख|रकम|शिल्लक|बैलेंस/.test(t)) return "count";
  }
  if (/signature|passbook|form|slip|paper|document|sign here|हस्ताक्षर|सही|पासबुक|फॉर्म|स्लिप/.test(t)) return "point";
  if (/here is|here you are|please take|pass me|give me|hand (it|this)|choose|select|press|tap|enter|show me|यह रहा|यह रही|यहाँ|ये घ्या|ही घ्या/.test(t)) return "offer";
  if (/left|right|upstairs|downstairs|this way|go to|desk|counter|entrance|atm|lift|over there|बाईं|दाईं|ऊपर|नीचे|काउंटर|डेस्क|एटीएम|लिफ़्ट|डाव्या|उजव्या|वरच्या|खालच्या|काउंटर|डेस्क/.test(t)) return "point";
  if (text.includes("?")) return "offer";
  return "explain";
}
export type AnimState = "idle" | "walk" | "run" | "sit" | "type" | "talk" | "point" | "wave";
type Role = "guide" | "player" | "staff" | "manager" | "security" | "customer";
type Gender = "female" | "male";

interface AvatarOptions {
  role: Role;
  female: boolean;
  pose?: AnimState;
  seat?: "desk" | "bench";
  /** A visitor's own choice of person and clothes. */
  look?: Look;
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

function modelFor({ role, female, look }: AvatarOptions, seed: number) {
  if (look) return CAST[look.who].file;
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

const tmpA = new THREE.Vector3();
const tmpB = new THREE.Vector3();
const tmpC = new THREE.Vector3();
const tmpD = new THREE.Vector3();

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
  /** Last clock handed to update (the guide uses performance time, the crowd uses sim time). */
  private clockNow = 0;
  private jaws = 0;
  private readonly weights = new Float32Array(visemes.length);
  /** What the arms do. The body goes on standing, walking or sitting. */
  arms: ArmState = null;
  /** The wrist, for something that is held. Follows the hand in the space of `group`. */
  readonly grip = new THREE.Vector3();
  /** World-space points the hands hold while driving (the steering rim). */
  readonly driveR = new THREE.Vector3();
  readonly driveL = new THREE.Vector3();
  private layers?: Record<"wave" | "talk", ArmLayer | undefined>;
  private arm?: [upper: THREE.Object3D, fore: THREE.Object3D, hand: THREE.Object3D, finger: THREE.Object3D];
  private armL?: [upper: THREE.Object3D, fore: THREE.Object3D, hand: THREE.Object3D, finger: THREE.Object3D];
  /** Gesture planned for the current spoken line. */
  gesture: PlannedGesture = "explain";
  /** The arm bones as the clip left them, put back before the next frame. */
  private readonly before = new Map<THREE.Object3D, THREE.Quaternion>();
  private moved = false;
  /** What the hand does at a desk. */
  private task: "stamp" | "count" | null = null;
  private holding = 0;
  private lift = 0;
  private wardrobe?: Wardrobe;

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

  /** Changes the colours of the clothes. */
  wear(look: Look): void {
    this.opts.look = look;
    this.wardrobe?.wear(look);
  }

  attach(rig: Rig, clips: ClipSet, contact: THREE.Mesh | null, wear?: THREE.Texture): void {
    if (this.opts.look && wear) this.wardrobe = new Wardrobe(rig.skinnedMeshes, wear, this.opts.look);
    this.animator = new AvatarAnimator(rig, { inPlace: true, fade: 0.24 });
    this.rig = rig;
    this.clips = clips;
    this.head = rig.getBone("Bip01 Head");
    if (this.head) {
      this.headUp.set(0, 1, 0).applyQuaternion(this.head.getWorldQuaternion(new THREE.Quaternion()).invert());
    }
    if (this.opts.seat) rig.scene.position.z = this.opts.seat === "desk" ? -0.035 : 0.01;
    this.group.add(rig.scene);
    const bones = ["UpperArm", "Forearm", "Hand", "Finger2"].map((n) => rig.getBone(`Bip01 R ${n}`));
    if (bones.every((b) => b)) this.arm = bones as unknown as typeof this.arm;
    const bonesL = ["UpperArm", "Forearm", "Hand", "Finger2"].map((n) => rig.getBone(`Bip01 L ${n}`));
    if (bonesL.every((b) => b)) this.armL = bonesL as unknown as typeof this.armL;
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
    this.gesture = gestureFor(this.opts.role, text);
  }

  /** Overrides the planned gesture (the guide pointing at a tour stop, for example). */
  planGesture(g: PlannedGesture): void {
    this.gesture = g;
  }

  /** Stops lip movement at once, when speech is cut off because the listener left. */
  silence(now = this.clockNow): void {
    this.lineEnd = Math.min(this.lineEnd, now);
  }

  get speaking(): boolean {
    return this.line.length > 0 && this.clockNow >= this.lineStart && this.clockNow < this.lineEnd;
  }

  update(state: AnimState, now: number, dt: number, headYaw = 0, speed = 0): void {
    this.clockNow = now;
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
    if (this.moved) for (const [bone, q] of this.before) bone.quaternion.copy(q);
    animator.update(dt);
    this.updateArms(rig, clips, animator, dt);
    this.yaw = THREE.MathUtils.damp(this.yaw, THREE.MathUtils.clamp(headYaw, -0.9, 0.9), 8, dt);
    this.look.setFromAxisAngle(this.headUp, this.yaw);
    this.head?.quaternion.multiply(this.look);
    this.prevLook.copy(this.look);

    const blinkPhase = ((now + this.seed * 0.719) % 4.37) / 0.17;
    const blink = blinkPhase < 1 ? Math.sin(blinkPhase * Math.PI) ** 1.6 : 0;
    rig.setMorph("AK_09_EyeBlinkLeft", blink);
    rig.setMorph("AK_10_EyeBlinkRight", blink);
    this.updateFace(rig, now, dt);
  }

  private updateArms(rig: Rig, clips: ClipSet, animator: AvatarAnimator, dt: number): void {
    // A spoken line carries its own logical gesture unless desk work or a greeting/clip layer is in charge.
    let arms = this.arms;
    if ((arms === null || arms === "talk") && this.speaking && this.intent !== "walk" && this.intent !== "run") arms = this.gesture;
    if (arms === "talk") arms = "explain";
    this.moved = false;
    const work = arms === "stamp" || arms === "count";
    const held = arms === "hold" || arms === "read" || arms === "drink" || work || arms === "namaste" || arms === "offer" || arms === "point" || arms === "explain" || arms === "drive";
    if (!arms && !this.holding && !this.layers?.wave?.weight && !this.layers?.talk?.weight) return;
    if (!this.layers) {
      const layer = (name: string, which: RegExp) => {
        const clip = clips.clipFor(name, rig);
        return clip ? new ArmLayer(rig.scene, animator.bind(clip), which) : undefined;
      };
      this.layers = {
        wave: layer("wave", /R[ _](Clavicle|UpperArm|Forearm|Hand|Finger)/),
        talk: layer("talk", /[LR][ _](Clavicle|UpperArm|Forearm|Hand|Finger)/),
      };
      for (const l of [this.layers.wave, this.layers.talk]) for (const b of l?.bones ?? []) this.before.set(b, new THREE.Quaternion());
      for (const b of this.arm ?? []) this.before.set(b, new THREE.Quaternion());
      for (const b of this.armL ?? []) this.before.set(b, new THREE.Quaternion());
    }
    for (const [bone, q] of this.before) q.copy(bone.quaternion);
    this.moved = true;
    this.layers.wave?.apply(arms === "wave", dt);
    this.layers.talk?.apply(false, dt); // the old random talk clip is retired; gestures are planned per line

    if (!this.arm || !this.head) return;
    const [upper, fore, hand, finger] = this.arm;
    const g = this.group;
    this.holding = THREE.MathUtils.clamp(this.holding + (held ? dt : -dt) / 0.35, 0, 1);
    this.lift = THREE.MathUtils.damp(this.lift, arms === "drink" ? 1 : arms === "read" ? 0.45 : 0, 6, dt);
    g.updateWorldMatrix(true, true);
    if (this.holding) {
    // Places are measured from the head, so they fit any height, standing or sitting. +z is ahead.
    const face = g.worldToLocal(tmpA.setFromMatrixPosition(this.head.matrixWorld));
    const fx = face.x, fy = face.y, fz = face.z;
    const near = tmpB.set(fx - 0.17, fy - 0.47, fz + 0.33);
    const mouth = tmpC.set(fx - 0.05, fy - 0.055, fz + 0.225);
    near.lerp(mouth, this.lift);
    if (arms === "point") near.set(fx - 0.24, fy - 0.1, fz + 0.58);
    else if (arms === "offer") near.set(fx - 0.1, fy - 0.34, fz + 0.46);
    else if (arms === "explain") {
      const gt = performance.now() / 1000 + this.seed;
      near.set(fx - 0.19 + 0.035 * Math.sin(gt * 1.9), fy - 0.33 + 0.03 * Math.sin(gt * 2.4 + 1), fz + 0.38 + 0.025 * Math.sin(gt * 1.5));
    } else if (arms === "namaste") near.set(fx - 0.035, fy - 0.36, fz + 0.31);
    else if (arms === "drive") near.copy(g.worldToLocal(tmpD.copy(this.driveR)));
    if (arms === "stamp" || arms === "count") this.task = arms;
    if (this.task && this.lift < 0.05) {
      const t = performance.now() / 1000 + this.seed;
      // The stamp goes up, waits, and comes down hard. Notes go past one by one.
      const k = t % 1.25;
      if (this.task === "stamp") near.set(face.x - 0.16, face.y - (k < 0.5 ? 0.4 - 0.17 * Math.sin((k / 0.5) * Math.PI) : 0.4), face.z + 0.41);
      else near.set(face.x - 0.05 + 0.03 * Math.abs(Math.sin(t * 6.5)), face.y - 0.2, face.z + 0.36);
    }
    if (!held && !this.holding) this.task = null;
    // From where the hand is in the walk to where it should be
    const now = g.worldToLocal(tmpD.setFromMatrixPosition(hand.matrixWorld));
    now.lerp(near, this.holding * this.holding * (3 - 2 * this.holding));
    const pole = tmpA.set(-0.75, -0.9, -0.15).normalize().transformDirection(g.matrixWorld);
    reach(upper, fore, hand, g.localToWorld(now), pole);
    if (arms === "namaste" && this.armL) {
      const [lu, lf, lh] = this.armL;
      const leftTarget = g.localToWorld(tmpD.set(fx + 0.035, fy - 0.36, fz + 0.31));
      const poleL = tmpA.set(0.75, -0.9, -0.15).normalize().transformDirection(g.matrixWorld);
      reach(lu, lf, lh, leftTarget, poleL);
    }
    if (arms === "drive" && this.armL) {
      const [lu, lf, lh] = this.armL;
      const cur = g.worldToLocal(tmpC.setFromMatrixPosition(lh.matrixWorld));
      cur.lerp(g.worldToLocal(tmpA.copy(this.driveL)), this.holding * this.holding * (3 - 2 * this.holding));
      const poleL = tmpA.set(0.75, -0.9, -0.15).normalize().transformDirection(g.matrixWorld);
      reach(lu, lf, lh, g.localToWorld(cur), poleL);
    }
    }
    // In the palm, half way to the knuckles
    this.grip.setFromMatrixPosition(hand.matrixWorld).lerp(tmpA.setFromMatrixPosition(finger.matrixWorld), 0.95);
    g.worldToLocal(this.grip);
  }

  private updateFace(rig: Rig, now: number, dt: number): void {
    const span = Math.max(0.001, this.lineEnd - this.lineStart);
    const progress = (now - this.lineStart) / span;
    const talking = this.line.length > 0 && progress >= 0 && progress < 1;
    const charIndex = talking ? progress * this.line.length : 0;
    const letter = talking ? this.line.charAt(Math.floor(charIndex)) : " ";
    // Latin letters use viseme shapes; other scripts still move the lips and jaw with the words.
    const glyph = talking && /[\p{L}\p{M}\p{N}]/u.test(letter);
    let shape = speechShape(letter);
    if (shape < 0 && glyph) shape = 1 + (Math.abs(letter.charCodeAt(0)) % 6);
    const pulse = Math.sin((charIndex % 1) * Math.PI);
    for (let i = 0; i < visemes.length; i++) {
      this.weights[i] = THREE.MathUtils.damp(this.weights[i], shape === i ? 0.2 + 0.46 * pulse : 0, 20, dt);
      rig.setMorph(visemes[i], this.weights[i]);
    }
    this.jaws = THREE.MathUtils.damp(this.jaws, glyph && shape !== 0 ? 0.08 + pulse * 0.09 : 0, 17, dt);
    rig.setMorph("AK_25_JawOpen", this.jaws);
    rig.setMorph("AK_44_MouthSmileLeft", talking ? 0.06 : 0.2);
    rig.setMorph("AK_45_MouthSmileRight", talking ? 0.06 : 0.19);
  }

  dispose(): void {
    this.animator?.dispose();
    this.wardrobe?.dispose();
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
  private wear?: Promise<THREE.Texture | undefined>;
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
    return this.kick(false);
  }

  /**
   * Loads only the guide and the visitor first — the two people the opening
   * minute cannot start without. The caller follows straight away with
   * `load()` for the rest of the crowd, still at boot, before anyone enters.
   */
  loadLead(): Promise<number> {
    return this.kick(true);
  }

  private kick(leadOnly: boolean): Promise<number> {
    const wanted = (a: Avatar) => !a.ready && (!leadOnly || a.opts.role === "guide" || a.opts.role === "player");
    if (!this.inFlight) this.inFlight = this.loadMissing(leadOnly).finally(() => { this.inFlight = undefined; });
    // Someone who arrives while others load gets a turn of their own afterwards.
    else if (this.actors.some((a) => wanted(a) && !this.batch.has(a))) return this.inFlight.then(() => this.kick(leadOnly));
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

  private async loadMissing(leadOnly = false): Promise<number> {
    const wanted = this.actors.filter((a) => !a.ready && (!leadOnly || a.opts.role === "guide" || a.opts.role === "player"));
    this.batch = new Set(wanted);
    const byFile = new Map<string, Avatar[]>();
    for (const actor of wanted) {
      const actors = byFile.get(actor.file) ?? [];
      actors.push(actor);
      byFile.set(actor.file, actors);
    }
    const queue = [...byFile];
    // The guide and player go first; each loaded template is shared by all of its instances.
    // A few models decode in parallel; this all runs behind the opening
    // card, before the first frame is drawn, so it cannot hitch a session.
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
          const wear = actors.some((a) => a.opts.look)
            ? await (this.wear ??= loadWear(this.url("wear.webp")).catch(() => (this.wear = undefined)))
            : undefined;
          if (this.abort.signal.aborted) return;
          for (const actor of actors) {
            if (!this.actors.includes(actor)) continue; // left while loading
            const shadow = actor.opts.seat ? null : new THREE.Mesh(this.shadowGeometry, this.shadowMaterial);
            if (shadow) shadow.position.y = 0.015;
            const rig = template.clone();
            try {
              actor.attach(rig, clips, shadow, wear);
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
    return wanted.filter(actor => !actor.ready).length;
  }

  dispose(): void {
    this.abort.abort();
    for (const actor of this.actors) actor.dispose();
    for (const template of this.templates.values()) template.dispose();
    this.actors.length = 0;
    this.templates.clear();
    this.motion.clear();
    void this.wear?.then((t) => t?.dispose());
    this.shadowGeometry.dispose();
    this.shadowMaterial.map?.dispose();
    this.shadowMaterial.dispose();
  }
}