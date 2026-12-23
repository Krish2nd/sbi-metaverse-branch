import * as THREE from "three";
import { buildWorld, type World } from "../src/sbi/world";
import { NPCManager } from "../src/sbi/npcs";
import { Guide } from "../src/sbi/guide";
import { AvatarLibrary } from "../src/sbi/avatar";

export function run() {
  const noop = () => {};
  const world: World = buildWorld({ onHotspot: noop, onDoor: noop, onToken: noop, onServing: noop, onSay: noop, onAccess: noop, onNotice: noop } as any);
  const people = new AvatarLibrary();
  const guide = new Guide(world.root, people);
  guide.attach(world, { speak: () => 3 } as any, noop);
  const npcs = new NPCManager(world, people);
  world.root.add(npcs.group);
  world.elevators.riders.push(guide.pos);

  const obstacles = [new THREE.Vector3(), new THREE.Vector3()];
  npcs.setObstacles(obstacles);

  // ---- 1. A* reliability ----
  const grid = world.nav.grids[0];
  const walkable: [number,number][] = [];
  for (let iz = 0; iz < grid.nz; iz++) for (let ix = 0; ix < grid.nx; ix++) if (grid.isWalkable(ix,iz)) walkable.push([ix,iz]);
  let ok = 0; const tmp = new THREE.Vector3();
  for (let k = 0; k < 400; k++) {
    const a = walkable[Math.floor(Math.random()*walkable.length)], b = walkable[Math.floor(Math.random()*walkable.length)];
    grid.cellToWorld(a[0],a[1],tmp); const ax=tmp.x, az=tmp.z;
    grid.cellToWorld(b[0],b[1],tmp); const bx=tmp.x, bz=tmp.z;
    if (grid.findPath(ax,az,bx,bz).length > 1) ok++;
  }
  console.log(`A* success (was 11%): ${(100*ok/400).toFixed(0)}%`);

  // ---- 2. Guide follow on GF, player far away (was 16.45m) ----
  guide.pos.set(0,0,9); guide.mode = "follow";
  const player = new THREE.Vector3(-13,0,-6);
  let worst = 0, sum = 0, n = 0;
  for (let i = 0; i < 60*25; i++) {
    const t = i/60;
    player.set(-13 + Math.sin(t*0.35)*3, 0, -6 + Math.cos(t*0.35)*2.4);
    obstacles[0].copy(player); obstacles[1].copy(guide.pos);
    guide.update(1/60, player);
    world.update(1/60, t, [player, guide.pos]);
    if (t > 10) { worst = Math.max(worst, Math.hypot(guide.pos.x-player.x, guide.pos.z-player.z)); sum += Math.hypot(guide.pos.x-player.x, guide.pos.z-player.z); n++; }
  }
  console.log(`FOLLOW GF settled: avg=${(sum/n).toFixed(2)}m max=${worst.toFixed(2)}m (was stuck at 16.45m)`);

  // ---- 3. Guide follow across floors (regression) ----
  guide.pos.set(2,0,9); guide.mode = "follow";
  const up = new THREE.Vector3(-9.6,5.1,-7.2);
  let d2 = 999, tookLift = false;
  for (let i = 0; i < 60*60; i++) {
    guide.update(1/60, up); world.update(1/60, i/60, [up, guide.pos]);
    d2 = Math.hypot(guide.pos.x-up.x, guide.pos.z-up.z);
    if (guide.pos.y > 4) tookLift = true;
  }
  console.log(`FOLLOW 1F: guideY=${guide.pos.y.toFixed(2)} gap=${d2.toFixed(2)}m rodeLift=${tookLift}`);

  // ---- 4. Escort (was 8.47m short) ----
  guide.pos.set(0,0,9); guide.mode = "idle";
  const hs = world.hotspots[3];
  guide.escortTo(hs.stand, hs.look, hs.title);
  for (let i = 0; i < 60*40; i++) { guide.update(1/60, new THREE.Vector3(0,0,9)); world.update(1/60, i/60, [guide.pos]); }
  console.log(`ESCORT "${hs.title}": final gap=${Math.hypot(guide.pos.x-hs.stand.x, guide.pos.z-hs.stand.z).toFixed(2)}m mode=${guide.mode}`);

  // ---- 5. Blocked start recovery (was 0.00m progress) ----
  guide.pos.set(-6,0,4); guide.mode = "follow";
  const far = new THREE.Vector3(17,0,4.8);
  let prog = 0;
  for (let i = 0; i < 60*30; i++) { guide.update(1/60, far); world.update(1/60, i/60, [far, guide.pos]); prog = Math.max(prog, Math.hypot(guide.pos.x+6, guide.pos.z-4)); }
  console.log(`BLOCKED start: escaped ${prog.toFixed(2)}m, reached within ${Math.hypot(guide.pos.x-far.x, guide.pos.z-far.z).toFixed(2)}m of goal`);

  // ---- 6. Tour regression ----
  guide.pos.set(1.45,-0.32,18.1); guide.startTour();
  const visited = new Set<number>();
  for (let i = 0; i < 60*400 && guide.mode === "tour"; i++) {
    visited.add(guide.tourIdx);
    const p = guide.pos.clone();
    world.update(1/60, i/60, [p, guide.pos]); guide.update(1/60, p);
  }
  console.log(`TOUR: ${visited.size}/${world.tourStops.length} stops, finished=${guide.mode !== "tour"}`);

  // ---- 7. NPC overlap (was 479 overlap samples + 23 through-player) ----
  const player2 = new THREE.Vector3(0,0,6);
  let npcNpc = 0, npcPlayer = 0, npcGuide = 0, samples = 0;
  let moving = 0, total = 0;
  const customers = npcs.npcs.filter(n => n.role === "customer");
  for (let i = 0; i < 60*90; i++) {
    const t = i/60;
    player2.set(Math.sin(t*0.25)*7, 0, 6 + Math.cos(t*0.2)*4.5);
    obstacles[0].copy(player2); obstacles[1].copy(guide.pos);
    guide.update(1/60, player2);
    npcs.update(1/60, t, player2, world, world.city, player2);
    if (i % 15 === 0) {
      samples++;
      const list = npcs.npcs;
      for (let a = 0; a < list.length; a++) {
        const A = list[a];
        for (let b = a+1; b < list.length; b++) {
          const B = list[b];
          if (Math.abs(A.pos.y - B.pos.y) > 1.6) continue;
          if (Math.hypot(A.pos.x-B.pos.x, A.pos.z-B.pos.z) < 0.62) { npcNpc++; break; }
        }
        if (Math.abs(A.pos.y-player2.y) < 1.6 && Math.hypot(A.pos.x-player2.x, A.pos.z-player2.z) < 0.62) npcPlayer++;
        if (Math.abs(A.pos.y-guide.pos.y) < 1.6 && Math.hypot(A.pos.x-guide.pos.x, A.pos.z-guide.pos.z) < 0.62) npcGuide++;
      }
      for (const c of customers) { total++; if (c.route.length) moving++; }
    }
  }
  console.log(`NPC↔NPC overlap samples: ${npcNpc} (was 479)`);
  console.log(`NPC↔Player overlap samples: ${npcPlayer} (was 23)`);
  console.log(`NPC↔Guide overlap samples: ${npcGuide} (was 0)`);
  console.log(`customers walking: ${(100*moving/total).toFixed(1)}% (was 67.4%)`);
  // clustering
  let clusters = 0;
  for (const c of customers) { let n=0; for (const o of customers) if (o!==c && Math.hypot(o.pos.x-c.pos.x,o.pos.z-c.pos.z)<1.0) n++; if (n>=2) clusters++; }
  console.log(`customers in ≥3-clusters: ${clusters} (crowd spread)`);
  // floor level sanity
  const badY = npcs.npcs.filter(n => n.role === "customer" && Math.abs(n.pos.y) > 0.05).length;
  console.log(`customers off the y=0 floor: ${badY}`);
}
