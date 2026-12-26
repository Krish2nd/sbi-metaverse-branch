import { GRID, LIMIT, NORTH, SIDE, SOUTH, onRoad, stayOnLand } from "./roads";
import type { InputState, Player } from "./player";

/**
 * Road routes for the visitor: a small graph over the town grid and the avenues
 * around the branch, a pure-pursuit Autopilot that steers a driven car along it,
 * and a GPS walk that steers the visitor on foot. Autopilot presses the same
 * pedals a person would, so lights, people and bumps still apply; touching any
 * driving control hands the wheel straight back.
 */

export interface Pt {
  x: number;
  z: number;
}

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

/* ---------------- The road graph ---------------- */

const VLINES: number[] = [];
const HLINES: number[] = [];
for (let k = -24; k <= 24; k++) {
  VLINES.push(k * GRID);
  HLINES.push(k * GRID);
}
VLINES.push(-SIDE, SIDE);
HLINES.push(NORTH, SOUTH);

interface RNode {
  x: number;
  z: number;
}
let nodes: RNode[] | null = null;
let adj: number[][] | null = null;

function segRoad(x0: number, z0: number, x1: number, z1: number): boolean {
  const steps = Math.max(2, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 3));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    if (!onRoad(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t)) return false;
  }
  return true;
}

/** A leg the car can actually drive: over a road, or a short hop across open
 *  ground (car park, plaza) that does not cross the branch building. */
function legOk(x0: number, z0: number, x1: number, z1: number): boolean {
  if (segRoad(x0, z0, x1, z1)) return true;
  return Math.hypot(x1 - x0, z1 - z0) < 26 && !crossesBuilding(x0, z0, x1, z1);
}

function buildGraph(): void {
  if (nodes) return;
  const idx = new Map<string, number>();
  const list: RNode[] = [];
  for (const x of VLINES)
    for (const z of HLINES) {
      if (Math.abs(x) > LIMIT || Math.abs(z) > LIMIT || !onRoad(x, z)) continue;
      // A crossing needs road running away in at least two directions.
      const arms = [onRoad(x + 6, z), onRoad(x - 6, z), onRoad(x, z + 6), onRoad(x, z - 6)].filter(Boolean).length;
      if (arms < 2) continue;
      idx.set(`${x},${z}`, list.length);
      list.push({ x, z });
    }
  const links: number[][] = list.map(() => []);
  const connect = (ax: number, az: number, bx: number, bz: number): void => {
    const ia = idx.get(`${ax},${az}`), ib = idx.get(`${bx},${bz}`);
    if (ia === undefined || ib === undefined || !segRoad(ax, az, bx, bz)) return;
    links[ia].push(ib);
    links[ib].push(ia);
  };
  const xs = [...VLINES].sort((a, b) => a - b), zs = [...HLINES].sort((a, b) => a - b);
  for (const z of HLINES) for (let i = 0; i + 1 < xs.length; i++) connect(xs[i], z, xs[i + 1], z);
  for (const x of VLINES) for (let i = 0; i + 1 < zs.length; i++) connect(x, zs[i], x, zs[i + 1]);
  nodes = list;
  adj = links;
}

function nearestNodes(x: number, z: number, k: number): number[] {
  buildGraph();
  return nodes!
    .map((n, i) => ({ i, d: (n.x - x) ** 2 + (n.z - z) ** 2 }))
    .sort((a, b) => a.d - b.d)
    .slice(0, k)
    .map((s) => s.i);
}

function dijkstra(s: number, g: number): number[] | null {
  const N = nodes!.length;
  const dist = new Float64Array(N).fill(Infinity);
  const prev = new Int32Array(N).fill(-1);
  const done = new Uint8Array(N);
  dist[s] = 0;
  for (;;) {
    let u = -1, bd = Infinity;
    for (let i = 0; i < N; i++) if (!done[i] && dist[i] < bd) { bd = dist[i]; u = i; }
    if (u < 0) return null;
    if (u === g) break;
    done[u] = 1;
    for (const v of adj![u]) {
      const w = Math.hypot(nodes![v].x - nodes![u].x, nodes![v].z - nodes![u].z);
      if (dist[u] + w < dist[v]) { dist[v] = dist[u] + w; prev[v] = u; }
    }
  }
  const path: number[] = [];
  for (let u = g; u >= 0; u = prev[u]) {
    path.push(u);
    if (u === s) break;
  }
  return path.reverse();
}

