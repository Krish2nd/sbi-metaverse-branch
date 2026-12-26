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

/** A planned route plus where its on-road portion begins and ends (arc length). */
export interface PlannedRoad {
  pts: Pt[];
  roadFrom: number;
  roadTo: number;
}

function roadRange(pts: Pt[]): { roadFrom: number; roadTo: number } {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
  const total = cum[cum.length - 1] || 0;
  let from = Infinity, to = -1;
  for (let i = 0; i < pts.length; i++) {
    if (!onRoad(pts[i].x, pts[i].z)) continue;
    if (cum[i] < from) from = cum[i];
    to = cum[i];
  }
  return from === Infinity ? { roadFrom: total + 1, roadTo: -1 } : { roadFrom: from, roadTo: to };
}

/** Round every corner of a polyline with a quadratic arc, so a route turns the way a car turns — inside the junction, never across its inside corner. */
function fillet(way: Pt[]): Pt[] {
  if (way.length < 3) return way.map((q) => ({ ...q }));
  const out: Pt[] = [{ ...way[0] }];
  const dist = (a: Pt, b: Pt): number => Math.hypot(b.x - a.x, b.z - a.z);
  for (let j = 1; j < way.length - 1; j++) {
    const a = way[j - 1], b = way[j], c = way[j + 1];
    const l1 = dist(a, b), l2 = dist(b, c);
    if (l1 < 0.3 || l2 < 0.3) {
      if (dist(out[out.length - 1], b) > 0.1) out.push({ ...b });
      continue;
    }
    const u1 = { x: (b.x - a.x) / l1, z: (b.z - a.z) / l1 };
    const u2 = { x: (c.x - b.x) / l2, z: (c.z - b.z) / l2 };
    const turn = Math.abs(wrap(Math.atan2(u2.x, u2.z) - Math.atan2(u1.x, u1.z)));
    if (turn < 0.12 || turn > 2.4) {
      if (dist(out[out.length - 1], b) > 0.1) out.push({ ...b });
      continue;
    }
    const d = Math.min(4.2 * Math.tan(turn / 2), l1 * 0.45, l2 * 0.45, 7);
    if (d < 0.4) {
      out.push({ ...b });
      continue;
    }
    const t1 = { x: b.x - u1.x * d, z: b.z - u1.z * d };
    const t2 = { x: b.x + u2.x * d, z: b.z + u2.z * d };
    if (dist(out[out.length - 1], t1) > 0.1) out.push(t1);
    for (let k = 1; k < 4; k++) {
      const t = k / 4, mt = 1 - t;
      out.push({ x: mt * mt * t1.x + 2 * mt * t * b.x + t * t * t2.x, z: mt * mt * t1.z + 2 * mt * t * b.z + t * t * t2.z });
    }
    out.push(t2);
  }
  out.push({ ...way[way.length - 1] });
  return out;
}

/**
 * A route along the roads from one point to another. Short hops go straight
 * (across the car park, the plaza); longer ones follow the avenues and the
 * town grid. With `lane` > 0 the road portion is rebuilt as a proper
 * left-hand lane path: each road edge offset to the left lane, joins merged
 * a few metres into the lane, and every turn filleted into an arc inside
 * its junction — a drivable line the car can follow without cutting across
 * corners or leaving the carriageway. `roadFrom`/`roadTo` delimit that
 * on-road portion, so the driver can crawl on the off-road joins and guard
 * the lane between them.
 */
