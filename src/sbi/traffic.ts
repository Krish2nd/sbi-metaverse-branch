import * as THREE from "three";
import type { Collider } from "./types";
import { GRID, groundAt, inTown, onStreet, NORTH, SIDE, SOUTH } from "./roads";

/** Half the length and half the width of a car. */
export const CAR_HALF = 2.35;
export const CAR_SIDE = 0.94;
/** Through traffic joins and leaves the road this far from the visitor, where it is too small to notice. */
const LOOP = 380;
const TURN_SPEED = 4.6;
const BRAKE = 3.2;

/** A line to drive along: straight pieces with round corners. */
export class Route {
  readonly x: number[] = [];
  readonly z: number[] = [];
  readonly at: number[] = [];
  /** Highest speed at each point. */
  readonly top: number[] = [];
  readonly length: number;
  /** Places to stop at, unless `go` says otherwise. The number is where the front of the car halts. */
  readonly stops: { s: number; go: (car: TrafficCar) => boolean }[] = [];

  constructor(points: { x: number; z: number; top?: number }[], readonly closed = false) {
    let s = 0;
    points.forEach((p, i) => {
      if (i) s += Math.hypot(p.x - points[i - 1].x, p.z - points[i - 1].z);
      this.x.push(p.x);
      this.z.push(p.z);
      this.at.push(s);
      this.top.push(p.top ?? Infinity);
    });
    this.length = s;
  }

  /** Corners given as points with a radius become arcs. */
  static loop(corners: { x: number; z: number; r: number }[]): Route {
    const out: { x: number; z: number; top?: number }[] = [];
    corners.forEach((c, i) => {
      const a = corners[(i + corners.length - 1) % corners.length], b = corners[(i + 1) % corners.length];
      const la = Math.hypot(a.x - c.x, a.z - c.z), lb = Math.hypot(b.x - c.x, b.z - c.z);
      const p = { x: c.x + ((a.x - c.x) / la) * c.r, z: c.z + ((a.z - c.z) / la) * c.r };
      const q = { x: c.x + ((b.x - c.x) / lb) * c.r, z: c.z + ((b.z - c.z) / lb) * c.r };
      out.push(...bend(p, c, q));
    });
    out.push({ ...out[0] });
    return new Route(out, true);
  }

  private find(s: number): number {
    let lo = 0, hi = this.at.length - 2;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.at[mid] <= s) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  }

  wrap(s: number): number {
    return this.closed ? ((s % this.length) + this.length) % this.length : s;
  }

  /** Position and heading. Before the start and after the end the line simply goes on. */
  pose(s: number, out: { x: number; z: number; yaw: number }): void {
    s = this.wrap(s);
    const i = this.find(s);
    const dx = this.x[i + 1] - this.x[i], dz = this.z[i + 1] - this.z[i];
    const k = (s - this.at[i]) / (this.at[i + 1] - this.at[i] || 1);
    out.x = this.x[i] + dx * k;
    out.z = this.z[i] + dz * k;
    out.yaw = Math.atan2(dx, dz);
  }

  /** The speed allowed at `s`, so that the car is slow enough when a corner comes. */
  allowed(s: number, ahead: number): number {
    let v = Infinity;
    s = this.wrap(s);
    let i = this.find(s);
    if (this.top[i] < v) v = this.top[i];
    for (let n = 0, base = 0; n < 60; n++) {
      if (++i >= this.at.length - 1) {
        if (!this.closed) break;
        i = 0;
        base = this.length;
      }
      const d = this.at[i] + base - s;
      if (d > ahead) break;
      if (this.top[i] < Infinity) v = Math.min(v, Math.sqrt(this.top[i] ** 2 + 2 * BRAKE * Math.max(0, d - 1)));
    }
    return v;
  }
}

/** A round corner from p to q around c. */
function bend(p: { x: number; z: number }, c: { x: number; z: number }, q: { x: number; z: number }): { x: number; z: number; top: number }[] {
  const out = [];
  for (let k = 0; k <= 10; k++) {
    const t = k / 10, u = 1 - t;
    out.push({ x: u * u * p.x + 2 * u * t * c.x + t * t * q.x, z: u * u * p.z + 2 * u * t * c.z + t * t * q.z, top: TURN_SPEED });
  }
  return out;
}

