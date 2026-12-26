import { Autopilot, GpsWalk, planRoute } from "../src/sbi/autopilot";
import { onRoad } from "../src/sbi/roads";
import type { InputState, Player } from "../src/sbi/player";

/** The road router, the pure-pursuit Autopilot and the GPS walk, in miniature. */

let fails = 0;
const ok = (c: boolean, m: string) => {
  console.log((c ? "ok   " : "FAIL ") + m);
  if (!c) fails++;
};
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const len = (pts: { x: number; z: number }[]) => pts.reduce((s, p, i) => (i ? s + Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z) : s), 0);

export async function run(): Promise<void> {
  // Short hops go straight.
  const hop = planRoute(-29, 5, -26, 8);
  ok(hop.length === 2, `short hop is direct (${hop.length} pts)`);

  // Lot -> sea bridge: follows the roads most of the way.
  const bridge = planRoute(-29, 5, -420, 29.5, 1.55);
  ok(bridge.length >= 4, `bridge route has waypoints (${bridge.length})`);
  ok(Math.hypot(bridge[0].x + 29, bridge[0].z - 5) < 0.01, "bridge route starts at the car");
  let on = 0;
  for (let i = 1; i < bridge.length; i++) {
    const mx = (bridge[i].x + bridge[i - 1].x) / 2, mz = (bridge[i].z + bridge[i - 1].z) / 2;
    if (onRoad(mx, mz)) on++;
  }
  ok(on / (bridge.length - 1) >= 0.75, `bridge route mostly on roads (${on}/${bridge.length - 1})`);

  // Lot -> north towers: a real journey, not a straight line through buildings.
  const north = planRoute(-29, 5, 434, -470, 1.55);
  const euclid = Math.hypot(434 + 29, -470 - 5);
  ok(north.length >= 5, `north route has waypoints (${north.length})`);
  ok(len(north) > euclid && len(north) < euclid * 1.6 + 300, `north route length sane (${Math.round(len(north))} vs ${Math.round(euclid)})`);

  // Autopilot drives the lot -> promenade run in simulation.
  const auto = new Autopilot();
  auto.plan(-29, 5, Math.PI / 2, -82, 6, "Sea front");
  const top = 27;
  let x = -29, z = 5, yaw = Math.PI / 2, speed = 0, steer = 0, maxSpeed = 0, arrived = false;
  const dt = 1 / 30;
  for (let i = 0; i < 30 * 240 && !arrived; i++) {
    const o = auto.update(dt, { x, z, yaw, speed }, top);
    if (o.status === "arrived") arrived = true;
    else if (o.status === "blocked") break;
    const max = 0.6 / (1 + (speed / 9) ** 2);
    const want = -o.steer * max;
    if (Math.abs(speed) > 0.2 || o.steer) steer += clamp(want - steer, -1.7 * dt, 1.7 * dt);
    if (o.stop) speed -= Math.sign(speed) * Math.min(Math.abs(speed), 8.5 * dt);
    else if (o.push > 0) speed = Math.min(top, speed + o.push * 6.4 * (1 - (speed / (top + 3)) ** 2) * dt);
    else speed = Math.max(-4.5, speed + o.push * 2.8 * dt);
    maxSpeed = Math.max(maxSpeed, speed);
    yaw = Math.atan2(Math.sin(yaw + (Math.tan(steer) / 2.6) * speed * dt), Math.cos(yaw + (Math.tan(steer) / 2.6) * speed * dt));
    x += Math.sin(yaw) * speed * dt;
    z += Math.cos(yaw) * speed * dt;
  }
  const endDist = Math.hypot(x + 82, z - 6);
  ok(arrived, `autopilot arrived (end dist ${endDist.toFixed(1)} m)`);
  ok(maxSpeed <= top + 0.01, `autopilot never exceeded the car's top speed (${maxSpeed.toFixed(1)})`);
  // Joins/exits off the carriageway are crawled now, so this run tops out
  // lower than the old hurry — but still well above corner speed.
  ok(maxSpeed > 7, `autopilot still hurries on the short run, bends and all (${maxSpeed.toFixed(1)} m/s)`);

  // A supercar on a long straight: close to its own top speed, and still arrives.
  const fast = new Autopilot();
  fast.plan(0, 29.5, Math.PI / 2, 260, 29.5, "South road");
  const fastTop = 62;
  let fx = 0, fz = 29.5, fyaw = Math.PI / 2, fspeed = 0, fsteer = 0, fmax = 0, fastArrived = false;
  for (let i = 0; i < 30 * 300 && !fastArrived; i++) {
    const o = fast.update(dt, { x: fx, z: fz, yaw: fyaw, speed: fspeed }, fastTop);
    if (o.status === "arrived") fastArrived = true;
    else if (o.status === "blocked") break;
    const fmaxSteer = 0.6 / (1 + (fspeed / 9) ** 2);
    const fwant = -o.steer * fmaxSteer;
    if (Math.abs(fspeed) > 0.2 || o.steer) fsteer += clamp(fwant - fsteer, -1.7 * dt, 1.7 * dt);
    if (o.stop) fspeed -= Math.sign(fspeed) * Math.min(Math.abs(fspeed), 8.5 * dt);
    else if (o.push > 0) fspeed = Math.min(fastTop, fspeed + o.push * 9.5 * (1 - (fspeed / (fastTop + 3)) ** 2) * dt);
    else fspeed = Math.max(-4.5, fspeed + o.push * 2.8 * dt);
    fmax = Math.max(fmax, fspeed);
    fyaw = Math.atan2(Math.sin(fyaw + (Math.tan(fsteer) / 2.6) * fspeed * dt), Math.cos(fyaw + (Math.tan(fsteer) / 2.6) * fspeed * dt));
    fx += Math.sin(fyaw) * fspeed * dt;
    fz += Math.cos(fyaw) * fspeed * dt;
  }
  ok(fastArrived, `supercar autopilot arrived (end ${Math.hypot(fx - 260, fz - 29.5).toFixed(1)} m)`);
  ok(fmax > 30, `supercar autopilot far past the old cap (${fmax.toFixed(0)} m/s = ${(fmax * 3.6).toFixed(0)} km/h)`);

  // GPS walk: face, lean in, arrive.
  const gps = new GpsWalk();
  const player = { pos: { x: -30, y: 0, z: 18 }, yaw: Math.PI / 2 } as unknown as Player;
  const input: InputState = { f: 0, b: 0, l: 0, r: 0, run: false, jump: false };
  gps.plan(-30, 18, 0, 24, "The branch", false);
  let walked = false;
  for (let i = 0; i < 30 * 60; i++) {
    const st = gps.update(dt, player, input);
    if (st === "arrived") { walked = true; break; }
    if (st === "blocked") break;
    const fx = -Math.sin(player.yaw), fz = -Math.cos(player.yaw);
    const rx = Math.cos(player.yaw), rz = -Math.sin(player.yaw);
    const sp = 3.4 * (input.brisk ? 1.3 : 1);
    player.pos.x += (fx * (input.f - input.b) + rx * (input.r - input.l)) * sp * dt;
    player.pos.z += (fz * (input.f - input.b) + rz * (input.r - input.l)) * sp * dt;
  }
  ok(walked, `gps walk arrived (end dist ${Math.hypot(player.pos.x, player.pos.z - 24).toFixed(1)} m)`);

  // --- Smarter driving: vehicles ahead, being boxed in, wedged recovery -----
  const driveSim = (
    auto: Autopilot,
    from: { x: number; z: number; yaw: number },
    top: number,
    secs: number,
    vehicles: { x: number; z: number }[],
    freezeWhile?: (t: number, push: number) => boolean,
    onStep?: (t: number, s: { x: number; z: number; speed: number }) => void
  ) => {
    let { x, z, yaw } = from;
    let speed = 0, steer = 0, status: string | null = null, revved = false;
    for (let i = 0; i < secs * 30; i++) {
      const t = i * dt;
      const o = auto.update(dt, { x, z, yaw, speed, vehicles }, top);
      if (o.status === "arrived" || o.status === "blocked") { status = o.status; break; }
      if (freezeWhile?.(t, o.push)) {
        speed = 0; // wedged: pedals do nothing (reversing still frees it)
      } else {
        const max = 0.6 / (1 + (speed / 9) ** 2);
        steer += clamp(-o.steer * max - steer, -1.7 * dt, 1.7 * dt) * (Math.abs(speed) > 0.2 || o.steer ? 1 : 0);
        if (o.stop) speed -= Math.sign(speed) * Math.min(Math.abs(speed), 8.5 * dt);
        else if (o.push > 0) speed = Math.min(top, speed + o.push * 6.4 * (1 - (speed / (top + 3)) ** 2) * dt);
        else speed = Math.max(-4.5, speed + o.push * 2.8 * dt);
        yaw = Math.atan2(Math.sin(yaw + (Math.tan(steer) / 2.6) * speed * dt), Math.cos(yaw + (Math.tan(steer) / 2.6) * speed * dt));
        x += Math.sin(yaw) * speed * dt;
        z += Math.cos(yaw) * speed * dt;
      }
      if (speed < -0.3) revved = true;
      onStep?.(t, { x, z, speed });
    }
    return { status, x, z, revved };
  };

  // A vehicle stopped ahead in the lane: brake to a gap behind it, wait, and
  // drive on when it moves — never shove through it.
  {
    const veh = [{ x: 40, z: 29.5 }];
    const autoA = new Autopilot();
    autoA.plan(0, 29.5, Math.PI / 2, 120, 29.5, "East");
    let minGap = Infinity, stopped = false;
    const r = driveSim(autoA, { x: 0, z: 29.5, yaw: Math.PI / 2 }, 19, 90, veh, undefined, (t, s) => {
      if (t < 14) {
        minGap = Math.min(minGap, 40 - s.x - 4.7);
        if (Math.abs(s.speed) < 0.2 && s.x > 20) stopped = true;
      } else veh.length = 0; // the vehicle ahead moves on
    });
    ok(stopped, "autopilot brakes to a stop behind a vehicle ahead");
    ok(minGap > 0.2, `and keeps a bumper gap, never pushing through (${minGap.toFixed(1)} m)`);
    ok(r.status === "arrived", `then drives on and arrives once it moves (${r.status})`);
  }

  // Boxed in: a stopped vehicle ahead and one tight behind. The intelligent
  // answer is to hold still — no shoving forward, no reversing into the rear.
  {
    const veh = [{ x: 40, z: 29.5 }, { x: -7, z: 29.5 }];
    const autoB = new Autopilot();
    autoB.plan(0, 29.5, Math.PI / 2, 120, 29.5, "East");
    let minFront = Infinity, minRear = Infinity;
    const r = driveSim(autoB, { x: 0, z: 29.5, yaw: Math.PI / 2 }, 19, 45, veh, undefined, (t, s) => {
      minFront = Math.min(minFront, 40 - s.x - 4.7);
      minRear = Math.min(minRear, s.x - veh[1].x - 4.7);
      veh[1].x = s.x - 6.4; // the rear vehicle creeps up behind and stays there
    });
    ok(minFront > 0.2, `boxed in: never pushed into the vehicle ahead (${minFront.toFixed(1)} m)`);
    ok(minRear > 0.2 && !r.revved, `boxed in: never reversed into the vehicle behind (closest ${minRear.toFixed(1)} m)`);
    ok(r.status === "blocked", `boxed in: holds still, then hands back gracefully (${r.status})`);
  }

  // Wedged for a few seconds (a scrape against parked cars): reverse out,
  // replot, and carry on instead of hammering the wall until timeout.
  {
    const autoC = new Autopilot();
    autoC.plan(-29, 5, Math.PI / 2, -82, 6, "Sea front");
    const r = driveSim(autoC, { x: -29, z: 5, yaw: Math.PI / 2 }, 27, 120, [], (t, push) => t > 2.5 && t < 8 && push >= 0);
    ok(r.revved, "wedged: autopilot reverses out instead of pushing forever");
    ok(r.status === "arrived", `wedged: replans and still arrives (${r.status})`);
  }

  // Long routes must not cross the branch building, whatever corner they cut.
  for (const [x0, z0, x1, z1, name] of [
    [-29, 5, 434, -470, "lot to north towers"],
    [434, -470, -29, 5, "north towers to lot"],
    [120, 29.5, -30, 17, "avenue to car park"],
    [0, 29.5, 0, -120, "avenue to north side road"],
  ] as const) {
    const route = planRoute(x0, z0, x1, z1, 1.55);
    let bad = 0, total = 0;
    for (let i = 1; i < route.length; i++) {
      const a = route[i - 1], b = route[i];
      const segLen = Math.hypot(b.x - a.x, b.z - a.z);
      const steps = Math.max(1, Math.ceil(segLen / 2));
      for (let k = 0; k <= steps; k++) {
        const px = a.x + ((b.x - a.x) * k) / steps, pz = a.z + ((b.z - a.z) * k) / steps;
        total++;
        if (px > -21.5 && px < 21.5 && pz > -15.5 && pz < 13.5) bad++;
      }
    }
    ok(bad === 0, `${name}: route never crosses the branch building (${bad}/${total} sampled points inside)`);
  }

  // --- Lane discipline: left of centre, on the carriageway, turns in junctions ---
  {
    const east = planRoute(0, 33, 260, 33, 2.1);
    const midE = east.filter((q) => q.x > 20 && q.x < 240);
    ok(midE.length >= 2 && midE.every((q) => q.z < 33 - 1.4 && q.z > 33 - 3.2),
      `eastbound lane sits left of the centreline (${midE.map((q) => q.z.toFixed(1)).slice(0, 4).join(",")})`);
    const west = planRoute(260, 33, 0, 33, 2.1);
    const midW = west.filter((q) => q.x > 20 && q.x < 240);
    ok(midW.length >= 2 && midW.every((q) => q.z > 33 + 1.4 && q.z < 33 + 3.2),
      `westbound lane sits left of the centreline (${midW.map((q) => q.z.toFixed(1)).slice(0, 4).join(",")})`);
  }
  {
    // East along the south avenue, then a left turn north up the side avenue:
    // the car must stay on the carriageway the whole way round the corner.
    const autoD = new Autopilot();
    autoD.plan(0, 29.5, Math.PI / 2, 44, -20, "North side road");
    let steps = 0, on = 0;
    const r = driveSim(autoD, { x: 0, z: 29.5, yaw: Math.PI / 2 }, 19, 120, [], undefined, (_t, s) => {
      steps++;
      if (onRoad(s.x, s.z)) on++;
    });
    ok(r.status === "arrived", `corner drive arrived (${r.status})`);
    ok(steps > 0 && on / steps >= 0.9, `and turned on the carriageway (${on}/${steps} steps on road)`);
  }
  {
    // A longer journey that turns at the junction: count time on the road.
    const autoE = new Autopilot();
    autoE.plan(-29, 5, Math.PI / 2, 44, -20, "North side road");
    let steps = 0, on = 0;
    const r = driveSim(autoE, { x: -29, z: 5, yaw: Math.PI / 2 }, 19, 150, [], undefined, (_t, s) => {
      if (_t < 8) return; // still joining from the lot
      steps++;
      if (onRoad(s.x, s.z)) on++;
    });
    ok(r.status === "arrived", `lot-to-side-road drive arrived (${r.status})`);
    ok(steps > 0 && on / steps >= 0.9, `and stayed on the carriageway after joining (${on}/${steps})`);
  }

  console.log(fails ? `${fails} FAILED` : "ALL PASSED");
  if (fails) throw new Error("autopilot.test failed");
}