/** Does the straight line cross the branch building itself? */
function crossesBuilding(x0: number, z0: number, x1: number, z1: number): boolean {
  let t0 = 0, t1 = 1;
  const slab = (p: number, d: number, lo: number, hi: number): boolean => {
    if (Math.abs(d) < 1e-9) return p >= lo && p <= hi;
    let ta = (lo - p) / d, tb = (hi - p) / d;
    if (ta > tb) [ta, tb] = [tb, ta];
    t0 = Math.max(t0, ta);
    t1 = Math.min(t1, tb);
    return t0 <= t1;
  };
  return slab(x0, x1 - x0, -21.5, 21.5) && slab(z0, z1 - z0, -15.5, 13.5);
}

/**
 * A route along the roads from one point to another. Short hops go straight
 * (across the car park, the plaza), longer ones follow the avenues and the town
 * grid. With `lane` > 0 the middle points shift to the left-hand lane.
 */
export function planRoute(x0: number, z0: number, x1: number, z1: number, lane = 0): Pt[] {
  const goal: Pt = { x: x1, z: z1 };
  stayOnLand(goal, 1.2);
  const start: Pt = { x: x0, z: z0 };
  const dist = Math.hypot(goal.x - x0, goal.z - z0);
  if (dist < 42 && !crossesBuilding(x0, z0, goal.x, goal.z)) return [start, goal];
  buildGraph();
  // Try the nearest crossings first, accepting only a pair whose joining legs
  // (car -> crossing and crossing -> goal) run over road or open ground: the
  // single nearest crossing can sit across a building, and aiming straight
  // at it through the wall is how Autopilot used to end up nose-first in
  // brickwork, "confused which way to choose" at every junction.
  const candS = nearestNodes(start.x, start.z, 4);
  const candG = nearestNodes(goal.x, goal.z, 4);
  let found: number[] | null = null;
  outer: for (const ns of candS) {
    if (!legOk(start.x, start.z, nodes![ns].x, nodes![ns].z)) continue;
    for (const ng of candG) {
      if (!legOk(nodes![ng].x, nodes![ng].z, goal.x, goal.z)) continue;
      found = dijkstra(ns, ng);
      if (found) break outer;
    }
  }
  if (!found && candS.length && candG.length) found = dijkstra(candS[0], candG[0]);
  if (!found) return [start, goal];
  const pts: Pt[] = [start];
  for (const i of found) pts.push({ ...nodes![i] });
  pts.push(goal);
  const out: Pt[] = [];
  for (const p of pts)
    if (!out.length || Math.hypot(p.x - out[out.length - 1].x, p.z - out[out.length - 1].z) > 0.6) out.push(p);
  if (lane > 0) {
    // Left of the direction of travel: the side the traffic keeps. Tapered
    // off over the first/last metres so the car joins and leaves the lane
    // smoothly instead of aiming at a shifted point beside the buildings.
    const cumL = [0];
    for (let i = 1; i < out.length; i++) cumL.push(cumL[i - 1] + Math.hypot(out[i].x - out[i - 1].x, out[i].z - out[i - 1].z));
    const totalL = cumL[cumL.length - 1] || 1;
    for (let i = 1; i + 1 < out.length; i++) {
      const f = clamp(Math.min(cumL[i], totalL - cumL[i]) / 9, 0, 1);
      if (!f) continue;
      const a = out[i - 1], b = out[i], c = out[i + 1];
      let dx = c.x - a.x, dz = c.z - a.z;
      const m = Math.hypot(dx, dz) || 1;
      dx /= m; dz /= m;
      out[i] = { x: b.x + dz * lane * f, z: b.z - dx * lane * f };
    }
  }
  return out;
}

/* ---------------- Autopilot ---------------- */

export type AutoStatus = "driving" | "arrived" | "blocked" | null;

/** Steers and pedals a driven car along a planned route, Tesla-style. */
export class Autopilot {
  active = false;
  label = "";
  private pts: Pt[] = [];
  private cum: number[] = [];
  private total = 0;
  private seg = 0;
  private prog = 0;
  private stuckT = 0;
  private bestRemain = Infinity;
  private progT = 0;
  private mode: "fwd" | "rev" | "arc" | "back" = "fwd";
  private goal = { x: 0, z: 0 };
  /** Reverse-out recoveries already used on this drive. */
  private recoveries = 0;
  private backT = 0;
  private backFrom = { x: 0, z: 0 };
  /** Seconds spent stopped behind a vehicle. */
  private vehWaitT = 0;
  private revTarget = { x: 0, z: 0 };
  private revYaw0 = 0;
  private revT = 0;
  private arcYaw = 0;
  private arcT = 0;
  private arcStuck = 0;

