import * as THREE from "three";
import { buildWorld } from "../src/sbi/world";
import { AvatarLibrary } from "../src/sbi/avatar";
import { Player } from "../src/sbi/player";
import { BOAT_SPECS, Sail } from "../src/sbi/boats";
import { shoreX } from "../src/sbi/horizon";

const noop = () => {};
let failed = 0;
const ok = (cond: boolean, what: string) => {
  console.log(`${cond ? "ok  " : "FAIL"} ${what}`);
  if (!cond) failed++;
};

export async function run(): Promise<void> {
  const world = buildWorld({ onHotspot: noop, onDoor: noop, onToken: noop, onServing: noop, onSay: noop, onAccess: noop, onNotice: noop } as never);

  // ---- People sequencing: lead first, crowd afterwards ----
  // (No network here: every model fails to fetch, so "missing" counts who was attempted.)
  const lib = new AvatarLibrary();
  lib.create({ role: "guide", female: true }, 1);
  lib.create({ role: "player", female: false }, 2);
  lib.create({ role: "customer", female: true }, 3);
  lib.create({ role: "customer", female: false }, 4);
  const leadMissing = await lib.loadLead();
  ok(leadMissing === 2, `lead load attempts only guide+player (${leadMissing} missing)`);
  const allMissing = await lib.load();
  ok(allMissing === 4, `full load then covers the crowd too (${allMissing} missing)`);
  lib.dispose();

  // ---- Boat steering: right stick turns the bow screen-right ----
  const boat = world.city.boats[0];
  boat.x = shoreX(0) - 120;
  boat.z = 0;
  boat.yaw = 0; // bow along +z; screen-right is then -x
  const sail = new Sail();
  sail.enter(boat);
  for (let i = 0; i < 90; i++) sail.update(1 / 30, 1, 1, i / 30); // ahead, stick right
  ok(sail.yaw < -0.05, `right stick swings the bow right (yaw ${sail.yaw.toFixed(2)})`);
  ok(boat.x < shoreX(0) - 120, `boat travels towards screen-right (${boat.x.toFixed(1)})`);
  ok(BOAT_SPECS.every((s) => (s.seatDrop ?? 0) > 0), "every boat defines a helm seat drop");

  // ---- Supercar seat drops: heads stay under low roofs ----
  const byName = (n: string) => world.city.parked.find((v) => v.name === n);
  ok((byName("Ferrari F40")?.seatDrop ?? 0) > 0.1, `F40 driver sinks (${byName("Ferrari F40")?.seatDrop?.toFixed(2)})`);
  ok((byName("Ferrari SF90 XX")?.seatDrop ?? 0) > 0.1, `SF90 driver sinks (${byName("Ferrari SF90 XX")?.seatDrop?.toFixed(2)})`);
  ok((byName("Lamborghini Urus")?.seatDrop ?? -1) === 0, "Urus driver stays (tall roof)");
  ok((byName("McLaren Elva")?.seatDrop ?? -1) === 0, "Elva driver stays (open roadster)");

  // ---- ride() applies the drop to the seated avatar ----
  const player = new Player(world.root, new AvatarLibrary());
  player.ride(1 / 60, { x: 0, y: 1, z: 0, yaw: 0, steer: 0, seatDrop: 0.2 });
  ok(Math.abs(player.avatar.group.position.y - 0.6) < 0.01, `ride sinks the avatar by seatDrop (y ${player.avatar.group.position.y.toFixed(2)})`);

  console.log(failed ? `${failed} FAILED` : "ALL OK");
}
