import * as THREE from "three";
import { buildWorld } from "../src/sbi/world";
import { NPCManager } from "../src/sbi/npcs";
import { AvatarLibrary } from "../src/sbi/avatar";
import { Boat, BOAT_SPECS, Sail, seaY } from "../src/sbi/boats";
import { Cockpit } from "../src/sbi/drive";
import { shoreX } from "../src/sbi/horizon";

const noop = () => {};
let failed = 0;
const ok = (cond: boolean, what: string) => {
  console.log(`${cond ? "ok  " : "FAIL"} ${what}`);
  if (!cond) failed++;
};

export function run(): void {
  const world = buildWorld({ onHotspot: noop, onDoor: noop, onToken: noop, onServing: noop, onSay: noop, onAccess: noop, onNotice: noop } as never);
  const people = new AvatarLibrary();
  const npcs = new NPCManager(world, people);

  // ---- Start Over: traffic returns to its first places ----
  const traffic = world.city.drivers;
  const car = traffic.cars.find((c) => !c.town)!;
  const homeS = car.homeS!;
  car.s = (car.s + 500) % car.route.length;
  car.speed = 9;
  traffic.reset();
  ok(Math.abs(car.s - homeS) < 0.01 && car.speed === 0, "traffic car returns to its starting point");

  // ---- Start Over: parked cars return to their bays ----
  const parked = world.city.parked[0];
  const bx = parked.root.position.x, bz = parked.root.position.z, br = parked.root.rotation.y;
  parked.root.position.set(12, 0, 18);
  parked.root.rotation.y = 2.2;
  world.city.resetWorld();
  ok(
    parked.root.position.x === bx && parked.root.position.z === bz && parked.root.rotation.y === br,
    "parked car returns to its bay"
  );

  // ---- Start Over: people return to their posts ----
  const npc = npcs.npcs[0];
  const nx = npc.pos.x, nz = npc.pos.z;
  npc.pos.set(60, 0, 60);
  npc.vel.set(3, 0, -2);
  npcs.reset();
  ok(npc.pos.x === nx && npc.pos.z === nz && npc.vel.length() === 0, "NPC returns to their post");

  // ---- Boats: moored where the jetty expects them, sailing obeys the shore ----
  ok(world.city.boats.length === 2, "two boats built at the jetty");
  const boat = world.city.boats[0];
  ok(Math.abs(boat.group.position.y - seaY(boat.x, boat.z)) < 0.8, "boat floats at sea level");
  const sail = new Sail();
  boat.x = shoreX(0) - 60;
  boat.z = 0;
  boat.yaw = Math.PI / 2; // towards the beach
  sail.enter(boat);
  for (let i = 0; i < 600; i++) sail.update(1 / 30, 1, 0, i / 30);
  ok(sail.speed > 3, `boat gathers way (${sail.speed.toFixed(1)} m/s)`);
  ok(boat.x <= shoreX(boat.z) - 9 + 0.5, "boat is kept off the beach");
  ok(Math.abs(boat.group.position.y - seaY(boat.x, boat.z)) < 0.5, "boat rides the swell at sea level");

  // Helm stands on the deck, aft-ish and above the waterline.
  const helm = sail.helm(new THREE.Vector3());
  ok(helm.y > seaY(boat.x, boat.z) + 1, "helm is above the waterline");

  // ---- The dashboard reacts to speed (scaled to the car's top speed) ----
  const cockpit = new Cockpit();
  cockpit.update(0, 0, 72);
  const first = (cockpit as unknown as { lastKmh: number }).lastKmh;
  cockpit.update(0.4, 20, 72);
  const second = (cockpit as unknown as { lastKmh: number }).lastKmh;
  ok(first === 0 && second === 72, `dash readout follows speed (${first} -> ${second} km/h)`);
  cockpit.dispose();

  // ---- Spec sanity ----
  ok(BOAT_SPECS.every((s) => s.length > s.beam && s.top > 5), "boat specs are boat-shaped");

  console.log(failed ? `${failed} FAILED` : "ALL OK");
  if (failed) throw new Error("r20 checks failed");
}
