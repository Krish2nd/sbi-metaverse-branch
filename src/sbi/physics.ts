import * as THREE from "three";
import { stayOnLand } from "./roads";
import type { Collider } from "./types";

const WIDE = 62;

export class SpatialHash {
  private cells = new Map<string, Collider[]>();
  private cellSize: number;
  /** Buildings of the town, in cells of their own size. */
  private wide = new Map<string, Collider[]>();
  dynamic: Collider[] = [];

  constructor(cellSize = 4) {
    this.cellSize = cellSize;
  }

  private key(ix: number, iz: number): string {
    return `${ix},${iz}`;
  }

  insert(c: Collider): void {
    if (c.isDoor) {
      this.dynamic.push(c);
      return;
    }
    const big = c.max.x - c.min.x > 12 && c.max.z - c.min.z > 12 && (Math.abs(c.min.x) > 70 || Math.abs(c.min.z) > 70);
    const cells = big ? this.wide : this.cells;
    const cs = big ? WIDE : this.cellSize;
    const x0 = Math.floor(c.min.x / cs);
    const x1 = Math.floor(c.max.x / cs);
    const z0 = Math.floor(c.min.z / cs);
    const z1 = Math.floor(c.max.z / cs);
    for (let ix = x0; ix <= x1; ix++)
      for (let iz = z0; iz <= z1; iz++) {
        const k = this.key(ix, iz);
        let arr = cells.get(k);
        if (!arr) {
          arr = [];
          cells.set(k, arr);
        }
        arr.push(c);
      }
  }

  build(colliders: Collider[]): void {
    this.cells.clear();
    this.wide.clear();
    this.dynamic.length = 0;
    for (const c of colliders) this.insert(c);
  }

  addDynamic(c: Collider): void {
    c.isDoor = true;
    this.dynamic.push(c);
  }

  /**
   * Colliders the visitor can add at runtime (uploaded props). They are kept in
   * a flat list rather than the cell grid because their bounds change as the
   * object is moved, and there are only ever a handful of them.
   */
  placed: Collider[] = [];

  addPlaced(c: Collider): void {
    if (!this.placed.includes(c)) this.placed.push(c);
  }

  removePlaced(c: Collider): void {
    const i = this.placed.indexOf(c);
    if (i >= 0) this.placed.splice(i, 1);
  }

  query(minX: number, minZ: number, maxX: number, maxZ: number, out: Set<Collider>): Set<Collider> {
    out.clear();
    const cs = this.cellSize;
    const x0 = Math.floor(minX / cs);
    const x1 = Math.floor(maxX / cs);
    const z0 = Math.floor(minZ / cs);
    const z1 = Math.floor(maxZ / cs);
    for (let ix = x0; ix <= x1; ix++)
      for (let iz = z0; iz <= z1; iz++) {
        const arr = this.cells.get(this.key(ix, iz));
        if (arr) for (const c of arr) out.add(c);
      }
    if (minX < -70 || maxX > 70 || minZ < -70 || maxZ > 70)
      for (let ix = Math.floor(minX / WIDE); ix <= Math.floor(maxX / WIDE); ix++)
        for (let iz = Math.floor(minZ / WIDE); iz <= Math.floor(maxZ / WIDE); iz++) {
          const arr = this.wide.get(this.key(ix, iz));
          if (arr) for (const c of arr) out.add(c);
        }
    for (const c of this.dynamic) {
      if (c.max.x >= minX && c.min.x <= maxX && c.max.z >= minZ && c.min.z <= maxZ) out.add(c);
    }
    for (const c of this.placed) {
      if (c.enabled && c.max.x >= minX && c.min.x <= maxX && c.max.z >= minZ && c.min.z <= maxZ) out.add(c);
    }
    return out;
  }
}

export interface PhysicsBody {
  pos: THREE.Vector3; // feet position
  vel: THREE.Vector3;
  radius: number;
  height: number;
  grounded: boolean;
  onCab?: boolean;
}

export interface PhysicsOptions {
  stepHeight?: number;
  snapDown?: number;
}

const tmpSet = new Set<Collider>();

export function overlapsAt(
  hash: SpatialHash,
  x: number,
  y: number,
  z: number,
  r: number,
  height: number,
  stepHeight: number
): Collider | null {
  const cands = hash.query(x - r - 0.2, z - r - 0.2, x + r + 0.2, z + r + 0.2, tmpSet);
  const minY = y + stepHeight;
  const maxY = y + height;
  for (const c of cands) {
    if (!c.enabled) continue;
    if (c.max.y <= minY + 0.001 || c.min.y >= maxY - 0.001) continue;
    const cx = Math.max(c.min.x, Math.min(x, c.max.x));
    const cz = Math.max(c.min.z, Math.min(z, c.max.z));
    const dx = x - cx;
    const dz = z - cz;
    if (dx * dx + dz * dz < r * r) return c;
  }
  return null;
}

