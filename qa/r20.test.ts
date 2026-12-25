import * as THREE from "three";
import { buildWorld } from "../src/sbi/world";
import { NPCManager } from "../src/sbi/npcs";
import { AvatarLibrary } from "../src/sbi/avatar";
import { Boat, BOAT_SPECS, Sail, seaY } from "../src/sbi/boats";
import { Cockpit } from "../src/sbi/drive";
import { shoreX } from "../src/sbi/horizon";
import { stayOnLand } from "../src/sbi/roads";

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
  const [mooredA, mooredB] = world.city.boats;
  ok(mooredA.z - mooredA.len / 2 - (mooredB.z + mooredB.len / 2) > 4, `boats moored clear of each other (${(mooredA.z - mooredA.len / 2 - (mooredB.z + mooredB.len / 2)).toFixed(1)} m of water between hulls)`);
  const onPier = { x: -140, z: 14 };
  stayOnLand(onPier, 0.3);
  ok(onPier.x >= shoreX(14) - 16.5 && onPier.x < shoreX(14) - 16, "the end of the pier is the end of the land");
  const besidePier = { x: -120, z: 17.1 };
  stayOnLand(besidePier, 0.3);
  ok(besidePier.z <= 15.4, "beside the pier is water, not a walkway");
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

  // ---- The bridge is a wall to boats: no clipping through the low deck ----
  const bridgeRun = (fromZ: number, yaw: number, northSide: boolean): void => {
    boat.x = -200; boat.z = fromZ; boat.yaw = yaw;
    const s2 = new Sail();
    s2.enter(boat);
    for (let i = 0; i < 900; i++) s2.update(1 / 30, 1, 0, i / 30);
    ok(northSide ? boat.z < 33 - 8 : boat.z > 33 + 8, `boat slides along the bridge side (${boat.z.toFixed(1)})`);
  };
  bridgeRun(5, 0, true);
  bridgeRun(62, Math.PI, false);

  // ---- Rainbow is a per-pixel spectrum bow; birds keep the night off ----
  let rainbow: THREE.Object3D | undefined;
  world.root.traverse((o) => { if (o.name === "rainbow") rainbow = o; });
  const bowMat = rainbow ? (rainbow as THREE.Mesh).material as THREE.ShaderMaterial : undefined;
  ok(!!bowMat && "uInner" in bowMat.uniforms && "uOuter" in bowMat.uniforms, "rainbow band carries its spectrum in a shader");
  const horizon = world.horizon as unknown as { set: (t: string, r: boolean) => unknown; birds: THREE.Object3D; gulls: THREE.Object3D };
  horizon.set("night", false);
  ok(!horizon.birds.visible && !horizon.gulls.visible, "no birds fly at night");
  horizon.set("day", false);
  ok(horizon.birds.visible && horizon.gulls.visible, "birds return by day");

  // ---- The big airliner is bigger, lower and closer ----
  const flights = (world.horizon.planes as unknown as { flights: { group: THREE.Group }[] }).flights;
  ok(flights.length === 5 && flights[4].group.scale.x > 1.8, "the big jet flies bigger than the rest");

  // ---- Umbrellas: up outdoors in the rain, never indoors ----
  npcs.raining = true;
  const ped = npcs.npcs.find((n) => n.role === "pedestrian" && n.pos.z > 14.2)!;
  const staff = npcs.npcs.find((n) => n.role === "staff")!;
  const me2 = new THREE.Vector3(0, 0, 20);
  for (let i = 0; i < 5; i++) npcs.update(1 / 60, i / 60, me2, world, world.city);
  ok(!!ped.umbrella && ped.umbrella.visible, "a pedestrian out in the rain raises an umbrella");
  ok(ped.avatar.arms === "hold", "and holds it in the right hand, not floating by the body");
  ok(!staff.umbrella, "nobody indoors gets an umbrella");
  npcs.raining = false;
  npcs.update(1 / 60, 1, me2, world, world.city);
  ok(!!ped.umbrella && !ped.umbrella.visible, "the umbrella comes down when the rain stops");

  console.log(failed ? `${failed} FAILED` : "ALL OK");
  if (failed) throw new Error("r20 checks failed");
}
