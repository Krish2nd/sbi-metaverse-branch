import * as THREE from "three";
import { buildWorld } from "../src/sbi/world";
import { Drive } from "../src/sbi/drive";
import { groundAt, inland, LIMIT, onRoad } from "../src/sbi/roads";
import { SIGHTS } from "../src/sbi/cityplan";
import { moveBody, overlapsAt } from "../src/sbi/physics";

const noop = () => {};
let failed = 0;
const ok = (cond: boolean, what: string) => {
  console.log(`${cond ? "ok  " : "FAIL"} ${what}`);
  if (!cond) failed++;
};

export function run() {
  const world = buildWorld({ onHotspot: noop, onDoor: noop, onToken: noop, onServing: noop, onSay: noop, onAccess: noop, onNotice: noop } as never);
  const { city, spatial } = world;
  const drivers = city.drivers;
  let t = 0;

  // ---- Other people's cars, seen from the branch and from the town
  for (const [name, eye] of [["branch", [0, -0.45, 22]], ["town", [434, -1, -470]], ["avenue", [600, -1, 50]]] as [string, [number, number, number]][]) {
    const me = new THREE.Vector3(...eye);
    let touch = 0, off = 0, right = 0, red = 0, moving = 0, samples = 0, shown = 0;
    const worst = new Map<string, number>();
    const last = new Map(drivers.cars.map((c) => [c, [c.x, c.z]]));
    const still = new Map<object, number>();
    let longest = 0;
    for (let i = 0; i < 60 * 240; i++) {
      city.update(1 / 60, (t += 1 / 60), [me]);
      const cars = drivers.cars.filter((c) => c.group.visible);
      for (const c of cars) {
        still.set(c, c.speed < 0.1 ? (still.get(c) ?? 0) + 1 / 60 : 0);
        longest = Math.max(longest, still.get(c)!);
        const [px, pz] = last.get(c)!;
        const nose = 2.2;
        const s = Math.sin(c.yaw), k = Math.cos(c.yaw);
        if (Math.hypot(c.x - px, c.z - pz) < 2 && city.ranRed(px + s * nose, pz + k * nose, c.x + s * nose, c.z + k * nose)) red++;
        last.set(c, [c.x, c.z]);
      }
      if (i % 10) continue;
      for (const c of cars) {
        samples++;
        shown++;
        if (c.speed > 0.5) moving++;
        if (!onRoad(c.x, c.z) && inland(c.x, c.z) > 0 && Math.abs(c.x) < 1900) {
          off++;
          worst.set(`${c.x.toFixed(0)},${c.z.toFixed(0)}`, 1);
        }
        if (Math.abs(c.z - 33) < 6 && Math.abs(Math.sin(c.yaw)) > 0.97 && (c.z - 33) * Math.sign(Math.sin(c.yaw)) > 0) right++;
        for (const o of cars) if (o !== c && Math.hypot(o.x - c.x, o.z - c.z) < 1.9) {
          touch++;
          worst.set(`touch ${c.x.toFixed(0)},${c.z.toFixed(0)} t${t.toFixed(0)}`, 1);
        }
      }
    }
    ok(!touch && !off && !right && !red, `${name}: cars keep to the road, keep left, stop at red and do not touch (touch ${touch}, off ${off}, right ${right}, red ${red} of ${samples})`);
    if (touch || off) console.log("      ", [...worst.keys()].slice(0, 12).join("  "));
    ok(moving / samples > 0.45 && longest < 45, `${name}: traffic flows (${((moving / samples) * 100).toFixed(0)}% moving, longest stop ${longest.toFixed(0)} s, ${(shown / 1440).toFixed(1)} cars about)`);
  }

  // ---- Every parked car can leave its bay, and reach the main road
  for (const car of city.parked) {
    const d = new Drive(spatial, city.ranRed);
    d.enter(car);
    const at = [d.x, d.z];
    let best = 0;
    for (const push of [-1, 1]) {
      for (let i = 0; i < 60 * 3; i++) {
        d.update(1 / 60, { push, steer: 0, stop: false }, []);
        best = Math.max(best, Math.hypot(d.x - at[0], d.z - at[1]));
      }
      d.x = at[0];
      d.z = at[1];
      d.speed = 0;
    }
    ok(best > 2.5, `${car.name} at ${at.map((v) => v.toFixed(1))} can leave its bay (${best.toFixed(1)} m)`);
    d.place();
    d.leave();
  }

  // ---- Driving, on empty roads
  for (const c of drivers.cars) c.body.enabled = false;
  const car = city.parked[4];
  const d = new Drive(spatial, city.ranRed);
  d.enter(car);
  const put = (x: number, z: number, yaw: number) => {
    Object.assign(d, { x, z, y: groundAt(x, z), yaw, speed: 0, steer: 0 });
    d.place();
  };
  const go = (seconds: number, push: number, steer = 0, people: THREE.Vector3[] = []) => {
    const faults: string[] = [];
    for (let i = 0; i < 60 * seconds; i++) {
      const f = d.update(1 / 60, { push, steer, stop: false }, people);
      if (f) faults.push(f);
    }
    return faults;
  };
  put(100, 29.5, Math.PI / 2);
  go(8, 1);
  ok(d.x > 180 && Math.abs(d.z - 29.5) < 0.1 && d.speed > 14, `speeds up on the avenue (${(d.speed * 3.6).toFixed(0)} km/h, ${d.x.toFixed(0)} m)`);
  const from = d.x;
  go(3, -1);
  ok(d.x - from < 30 && d.speed < 0, `brakes in ${(d.x - from).toFixed(0)} m and then goes back`);
  put(100, 29.5, Math.PI / 2);
  go(2.5, 0.6, 1);
  ok(d.z > 30.5, `steers to the right (z ${d.z.toFixed(1)})`);
  put(0, 29.5, Math.PI / 2);
  const p = new THREE.Vector3(15, -0.45, 29.5);
  go(6, 1, 0, [p]);
  ok(d.waits && d.x + car.half < 14.4 && d.x + car.half > 12, `stops by itself for a person (${(15 - d.x - car.half).toFixed(1)} m in front)`);
  put(100, 36.5, Math.PI / 2);
  ok(go(5, 0.5).includes("side"), "is told to keep left");
  let red = 0;
  for (let i = 0; i < 6; i++) {
    put(-14, 29.5, Math.PI / 2);
    while (city.pedestrianGo() === false) city.update(1 / 60, (t += 1 / 60), []);
    if (go(4, 1).includes("red")) red++;
    for (let k = 0; k < 600; k++) city.update(1 / 60, (t += 1 / 60), []);
  }
  ok(red === 6, `notices a red light (${red} of 6)`);
  // Nothing drives through walls, into the sea, off the bridge or off the map
  const rnd = (() => { let s = 5; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
  let bad = 0;
  const starts: [number, number, number][] = [[0, 29.5, 1.57], [-44, 0, 0], [44, 0, 3.1], [434, -470, 0], [-300, 30, -1.57], [186, 200, 1], [744, 400, 2]];
  for (const [x, z, yaw] of starts) {
    put(x, z, yaw);
    if (!onRoad(x, z) && x > -90) console.log("       start is off the road", x, z);
    for (let leg = 0; leg < 60; leg++) {
      const push = rnd() < 0.75 ? 1 : -1, steer = rnd() * 2 - 1;
      for (let i = 0; i < 60; i++) {
        d.update(1 / 60, { push, steer, stop: false }, []);
        car.body.enabled = false;
        const inHouse = overlapsAt(spatial, d.x, d.y, d.z, 0.6, 1.3, 0.3);
        car.body.enabled = true;
        const sea = inland(d.x, d.z) < 12.5 && Math.abs(d.z - 33) > 7.6;
        const inBank = Math.abs(d.x) < 20.4 && d.z > -14.4 && d.z < 13;
        if (inHouse || sea || inBank || Math.abs(d.x) > LIMIT || Math.abs(d.y - groundAt(d.x, d.z)) > 0.5) {
          if (bad++ < 3) console.log("       ", d.x.toFixed(1), d.y.toFixed(2), d.z.toFixed(1), inHouse && inHouse.label, sea, inBank);
        }
      }
    }
  }
  ok(!bad, `a wild drive from ${starts.length} places never enters a building or the sea (${bad})`);

  // ---- On foot in the city
  for (const s of SIGHTS) {
    const hit = overlapsAt(spatial, s.at[0], groundAt(...s.at), s.at[1], 0.3, 1.74, 0.25);
    ok(!hit, `there is room to stand at ${s.name[0]}${hit ? ` (${hit.label})` : ""}`);
  }
  const body = { pos: new THREE.Vector3(-82, groundAt(-82, 0), 0), vel: new THREE.Vector3(), radius: 0.3, height: 1.74, grounded: true };
  for (let i = 0; i < 1200; i++) moveBody(spatial, body, -0.06, 0, -0.45, { stepHeight: 0.25 });
  ok(inland(body.pos.x, body.pos.z) > 12, `the railing keeps walkers out of the sea (${inland(body.pos.x, body.pos.z).toFixed(1)} m)`);
  body.pos.set(-70, groundAt(-70, 33), 38.5);
  for (let i = 0; i < 2500; i++) moveBody(spatial, body, -0.06, 0, -0.45, { stepHeight: 0.25 });
  if (body.pos.x > -200) console.log('      ', overlapsAt(spatial, body.pos.x - 0.1, body.pos.y, body.pos.z, 0.3, 1.74, 0.25));
  ok(body.pos.x < -200 && Math.abs(body.pos.z - 33) < 7.6, `people can walk out over the bridge (x ${body.pos.x.toFixed(0)}, z ${body.pos.z.toFixed(1)})`);
  console.log(failed ? `${failed} FAILED` : "ALL OK");
}