  plan(sx: number, sz: number, yaw: number, gx: number, gz: number, label: string): void {
    this.goal = { x: gx, z: gz };
    this.label = label;
    this.recoveries = 0;
    this.vehWaitT = 0;
    this.plot(sx, sz, yaw);
  }

  /** (Re-)plot the route from a pose to the goal. Used at the start and again
   *  after backing out of a scrape, so the new plan fits where the car is. */
  private plot(sx: number, sz: number, yaw: number): void {
    const gx = this.goal.x, gz = this.goal.z;
    // Leave the bay the way a person would: roll nose-first out when the road is
    // ahead, reverse out when the destination lies behind — a U-turn from a
    // standstill between parked cars just bumps the neighbours.
    const far = Math.hypot(gx - sx, gz - sz) > 18;
    const behind = Math.abs(wrap(Math.atan2(gx - sx, gz - sz) - yaw)) > 1.75;
    this.mode = "fwd";
    if (far && behind) {
      const rx = sx - Math.sin(yaw) * 5.5, rz = sz - Math.cos(yaw) * 5.5;
      this.pts = [{ x: sx, z: sz }, ...planRoute(rx, rz, gx, gz, 2.6)];
      this.mode = "rev";
      this.revTarget = { x: rx, z: rz };
      this.revYaw0 = yaw;
      this.revT = 0;
      // Heading to be facing once the reverse-out arc is done: the way the
      // road runs from the point we backed out to.
      const nxt = this.pts.find((q, i) => i > 1 && Math.hypot(q.x - rx, q.z - rz) > 1) ?? this.pts[this.pts.length - 1];
      this.arcYaw = Math.atan2(nxt.x - rx, nxt.z - rz);
    } else if (far) {
      const ex = sx + Math.sin(yaw) * 6, ez = sz + Math.cos(yaw) * 6;
      this.pts = [{ x: sx, z: sz }, { x: ex, z: ez }, ...planRoute(ex, ez, gx, gz, 2.6).slice(1)];
    } else {
      this.pts = planRoute(sx, sz, gx, gz, 2.6);
    }
    this.vehWaitT = 0;
    this.cum = [0];
    for (let i = 1; i < this.pts.length; i++)
      this.cum.push(this.cum[i - 1] + Math.hypot(this.pts[i].x - this.pts[i - 1].x, this.pts[i].z - this.pts[i - 1].z));
    this.total = this.cum[this.cum.length - 1] ?? 0;
    this.seg = 0;
    this.prog = 0;
    this.stuckT = 0;
    this.bestRemain = Infinity;
    this.progT = 0;
    this.active = true;
  }

  cancel(): void {
    this.active = false;
  }

  get remaining(): number {
    return Math.max(0, this.total - this.prog);
  }

  private at(d: number): Pt {
    const pts = this.pts, cum = this.cum;
    if (!pts.length) return { x: 0, z: 0 };
    const dd = Math.max(0, Math.min(this.total, d));
    let i = 1;
    while (i < cum.length - 1 && cum[i] < dd) i++;
    const span = cum[i] - cum[i - 1] || 1;
    const t = (dd - cum[i - 1]) / span;
    return { x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * t, z: pts[i - 1].z + (pts[i].z - pts[i - 1].z) * t };
  }