export interface TrafficCar {
  group: THREE.Group;
  route: Route;
  /** Where the middle of the car is on its route. */
  s: number;
  speed: number;
  x: number;
  z: number;
  yaw: number;
  body: Collider;
  /** How long the visitor has been in the way. */
  held: number;
  /** How long it has stood still without a red light. */
  stuck: number;
  pace: number;
  /** Runs straight past the branch, and joins again behind the visitor. */
  through?: 1 | -1;
  town?: { i: number; j: number; dx: number; dz: number; lock: string | null };
  red: boolean;
  /** Where the car was put at first, so "start over" can send it home. */
  homeS?: number;
  homeThrough?: number;
}

/** Something round that drivers stop for. */
export interface Obstacle {
  x: number;
  y: number;
  z: number;
  r: number;
}

const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]] as const;

/** Whether a town street joins two neighbouring crossings, without crossing one of the avenues. */
function street(i: number, j: number, dx: number, dz: number): boolean {
  for (let k = 0; k <= 4; k++) {
    const x = (i + (dx * k) / 4) * GRID, z = (j + (dz * k) / 4) * GRID;
    if (!onStreet(x, z)) return false;
  }
  const z0 = Math.min(j, j + dz) * GRID, z1 = Math.max(j, j + dz) * GRID;
  return !(z0 < SOUTH && z1 > SOUTH) && !(z0 < NORTH && z1 > NORTH);
}

/**
 * The cars that other people drive. They keep left, stop at red lights and at the crossing,
 * slow down for corners, keep a distance, and let anyone on a crossing of the town pass first.
 */
export class Traffic {
  readonly cars: TrafficCar[] = [];
  private clock = 5;
  private readonly locks = new Map<string, TrafficCar>();
  private readonly spots: Obstacle[] = [];
  private readonly tmp = { x: 0, z: 0, yaw: 0 };
  private readonly inner: Route;
  private readonly outer: Route;
  private readonly east: Route;
  private readonly west: Route;
  private rnd: () => number;
  hooks: { horn?: () => void } = {};

  constructor(private readonly crossing: () => boolean, seed = 9) {
    this.rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    const E = SOUTH - 3.5, W = SOUTH + 3.5, L = 2000;
    this.east = new Route([{ x: -L, z: E }, { x: L, z: E }]);
    this.west = new Route([{ x: L, z: W }, { x: -L, z: W }]);
    this.inner = Route.loop([
      { x: SIDE - 3, z: E, r: 7 }, { x: SIDE - 3, z: NORTH + 3, r: 7 }, { x: -SIDE + 3, z: NORTH + 3, r: 7 }, { x: -SIDE + 3, z: E, r: 7 },
    ]);
    this.outer = Route.loop([
      { x: -SIDE - 3, z: W, r: 10 }, { x: -SIDE - 3, z: NORTH - 3, r: 8 }, { x: SIDE + 3, z: NORTH - 3, r: 8 }, { x: SIDE + 3, z: W, r: 10 },
    ]);
    const main = (): boolean => this.phase === "main";
    const side = (): boolean => this.phase === "side";
    const stop = (r: Route, x: number, z: number, go: (c: TrafficCar) => boolean): void => {
      // The nearest place on the route
      let best = 0, far = Infinity;
      for (let s = 0; s < r.length; s += 0.25) {
        r.pose(s, this.tmp);
        const d = Math.hypot(this.tmp.x - x, this.tmp.z - z);
        if (d < far) [far, best] = [d, s];
      }
      r.stops.push({ s: best, go });
    };
    for (const r of [this.east, this.inner]) {
      stop(r, -4.9, E, this.crossing);
      stop(r, SIDE - 8.5, E, main);
    }
    stop(this.east, -SIDE - 8.5, E, main);
    stop(this.inner, -SIDE + 3, SOUTH - 9, side);
    for (const r of [this.west, this.outer]) {
      stop(r, 4.9, W, this.crossing);
      stop(r, -SIDE + 8.5, W, main);
    }
    stop(this.west, SIDE + 8.5, W, main);
    stop(this.outer, SIDE + 3, SOUTH - 9, side);
    // Turning right across the oncoming lane: only when nobody comes.
    stop(this.outer, -SIDE + 2, W, () => !this.cars.some((c) => c.route !== this.outer && Math.abs(c.z - E) < 1.5 && c.x > -SIDE - 34 && c.x < -SIDE + 6 && (c.speed > 0.6 || c.x > -SIDE - 11)));
  }

