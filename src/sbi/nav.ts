import * as THREE from "three";
import type { Collider } from "./types";
import { overlapsAt, SpatialHash } from "./physics";

export type RouteLeg =
  | { type: "walk"; floorIdx: number; points: THREE.Vector3[] }
  | { type: "lift"; liftId: number; fromFloor: number; toFloor: number };

const GX0 = -30,
  GZ0 = -22,
  CELL = 0.5;

export class NavGrid {
  readonly nx: number;
  readonly nz: number;
  readonly floorY: number;
  readonly walk: Uint8Array;
  private hash = new SpatialHash(4);

  constructor(floorY: number, staticColliders: Collider[]) {
    this.floorY = floorY;
    this.nx = Math.ceil(60 / CELL);
    this.nz = Math.ceil(64 / CELL);
    this.walk = new Uint8Array(this.nx * this.nz);
    // temporary hash of static (non-door) colliders so door states never make nav stale
    const fixed = staticColliders.filter((c) => !c.isDoor);
    this.hash.build(fixed);
    for (let iz = 0; iz < this.nz; iz++)
      for (let ix = 0; ix < this.nx; ix++) {
        const wx = GX0 + (ix + 0.5) * CELL;
        const wz = GZ0 + (iz + 0.5) * CELL;
        let ok = this.free(wx, wz);
        // Never route into elevator shaft interiors
        if (wx < -17.55 && wx > -20 && wz > -4.6 && wz < 0.6) ok = false;
        this.walk[iz * this.nx + ix] = ok ? 1 : 0;
      }
  }

  /** Room to stand here. The street is lower than the hall, so a hedge outside is no step. */
  private free(x: number, z: number): boolean {
    if (overlapsAt(this.hash, x, this.floorY, z, 0.36, 1.55, 0.25)) return false;
    const street = this.floorY < 1 && (z > 12.3 || z < -14.3 || Math.abs(x) > 20.3);
    return !street || !overlapsAt(this.hash, x, -0.45, z, 0.36, 2, 0.5);
  }

  private toCell(v: number, origin: number): number {
    return Math.floor((v - origin) / CELL);
  }

  cellToWorld(ix: number, iz: number, out: THREE.Vector3): THREE.Vector3 {
    return out.set(GX0 + (ix + 0.5) * CELL, this.floorY, GZ0 + (iz + 0.5) * CELL);
  }

  isWalkable(ix: number, iz: number): boolean {
    return ix >= 0 && iz >= 0 && ix < this.nx && iz < this.nz && this.walk[iz * this.nx + ix] === 1;
  }

  /**
   * Blocks cells under a runtime-added obstacle so guides and crowds path
   * around uploaded props instead of walking through them.
   */
  blockBox(minX: number, minZ: number, maxX: number, maxZ: number, floorY: number): void {
    if (Math.abs(floorY - this.floorY) > 1.5) return;
    const i0 = Math.max(0, this.toCell(minX, GX0));
    const i1 = Math.min(this.nx - 1, this.toCell(maxX, GX0));
    const j0 = Math.max(0, this.toCell(minZ, GZ0));
    const j1 = Math.min(this.nz - 1, this.toCell(maxZ, GZ0));
    for (let iz = j0; iz <= j1; iz++)
      for (let ix = i0; ix <= i1; ix++) this.walk[iz * this.nx + ix] = 0;
  }

  /** Re-opens cells a removed obstacle was blocking (used when a prop is deleted). */
  rebuild(staticColliders: Collider[]): void {
    const fixed = staticColliders.filter((c) => !c.isDoor);
    this.hash.build(fixed);
    for (let iz = 0; iz < this.nz; iz++)
      for (let ix = 0; ix < this.nx; ix++) {
        const wx = GX0 + (ix + 0.5) * CELL;
        const wz = GZ0 + (iz + 0.5) * CELL;
        let ok = this.free(wx, wz);
        if (wx < -17.55 && wx > -20 && wz > -4.6 && wz < 0.6) ok = false;
        this.walk[iz * this.nx + ix] = ok ? 1 : 0;
      }
  }

  /** Whether there is floor to stand on within `reach` metres of a point. */
  nearWalkable(x: number, z: number, reach: number): boolean {
    const c = this.nearestWalkable(this.toCell(x, GX0), this.toCell(z, GZ0));
    return !!c && Math.hypot(GX0 + (c[0] + 0.5) * CELL - x, GZ0 + (c[1] + 0.5) * CELL - z) < reach;
  }