/**
 * People are solid too. Whoever is moving stops at the other person and slides past them.
 * Someone who keeps pushing for a while is let through, so nobody can be walled in.
 */
export class PersonalSpace {
  /** Everyone the visitor can bump into, as positions of their feet. */
  people: THREE.Vector3[] = [];
  private held = 0;
  private yieldFor = 0;

  apply(hash: SpatialHash, body: PhysicsBody, dt: number, moving: boolean, baseGround: number, opts: PhysicsOptions): void {
    if (this.yieldFor > 0) {
      this.yieldFor -= dt;
      return;
    }
    let touching = false;
    for (const p of this.people) {
      if (Math.abs(p.y - body.pos.y) > 1.5) continue;
      const dx = body.pos.x - p.x;
      const dz = body.pos.z - p.z;
      const d = Math.hypot(dx, dz);
      if (d >= CLEARANCE || d < 1e-4) continue;
      touching = true;
      // Ease out of a deep overlap instead of jumping.
      const push = Math.min(CLEARANCE - d, dt * 6);
      moveBody(hash, body, (dx / d) * push, (dz / d) * push, baseGround, opts);
    }
    this.held = touching && moving ? this.held + dt : Math.max(0, this.held - dt * 2);
    if (this.held > 1.6) {
      this.held = 0;
      this.yieldFor = 0.9;
    }
  }
}
/** Closest two people come, centre to centre. */
const CLEARANCE = 0.52;

/**
 * The nearest place around (x, z) where a body fits, for getting out of something that closed
 * or drove over it. `from` is where the body last stood freely, so it leaves on that side.
 */
export function freeSpot(hash: SpatialHash, x: number, y: number, z: number, r: number, height: number, from?: { x: number; z: number }): { x: number; z: number } | null {
  if (!overlapsAt(hash, x, y, z, r, height, 0.25)) return { x, z };
  let best: { x: number; z: number } | null = null;
  let cost = Infinity;
  for (let ring = 0.12; ring < 3; ring += 0.12) {
    if (best && ring > cost) break;
    for (let k = 0; k < 20; k++) {
      const a = (k / 20) * Math.PI * 2;
      const px = x + Math.cos(a) * ring;
      const pz = z + Math.sin(a) * ring;
      const c = ring + (from ? Math.hypot(px - from.x, pz - from.z) * 0.6 : 0);
      if (c >= cost || overlapsAt(hash, px, y, pz, r, height, 0.25)) continue;
      best = { x: px, z: pz };
      cost = c;
    }
  }
  return best;
}

/** Highest walkable support top at (x, z) not exceeding maxTop. */
export function supportHeight(hash: SpatialHash, x: number, z: number, feetY: number, maxReach: number, baseGround = 0): number {
  const cands = hash.query(x - 0.6, z - 0.6, x + 0.6, z + 0.6, tmpSet);
  let best = baseGround;
  for (const c of cands) {
    if (!c.enabled) continue;
    const cx = Math.max(c.min.x, Math.min(x, c.max.x));
    const cz = Math.max(c.min.z, Math.min(z, c.max.z));
    const dx = x - cx;
    const dz = z - cz;
    // Require meaningful footprint contact
    if (dx * dx + dz * dz > 0.09) continue;
    const top = c.max.y;
    if (top <= maxReach && top >= feetY - 8 && top > best) best = top;
  }
  return best;
}

/** Move body horizontally with continuous sub-stepping, axis sliding and stair step-up. */
export function moveBody(
  hash: SpatialHash,
  b: PhysicsBody,
  dx: number,
  dz: number,
  baseGround = 0,
  opts: PhysicsOptions = {}
): void {
  const stepUp = opts.stepHeight ?? 0.24;
  const dist = Math.hypot(dx, dz);
  const steps = Math.max(1, Math.ceil(dist / 0.09));
  const sx = dx / steps;
  const sz = dz / steps;

  for (let s = 0; s < steps; s++) {
    // try X
    if (sx !== 0) {
      const nx = b.pos.x + sx;
      const hit = overlapsAt(hash, nx, b.pos.y, b.pos.z, b.radius, b.height, stepUp);
      if (!hit) {
        b.pos.x = nx;
      } else if (b.grounded) {
        // check step-up onto low obstacle
        const top = hit.max.y;
        if (top - b.pos.y <= stepUp + 0.001) {
          // find headroom above step
          const headClear = !overlapsAt(hash, nx, top + 0.01, b.pos.z, b.radius, b.height, 0.02);
          if (headClear) {
            b.pos.x = nx;
            b.pos.y = top + 0.005;
          }
        }
      }
    }
    // try Z
    if (sz !== 0) {
      const nz = b.pos.z + sz;
      const hit = overlapsAt(hash, b.pos.x, b.pos.y, nz, b.radius, b.height, stepUp);
      if (!hit) {
        b.pos.z = nz;
      } else if (b.grounded) {
        const top = hit.max.y;
        if (top - b.pos.y <= stepUp + 0.001) {
          const headClear = !overlapsAt(hash, b.pos.x, top + 0.01, nz, b.radius, b.height, 0.02);
          if (headClear) {
            b.pos.z = nz;
            b.pos.y = top + 0.005;
          }
        }
      }
    }
  }

  // Keep within campus world bounds
  stayOnLand(b.pos);
  void baseGround;
}

