import * as THREE from "three";
import { buildWorld } from "../src/sbi/world";
import { Player, type InputState } from "../src/sbi/player";
import { AvatarLibrary } from "../src/sbi/avatar";
import { floorPlans, PLACES } from "../src/sbi/places";
import { jobAt, STAFF, type Job } from "../src/bank/staff";
import { AutoWalk } from "../src/sbi/autowalk";

/** Walks from place to place with the real movement code, and checks that every place is reached. */
export function run(): void {
  const noop = () => {};
  const world = buildWorld({ onHotspot: noop, onDoor: noop, onToken: noop, onServing: noop, onSay: noop, onAccess: noop, onNotice: noop } as never);
  const player = new Player(world.root, new AvatarLibrary());
  const walk = new AutoWalk(world);
  world.elevators.riders.length = 0;
  world.elevators.riders.push(player.pos);
  let failed = 0;
  let time = 0;
  const go = (from: THREE.Vector3, id: string): void => {
    const h = world.hotspots.find((x) => x.id === id)!;
    player.teleport(from.x, from.y, from.z, 0);
    let done: boolean | null = null;
    walk.onEnd = (_, ok) => (done = ok);
    const no = walk.start(player, { label: id, id, goal: h.stand, look: h.look });
    let s = 0;
    while (!no && done === null && s < 120) {
      const input: InputState = { f: 0, b: 0, l: 0, r: 0, run: false, jump: false };
      walk.update(1 / 30, player, input);
      world.update(1 / 30, time, [player.pos]);
      player.update(1 / 30, world.spatial, input, world.baseGround);
      time += 1 / 30;
      s += 1 / 30;
    }
    const gap = Math.hypot(player.pos.x - h.stand.x, player.pos.z - h.stand.z);
    const ok = done === true && gap < 0.4 && Math.abs(player.pos.y - h.floorY) < 0.35;
    if (!ok) failed++;
    if (!ok || process.env.ALL) console.log(ok ? "ok  " : "FAIL", id, "from", from.toArray().map((n) => n.toFixed(1)).join(), no ?? "", `${s.toFixed(0)} s, at ${player.pos.toArray().map((n) => n.toFixed(1)).join()}, gap ${gap.toFixed(2)}`);
    walk.stop();
  };
  const outside = new THREE.Vector3(0, world.baseGround, 20.8);
  const hall = new THREE.Vector3(0, 0, 9.6);
  const upstairs = new THREE.Vector3(8, 5.1, 6);
  for (const h of world.hotspots) for (const from of [outside, hall, upstairs]) go(from, h.id);
  // Into a cabin, and never through a locked door
  const inVault = walk.start(player, { label: "vault", goal: new THREE.Vector3(0, 0, -11) });
  if (!inVault || inVault === "blocked" || inVault.requiredAccess !== "vault") failed++, console.log("FAIL the vault can be reached:", inVault);
  for (const [x, y, z, can] of [[0, 5.1, 4, false], [-18.7, 0, -13, false], [0, 0, 4, true], [8, 5.1, 0, true], [0, 0, 22, true], [35, 0, 0, false]] as const)
    if (walk.standable(new THREE.Vector3(x, y, z)) !== can) failed++, console.log("FAIL standable", x, y, z);
  if (PLACES.some((p) => !world.hotspots.some((h) => h.id === p.id))) failed++, console.log("FAIL a place on the map does not exist");
  for (const p of floorPlans(world)) if (p.walls.length < 500 || p.things.length < 500) failed++, console.log("FAIL plan");
  for (const job of Object.keys(STAFF) as Job[]) if (!world.staffPosts.some((s) => s.job === job) || !world.hotspots.some((h) => jobAt(h.id) === job)) failed++, console.log("FAIL nobody works as", job);
  if (walk.standable(new THREE.Vector3(-8.5, 0, -12.9)) === false) failed++, console.log("FAIL washroom floor");
  console.log(failed ? `${failed} FAILED` : `ALL PASSED: ${world.hotspots.length * 3} walks`);
  if (failed) throw new Error("walks failed");
}