  /** One frame of pedals and steering for Drive.update. */
  update(
    dt: number,
    s: { x: number; z: number; yaw: number; speed: number; waits?: boolean; half?: number; vehicles?: readonly Pt[] },
    top: number
  ): { push: number; steer: number; stop: boolean; status: AutoStatus } {
    const idle = { push: 0, steer: 0, stop: false, status: null as AutoStatus };
    if (!this.active || this.pts.length < 2) return idle;
    if (this.mode === "rev") {
      this.revT += dt;
      const d = Math.hypot(this.revTarget.x - s.x, this.revTarget.z - s.z);
      if (d < 1) {
        // Out of the bay — but still facing into it. Keep backing in a wide arc
        // until the nose points along the road, or a forward U-turn is needed.
        this.mode = "arc";
        this.arcT = 0;
        this.arcStuck = 0;
      } else if (this.revT > 7) this.mode = "fwd";
      else {
        // Backing out of the bay: steering works the other way round in reverse.
        const diff = wrap(this.revYaw0 - s.yaw);
        return { push: d < 2 ? -0.3 : -0.55, steer: clamp(diff * 1.5, -1, 1), stop: false, status: "driving" };
      }
    }
    if (this.mode === "arc") {
      this.arcT += dt;
      const diff = wrap(this.arcYaw - s.yaw);
      if (Math.abs(s.speed) < 0.3 && this.arcT > 2) this.arcStuck += dt;
      if (Math.abs(diff) < 0.3 || this.arcT > 14 || this.arcStuck > 2.5) this.mode = "fwd";
      else return { push: -0.45, steer: clamp(diff * 0.9, -0.7, 0.7), stop: false, status: "driving" };
    }
    // Who is around the car? A vehicle ahead is followed at a gap; one tight
    // behind means reversing out would hit it, so then the car holds instead
    // of being shoved from behind into whatever is in front.
    const halfLen = s.half ?? 2.35;
    let clearAhead = Infinity, clearBehind = Infinity;
    if (s.vehicles) {
      const sy = Math.sin(s.yaw), cy = Math.cos(s.yaw);
      const lookV = 16 + (s.speed * s.speed) / 4;
      for (const v of s.vehicles) {
        const rx = v.x - s.x, rz = v.z - s.z;
        const along = rx * sy + rz * cy;
        if (Math.abs(along) > lookV || Math.abs(rx * cy - rz * sy) > 2.6) continue;
        const gap = Math.abs(along) - halfLen - 2.6;
        if (along > 0) clearAhead = Math.min(clearAhead, gap);
        else clearBehind = Math.min(clearBehind, gap);
      }
    }
    if (this.mode === "back") {
      this.backT += dt;
      const backed = Math.hypot(s.x - this.backFrom.x, s.z - this.backFrom.z);
      const cantReverse = Math.abs(s.speed) < 0.15 && this.backT > 1.2;
      if (backed > 2.6 || this.backT > 4 || cantReverse) {
        // Clear of the scrape (or unable to reverse further): plot afresh
        // from here and drive on. The recovery count stops this looping.
        this.mode = "fwd";
        this.plot(s.x, s.z, s.yaw);
      } else {
        // Back along the route line the way we came; steering flips in reverse.
        const bp = this.at(Math.max(0, this.prog - 2));
        const diff = wrap(Math.atan2(bp.x - s.x, bp.z - s.z) + Math.PI - s.yaw);
        return { push: -0.35, steer: clamp(diff * 1.2, -1, 1), stop: false, status: "driving" };
      }
    }
    // Where along the route are we? Search a little way ahead of the last fix.
    let bestD = Infinity, bestProg = this.prog;
    for (let i = this.seg; i < Math.min(this.seg + 3, this.pts.length - 1); i++) {
      const a = this.pts[i], b = this.pts[i + 1];
      const dx = b.x - a.x, dz = b.z - a.z, len2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((s.x - a.x) * dx + (s.z - a.z) * dz) / len2));
      const px = a.x + dx * t, pz = a.z + dz * t;
      const d = (s.x - px) ** 2 + (s.z - pz) ** 2;
      if (d < bestD) {
        bestD = d;
        bestProg = this.cum[i] + t * Math.sqrt(len2);
        this.seg = i;
      }
    }
    this.prog = Math.max(this.prog, bestProg);
    const remaining = this.total - this.prog;
    if (remaining < 3) {
      this.active = false;
      return { push: 0, steer: 0, stop: true, status: "arrived" };
    }
    // Look further ahead the faster this car goes — but not far past a sharp
    // bend: aiming beyond it cuts the corner across the inside of the turn,
    // into walls and building corners. End the lookahead just past the bend.
    let la = Math.max(3, Math.min(Math.max(11, top * 0.35), 2.5 + Math.abs(s.speed) * 0.55));
    for (let i = Math.max(1, this.seg); i < this.pts.length - 1; i++) {
      const d = this.cum[i] - this.prog;
      if (d > la + 6) break;
      if (d < 0) continue;
      const a = this.pts[i - 1], b = this.pts[i], c = this.pts[i + 1];
      if (Math.hypot(b.x - a.x, b.z - a.z) < 1 || Math.hypot(c.x - b.x, c.z - b.z) < 1) continue;
      const turn = Math.abs(wrap(Math.atan2(c.x - b.x, c.z - b.z) - Math.atan2(b.x - a.x, b.z - a.z)));
      if (turn > 0.4) {
        la = Math.min(la, Math.max(3, d + 2.5));
        break;
      }
    }
    const tgt = this.at(this.prog + la);
    // No universal cap: the cruising speed follows this model's own top speed
    // (a supercar far outruns the family cars), eased only by braking distance
    // for the next bend and for the finish — the pedals brake harder than the
    // gentle profile asks, so the car is down to corner speed in time.
    let vDes = Math.max(8, top * 0.85);
    const brake = 4.5; // m/s², a firm but comfortable stop
    const sharp = clamp(top * 0.2, 5, 14); // a right-angle corner, for this car
    const gentle = clamp(top * 0.34, 7, 22);
    const horizon = Math.max(30, (s.speed * s.speed) / (2 * brake) + 25);
    for (let i = Math.max(1, this.seg); i < this.pts.length - 1; i++) {
      const d = this.cum[i] - this.prog;
      if (d > horizon) break;
      if (d < -1) continue;
      const a = this.pts[i - 1], b = this.pts[i], c = this.pts[i + 1];
      const d1x = b.x - a.x, d1z = b.z - a.z, d2x = c.x - b.x, d2z = c.z - b.z;
      if (Math.hypot(d1x, d1z) < 1 || Math.hypot(d2x, d2z) < 1) continue;
      const turn = Math.abs(wrap(Math.atan2(d2x, d2z) - Math.atan2(d1x, d1z)));
      if (turn < 0.4) continue;
      const vc = turn > 0.85 ? sharp : gentle;
      vDes = Math.min(vDes, Math.sqrt(vc * vc + 2 * brake * Math.max(0, d - 1.5)));
    }
    // Brake for the finish on the same profile, so a fast car slows over a
    // long stretch instead of arriving at speed and stamping on the brake.
    vDes = Math.min(vDes, Math.sqrt(2.2 * 2.2 + 2 * brake * Math.max(0, remaining - 2)));
    // Follow the vehicle ahead at a gap — and yield to crossing traffic —
    // easing to a stop behind it instead of driving in and shoving. The
    // profile assumes the firm braking the pedals actually give (see the
    // stop flag below), so the car is truly slow before the gap runs out.
    if (clearAhead < 2.2) vDes = 0;
    else if (clearAhead < 30) vDes = Math.min(vDes, Math.sqrt(2 * 5.5 * Math.max(0, clearAhead - 1.2)));
    const diff = wrap(Math.atan2(tgt.x - s.x, tgt.z - s.z) - s.yaw);
    const steer = Math.max(-1, Math.min(1, -diff * 1.7));
    let push = Math.max(-1, Math.min(1, (vDes - s.speed) * 0.5));
    const stop = s.speed > vDes + 3 || (clearAhead < 10 && s.speed > vDes + 0.5);
    if (stop) push = 0;
    // Stopped for someone on foot (Drive says so): that is waiting, not being
    // stuck — give people time to cross instead of handing the wheel back.
    const waiting = !!s.waits;
    // Stopped behind a vehicle is waiting too: it usually moves on (a light
    // changes, a gap opens), so patience there is not stuckness.
    const waitingVeh = clearAhead < 7 && Math.abs(s.speed) < 0.8;
    if (waitingVeh) this.vehWaitT += dt;
    else this.vehWaitT = Math.max(0, this.vehWaitT - dt * 0.5);
    // Pedalling but going nowhere for a while: something is in the way.
    if (!waiting && !waitingVeh && push > 0.3 && Math.abs(s.speed) < 0.4) this.stuckT += dt;
    else this.stuckT = Math.max(0, this.stuckT - dt * 0.6);
    // Bumping and sliding along parked cars can keep the speed up while the route
    // never gets shorter: that counts as stuck too.
    if (remaining < this.bestRemain - 1.5) {
      this.bestRemain = remaining;
      this.progT = 0;
    } else if (!waiting && !waitingVeh) this.progT += dt;
    // Something is in the way — a wall scrape, a car wedged on the line:
    // back out a couple of metres and plot afresh, a few times, before
    // giving up. Never reverse into a vehicle tight behind: then holding
    // still is the intelligent move, and the hand-back waits for patience.
    const trapped = clearBehind < 1.6;
    const tryBack = (): boolean => {
      if (this.recoveries >= 3 || trapped || clearBehind < 2.2) return false;
      this.recoveries++;
      this.mode = "back";
      this.backT = 0;
      this.backFrom = { x: s.x, z: s.z };
      this.stuckT = 0;
      this.progT = 0;
      this.vehWaitT = 0;
      return true;
    };
    if ((this.stuckT > 2.2 || this.progT > 7 || this.vehWaitT > 10) && tryBack()) {
      return { push: 0, steer: 0, stop: true, status: "driving" };
    }
    if (this.progT > 14 || this.vehWaitT > 25 || (this.stuckT > 8 && (this.recoveries >= 3 || trapped))) {
      this.active = false;
      return { push: 0, steer: 0, stop: true, status: "blocked" };
    }
    return { push, steer, stop, status: "driving" };
  }
}

