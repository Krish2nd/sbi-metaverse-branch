import * as THREE from "three";
import { buildWorld } from "../src/sbi/world";
import { NPCManager } from "../src/sbi/npcs";
import { AvatarLibrary } from "../src/sbi/avatar";

/** Ten minutes of people walking about: nobody may get stuck, tremble on the spot or lean on someone. */
const noop = () => {};
/** The same "chance" in every run, so that a failure can be looked at again. */
const chance = (a: number) => () => {
  a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
export function run() {
  // In these runs two customers once met in a narrow gap and stood there for minutes.
  for (const seed of [1, 6, 10, 15, 48, 54]) {
    Math.random = chance(seed * 1013);
    tenMinutes();
  }
}
function tenMinutes() {
  const world = buildWorld({ onHotspot: noop, onDoor: noop, onToken: noop, onServing: noop, onSay: noop, onAccess: noop, onNotice: noop } as never);
  const npcs = new NPCManager(world, new AvatarLibrary());
  let failed = 0;
  const ok = (c: boolean, t: string) => { console.log(`${c ? "ok  " : "FAIL"} ${t}`); if (!c) failed++; };
  const walkers = npcs.npcs.filter((n) => n.role !== "staff" && n.role !== "sitter");
  const name = (n: (typeof walkers)[number]) => `${n.role}${npcs.npcs.indexOf(n)}`;
  // The visitor stands in the branch for a while, then where people wait to cross the road.
  const me = new THREE.Vector3();
  const dt = 1 / 60;
  const W = 120; // frames in a window
  const from = walkers.map((n) => n.pos.clone());
  const last = walkers.map((n) => n.pos.clone());
  const path = walkers.map(() => 0);
  const turned = walkers.map(() => 0);
  const yaw = walkers.map((n) => n.yaw);
  const tremble = new Map<string, number>();
  const close = new Map<string, number>();
  const worst = new Map<string, number>();
  const legs = walkers.map((n) => n.lineIdx);
  const row = walkers.map(() => 0);
  const been = walkers.map(() => ({ lo: Infinity, hi: -Infinity }));
  for (let f = 0; f < 600 * 60; f++) {
    const t = f * dt;
    if (t < 300) me.set(1, 0, 2);
    else me.set(-1.2, -0.45, 25.2);
    npcs.setObstacles([me]);
    world.update(dt, t, [me, ...npcs.triggers]);
    npcs.update(dt, t, me, world, world.city);
    walkers.forEach((n, i) => {
      path[i] += Math.hypot(n.pos.x - last[i].x, n.pos.z - last[i].z);
      const turn = Math.abs(Math.atan2(Math.sin(n.yaw - yaw[i]), Math.cos(n.yaw - yaw[i])));
      turned[i] += turn;
      yaw[i] = n.yaw;
      last[i].copy(n.pos);
      been[i].lo = Math.min(been[i].lo, n.pos.z);
      been[i].hi = Math.max(been[i].hi, n.pos.z);
      for (let j = i + 1; j < walkers.length; j++) {
        const o = walkers[j];
        const key = `${name(n)}+${name(o)}`;
        const near = Math.abs(n.pos.y - o.pos.y) < 1 && Math.hypot(n.pos.x - o.pos.x, n.pos.z - o.pos.z) < 0.78;
        const s = near ? (close.get(key) ?? 0) + dt : 0;
        close.set(key, s);
        if (s > (worst.get(key) ?? 0)) worst.set(key, s);
      }
    });
    if (f % W === W - 1)
      walkers.forEach((n, i) => {
        const net = Math.hypot(n.pos.x - from[i].x, n.pos.z - from[i].z);
        row[i] = ((path[i] > 0.1 && net < path[i] * 0.3) || turned[i] > 7) && n.lineIdx === legs[i] ? row[i] + 2 : 0;
        if (row[i] > (tremble.get(name(n)) ?? 2)) tremble.set(name(n), row[i]);
        from[i].copy(n.pos);
        legs[i] = n.lineIdx;
        path[i] = turned[i] = 0;
      });
  }
  const shaky = [...tremble].filter(([, s]) => s > 8);
  const stuck = [...worst].filter(([, s]) => s > 12);
  ok(!shaky.length, `nobody trembles on the spot ${JSON.stringify([...tremble])}`);
  ok(!stuck.length, `nobody stays pressed against someone else ${JSON.stringify(stuck.map(([k, s]) => [k, Math.round(s)]))}`);
  const cross = walkers.map((n, i) => [n, been[i]] as const).filter(([n]) => n.role === "pedestrian" && !n.line);
  ok(cross.every(([, b]) => b.lo < 26 && b.hi > 40), "everyone who waits at the zebra crossing gets across, both ways");
  if (failed) throw new Error(`${failed} failed`);
}