/** Integrate gravity & resolve floor/ceiling contact. Call after horizontal movement. */
export function resolveVertical(
  hash: SpatialHash,
  b: PhysicsBody,
  dt: number,
  baseGround = 0,
  opts: PhysicsOptions = {}
): void {
  const stepUp = opts.stepHeight ?? 0.24;
  const snapDown = opts.snapDown ?? 0.32;
  const wasGrounded = b.grounded;
  b.vel.y -= 24 * dt;
  const nextY = b.pos.y + b.vel.y * dt;

  // Ceiling bump when moving up
  if (b.vel.y > 0) {
    const headTop = b.pos.y + b.height;
    const cands = hash.query(b.pos.x - 0.5, b.pos.z - 0.5, b.pos.x + 0.5, b.pos.z + 0.5, tmpSet);
    for (const c of cands) {
      if (!c.enabled) continue;
      if (b.pos.x + b.radius * 0.5 < c.min.x || b.pos.x - b.radius * 0.5 > c.max.x) continue;
      if (b.pos.z + b.radius * 0.5 < c.min.z || b.pos.z - b.radius * 0.5 > c.max.z) continue;
      if (c.min.y >= headTop - 0.05 && c.min.y <= headTop + b.vel.y * dt + 0.05) {
        b.vel.y = 0;
        break;
      }
    }
  }

  // Ground support
  const searchUp = wasGrounded ? stepUp : 0.08;
  const support = supportHeight(hash, b.pos.x, b.pos.z, b.pos.y, b.pos.y + searchUp, baseGround);

  if (b.vel.y <= 0 && nextY <= support + (wasGrounded ? snapDown : 0.02) && b.pos.y >= support - 0.4) {
    b.pos.y = support;
    b.vel.y = 0;
    b.grounded = true;
  } else {
    b.pos.y = Math.max(baseGround, nextY);
    if (b.pos.y <= baseGround) {
      b.pos.y = baseGround;
      b.vel.y = 0;
      b.grounded = true;
    } else {
      b.grounded = b.pos.y - support < 0.03 && b.vel.y === 0;
    }
  }
}

/** Ray segment vs collider AABBs (expanded by pad); returns fraction t in (0..1) of first hit. */
export function raycastColliders(
  hash: SpatialHash,
  from: THREE.Vector3,
  to: THREE.Vector3,
  pad = 0.22
): number {
  const minX = Math.min(from.x, to.x) - pad;
  const maxX = Math.max(from.x, to.x) + pad;
  const minZ = Math.min(from.z, to.z) - pad;
  const maxZ = Math.max(from.z, to.z) + pad;
  const cands = hash.query(minX, minZ, maxX, maxZ, tmpSet);
  const dir = new THREE.Vector3().subVectors(to, from);
  let best = 1;
  for (const c of cands) {
    if (!c.enabled) continue;
    // ignore floor surfaces slightly below ray origin
    const min = new THREE.Vector3(c.min.x - pad, c.min.y - pad, c.min.z - pad);
    const max = new THREE.Vector3(c.max.x + pad, c.max.y + pad, c.max.z + pad);
    let tmin = 0;
    let tmax = 1;
    let ok = true;
    for (const ax of ["x", "y", "z"] as const) {
      const d = dir[ax];
      const o = from[ax];
      if (Math.abs(d) < 1e-8) {
        if (o < min[ax] || o > max[ax]) {
          ok = false;
          break;
        }
      } else {
        let t1 = (min[ax] - o) / d;
        let t2 = (max[ax] - o) / d;
        if (t1 > t2) {
          const ttmp = t1;
          t1 = t2;
          t2 = ttmp;
        }
        tmin = Math.max(tmin, t1);
        tmax = Math.min(tmax, t2);
        if (tmin > tmax) {
          ok = false;
          break;
        }
      }
    }
    if (ok && tmin < best) best = tmin;
  }
  return best;
}
