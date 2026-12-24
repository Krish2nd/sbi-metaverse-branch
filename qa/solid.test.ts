import * as THREE from "three";
import { buildWorld, type World } from "../src/sbi/world";
import { freeSpot, moveBody, overlapsAt, PersonalSpace } from "../src/sbi/physics";

/**
 * Finds things a visitor can see but walk through: every triangle between knee
 * and head height is drawn onto a fine grid, and compared with the places the
 * collision code lets a body stand.
 */
const CELL = 0.1;
const X0 = -86, X1 = 58, Z0 = -42, Z1 = 78;
const NX = Math.round((X1 - X0) / CELL), NZ = Math.round((Z1 - Z0) / CELL);
/** Thin or soft things that are fine to brush past. */
const SOFT = /leaf|tuft|flower|glow|water|decal|grass|^sky$/i;

export function gaps(world: World, floorY: number, starts: [number, number][]) {
  for (const d of world.doors) d.collider.enabled = false;
  const grid = new Int32Array(NX * NZ);
  const names: string[] = [""];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const lo = floorY + 0.45, hi = floorY + 1.6;
  world.root.updateMatrixWorld(true);
  const draw = (mesh: THREE.Mesh, matrix: THREE.Matrix4, id: number) => {
    const p = mesh.geometry.getAttribute("position"), ix = mesh.geometry.index;
    const n = ix ? ix.count : p.count;
    for (let i = 0; i < n; i += 3) {
      const [i0, i1, i2] = ix ? [ix.getX(i), ix.getX(i + 1), ix.getX(i + 2)] : [i, i + 1, i + 2];
      a.fromBufferAttribute(p, i0).applyMatrix4(matrix);
      b.fromBufferAttribute(p, i1).applyMatrix4(matrix);
      c.fromBufferAttribute(p, i2).applyMatrix4(matrix);
      if (Math.max(a.y, b.y, c.y) < lo || Math.min(a.y, b.y, c.y) > hi) continue;
      if (Math.max(a.x, b.x, c.x) < X0 || Math.min(a.x, b.x, c.x) > X1 || Math.max(a.z, b.z, c.z) < Z0 || Math.min(a.z, b.z, c.z) > Z1) continue;
      const size = Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a));
      if (size > 60) continue;
      const k = Math.max(1, Math.ceil(size / (CELL * 0.7)));
      for (let u = 0; u <= k; u++)
        for (let v = 0; v <= k - u; v++) {
          const w = k - u - v;
          const y = (a.y * u + b.y * v + c.y * w) / k;
          if (y < lo || y > hi) continue;
          const gx = Math.floor(((a.x * u + b.x * v + c.x * w) / k - X0) / CELL), gz = Math.floor(((a.z * u + b.z * v + c.z * w) / k - Z0) / CELL);
          if (gx >= 0 && gz >= 0 && gx < NX && gz < NZ) grid[gz * NX + gx] = id;
        }
    }
  };
  const doorMeshes = new Set<THREE.Object3D>();
  world.root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry.getAttribute("position")) return;
    for (let up: THREE.Object3D | null = mesh; up; up = up.parent) if (!up.visible || up.userData.door || up.userData.moving || doorMeshes.has(up)) return;
    const mat = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.MeshStandardMaterial;
    if (!mat.visible || SOFT.test(mat.name) || SOFT.test(mesh.name)) return;
    const key = Object.entries(world.mats.mats).find(([, m]) => m === mat)?.[0] ?? mat.name ?? "";
    if (SOFT.test(key)) return;
    names.push(key || mesh.name || mesh.parent?.name || `${mesh.type} ${mesh.geometry.type} in ${mesh.parent?.type} at ${mesh.getWorldPosition(new THREE.Vector3()).toArray().map((v) => v.toFixed(2))}`);
    const inst = mesh as THREE.InstancedMesh;
    if (inst.isInstancedMesh) {
      const m4 = new THREE.Matrix4();
      for (let i = 0; i < inst.count; i++) {
        inst.getMatrixAt(i, m4);
        draw(mesh, m4.premultiply(inst.matrixWorld), names.length - 1);
      }
    } else draw(mesh, mesh.matrixWorld, names.length - 1);
  });

  // Everywhere the visitor can walk to on this floor.
  const S = 0.2, sx = Math.round((X1 - X0) / S), sz = Math.round((Z1 - Z0) / S);
  const seen = new Uint8Array(sx * sz);
  const queue: number[] = [];
  const push = (ix: number, iz: number) => {
    if (ix < 0 || iz < 0 || ix >= sx || iz >= sz || seen[iz * sx + ix]) return;
    if (overlapsAt(world.spatial, X0 + (ix + 0.5) * S, floorY, Z0 + (iz + 0.5) * S, 0.3, 1.74, 0.25)) return;
    seen[iz * sx + ix] = 1;
    queue.push(iz * sx + ix);
  };
  for (const [x, z] of starts) push(Math.floor((x - X0) / S), Math.floor((z - Z0) / S));
  while (queue.length) {
    const q = queue.pop()!, ix = q % sx, iz = (q / sx) | 0;
    push(ix + 1, iz); push(ix - 1, iz); push(ix, iz + 1); push(ix, iz - 1);
  }
  // A visible cell well inside the body of someone standing where they are allowed to.
  const bad = new Map<string, { n: number; x: number; z: number }>();
  let area = 0;
  for (let iz = 0; iz < sz; iz++)
    for (let ix = 0; ix < sx; ix++) {
      if (!seen[iz * sx + ix]) continue;
      area += S * S;
      const gx = Math.floor((ix + 0.5) * S / CELL), gz = Math.floor((iz + 0.5) * S / CELL);
      for (const [ox, oz] of [[0, 0], [1, 0], [0, 1], [-1, 0], [0, -1]]) {
        if (gx + ox < 0 || gz + oz < 0 || gx + ox >= NX || gz + oz >= NZ) continue;
        const id = grid[(gz + oz) * NX + gx + ox];
        if (!id) continue;
        const x = X0 + (ix + 0.5) * S, z = Z0 + (iz + 0.5) * S;
        const key = `${names[id]} @ ${Math.round(x / 1.5) * 1.5},${Math.round(z / 1.5) * 1.5}`;
        const e = bad.get(key) ?? { n: 0, x, z };
        e.n++;
        bad.set(key, e);
        break;
      }
    }
  for (const d of world.doors) d.collider.enabled = d.open < 0.55;
  return { bad: [...bad].sort((p, q) => q[1].n - p[1].n), area };
}

