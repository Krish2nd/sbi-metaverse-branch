import * as THREE from "three";
import { freeSpot, moveBody, resolveVertical, PersonalSpace, type PhysicsBody, type SpatialHash } from "./physics";
import type { Avatar, AvatarLibrary, ArmState } from "./avatar";
import { CAST, FIRST_LOOK, type Look } from "./look";
import type { Seat } from "./types";

/** Eye height of someone sitting on a chair. */
const SEATED_EYE = 1.2;
const angle = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

export interface InputState {
  f: number;
  b: number;
  l: number;
  r: number;
  run: boolean;
  jump: boolean;
  /** A quicker walk, used when the map leads the way. */
  brisk?: boolean;
}

export class Player {
  pos = new THREE.Vector3(0, 0, 18.5);
  vel = new THREE.Vector3();
  yaw = 0; // Three.js camera yaw: 0 faces -Z (north toward the branch facade)
  /** Where the person's body faces (+Z local). Kept when the camera moves, so turning the view does not spin them. */
  facingYaw = Math.PI;
  pitch = 0;
  radius = 0.3;
  height = 1.74;
  eye = 1.6;
  grounded = true;
  smoothEyeY = 1.6;
  walkCycle = 0;
  stepDistance = 0;
  onStep?: (run: boolean) => void;
  avatar: Avatar;
  body: PhysicsBody;
  /** Other people, whom the visitor walks around rather than through. */
  readonly space = new PersonalSpace();
  private jumpDown = false;
  /** Where the visitor sits, from the moment they sit down until they are up again. */
  seat: Seat | null = null;
  /** The way onto the chair or off it, 0 to 1. */
  private slide: { from: THREE.Vector3; to: THREE.Vector3; eye0: number; eye1: number; yaw0: number; yaw1: number; at: number; up: boolean } | null = null;
  private before = { x: 0, z: 0 };
  private hold = false;
  private waveUntil = 0;
  /** What the right hand does with the thing it holds. */
  arm: ArmState = null;
  private readonly people: AvatarLibrary;
  private readonly scene: THREE.Object3D;
  private next: Avatar | null = null;

  constructor(scene: THREE.Object3D, people: AvatarLibrary, look: Look = FIRST_LOOK) {
    this.people = people;
    this.scene = scene;
    this.avatar = people.create({ role: "player", female: CAST[look.who].female, look }, 5);
    this.avatar.group.visible = false;
    scene.add(this.avatar.group);
    this.body = {
      pos: this.pos,
      vel: this.vel,
      radius: this.radius,
      height: this.height,
      grounded: true,
    };
  }

  /** Changes the person or the clothes. The old body stays until the new one has loaded. */
  become(look: Look): void {
    const now = this.next ?? this.avatar;
    if (now.opts.look?.who === look.who) return now.wear(look);
    if (this.next) this.people.remove(this.next);
    const next = (this.next = this.people.create({ role: "player", female: CAST[look.who].female, look }, 5));
    next.group.visible = false;
    this.scene.add(next.group);
    void this.people.load().then(() => {
      if (this.next !== next) return;
      this.next = null;
      const old = this.avatar;
      next.group.position.copy(old.group.position);
      next.group.rotation.copy(old.group.rotation);
      next.group.visible = old.group.visible;
      this.avatar = next;
      this.people.remove(old);
    });
  }

  get waving(): boolean {
    return performance.now() / 1000 < this.waveUntil;
  }

  setAvatarVisible(v: boolean): void {
    this.avatar.group.visible = v;
  }

