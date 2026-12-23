import * as THREE from "three";
import { moveBody, resolveVertical, type PhysicsBody, type SpatialHash } from "./physics";
import type { Avatar, AvatarLibrary } from "./avatar";

export interface InputState {
  f: number;
  b: number;
  l: number;
  r: number;
  run: boolean;
  jump: boolean;
}

export class Player {
  pos = new THREE.Vector3(0, 0, 18.5);
  vel = new THREE.Vector3();
  yaw = 0; // Three.js camera yaw: 0 faces -Z (north toward the branch facade)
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
  private jumpDown = false;

  constructor(scene: THREE.Object3D, people: AvatarLibrary) {
    this.avatar = people.create({ role: "player", female: false }, 5);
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

  setAvatarVisible(v: boolean): void {
    this.avatar.group.visible = v;
  }

  getForward(out: THREE.Vector3): THREE.Vector3 {
    return out.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)).normalize();
  }

  update(dt: number, hash: SpatialHash, input: InputState, baseGround: number): void {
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
    const speed = input.run ? 4.35 : 1.85;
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

    // Avatar third-person rig
    this.avatar.group.position.set(this.pos.x, this.pos.y, this.pos.z);
    const pace = dt > 0 ? moved / dt : 0;
    const moving = pace > 0.16;
    const yaw = moving ? Math.atan2(this.pos.x - beforeX, this.pos.z - beforeZ) : Math.atan2(fx, fz);
    const turn = yaw - this.avatar.group.rotation.y;
    this.avatar.group.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-dt * 14));
    this.avatar.update(moving ? (input.run && pace > 2.2 ? "run" : "walk") : "idle", performance.now() / 1000, dt, 0, pace);
  }

  teleport(x: number, y: number, z: number, yaw?: number): void {
    this.pos.set(x, y, z);
    this.vel.set(0, 0, 0);
    this.grounded = this.body.grounded = true;
    this.smoothEyeY = y + this.eye;
    if (yaw !== undefined) this.yaw = yaw;
    this.avatar.group.position.copy(this.pos);
  }
}