const noop = () => {};
let failed = 0;
const ok = (cond: boolean, what: string) => {
  console.log(`${cond ? "ok  " : "FAIL"} ${what}`);
  if (!cond) failed++;
};

export function run() {
  const world = buildWorld({ onHotspot: noop, onDoor: noop, onToken: noop, onServing: noop, onSay: noop, onAccess: noop, onNotice: noop } as never);
  for (const [name, y, starts] of [["outside", -0.45, [[0, 24]]], ["ground", 0, [[0, 9.8], [18.1, 0], [-13, -10], [7.4, -10]]], ["first", 5.1, [[-10, -7.4], [-15, 9], [12, -10]]]] as [string, number, [number, number][]][]) {
    const { bad, area } = gaps(world, y, starts);
    // Door frames, posters and handles stand a hand's breadth from the wall.
    const big = bad.filter(([, v]) => v.n > 6);
    ok(!big.length, `${name}: nothing to walk through on ${area.toFixed(0)} m2`);
    for (const [k, v] of big) console.log(`       ${v.n}  ${k}`);
  }

  // ---- Traffic stops for people, and nobody ends up inside a car
  const inside = (p: THREE.Vector3, r = 0.28) =>
    world.city.traffic.some((c) => p.y < c.max.y && Math.hypot(p.x - Math.max(c.min.x, Math.min(p.x, c.max.x)), p.z - Math.max(c.min.z, Math.min(p.z, c.max.z))) < r);
  let honks = 0;
  world.city.hooks.horn = () => honks++;
  let t = 0;
  for (const z of [29.5, 36.5, 28.6, 37.4]) {
    const me = new THREE.Vector3(14, -0.45, z);
    while (world.city.traffic.some((c) => Math.abs((c.min.x + c.max.x) / 2 - me.x) < 12 && Math.abs((c.min.z + c.max.z) / 2 - z) < 2)) world.city.update(1 / 60, (t += 1 / 60), []);
    let hit = 0, near = Infinity;
    for (let i = 0; i < 60 * 60; i++) {
      world.city.update(1 / 60, (t += 1 / 60), [me]);
      if (inside(me)) hit++;
      for (const c of world.city.traffic) if (Math.abs((c.min.z + c.max.z) / 2 - z) < 2) near = Math.min(near, Math.max(c.min.x - me.x, me.x - c.max.x));
    }
    ok(hit === 0 && near < 4, `cars stop for someone standing in the road at z ${z} (closest ${near.toFixed(2)} m)`);
  }
  ok(honks > 0, `waiting drivers sound the horn (${honks})`);
  let passed = 0;
  const xs = world.city.traffic.map((c) => c.min.x);
  for (let i = 0; i < 60 * 40; i++) world.city.update(1 / 60, (t += 1 / 60), []);
  world.city.traffic.forEach((c, i) => Math.abs(c.min.x - xs[i]) > 5 && passed++);
  ok(passed === world.city.traffic.filter((c) => c.enabled).length, `traffic moves on once the road is free (${passed} cars)`);

  // Walk into the side of a stopped car
  const near = () => world.city.traffic.find((c) => Math.abs(c.min.x) < 40);
  while (!near()) world.city.update(1 / 60, (t += 1 / 60), []);
  const car = near()!;
  const body = { pos: new THREE.Vector3((car.min.x + car.max.x) / 2, -0.45, car.min.z - 1), vel: new THREE.Vector3(), radius: 0.3, height: 1.74, grounded: true };
  for (let i = 0; i < 120; i++) moveBody(world.spatial, body, 0, 0.03, -0.45, { stepHeight: 0.25 });
  ok(body.pos.z < car.min.z - 0.28, "a car's side stops the visitor");
  body.pos.set((car.min.x + car.max.x) / 2, -0.45, (car.min.z + car.max.z) / 2);
  const out = freeSpot(world.spatial, body.pos.x, body.pos.y, body.pos.z, 0.3, 1.74);
  ok(!!out && !inside(new THREE.Vector3(out.x, -0.45, out.z)), "someone caught inside a car is let out");

  // ---- People
  const space = new PersonalSpace();
  const other = new THREE.Vector3(0, 0, 6);
  space.people = [other];
  body.pos.set(0, 0, 8);
  let closest = 9;
  for (let i = 0; i < 90; i++) {
    moveBody(world.spatial, body, 0, -1.85 / 60, 0, { stepHeight: 0.25 });
    space.apply(world.spatial, body, 1 / 60, true, 0, { stepHeight: 0.25 });
    closest = Math.min(closest, body.pos.distanceTo(other));
  }
  ok(closest > 0.42, `a person stops the visitor (${closest.toFixed(2)} m)`);
  for (let i = 0; i < 240; i++) {
    moveBody(world.spatial, body, 0, -1.85 / 60, 0, { stepHeight: 0.25 });
    space.apply(world.spatial, body, 1 / 60, true, 0, { stepHeight: 0.25 });
  }
  ok(body.pos.z < 5.5, "someone who keeps pushing gets past");
  if (failed) throw new Error(`${failed} failed`);
}
