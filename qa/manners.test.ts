import * as THREE from "three";
import { buildWorld } from "../src/sbi/world";
import { Guide } from "../src/sbi/guide";
import { AvatarLibrary } from "../src/sbi/avatar";
import { DESK, indoors } from "../src/sbi/manners";

/** Where Eva sits, goes, and where she does not follow. */
const noop = () => {};
let failed = 0;
const ok = (cond: boolean, what: string) => {
  console.log(`${cond ? "ok  " : "FAIL"} ${what}`);
  if (!cond) failed++;
};

export function run() {
  const world = buildWorld({ onHotspot: noop, onDoor: noop, onToken: noop, onServing: noop, onSay: noop, onAccess: noop, onNotice: noop } as never);
  const guide = new Guide(world.root, new AvatarLibrary());
  const lines: string[] = [];
  guide.attach(world, { speak: () => 3 } as never, (m) => lines.push(m));
  world.elevators.riders.push(guide.pos);
  const said: (string | null)[] = [];
  guide.onWait = (why) => said.push(why);
  const me = new THREE.Vector3();
  let t = 0;
  /** The visitor stands at a place for some seconds; reports the furthest she strayed. */
  const stay = (x: number, y: number, z: number, seconds: number, test: (g: THREE.Vector3) => boolean = () => false) => {
    me.set(x, y, z);
    let bad = 0;
    for (let i = 0; i < seconds * 60; i++) {
      t += 1 / 60;
      guide.update(1 / 60, me);
      world.update(1 / 60, t, [me, guide.pos]);
      if (test(guide.pos)) bad++;
    }
    return bad;
  };
  const gap = () => Math.hypot(guide.pos.x - me.x, guide.pos.z - me.z);

  // Until called she sits at her desk and says nothing, wherever the visitor is.
  ok(guide.mode === "desk" && guide.seated && guide.pos.distanceTo(DESK.chair) < 0.01, "she begins seated at her own desk");
  ok(stay(-29, -0.45, 0, 10, (g) => g.distanceTo(DESK.chair) > 0.3) === 0 && lines.length === 0, "uncalled, she stays at her desk and does not greet");
  guide.summon();
  stay(-29, -0.45, 0, 25);
  ok(Math.hypot(guide.pos.x - 1.45, guide.pos.z - 18.1) < 1.5, "called from outside, she comes to the welcome spot beside the ramp");
  stay(0, 0, 8, 12);
  ok(indoors(guide.pos) && gap() < 4.4, `she comes in with the visitor (${gap().toFixed(1)} m away)`);

  for (const [name, x, y, z] of [["men's washroom", -13, 0, -11], ["women's washroom", -9.7, 0, -11], ["accessible washroom", -6.4, 0, -11]] as [string, number, number, number][]) {
    const inside = stay(x, y, z, 25, (g) => g.z < -8.2);
    ok(inside === 0 && gap() < 5.5 && guide.waiting === "washroom", `she waits outside the ${name} (${guide.pos.x.toFixed(1)}, ${guide.pos.z.toFixed(1)})`);
  }
  stay(-4, 0, 1, 15);
  ok(gap() < 4.4 && guide.waiting === null, "and walks along again afterwards");
  ok(stay(7.4, 0, -11, 25, (g) => g.z < -8.2) === 0, "she stays out of the staff cash office");
  stay(6, 0, -5, 8);
  ok(stay(18.6, 0, -4, 25, (g) => g.x > 17.2 && g.z < 2.4) === 0, "and from behind the teller counters");

  stay(0, 0, 9, 15);
  for (const [name, x, z] of [["on the pavement", 0, 24], ["across the road", 5, 42], ["in the car park", -28, 3], ["behind the building", 0, -18]] as [string, number, number][]) {
    const out = stay(x, -0.45, z, 25, (g) => !indoors(g));
    ok(out === 0 && guide.waiting === "outside" && Math.hypot(guide.pos.x - 1.9, guide.pos.z - 8.4) < 1, `she stays at the entrance while the visitor is ${name}`);
  }
  world.update(1 / 60, t, [me, guide.pos]);
  for (let i = 0; i < 200; i++) world.update(1 / 60, (t += 1 / 60), [me, guide.pos]);
  ok(world.doors.find((d) => d.label === "Main Entrance")!.open < 0.1, "her waiting place does not hold the entrance doors open");
  stay(2, 0, 3, 12);
  ok(gap() < 4.4, "and joins them when they return");

  ok(stay(-17, 2.6, -12, 12, (g) => g.x < -14.4 && g.z < -4.5) === 0 && guide.waiting === "stairs", "she does not climb the fire stairs");
  stay(-9, 5.1, -4, 45);
  ok(Math.abs(guide.pos.y - 5.1) < 0.1 && gap() < 4.4 && gap() > 1.6, `she takes the lift and meets them upstairs (${gap().toFixed(1)} m away)`);
  ok(stay(-14.5, 5.1, 9, 25, (g) => g.z > 6.4) === 0 && guide.waiting === "washroom", "first floor: she waits outside the washroom");
  ok(stay(12, 5.1, -11, 30, (g) => g.z < -8.2) === 0 && guide.waiting === "private", "first floor: she waits outside the manager's cabin");

  stay(0, 0, 3, 45);
  guide.setCompany(false);
  stay(-6, 0, 5, 20);
  stay(12, 0, 0, 20);
  ok(guide.mode === "desk" && guide.seated && guide.pos.distanceTo(DESK.chair) < 0.3, "asked to stay behind, she goes back to her desk and sits");
  guide.setCompany(true);
  stay(12, 0, 0, 20);
  ok(gap() < 4.4, "asked to come along, she does");

  const h = world.hotspots.find((x) => x.id === "atm_ext")!;
  guide.escortTo(h.stand, h.look, h.title);
  let far = 0;
  // The visitor comes along, two steps behind.
  me.set(12, 0, 0);
  for (let i = 0; i < 60 * 60 && guide.mode === "escort"; i++) {
    const d = guide.pos.clone().sub(me);
    if (d.length() > 2) me.addScaledVector(d.normalize(), 2.4 / 60);
    me.y = indoors(me) ? 0 : -0.45;
    far = Math.max(far, gap());
    guide.update(1 / 60, me);
    world.update(1 / 60, (t += 1 / 60), [me, guide.pos]);
  }
  ok(!indoors(guide.pos) && Math.hypot(guide.pos.x - h.stand.x, guide.pos.z - h.stand.z) < 0.7, "she leads the way outside when asked to");
  stay(16, -0.45, 16, 10);
  ok(gap() < 5, "and stays while the visitor is there");
  stay(16, -0.45, 16, 60);
  ok(indoors(guide.pos), "then returns to the branch");

  stay(0, 0, 9, 25);
  const yono = world.hotspots.find((x) => x.id === "yono")!;
  guide.escortTo(yono.stand, yono.look, yono.title);
  stay(0, 0, 9, 9);
  ok(gap() < 9.5 && guide.mode === "escort", `showing the way, she waits for a visitor who falls behind (${gap().toFixed(1)} m)`);
  stay(6, 0, -3, 12);
  ok(guide.mode === "follow", "and goes on once they catch up");

  // Nobody waits inside a doorway or a wall
  ok(!said.some((w, i) => i && w === said[i - 1]), `each wait is announced once (${said.length})`);
  if (failed) throw new Error(`${failed} failed`);
}