  /** The lights at the two corners of the main road. */
  phase: "main" | "amber" | "clear" | "side" | "amber2" | "clear2" = "main";

  add(group: THREE.Group, where: "east" | "west" | "inner" | "outer" | "town", at: number, pace: number): TrafficCar {
    const route = where === "town" ? this.east : this[where];
    const car: TrafficCar = {
      group, route, s: 0, speed: 0, x: 0, z: 0, yaw: 0, held: 0, stuck: 0, pace, red: false,
      body: { min: new THREE.Vector3(), max: new THREE.Vector3(), enabled: true, label: "moving car" },
    };
    if (where === "east") [car.through, car.s] = [1, at + 2000];
    else if (where === "west") [car.through, car.s] = [-1, 2000 - at];
    else if (where === "town") {
      car.town = { i: 0, j: 0, dx: 1, dz: 0, lock: null };
      group.visible = false;
      car.body.enabled = false;
    } else car.s = at * route.length;
    group.userData.moving = true;
    car.homeS = car.s;
    car.homeThrough = car.through ?? 0;
    this.cars.push(car);
    if (!car.town) this.place(car);
    return car;
  }

  /** Every car back where it was first put, lights back to the start of the cycle. */
  reset(): void {
    this.locks.clear();
    this.clock = 5;
    this.phase = "main";
    for (const c of this.cars) {
      c.speed = 0;
      c.held = 0;
      c.stuck = 0;
      c.red = false;
      if (c.town) {
        c.town = { i: 0, j: 0, dx: 1, dz: 0, lock: null };
        c.group.visible = false;
        c.body.enabled = false;
        continue;
      }
      c.s = c.homeS ?? c.s;
      if (c.homeThrough) c.through = c.homeThrough as 1 | -1;
      c.route.pose(c.s, this.tmp);
      c.yaw = this.tmp.yaw;
      this.place(c);
    }
  }

  private place(c: TrafficCar): void {
    c.route.pose(c.s, this.tmp);
    c.x = this.tmp.x;
    c.z = this.tmp.z;
    // The nose follows the bend, not the corners of the line.
    const turn = Math.atan2(Math.sin(this.tmp.yaw - c.yaw), Math.cos(this.tmp.yaw - c.yaw));
    c.yaw += Math.abs(turn) > 1 ? turn : turn * 0.25;
    const y = groundAt(c.x, c.z);
    c.group.position.set(c.x, y, c.z);
    c.group.rotation.y = c.yaw;
    const sn = Math.abs(Math.sin(c.yaw)), cs = Math.abs(Math.cos(c.yaw));
    const hx = sn * CAR_HALF + cs * CAR_SIDE, hz = cs * CAR_HALF + sn * CAR_SIDE;
    c.body.min.set(c.x - hx, y - 0.2, c.z - hz);
    c.body.max.set(c.x + hx, y + 1.45, c.z + hz);
  }