/* ---------------- GPS walk ---------------- */

/**
 * Walks the visitor to a point on the (city) map by pressing the same keys a
 * person would, following the road route and stepping aside when stuck — the
 * outdoor cousin of AutoWalk, whose nav grid only covers the branch.
 */
export class GpsWalk {
  active = false;
  label = "";
  private pts: Pt[] = [];
  private seg = 0;
  private stuck = 0;
  private tries = 0;
  private aside = 0;
  private side = 1;
  private last = { x: 0, z: 0 };

  plan(sx: number, sz: number, gx: number, gz: number, label: string, indoors: boolean): void {
    this.pts = planRoute(sx, sz, gx, gz);
    // From inside the branch, leave by the front door first.
    if (indoors && this.pts.length > 1) this.pts = [{ x: sx, z: sz }, { x: 0, z: 17.5 }, { x: 0, z: 24 }, ...this.pts.slice(1)];
    this.label = label;
    this.seg = 0;
    this.stuck = this.tries = this.aside = 0;
    this.side = 1;
    this.last = { x: sx, z: sz };
    this.active = true;
  }

  cancel(): void {
    this.active = false;
  }

  /** Fills the input the way AutoWalk does: face the target, then lean into it. */
  update(dt: number, player: Player, input: InputState): "walking" | "arrived" | "blocked" | null {
    if (!this.active || !dt) return null;
    const pos = player.pos;
    while (this.seg < this.pts.length - 1 && Math.hypot(this.pts[this.seg + 1].x - pos.x, this.pts[this.seg + 1].z - pos.z) < 1.1) this.seg++;
    const end = this.pts[this.pts.length - 1];
    if (!end) {
      this.active = false;
      return "blocked";
    }
    if (this.seg >= this.pts.length - 1 && Math.hypot(end.x - pos.x, end.z - pos.z) < 1.2) {
      this.active = false;
      return "arrived";
    }
    const tgt = this.pts[Math.min(this.seg + 1, this.pts.length - 1)];
    let tx = tgt.x, tz = tgt.z;
    if (this.aside > 0) {
      this.aside -= dt;
      const dx0 = tx - pos.x, dz0 = tz - pos.z;
      tx = pos.x - dz0 * this.side + dx0 * 0.3;
      tz = pos.z + dx0 * this.side + dz0 * 0.3;
    } else {
      const moved = Math.hypot(pos.x - this.last.x, pos.z - this.last.z);
      this.stuck = moved < dt * 0.5 ? this.stuck + dt : Math.max(0, this.stuck - dt * 0.5);
      if (this.stuck > 0.9) {
        this.stuck = 0;
        if (++this.tries > 6) {
          this.active = false;
          return "blocked";
        }
        this.aside = 0.55;
        this.side = -this.side;
      }
    }
    const dx = tx - pos.x, dz = tz - pos.z, d = Math.hypot(dx, dz) || 1;
    player.yaw += wrap(Math.atan2(-dx, -dz) - player.yaw) * (1 - Math.exp(-dt * 3.2));
    const sin = Math.sin(player.yaw), cos = Math.cos(player.yaw);
    const slow = Math.min(1, 0.35 + d);
    const f = ((-sin * dx - cos * dz) / d) * slow;
    const r = ((cos * dx - sin * dz) / d) * slow;
    input.f = Math.max(0, f);
    input.b = Math.max(0, -f);
    input.r = Math.max(0, r);
    input.l = Math.max(0, -r);
    input.brisk = true;
    this.last = { x: pos.x, z: pos.z };
    return "walking";
  }
}