export function planRoadRoute(x0: number, z0: number, x1: number, z1: number, lane = 0): PlannedRoad {
  const goal: Pt = { x: x1, z: z1 };
  stayOnLand(goal, 1.2);
  const start: Pt = { x: x0, z: z0 };
  const dist = Math.hypot(goal.x - x0, goal.z - z0);
  // Very short shuffles (out of a bay, across the lot) stay direct. The old
  // sub-42 m straight-line shortcut is gone for driven routes: it sent the
  // car bee-line across grass and through junctions regardless of roads.
  // The walk on foot (lane 0) keeps its short-hop shortcut.
  if (dist < 15 || (lane === 0 && dist < 42 && !crossesBuilding(x0, z0, goal.x, goal.z))) {
    const pts = [start, goal];
    return { pts, ...roadRange(pts) };
  }
  buildGraph();
  // Candidate crossings, best (shortest joins) first; accept the first pair
  // whose joining legs run over road or open ground and which the graph can
  // connect: the single nearest crossing can sit across a building, and
  // aiming straight at it through the wall is how Autopilot used to end up
  // nose-first in brickwork.
  const candS = nearestNodes(start.x, start.z, 4);
  const candG = nearestNodes(goal.x, goal.z, 4);
  const pairs: { ns: number; ng: number; score: number }[] = [];
  for (const ns of candS) {
    if (!legOk(start.x, start.z, nodes![ns].x, nodes![ns].z)) continue;
    for (const ng of candG) {
      if (!legOk(nodes![ng].x, nodes![ng].z, goal.x, goal.z)) continue;
      pairs.push({
        ns, ng,
        score: Math.hypot(nodes![ns].x - start.x, nodes![ns].z - start.z) + Math.hypot(goal.x - nodes![ng].x, goal.z - nodes![ng].z),
      });
    }
  }
  pairs.sort((a, b) => a.score - b.score);
  let found: number[] | null = null;
  for (const pr of pairs) {
    found = dijkstra(pr.ns, pr.ng);
    if (found) break;
  }
  if (!found && candS.length && candG.length) found = dijkstra(candS[0], candG[0]);
  if (!found) {
    const pts = [start, goal];
    return { pts, ...roadRange(pts) };
  }
  const NP = found.map((i) => ({ ...nodes![i] }));
  const centre: Pt[] = [start];
  for (const q of NP) if (Math.hypot(q.x - centre[centre.length - 1].x, q.z - centre[centre.length - 1].z) > 0.6) centre.push(q);
  if (Math.hypot(goal.x - centre[centre.length - 1].x, goal.z - centre[centre.length - 1].z) > 0.6) centre.push(goal);
  else centre[centre.length - 1] = goal;
  if (lane <= 0 || NP.length < 2) return { pts: centre, ...roadRange(centre) };

  // Left-lane waypoints: entry/exit merged a few metres into the lane (so
  // the car joins gradually, inside the junction), each junction corner at
  // the intersection of the two offset lane lines.
  const dirs: Pt[] = [];
  for (let i = 0; i + 1 < NP.length; i++) {
    const m = Math.hypot(NP[i + 1].x - NP[i].x, NP[i + 1].z - NP[i].z) || 1;
    dirs.push({ x: (NP[i + 1].x - NP[i].x) / m, z: (NP[i + 1].z - NP[i].z) / m });
  }
  const leftOf = (u: Pt): Pt => ({ x: u.z, z: -u.x });
  const n0 = leftOf(dirs[0]);
  const nL = leftOf(dirs[dirs.length - 1]);
  const projOn = (q: Pt, a: Pt, b: Pt): { pt: Pt; t: number } => {
    const dx = b.x - a.x, dz = b.z - a.z, len2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.z - a.z) * dz) / len2));
    return { pt: { x: a.x + dx * t, z: a.z + dz * t }, t };
  };
  const segLenOf = (a: Pt, b: Pt): number => Math.hypot(b.x - a.x, b.z - a.z) || 1;
  const lastN = NP[NP.length - 1];
  const A0: Pt = { x: NP[0].x + n0.x * lane, z: NP[0].z + n0.z * lane };
  const Bk: Pt = { x: lastN.x + nL.x * lane, z: lastN.z + nL.z * lane };
  const laneLine: Pt[] = [A0];
  for (let i = 1; i + 1 < NP.length; i++) {
    const p = NP[i], u1 = dirs[i - 1], u2 = dirs[i], n1 = leftOf(u1), n2 = leftOf(u2);
    const ax = p.x + n1.x * lane, az = p.z + n1.z * lane;
    const bx = p.x + n2.x * lane, bz = p.z + n2.z * lane;
    const det = -u1.x * u2.z + u2.x * u1.z;
    let c: Pt = { x: ax, z: az };
    if (Math.abs(det) > 1e-9) {
      const t = (-(bx - ax) * u2.z + u2.x * (bz - az)) / det;
      c = { x: ax + u1.x * t, z: az + u1.z * t };
    }
    laneLine.push(c);
  }
  laneLine.push(Bk);
  // Join the lane at (a lead past) the point nearest the start, and leave it
  // at (a lead before) the point nearest the goal. Projecting — instead of
  // fixing the join at the junction node — is what stops the route from
  // overshooting the goal past the last node and U-turning back, or from
  // doubling back when the start has already rolled past the node.
  const segInA = laneLine[0], segInB = laneLine[1];
  const pIn = projOn(start, segInA, segInB);
  const leadIn = clamp(Math.hypot(start.x - pIn.pt.x, start.z - pIn.pt.z) * 0.9, 2, 8);
  const tE = Math.min(1, pIn.t + leadIn / segLenOf(segInA, segInB));
  const E: Pt = { x: segInA.x + (segInB.x - segInA.x) * tE, z: segInA.z + (segInB.z - segInA.z) * tE };
  const segOutA = laneLine[laneLine.length - 2], segOutB = laneLine[laneLine.length - 1];
  const pOut = projOn(goal, segOutA, segOutB);
  const leadOut = clamp(Math.hypot(goal.x - pOut.pt.x, goal.z - pOut.pt.z) * 0.6, 1.5, 6);
  const tX = Math.max(0, pOut.t - leadOut / segLenOf(segOutA, segOutB));
  const X: Pt = { x: segOutA.x + (segOutB.x - segOutA.x) * tX, z: segOutA.z + (segOutB.z - segOutA.z) * tX };
  const way: Pt[] = [start];
  const pushWay = (q: Pt): void => {
    if (Math.hypot(q.x - way[way.length - 1].x, q.z - way[way.length - 1].z) > 0.3) way.push(q);
  };
  pushWay(E);
  if (laneLine.length === 2) {
    // One road edge only: if the join and exit leads cross, meet/lleave at
    // the midpoint between the two projections instead of backtracking.
    if (tE > tX) {
      const tm = (pIn.t + pOut.t) / 2;
      way[1] = { x: segInA.x + (segInB.x - segInA.x) * tm, z: segInA.z + (segInB.z - segInA.z) * tm };
    } else pushWay(X);
  } else {
    for (let i = 1; i < laneLine.length - 1; i++) pushWay(laneLine[i]);
    pushWay(X);
  }
  way.push(goal);
  const fil = fillet(way);
  const pts: Pt[] = [];
  for (const q of fil) if (!pts.length || Math.hypot(q.x - pts[pts.length - 1].x, q.z - pts[pts.length - 1].z) > 0.25) pts.push(q);
  return { pts, ...roadRange(pts) };
}