  private nearestWalkable(ix: number, iz: number): [number, number] | null {
    if (this.isWalkable(ix, iz)) return [ix, iz];
    for (let r = 1; r <= 14; r++) {
      for (let dz = -r; dz <= r; dz++)
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
          if (this.isWalkable(ix + dx, iz + dz)) return [ix + dx, iz + dz];
        }
    }
    return null;
  }

  /** Bresenham-like sampling with clearance radius so paths never graze walls. */
  segmentClear(ax: number, az: number, bx: number, bz: number, radius = 0.32): boolean {
    const d = Math.hypot(bx - ax, bz - az);
    const n = Math.max(1, Math.ceil(d / (CELL * 0.45)));
    const nx = d > 0 ? (-(bz - az) / d) * radius : 0;
    const nz = d > 0 ? ((bx - ax) / d) * radius : 0;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const x = ax + (bx - ax) * t;
      const z = az + (bz - az) * t;
      for (const [ox, oz] of [
        [0, 0],
        [nx, nz],
        [-nx, -nz],
      ]) {
        const cx = this.toCell(x + ox, GX0);
        const cz = this.toCell(z + oz, GZ0);
        if (!this.isWalkable(cx, cz)) return false;
      }
    }
    return true;
  }

  // Scratch buffers reused across calls (no per-call allocation)
  private g = new Float32Array(120 * 128);
  private f = new Float32Array(120 * 128);
  private came = new Int32Array(120 * 128);
  private stamp = new Int32Array(120 * 128);
  private closed = new Uint8Array(120 * 128);
  private gen = 1;

  findPath(sx: number, sz: number, gx: number, gz: number): THREE.Vector3[] {
    const sCell = this.nearestWalkable(this.toCell(sx, GX0), this.toCell(sz, GZ0));
    const gCell = this.nearestWalkable(this.toCell(gx, GX0), this.toCell(gz, GZ0));
    if (!sCell || !gCell) return [new THREE.Vector3(gx, this.floorY, gz)];
    const startIdx = sCell[1] * this.nx + sCell[0];
    const goalIdx = gCell[1] * this.nx + gCell[0];
    if (startIdx === goalIdx) return [new THREE.Vector3(gx, this.floorY, gz)];

    this.gen++;
    const gen = this.gen;
    const nx = this.nx;
    const f = this.f;
    const g = this.g;
    const came = this.came;
    const stamp = this.stamp;
    const closed = this.closed;

    // Simple binary heap of node indices ordered by f
    const heap: number[] = [];
    const hPush = (idx: number) => {
      heap.push(idx);
      let i = heap.length - 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (f[heap[p]] <= f[heap[i]]) break;
        const t = heap[p];
        heap[p] = heap[i];
        heap[i] = t;
        i = p;
      }
    };
    const hPop = (): number => {
      const top = heap[0];
      const last = heap.pop()!;
      if (heap.length > 0) {
        heap[0] = last;
        let i = 0;
        for (;;) {
          const l = i * 2 + 1;
          const r = l + 1;
          let m = i;
          if (l < heap.length && f[heap[l]] < f[heap[m]]) m = l;
          if (r < heap.length && f[heap[r]] < f[heap[m]]) m = r;
          if (m === i) break;
          const t = heap[m];
          heap[m] = heap[i];
          heap[i] = t;
          i = m;
        }
      }
      return top;
    };

    const gxCell = gCell[0];
    const gzCell = gCell[1];
    const hCost = (ix: number, iz: number) => { const dx = ix - gxCell, dz = iz - gzCell; return Math.sqrt(dx * dx + dz * dz); };

    // Reset the start node: `closed`/`g`/`came` persist across calls, and a start
    // cell closed by an earlier search would be skipped on the very first pop,
    // aborting the whole search (this made pathing fail after the first call).
    stamp[startIdx] = gen;
    closed[startIdx] = 0;
    g[startIdx] = 0;
    f[startIdx] = hCost(sCell[0], sCell[1]);
    came[startIdx] = -1;
    hPush(startIdx);

    let found = false;
    let guard = 0;
    while (heap.length > 0 && guard++ < 20000) {
      const cur = hPop();
      if (closed[cur] === 1 && stamp[cur] === gen) continue;
      closed[cur] = 1;
      stamp[cur] = gen;
      if (cur === goalIdx) {
        found = true;
        break;
      }
      const cx = cur % nx;
      const cz = Math.floor(cur / nx);
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dz === 0) continue;
          const nxi = cx + dx;
          const nzi = cz + dz;
          if (!this.isWalkable(nxi, nzi)) continue;
          if (dx !== 0 && dz !== 0) {
            if (!this.isWalkable(cx + dx, cz) || !this.isWalkable(cx, cz + dz)) continue;
          }
          const ni = nzi * nx + nxi;
          if (closed[ni] === 1 && stamp[ni] === gen) continue;
          const cost = g[cur] + (dx !== 0 && dz !== 0 ? 1.4142 : 1);
          if (stamp[ni] !== gen || cost < g[ni]) {
            stamp[ni] = gen;
            closed[ni] = 0;
            g[ni] = cost;
            f[ni] = cost + hCost(nxi, nzi);
            came[ni] = cur;
            hPush(ni);
          }
        }
      }
    }

    if (!found) return [new THREE.Vector3(gx, this.floorY, gz)];

    const raw: THREE.Vector3[] = [];
    let node = goalIdx;
    const tmp = new THREE.Vector3();
    while (node !== -1 && raw.length < 2000) {
      const ix = node % nx;
      const iz = Math.floor(node / nx);
      raw.push(this.cellToWorld(ix, iz, tmp).clone());
      node = came[node];
    }
    raw.reverse();
    // String pulling smoothing
    const out: THREE.Vector3[] = [];
    let anchor: [number, number] = [sCell[0], sCell[1]];
    const aWorld = new THREE.Vector3();
    this.cellToWorld(anchor[0], anchor[1], aWorld);
    let i = 0;
    while (i < raw.length) {
      let far = i;
      for (let j = raw.length - 1; j >= i; j--) {
        if (this.segmentClear(aWorld.x, aWorld.z, raw[j].x, raw[j].z)) {
          far = j;
          break;
        }
      }
      out.push(raw[far]);
      aWorld.copy(raw[far]);
      i = far + 1;
    }
    // end exactly at requested point if clear
    const last = out[out.length - 1];
    if (!last || this.segmentClear(last.x, last.z, gx, gz)) {
      out.push(new THREE.Vector3(gx, this.floorY, gz));
    }
    void anchor;
    return out;
  }
}