  /** `eye` is the visitor; `others` are cars that nobody here drives. */
  update(dt: number, people: THREE.Vector3[], others: Obstacle[], roll: (car: THREE.Group, metres: number, steer?: number) => void): void {
    this.clock = (this.clock + dt) % 36;
    const k = this.clock;
    this.phase = k < 15 ? "main" : k < 18 ? "amber" : k < 20 ? "clear" : k < 31 ? "side" : k < 34 ? "amber2" : "clear2";
    const eye = people[0];
    const near = this.spots;
    near.length = 0;
    for (const p of people) near.push({ x: p.x, y: p.y, z: p.z, r: 0.36 });
    const bodies = people.length;
    near.push(...others);
    for (const c of this.cars) {
      if (!c.group.visible) continue;
      const sx = Math.sin(c.yaw), cz = Math.cos(c.yaw);
      for (const o of [-1.45, 0, 1.45]) near.push({ x: c.x + sx * o, y: 0, z: c.z + cz * o, r: 0.9 });
    }
    const firstCar = bodies + others.length;

    let index = -1;
    for (const c of this.cars) {
      if (c.town && !this.keepInTown(c, eye)) continue;
      index++;
      const own = firstCar + index * 3;
      const open = Math.max(Math.abs(c.x), Math.abs(c.z)) > 90 && !c.town;
      let target = Math.min((open ? 15 : c.town ? 9 : 8.5) + c.pace, c.route.allowed(c.s, 24));
      c.red = false;
      for (const st of c.route.stops) {
        let d = st.s - (c.s + CAR_HALF);
        if (c.route.closed && d < -c.route.length / 2) d += c.route.length;
        if (d < -0.4 || d > 30 || st.go(c)) continue;
        // Too close to stop in comfort when the light changes: drive on.
        if (d < (c.speed * c.speed) / (2 * 5.5) - 0.5) continue;
        c.red = true;
        target = Math.min(target, d < 0.25 ? 0 : Math.sqrt(2 * 2.4 * d) * 0.9);
      }
      if (c.town) target = Math.min(target, this.crossTown(c, eye));

      // Whoever and whatever is on the line ahead
      const look = 4 + (c.speed * c.speed) / 5;
      let clear = Infinity;
      let byVisitor = false;
      const patient = c.stuck > 12;
      for (let o = 0; o < near.length; o++) {
        if (o >= own && o < own + 3) continue;
        const b = near[o];
        const carLike = o >= firstCar;
        // Cars ahead are always respected, however long we have waited: the
        // old "patient" escape ignored them and drove straight through,
        // shoving whatever was in the way. Queueing behind is correct.
        if (o < bodies && b.y > groundAt(c.x, c.z) + 1.2) continue;
        if (Math.abs(b.x - c.x) > look + 5 || Math.abs(b.z - c.z) > look + 5) continue;
        const wide = CAR_SIDE + b.r + (carLike ? 0.1 : 0);
        for (let d = CAR_HALF - 0.4; d < CAR_HALF + look; d += 0.7) {
          c.route.pose(c.s + d, this.tmp);
          const sx = Math.sin(this.tmp.yaw), cz = Math.cos(this.tmp.yaw);
          const rx = b.x - this.tmp.x, rz = b.z - this.tmp.z;
          const along = rx * sx + rz * cz, off = Math.abs(rx * cz - rz * sx);
          if (off > wide || along < -0.35 || along > 0.75) continue;
          const gap = Math.max(0, d + along - CAR_HALF - b.r);
          if (gap < clear) {
            clear = gap;
            byVisitor = o === 0 || (o >= bodies && o < firstCar);
          }
          break;
        }
      }
      if (byVisitor && clear < 3.4 && (c.held += dt) > 1.4) {
        c.held = -6;
        this.hooks.horn?.();
      }
      if (clear < 14) target = Math.min(target, clear < 1 ? 0 : (clear - 0.8) * 1.1);
      // Long held behind someone: creep gently up to a bumper gap instead of
      // sitting far back forever — and never closer (see the clamp below).
      if (patient && !c.red && clear > 1 && clear < 14) target = Math.min(Math.max(target, Math.min(1, (clear - 0.9) * 0.8)), (clear - 0.8) * 1.1);
      if (!byVisitor) c.held = Math.min(0, c.held);
      c.speed += (target - c.speed) * Math.min(1, dt * (target < c.speed ? 6 : 1.6));
      if (c.speed * dt > clear - 0.1) c.speed = 0;
      if (c.speed < 0.02) c.speed = 0;
      c.stuck = c.speed < 0.1 && !c.red && !byVisitor ? c.stuck + dt : patient && c.stuck < 16 ? c.stuck + dt : 0;
      const before = c.yaw;
      c.s += c.speed * dt;
      if (c.route.closed) c.s = c.route.wrap(c.s);
      else if (c.through && eye) {
        // Past the end of what the visitor can see: join again on the other side.
        const from = (c.x - eye.x) * c.through;
        if (from > LOOP) c.s -= 2 * LOOP;
        else if (from < -LOOP - 20) c.s += 2 * LOOP;
      } else if (c.town && c.s >= c.route.length) this.nextStreet(c);
      this.place(c);
      const turned = Math.atan2(Math.sin(c.yaw - before), Math.cos(c.yaw - before));
      roll(c.group, c.speed * dt, c.speed > 0.3 && dt > 0 ? THREE.MathUtils.clamp(Math.atan((turned / (c.speed * dt)) * 2.6), -0.6, 0.6) : undefined);
    }
  }