  getForward(out: THREE.Vector3): THREE.Vector3 {
    return out.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)).normalize();
  }

  /** Face a direction (body yaw, +Z forward) at once. */
  faceYaw(yaw: number): void {
    this.facingYaw = yaw;
    this.avatar.group.rotation.y = yaw;
  }

  /** Sits down, and turns to the front. `yaw` is where the camera should look, if not ahead. */
  sit(seat: Seat, yaw = seat.rotY + Math.PI): void {
    this.before = { x: this.pos.x, z: this.pos.z };
    this.facingYaw = seat.rotY;
    this.seat = seat;
    this.vel.set(0, 0, 0);
    this.hold = true;
    this.slide = { from: this.pos.clone(), to: seat.pos.clone(), eye0: this.smoothEyeY - this.pos.y, eye1: SEATED_EYE, yaw0: this.yaw, yaw1: this.yaw + angle(yaw - this.yaw), at: 0, up: false };
  }

  /** Gets up onto free floor, in front of the chair when there is room. */
  stand(hash: SpatialHash): void {
    const s = this.seat;
    if (!s || this.slide?.up) return;
    const x = s.pos.x + Math.sin(s.rotY) * 0.72;
    const z = s.pos.z + Math.cos(s.rotY) * 0.72;
    const spot = freeSpot(hash, x, s.pos.y, z, this.radius + 0.02, this.height, this.before) ?? this.before;
    this.slide = { from: this.pos.clone(), to: new THREE.Vector3(spot.x, s.pos.y, spot.z), eye0: SEATED_EYE, eye1: this.eye, yaw0: this.yaw, yaw1: this.yaw, at: 0, up: true };
  }

  wave(seconds = 2.4): void {
    this.waveUntil = performance.now() / 1000 + seconds;
  }

  private updateSeat(dt: number, hash: SpatialHash, input: InputState): void {
    const seat = this.seat!;
    const steering = input.f || input.b || input.l || input.r || input.jump;
    if (!steering) this.hold = false;
    else if (!this.hold) this.stand(hash);
    this.jumpDown = input.jump;
    const s = this.slide;
    let eye = SEATED_EYE;
    if (s) {
      s.at = Math.min(1, s.at + dt / (s.up ? 0.4 : 0.65));
      const e = s.at * s.at * (3 - 2 * s.at);
      this.pos.lerpVectors(s.from, s.to, e);
      eye = s.eye0 + (s.eye1 - s.eye0) * e;
      if (s.yaw0 !== s.yaw1) this.yaw = s.yaw0 + (s.yaw1 - s.yaw0) * e;
      if (s.at === 1) {
        this.slide = null;
        if (s.up) {
          this.seat = null;
          this.grounded = this.body.grounded = true;
          this.vel.set(0, 0, 0);
        }
      }
    }
    this.smoothEyeY = this.pos.y + eye;
    const g = this.avatar.group;
    g.position.copy(this.pos);
    this.facingYaw = seat.rotY;
    g.rotation.y += angle(seat.rotY - g.rotation.y) * (1 - Math.exp(-dt * 12));
    const up = !!s?.up;
    this.avatar.arms = this.waving ? "wave" : this.arm;
    this.avatar.update(up ? "idle" : "sit", performance.now() / 1000, dt, up ? 0 : THREE.MathUtils.clamp(angle(this.yaw + Math.PI - seat.rotY), -0.6, 0.6), 0);
  }

  update(dt: number, hash: SpatialHash, input: InputState, baseGround: number): void {
    if (this.seat) return this.updateSeat(dt, hash, input);
    // Three.js YXZ camera convention: forward = (-sin yaw, 0, -cos yaw), right = (cos yaw, 0, -sin yaw)
    const fx = -Math.sin(this.yaw);
    const fz = -Math.cos(this.yaw);
    const rx = Math.cos(this.yaw);
    const rz = -Math.sin(this.yaw);
    let mx = fx * (input.f - input.b) + rx * (input.r - input.l);
    let mz = fz * (input.f - input.b) + rz * (input.r - input.l);
    const ml = Math.hypot(mx, mz);
    if (ml > 1) {
      mx /= ml;
      mz /= ml;
    }
    const speed = input.run ? 4.35 : input.brisk ? 2.5 : 1.85;
    const targetVX = mx * speed;
    const targetVZ = mz * speed;
    const k = Math.min(1, (this.grounded ? 14 : 4) * dt);
    this.vel.x += (targetVX - this.vel.x) * k;
    this.vel.z += (targetVZ - this.vel.z) * k;

    if (input.jump && !this.jumpDown && this.grounded) {
      this.vel.y = 6.8;
      this.body.grounded = false;
    }
    this.jumpDown = input.jump;

    const beforeX = this.pos.x;
    const beforeZ = this.pos.z;
    moveBody(hash, this.body, this.vel.x * dt, this.vel.z * dt, baseGround, { stepHeight: 0.25, snapDown: 0.38 });
    this.space.apply(hash, this.body, dt, ml > 0.1, baseGround, { stepHeight: 0.25, snapDown: 0.38 });
    resolveVertical(hash, this.body, dt, baseGround, { stepHeight: 0.25, snapDown: 0.38 });
    this.grounded = this.body.grounded;

    const moved = Math.hypot(this.pos.x - beforeX, this.pos.z - beforeZ);
    if (this.grounded && moved > 0.0005) {
      this.stepDistance += moved;
      const stride = input.run ? 1.05 : 0.65;
      if (this.stepDistance >= stride) {
        this.stepDistance = 0;
        this.onStep?.(input.run);
      }
    }

    // Eye smoothing on stairs so steps do not cause jarring camera jumps
    const targetEye = this.pos.y + this.eye;
    if (this.grounded) this.smoothEyeY += (targetEye - this.smoothEyeY) * Math.min(1, dt * 16);
    else this.smoothEyeY = targetEye;

    // Avatar third-person rig. The body keeps the facing it was left in; only
    // actual walking turns it. Rotating the camera does not spin the person.
    this.avatar.group.position.set(this.pos.x, this.pos.y, this.pos.z);
    const pace = dt > 0 ? moved / dt : 0;
    const moving = pace > 0.16;
    if (moving) this.facingYaw = Math.atan2(this.pos.x - beforeX, this.pos.z - beforeZ);
    const turn = this.facingYaw - this.avatar.group.rotation.y;
    this.avatar.group.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-dt * 14));
    // Standing with empty hands the whole body waves, otherwise only the arm.
    const waving = this.waving;
    const freely = waving && !moving && !this.arm;
    this.avatar.arms = waving && !freely ? "wave" : this.arm;
    this.avatar.update(moving ? (input.run && pace > 2.2 ? "run" : "walk") : freely ? "wave" : "idle", performance.now() / 1000, dt, 0, pace);
  }

  /** In a car, which decides where they are. The driver sits on the steering side. */
  ride(dt: number, at: { x: number; y: number; z: number; yaw: number; steer: number; seatDrop?: number; seatX?: number; gripR?: THREE.Vector3; gripL?: THREE.Vector3 }): void {
    this.seat = this.slide = null;
    this.pos.set(at.x, at.y, at.z);
    this.vel.set(0, 0, 0);
    this.grounded = this.body.grounded = true;
    // Low supercars: sink the seated driver (and view) so the head stays inside.
    const drop = at.seatDrop ?? 0;
    this.smoothEyeY = at.y + 1.18 - drop * 0.7;
    const g = this.avatar.group;
    const side = at.seatX ?? -0.36;
    g.position.set(at.x + Math.cos(at.yaw) * side - Math.sin(at.yaw) * 0.12, at.y - 0.2 - drop, at.z - Math.sin(at.yaw) * side - Math.cos(at.yaw) * 0.12);
    this.facingYaw = at.yaw;
    g.rotation.y = at.yaw;
    // Both hands on the steering rim, posed like the guide's umbrella grip.
    if (at.gripR && at.gripL) {
      this.avatar.driveR.copy(at.gripR);
      this.avatar.driveL.copy(at.gripL);
      this.avatar.arms = "drive";
    } else this.avatar.arms = null;
    this.avatar.update("sit", performance.now() / 1000, dt, at.steer * 0.6, 0);
  }

  /** Put somewhere else, more than a step away. */
  onJump: () => void = () => {};

  teleport(x: number, y: number, z: number, yaw?: number): void {
    if (Math.hypot(x - this.pos.x, y - this.pos.y, z - this.pos.z) > 3) this.onJump();
    this.seat = this.slide = null;
    this.pos.set(x, y, z);
    this.vel.set(0, 0, 0);
    this.grounded = this.body.grounded = true;
    this.smoothEyeY = y + this.eye;
    if (yaw !== undefined) {
      this.yaw = yaw;
      this.facingYaw = Math.atan2(-Math.sin(yaw), -Math.cos(yaw));
      this.avatar.group.rotation.y = this.facingYaw;
    }
    this.avatar.group.position.copy(this.pos);
  }
}