export class NavSystem {
  grids: NavGrid[];
  constructor(colliders: Collider[]) {
    this.grids = [new NavGrid(0, colliders), new NavGrid(5.1, colliders)];
  }

  floorOf(y: number): number {
    return y < 2.55 ? 0 : 1;
  }

  /** Blocks cells under a runtime obstacle on the floor it stands on. */
  blockBox(minX: number, minZ: number, maxX: number, maxZ: number, floorY: number): void {
    for (const g of this.grids) g.blockBox(minX, minZ, maxX, maxZ, floorY);
  }

  /** Recomputes every floor after a runtime obstacle is removed. */
  rebuildGrids(staticColliders: Collider[]): void {
    for (const g of this.grids) g.rebuild(staticColliders);
  }

  pathOn(floorIdx: number, from: THREE.Vector3, to: THREE.Vector3): THREE.Vector3[] {
    const g = this.grids[floorIdx];
    const pts = g.findPath(from.x, from.z, to.x, to.z);
    for (const p of pts) p.y = g.floorY;
    return pts;
  }

  /** Build destination-based route across floors using elevators (lift spots verified outside shafts). */
  planRoute(from: THREE.Vector3, to: THREE.Vector3, preferredLift = 0): RouteLeg[] {
    const fA = this.floorOf(from.y);
    const fB = this.floorOf(to.y);
    if (fA === fB) {
      const pts = this.pathOn(fA, from, to);
      return pts.length ? [{ type: "walk", floorIdx: fA, points: pts }] : [];
    }
    const legs: RouteLeg[] = [];
    const liftId = preferredLift;
    const doorZs = [-3.4, -0.8];
    const dz = doorZs[liftId] ?? -3.4;
    // Hall boarding spots outside the shaft wall (X = -16.0 is open lift lobby floor)
    const boardSpot = new THREE.Vector3(-15.9, fA === 0 ? 0 : 5.1, dz);
    const exitSpot = new THREE.Vector3(-15.9, fB === 0 ? 0 : 5.1, dz);
    const legA = this.pathOn(fA, from, boardSpot);
    legs.push({ type: "walk", floorIdx: fA, points: legA });
    legs.push({ type: "lift", liftId, fromFloor: fA, toFloor: fB });
    const legB = this.pathOn(fB, exitSpot, to);
    legs.push({ type: "walk", floorIdx: fB, points: legB });
    return legs;
  }
}