/** A route along the roads from one point to another (points only; see planRoadRoute). */
export function planRoute(x0: number, z0: number, x1: number, z1: number, lane = 0): Pt[] {
  return planRoadRoute(x0, z0, x1, z1, lane).pts;
}

/* ---------------- Autopilot ---------------- */

export type AutoStatus = "driving" | "arrived" | "blocked" | null;

/** Left-lane offset from the road centreline — the lane the traffic keeps. */
const LANE_OFF = 2.1;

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
  /** Arc-length range of the route's on-road (lane) portion. */
  private roadFrom = Infinity;
  private roadTo = -1;
  /** Speed the next bend allows at each route point (from its curvature). */
  private vAllow: number[] = [];
  /** Seconds spent off the carriageway while on the road portion. */
  private offRoadT = 0;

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
    let rp: PlannedRoad;
    let offset = 0;
    if (far && behind) {
      const rx = sx - Math.sin(yaw) * 5.5, rz = sz - Math.cos(yaw) * 5.5;
      rp = planRoadRoute(rx, rz, gx, gz, LANE_OFF);
      this.pts = [{ x: sx, z: sz }, ...rp.pts];
      offset = Math.hypot(rp.pts[0].x - sx, rp.pts[0].z - sz);
      this.mode = "rev";
      this.revTarget = { x: rx, z: rz };
      this.revYaw0 = yaw;
      this.revT = 0;
      // Heading to be facing once the reverse-out arc is done: the way the
      // road runs from the point we backed out to.
      const nxt = this.pts.find((q, i) => i > 1 && Math.hypot(q.x - rx, q.z - rz) > 1) ?? this.pts[this.pts.length - 1];
      this.arcYaw = Math.atan2(nxt.x - rx, nxt.z - rz);
    } else if (far) {
      // Roll nose-first out of the bay only when the join onto the road
      // really lies ahead: rolling forward when the entry is behind made
      // the route double back on itself and lose the car at the kink.
      const rp0 = planRoadRoute(sx, sz, gx, gz, LANE_OFF);
      const joinYaw = Math.atan2(rp0.pts[1].x - sx, rp0.pts[1].z - sz);
      if (Math.abs(wrap(joinYaw - yaw)) < 1.2 && rp0.pts.length > 2) {
        const ex = sx + Math.sin(yaw) * 6, ez = sz + Math.cos(yaw) * 6;
        rp = planRoadRoute(ex, ez, gx, gz, LANE_OFF);
        this.pts = [{ x: sx, z: sz }, { x: ex, z: ez }, ...rp.pts.slice(1)];
        offset = Math.hypot(ex - sx, ez - sz);
      } else {
        rp = rp0;
        this.pts = rp.pts;
        offset = 0;
      }
    } else {
      rp = planRoadRoute(sx, sz, gx, gz, LANE_OFF);
      this.pts = rp.pts;
      offset = 0;
    }
    this.roadFrom = rp.roadFrom + offset;
    this.roadTo = rp.roadTo + offset;
    this.vehWaitT = 0;
    this.offRoadT = 0;
    this.cum = [0];
    for (let i = 1; i < this.pts.length; i++)
      this.cum.push(this.cum[i - 1] + Math.hypot(this.pts[i].x - this.pts[i - 1].x, this.pts[i].z - this.pts[i - 1].z));
    this.total = this.cum[this.cum.length - 1] ?? 0;
    // The speed each point's bend allows, from the curvature there: a
    // filleted junction corner is a gentle arc of a known radius, so this
    // is smooth and early — no more late, full-lock swings at speed.
    this.vAllow = this.pts.map((_, i) => {
      const sd = this.cum[i];
      const s0 = Math.max(0, sd - 2.5), s1 = Math.min(this.total, sd + 2.5);
      const span = s1 - s0;
      if (span < 0.5) return Infinity;
      const pa = this.at(s0), pc = this.at(sd), pb = this.at(s1);
      const kap = Math.abs(wrap(Math.atan2(pb.x - pc.x, pb.z - pc.z) - Math.atan2(pc.x - pa.x, pc.z - pa.z))) / span;
      return kap < 1e-4 ? Infinity : clamp(Math.sqrt(4.2 / kap), 3.8, 60);
    });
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
    // Where along the route are we? Search from just behind the last fix to
    // well ahead of it; if the car has somehow been thrown far off the line,
    // search the whole route and re-acquire there instead of steering
    // blindly at a carrot it can no longer sensibly reach.
    let bestD = Infinity, bestProg = this.prog, bestSeg = this.seg;
    let bestPx = s.x, bestPz = s.z, bestDx = 0, bestDz = 1;
    const scan = (fromSeg: number, toSeg: number): void => {
      for (let i = fromSeg; i <= toSeg && i < this.pts.length - 1; i++) {
        const a = this.pts[i], b = this.pts[i + 1];
        const dx = b.x - a.x, dz = b.z - a.z, len2 = dx * dx + dz * dz || 1;
        const t = Math.max(0, Math.min(1, ((s.x - a.x) * dx + (s.z - a.z) * dz) / len2));
        const px = a.x + dx * t, pz = a.z + dz * t;
        const d = (s.x - px) ** 2 + (s.z - pz) ** 2;
        if (d < bestD) {
          bestD = d;
          bestProg = this.cum[i] + t * Math.sqrt(len2);
          bestSeg = i;
          bestPx = px; bestPz = pz; bestDx = dx; bestDz = dz;
        }
      }
    };
    while (this.seg > 0 && this.cum[this.seg] > this.prog - 8) this.seg--;
    while (this.seg < this.pts.length - 2 && this.cum[this.seg + 1] < this.prog - 8) this.seg++;
    {
      let last = this.seg;
      while (last < this.pts.length - 2 && this.cum[last] <= this.prog + 30) last++;
      scan(this.seg, last);
    }
    if (bestD > 100) {
      // Lost sight of the line: widen the search a little around the last
      // fix — but never across the whole route, which would teleport the
      // progress to a later segment and skip the drive in between.
      let a = this.seg;
      while (a > 0 && this.cum[a] > this.prog - 15) a--;
      let b = this.seg;
      while (b < this.pts.length - 2 && this.cum[b] < this.prog + 50) b++;
      scan(a, b);
    }
    this.prog = bestProg;
    this.seg = bestSeg;
    const offPath = Math.sqrt(bestD);
    const remaining = this.total - this.prog;
    if (remaining < 3) {
      this.active = false;
      return { push: 0, steer: 0, stop: true, status: "arrived" };
    }
    // Stanley steering on the lane line: head along the line's own direction,
    // corrected by the cross-track error. It follows the filleted lane path
    // itself — corners included — instead of aiming at a lookahead point
    // beyond the bend and cutting across the inside of the turn.
    const segLen = Math.hypot(bestDx, bestDz) || 1;
    const tx = bestDx / segLen, tz = bestDz / segLen;
    const cte = (s.x - bestPx) * tz - (s.z - bestPz) * tx; // >0: left of the line
    const pathYaw = Math.atan2(tx, tz);
    const desired = pathYaw - Math.atan2(2.2 * cte, 3 + Math.abs(s.speed));
    const diff = wrap(desired - s.yaw);
    const steer = clamp(-diff * 1.7, -1, 1);
    const headErr = Math.abs(wrap(pathYaw - s.yaw));
    // Speed: this model's own pace, braked early for the curvature ahead
    // (each bend's allowed speed, reached with a firm comfortable profile)
    // and for the finish. Joins and exits off the carriageway are crawled,
    // as is any moment spent off the road or facing backwards — the car
    // recovers onto the line slowly instead of swinging out berserk.
    let vDes = Math.max(8, top * 0.85);
    const brake = 4.5; // m/s², a firm but comfortable stop
    const horizon = Math.max(35, (s.speed * s.speed) / (2 * brake) + 30);
    for (let i = Math.max(0, bestSeg); i < this.pts.length; i++) {
      const d = this.cum[i] - this.prog;
      if (d > horizon) break;
      const va = this.vAllow[i] ?? Infinity;
      if (va < 55) vDes = Math.min(vDes, Math.sqrt(va * va + 2 * brake * Math.max(0, d - 1.5)));
    }
    vDes = Math.min(vDes, Math.sqrt(2.2 * 2.2 + 2 * brake * Math.max(0, remaining - 2)));
    if (this.prog < this.roadFrom) vDes = Math.min(vDes, 6.5);
    if (this.prog > this.roadTo) vDes = Math.min(vDes, 5.5);
    if (headErr > 2.2) vDes = Math.min(vDes, 3);
    if (offPath > 9) vDes = Math.min(vDes, 3.2);
    const inRoadLeg = this.prog >= this.roadFrom - 2 && this.prog <= this.roadTo + 2;
    if (inRoadLeg && !onRoad(s.x, s.z) && remaining > 8) {
      vDes = Math.min(vDes, 3.2);
      this.offRoadT += dt;
    } else this.offRoadT = Math.max(0, this.offRoadT - dt * 0.7);
    // Follow the vehicle ahead at a gap — and yield to crossing traffic —
    // easing to a stop behind it instead of driving in and shoving. The
    // profile assumes the firm braking the pedals actually give (see the
    // stop flag below), so the car is truly slow before the gap runs out.
    if (clearAhead < 2.2) vDes = 0;
    else if (clearAhead < 30) vDes = Math.min(vDes, Math.sqrt(2 * 5.5 * Math.max(0, clearAhead - 1.2)));
    let push = Math.max(-1, Math.min(1, (vDes - s.speed) * 0.5));
    const stop = s.speed > vDes + 2 || (clearAhead < 10 && s.speed > vDes + 0.5);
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
    if (this.progT > 14 || this.vehWaitT > 25 || (this.stuckT > 8 && (this.recoveries >= 3 || trapped)) || (this.offRoadT > 5 && offPath > 6)) {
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
