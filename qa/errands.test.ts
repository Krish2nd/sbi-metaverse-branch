import * as THREE from "three";
import { buildWorld } from "../src/sbi/world";
import { NPCManager } from "../src/sbi/npcs";
import { AvatarLibrary } from "../src/sbi/avatar";

/** Customers take a token, sit down, are served at a counter and leave, over and over. */
export function run(): void {
  const noop = () => {};
  const world = buildWorld({ onHotspot: noop, onDoor: noop, onToken: noop, onServing: noop, onSay: noop, onAccess: noop, onNotice: noop } as never);
  if (process.env.MAP) {
    const g = world.nav.grids[1];
    for (let z = -1; z < 7; z += 0.25) console.log(z.toFixed(2).padStart(6), Array.from({ length: 46 }, (_, i) => (g.nearWalkable(-20 + i * 0.25, z, 0.13) ? "." : "#")).join(""));
  }
  const npcs = new NPCManager(world, new AvatarLibrary());
  let welcomes = 0;
  npcs.onWelcome = () => welcomes++;
  let failed = 0;
  const ok = (c: boolean, t: string) => { console.log(`${c ? "ok  " : "FAIL"} ${t}`); if (!c) failed++; };
  const who = npcs.npcs.filter((n) => n.errand);
  const me = new THREE.Vector3(0, world.baseGround, 21);
  const served = who.map(() => 0), last = who.map((n) => n.errand!.step), since = who.map(() => 0), longest = new Map<string, number>();
  let twice = 0, sat = 0, atWork = { stamp: 0, count: 0 }, float = 0;
  for (let f = 0; f < 15 * 60 * 30; f++) {
    const t = f / 30;
    if (t > 60) me.set(1, 0, 13.6 - Math.min(6, (t - 60) * 1.2));
    if (t > 300) me.set(15.2, 0, -5.1);
    npcs.setObstacles([me]);
    world.update(1 / 30, t, [me, ...npcs.triggers]);
    npcs.update(1 / 30, t, me, world, world.city);
    who.forEach((n, i) => {
      const s = n.errand!.step;
      if (s !== last[i]) {
        longest.set(last[i], Math.max(longest.get(last[i]) ?? 0, t - since[i]));
        if (last[i] === "served") served[i]++;
        last[i] = s;
        since[i] = t;
      }
      if (n.seated) sat++;
      if (n.pos.y < -0.5 || n.pos.y > 0.4) float++;
    });
    if (process.env.LOG && f % 600 === 0) console.log(t, who.map((n) => `${n.errand!.step} ${n.pos.x.toFixed(1)},${n.pos.z.toFixed(1)} r${n.route.length}${n.route[0] ? ">" + n.route[0].x.toFixed(1) + "," + n.route[0].z.toFixed(1) : ""}`).join(" / "));
    const at = who.filter((n) => n.errand!.step === "served").map((n) => n.errand!.bay);
    if (new Set(at).size < at.length) twice++;
    for (const n of npcs.npcs) if (n.avatar.arms === "stamp" || n.avatar.arms === "count") atWork[n.avatar.arms]++;
  }
  ok(served.every((n) => n >= 2), `every customer is served again and again (${served}); longest: ${[...longest].map(([k, s]) => `${k} ${s.toFixed(0)}`).join(", ")}`);
  ok(!twice, "never two people at one counter");
  ok(sat > 0 && atWork.stamp > 0 && atWork.count > 0, `they sit while they wait, and staff stamp and count`);
  ok(!float, "nobody floats or sinks");
  ok(welcomes === 1, `the guard at the door welcomes the visitor once (${welcomes})`);
  if (failed) throw new Error(`${failed} failed`);
}