  // ---------------- The town ----------------
  /** Town cars live around the visitor, and rest while the visitor is at the branch. */
  private keepInTown(c: TrafficCar, eye: THREE.Vector3 | undefined): boolean {
    const show = !!eye && (Math.abs(eye.x) > 70 || Math.abs(eye.z) > 70) && eye.y < 3;
    if (show && c.group.visible && Math.hypot(c.x - eye.x, c.z - eye.z) < 300) return true;
    if (c.town!.lock) this.locks.delete(c.town!.lock);
    c.town!.lock = null;
    c.group.visible = c.body.enabled = false;
    if (!show) return false;
    for (let n = 0; n < 12; n++) {
      const a = this.rnd() * Math.PI * 2, r = 130 + this.rnd() * 110;
      const i = Math.round((eye.x + Math.cos(a) * r) / GRID), j = Math.round((eye.z + Math.sin(a) * r) / GRID);
      const [dx, dz] = DIRS[Math.floor(this.rnd() * 4)];
      if (!street(i, j, dx, dz) || Math.hypot(i * GRID - eye.x, j * GRID - eye.z) < 90) continue;
      Object.assign(c.town!, { i, j, dx, dz });
      const from = { x: i * GRID + dz * 2.1 + dx * 9, z: j * GRID - dx * 2.1 + dz * 9 };
      if (this.cars.some((o) => o !== c && o.group.visible && Math.hypot(o.x - from.x, o.z - from.z) < 12)) continue;
      c.route = this.leg(c, from);
      c.s = 0;
      c.speed = 6;
      c.stuck = 0;
      c.group.visible = c.body.enabled = true;
      this.place(c);
      return true;
    }
    return false;
  }

  /** From here to the next crossing and round its corner. */
  private leg(c: TrafficCar, from: { x: number; z: number }): Route {
    const t = c.town!;
    const i = t.i + t.dx, j = t.j + t.dz;
    const ways = DIRS.filter(([x, z]) => !(x === -t.dx && z === -t.dz) && street(i, j, x, z));
    const straight = ways.find(([x, z]) => x === t.dx && z === t.dz);
    const [nx, nz] = straight && this.rnd() < 0.5 ? straight : ways[Math.floor(this.rnd() * ways.length)] ?? [-t.dx, -t.dz];
    const at = (dx: number, dz: number, along: number) => ({ x: i * GRID + dz * 2.1 + dx * along, z: j * GRID - dx * 2.1 + dz * along });
    const a = at(t.dx, t.dz, -7), b = at(nx, nz, 7);
    const pts: { x: number; z: number; top?: number }[] = [from, a];
    if (nx === t.dx && nz === t.dz) pts.push(b);
    else if (nx === -t.dx && nz === -t.dz) pts.push(...bend(a, { x: i * GRID, z: j * GRID }, b)); // the end of the road: turn round
    else pts.push(...bend(a, { x: i * GRID + t.dz * 2.1 + nz * 2.1, z: j * GRID - t.dx * 2.1 - nx * 2.1 }, b).slice(1));
    Object.assign(t, { i, j, dx: nx, dz: nz });
    return new Route(pts);
  }

  private nextStreet(c: TrafficCar): void {
    const over = c.s - c.route.length;
    const last = c.route.x.length - 1;
    if (c.town!.lock) this.locks.delete(c.town!.lock);
    c.town!.lock = null;
    c.route = this.leg(c, { x: c.route.x[last], z: c.route.z[last] });
    c.s = over;
  }

  /** One car at a time on a crossing. Whoever came first goes first, and the visitor's car counts too. */
  private crossTown(c: TrafficCar, eye: THREE.Vector3): number {
    const t = c.town!;
    const node = c.route.at[1];
    const d = node - (c.s + CAR_HALF);
    if (d > 16 || t.lock) return Infinity;
    const key = `${t.i},${t.j}`;
    const x = t.i * GRID, z = t.j * GRID;
    const taken = this.locks.has(key) || (eye.y < 3 && Math.hypot(eye.x - x, eye.z - z) < 8);
    if (!taken && d < 11) {
      this.locks.set(key, c);
      t.lock = key;
      return Infinity;
    }
    return d < 0.5 ? 0 : Math.sqrt(2 * 2.2 * d);
  }
}

export { inTown };
