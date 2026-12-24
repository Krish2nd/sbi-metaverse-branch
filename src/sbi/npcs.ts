import * as THREE from "three";
import type { World } from "./world";
import type { Job } from "../bank/staff";
import type { Avatar, AvatarLibrary, AnimState } from "./avatar";
import { moveBody, resolveVertical, type PhysicsBody } from "./physics";
import { GY } from "./city";
import type { CitySystem } from "./city";

/** Beyond this range a character stops being drawn at all. */
const CHAR_CULL = 26;
/** Beyond this range a character stops casting shadows. */
const CHAR_SHADOW = 13;

export interface NPC {
  avatar: Avatar;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  body: PhysicsBody;
  yaw: number;
  baseYaw: number;
  role: "staff" | "sitter" | "customer" | "pedestrian" | "guard";
  baseState: AnimState;
  route: THREE.Vector3[];
  timer: number;
  speed: number;
  line: [[number, number], [number, number]] | null;
  lineIdx: number;
  crossPhase: number; // 1 = to the kerb and wait, 2 = crossing on the zebra, 3 = along the footpath
  /** Their own strip of the zebra crossing, so that no two people share a place. */
  laneX: number;
  /** At the place they were going to. A small nudge does not send them back to it. */
  arrived: boolean;
  walking: boolean;
  /** Where they were when they last got on, and how long ago that was. */
  onX: number;
  onZ: number;
  held: number;
  /** Smoothed speed, for the walking animation. */
  pace: number;
  crossFromZ: number;
  crossToZ: number;
  footTargetX: number;
  saluteUntil: number;
  saluteCooldown: number;
  headYaw: number;
  animationTime: number;
  pushX: number;
  pushZ: number;
  groundY: number;
  blocked: number;
  destination: THREE.Vector3;
  shadowCasting: boolean;
  /** Greeting the visitor until then. */
  helloUntil: number;
  /** Speaking to the visitor until then. */
  talkUntil: number;
  /** What a member of staff works on. */
  job?: Job;
}

/** Distance along a ray to an upright person, or null. */
export function rayPerson(origin: THREE.Vector3, dir: THREE.Vector3, feet: THREE.Vector3, height: number): number | null {
  const ox = origin.x - feet.x;
  const oz = origin.z - feet.z;
  const a = dir.x * dir.x + dir.z * dir.z;
  if (a < 1e-6) return null;
  const b = ox * dir.x + oz * dir.z;
  const c = ox * ox + oz * oz - 0.3 * 0.3;
  const disc = b * b - a * c;
  if (disc < 0) return null;
  const t = (-b - Math.sqrt(disc)) / a;
  if (t < 0.2) return null;
  const y = origin.y + dir.y * t - feet.y;
  return y > 0 && y < height ? t : null;
}

export class NPCManager {
  group = new THREE.Group();
  npcs: NPC[] = [];
  private indoorTargets: THREE.Vector3[] = [];
  /** The straight walks outdoors, as x1, z1, x2, z2. */
  lines: [number, number, number, number][] = [];
  private doorTriggers: THREE.Vector3[] = [];

  constructor(world: World, people: AvatarLibrary) {
    const addNPC = (
      female: boolean,
      x: number,
      y: number,
      z: number,
      rotY: number,
      role: NPC["role"],
      state: AnimState,
      seed: number,
      manager = false
    ): NPC => {
      const avatar = people.create({
        role: manager ? "manager" : role === "staff" ? "staff" : role === "guard" ? "security" : "customer",
        female,
        pose: state,
        seat: role === "staff" ? "desk" : role === "sitter" ? "bench" : undefined,
      }, seed);
      avatar.group.position.set(x, y, z);
      avatar.group.rotation.y = rotY;
      this.group.add(avatar.group);
      const pos = new THREE.Vector3(x, y, z);
      const vel = new THREE.Vector3();
      const npc: NPC = {
        avatar,
        pos,
        vel,
        body: { pos, vel, radius: 0.26, height: 1.7, grounded: true },
        yaw: rotY,
        baseYaw: rotY,
        role,
        baseState: state,
        route: [],
        timer: (seed % 7) * 1.2 + 1,
        speed: 1.25 + (seed % 5) * 0.12,
        line: null,
        lineIdx: 0,
        crossPhase: 1,
        laneX: x,
        arrived: false,
        walking: false,
        onX: x,
        onZ: z,
        held: 0,
        pace: 0,
        crossFromZ: 24.5,
        crossToZ: 41.5,
        footTargetX: 4,
        saluteUntil: 0,
        saluteCooldown: 2,
        headYaw: 0,
        animationTime: (seed % 13) / 240,
        pushX: 0,
        pushZ: 0,
        groundY: y,
        blocked: 0,
        destination: new THREE.Vector3(x, y, z),
        shadowCasting: true,
        helloUntil: 0,
        talkUntil: 0,
      };
      this.npcs.push(npc);
      if (role !== "staff" && role !== "sitter") this.doorTriggers.push(pos);
      return npc;
    };

    // 1) Staff from exact chair posts in world
    world.staffPosts.forEach((sp, i) => {
      const n = addNPC(
        sp.female ?? i % 2 === 0,
        sp.x,
        sp.y,
        sp.z,
        sp.rotY,
        "staff",
        sp.state === "type" ? "type" : "sit",
        i,
        sp.style === "manager"
      );
      n.job = sp.job;
    });

    // 2) Security guards (inside lobby near security arch and outside porch)
    addNPC(true, 2.3, 0, 6.8, 0, "guard", "idle", 30);
    addNPC(false, -4.6, 0, 13.3, Math.PI / 2, "guard", "idle", 31);

    // 3) Seated customers on lounge benches (sit pose with feet on floor, buttocks on 0.45m cushion)
    const seats = [world.loungeSeats[0], world.loungeSeats[4], world.loungeSeats[8], world.loungeSeats[11]].filter(Boolean);
    seats.forEach((s, i) => {
      const nx = s.x + (Math.abs(s.rotY - Math.PI / 2) < 0.1 ? 0.04 : 0);
      addNPC(i % 2 === 0, nx, 0, s.z, s.rotY, "sitter", "sit", 50 + i);
    });

    // 4) Roaming indoor customers on Ground Floor (A* routes avoiding furniture)
    this.indoorTargets = [
      new THREE.Vector3(3.8, 0, 8.8),
      new THREE.Vector3(-3.2, 0, 2.4),
      new THREE.Vector3(14.6, 0, -5.1),
      new THREE.Vector3(17.4, 0, 4.85),
      new THREE.Vector3(-5.8, 0, 6.5),
      new THREE.Vector3(14.8, 0, 9.8),
      new THREE.Vector3(-12.6, 0, -6.8),
      new THREE.Vector3(10.6, 0, -6.4),
    ];
    for (let i = 0; i < 5; i++) {
      const s = this.indoorTargets[i];
      const n = addNPC(i % 2 === 1, s.x + 0.8, 0, s.z + 0.5, 0, "customer", "idle", 70 + i);
      n.timer = 2 + i * 2.4;
    }

    // 5) Pedestrians strolling on straight clear sidewalk segments (outdoors, ground at GY)
    const pedLines: [number, number, number, number][] = [
      [-19, 24.55, -4, 24.55],
      [6, 24.55, 21, 24.55],
      [21.1, -9, 21.1, 13.5],
      [-22.0, -8.5, -22.0, 8.5],
      [-10, -18.0, 10, -18.0],
      [35.2, -20, 35.2, 20],
    ];
    this.lines = pedLines;
    pedLines.forEach(([x1, z1, x2, z2], i) => {
      const n = addNPC(i % 2 === 1, x1, GY, z1, Math.atan2(x2 - x1, z2 - z1), "pedestrian", "walk", 100 + i);
      n.line = [
        [x1, z1],
        [x2, z2],
      ];
    });

    // 6) Zebra-crossing pedestrians who WAIT on the kerb until pedestrian signal turns green
    for (let i = 0; i < 4; i++) {
      const goingNorth = i % 2 === 0;
      const startZ = goingNorth ? 41.6 - i : 24.6 + i * 0.8;
      // Side-by-side lane offsets: two people sharing one zebra line otherwise
      // walk into each other from behind, since they cross the same strip.
      const laneX = -1.8 + i * 1.2;
      const n = addNPC(i % 2 === 1, laneX, GY, startZ, goingNorth ? Math.PI : 0, "pedestrian", "idle", 130 + i);
      n.crossFromZ = goingNorth ? 41.5 : 24.6;
      n.crossToZ = goingNorth ? 24.6 : 41.5;
      n.crossPhase = 1;
      n.timer = i * 1.5;
      n.footTargetX = [-4.4, -7.2, 7.2, 4.4][i];
    }
  }

  private now = 0;

  /** The person a ray meets first, within `far` metres. */
  pick(origin: THREE.Vector3, dir: THREE.Vector3, far: number): { person: NPC; distance: number } | null {
    let best: { person: NPC; distance: number } | null = null;
    for (const n of this.npcs) {
      const d = rayPerson(origin, dir, n.pos, n.role === "staff" || n.role === "sitter" ? 1.35 : 1.75);
      if (d !== null && d < (best?.distance ?? far)) best = { person: n, distance: d };
    }
    return best;
  }

  /** The person who does a job in this branch. */
  at(job: Job): NPC | undefined {
    return this.npcs.find((n) => n.job === job);
  }
  /** A member of staff speaks, with their hands too. */
  talk(person: NPC, seconds: number): void {
    person.helloUntil = 0;
    person.talkUntil = this.now + seconds;
  }

  /** Someone turns to the visitor and greets them. */
  greet(person: NPC): void {
    person.helloUntil = this.now + 3.2;
    if (person.role === "guard") person.saluteUntil = this.now + 2.6;
  }

  /** Everyone standing close by waves back. */
  greetNear(p: THREE.Vector3, reach = 6): number {
    let n = 0;
    for (const o of this.npcs) {
      if (Math.abs(o.pos.y - p.y) > 1.5 || o.pos.distanceTo(p) > reach) continue;
      this.greet(o);
      n++;
    }
    return n;
  }

  get triggers(): THREE.Vector3[] {
    return this.doorTriggers;
  }

  update(dt: number, t: number, playerPos: THREE.Vector3, world: World, city: CitySystem, viewer = playerPos): void {
    this.now = t;
    for (let i = 0; i < this.npcs.length; i++) {
      const n = this.npcs[i];
      const prevX = n.pos.x, prevZ = n.pos.z;
      let state: AnimState = n.baseState;
      n.timer -= dt;
      n.headYaw *= 0.94;

      const hello = t < n.helloUntil;
      const talking = t < n.talkUntil;
      // People on a chair stay on it and wave from there.
      n.avatar.arms = n.role !== "staff" && n.role !== "sitter" ? null : hello ? "wave" : talking ? "talk" : null;
      const facing = Math.atan2(playerPos.x - n.pos.x, playerPos.z - n.pos.z);
      if (hello && (n.role === "customer" || (n.role === "pedestrian" && n.crossPhase !== 2))) {
        // Stops for a moment, turns round and waves
        n.yaw = facing;
        state = "wave";
      } else if (n.role === "staff") {
        const d = Math.hypot(n.pos.x - playerPos.x, n.pos.z - playerPos.z);
        if (hello || talking || (d < 3.6 && Math.abs(n.pos.y - playerPos.y) < 2.0)) {
          state = "sit";
          const want = Math.atan2(playerPos.x - n.pos.x, playerPos.z - n.pos.z);
          let diff = want - n.baseYaw;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          n.headYaw = Math.max(-0.75, Math.min(0.75, diff));
        }
      } else if (n.role === "sitter") {
        state = "sit";
        if (hello) n.headYaw = Math.max(-0.75, Math.min(0.75, Math.atan2(Math.sin(facing - n.baseYaw), Math.cos(facing - n.baseYaw))));
      } else if (n.role === "guard") {
        state = "idle";
        const d = Math.hypot(n.pos.x - playerPos.x, n.pos.z - playerPos.z);
        if (d < 3.0 && Math.abs(n.pos.y - playerPos.y) < 2 && n.saluteCooldown <= 0) {
          n.saluteUntil = t + 1.8;
          n.saluteCooldown = 10;
        }
        n.saluteCooldown -= dt;
        if (t < n.saluteUntil) state = "wave";
      } else if (n.role === "customer") {
        // Two people face to face in a narrow gap: after a while one turns round and goes elsewhere.
        if (!n.route.length || Math.hypot(n.pos.x - n.onX, n.pos.z - n.onZ) > 0.4) {
          n.onX = n.pos.x;
          n.onZ = n.pos.z;
          n.held = -Math.random() * 1.5;
        } else if ((n.held += dt) > 2) {
          n.held = -2;
          const hx = Math.sin(n.yaw), hz = Math.cos(n.yaw);
          const back = this.indoorTargets.filter((c) => (c.x - n.pos.x) * hx + (c.z - n.pos.z) * hz < -1);
          const to = back[Math.floor(Math.random() * back.length)] ?? this.indoorTargets[Math.floor(Math.random() * this.indoorTargets.length)];
          n.destination = to;
          n.route = world.nav.pathOn(world.nav.floorOf(n.pos.y), n.pos, to);
        }
        if (n.route.length > 0) {
          const target = n.route[0];
          const dx = target.x - n.pos.x,
            dz = target.z - n.pos.z,
            d = Math.hypot(dx, dz);
          if (d < 0.45) {
            n.route.shift();
            n.blocked = 0;
          } else {
            const stepX = (dx / d) * n.speed * dt,
              stepZ = (dz / d) * n.speed * dt;
            const bx = n.pos.x,
              bz = n.pos.z;
            moveBody(world.spatial, n.body, stepX, stepZ, n.groundY, { stepHeight: 0.25, snapDown: 0.35 });
            resolveVertical(world.spatial, n.body, dt, n.groundY, { stepHeight: 0.25, snapDown: 0.35 });
            const gained = Math.hypot(n.pos.x - bx, n.pos.z - bz);
            if (gained > Math.max(1e-4, n.speed * dt * 0.25)) {
              state = "walk";
              n.yaw = Math.atan2(dx, dz);
              n.blocked = 0;
            } else {
              // Blocked: re-route around the obstruction instead of discarding
              // the waypoint and cutting the corner through furniture.
              n.blocked += dt;
              if (n.blocked > 0.45) {
                n.blocked = 0;
                n.route = world.nav.pathOn(world.nav.floorOf(n.pos.y), n.pos, n.destination);
                if (n.route.length === 0) n.route = [];
              }
            }
          }
        } else if (n.timer <= 0) {
          // Choose the least crowded goal so the crowd spreads across the hall
          // instead of everyone converging on the same kiosk.
          let dest = this.indoorTargets[0];
          let best = Infinity;
          for (const c of this.indoorTargets) {
            const gap = Math.hypot(c.x - n.pos.x, c.z - n.pos.z);
            if (gap < 2.5) continue;
            let crowd = 0;
            for (const o of this.npcs) {
              if (o === n || o.role !== "customer") continue;
              // Also those who are on their way there
              if (Math.min(Math.hypot(o.pos.x - c.x, o.pos.z - c.z), Math.hypot(o.destination.x - c.x, o.destination.z - c.z)) < 1.6) crowd++;
            }
            const score = gap * 0.08 + crowd * 3.5;
            if (score < best) {
              best = score;
              dest = c;
            }
          }
          n.destination = dest;
          n.route = world.nav.pathOn(world.nav.floorOf(n.pos.y), n.pos, dest);
          n.timer = 6 + Math.random() * 7;
        }
      } else if (n.role === "pedestrian") {
        if (n.line) {
          const end = n.line[n.lineIdx];
          if (this.walkTo(n, end[0], end[1], n.speed, dt, world)) n.lineIdx = n.lineIdx === 0 ? 1 : 0;
          state = "walk";
        } else if (n.crossPhase === 1) {
          // To their own place at the kerb, where they face the road and wait for the green man
          if (!this.walkTo(n, n.laneX, n.crossFromZ, n.speed, dt, world)) state = "walk";
          else {
            n.yaw = Math.atan2(0, n.crossToZ - n.crossFromZ);
            state = "idle";
            if (n.timer <= 0 && city.pedestrianGo()) {
              n.crossPhase = 2;
              n.arrived = false;
            }
          }
        } else if (n.crossPhase === 2) {
          state = "walk";
          if (this.walkTo(n, n.laneX, n.crossToZ, 1.85, dt, world)) {
            [n.crossFromZ, n.crossToZ] = [n.crossToZ, n.crossFromZ];
            n.crossPhase = 3;
            n.arrived = false;
            n.timer = 14 + Math.random() * 16;
          }
        } else {
          // A look at the shops or the bank, out of the way of others, before crossing back
          if (!this.walkTo(n, n.footTargetX, n.crossFromZ + (n.crossFromZ > 33 ? -0.5 : 0.9), n.speed, dt, world)) state = "walk";
          else {
            n.yaw = n.crossFromZ > 33 ? 0 : Math.PI;
            state = "idle";
          }
          if (n.timer <= 0) {
            n.crossPhase = 1;
            n.arrived = false;
            n.timer = 0;
          }
        }
      }
      n.walking = state === "walk";

      if (dt > 0) n.pace += (Math.hypot(n.pos.x - prevX, n.pos.z - prevZ) / dt - n.pace) * (1 - Math.exp(-dt * 9));
      n.avatar.group.position.copy(n.pos);
      const rotation = n.yaw - n.avatar.group.rotation.y;
      n.avatar.group.rotation.y += Math.atan2(Math.sin(rotation), Math.cos(rotation)) * (1 - Math.exp(-dt * 10));

      // Level of detail: a skinned character costs real GPU time even when it
      // covers a few pixels, and there are dozens of them spread across the
      // campus. Hide what is far away, drop shadow casting beyond the near
      // range, and slow the pose refresh with distance.
      const distSq = n.pos.distanceToSquared(viewer);
      const dist = Math.sqrt(distSq);
      n.avatar.group.visible = dist < CHAR_CULL;
      const castShadows = dist < CHAR_SHADOW;
      if (n.avatar.group.visible) {
        const poseInterval = distSq < 225 ? 0 : distSq < 1225 ? 1 / 20 : 1 / 10;
        n.animationTime += dt;
        if (n.animationTime >= poseInterval) {
          n.avatar.update(state === "walk" && n.pace < 0.18 ? "idle" : state, t, n.animationTime, n.headYaw, n.pace);
          n.animationTime = 0;
        }
        if (n.shadowCasting !== castShadows) {
          n.shadowCasting = castShadows;
          for (const mesh of n.avatar.meshes) mesh.castShadow = castShadows;
        }
      }
    }

    this.separate(dt, world);
  }

  /** One step towards a point. True once they are there, and until they are pushed well away. */
  private walkTo(n: NPC, x: number, z: number, speed: number, dt: number, world: World): boolean {
    const dx = x - n.pos.x, dz = z - n.pos.z;
    const d = Math.hypot(dx, dz);
    if (d < (n.arrived ? 1.1 : 0.3)) {
      n.arrived = true;
      return true;
    }
    n.arrived = false;
    const step = Math.min(d, speed * dt);
    moveBody(world.spatial, n.body, (dx / d) * step, (dz / d) * step, n.groundY, { stepHeight: 0.2, snapDown: 0.3 });
    n.pos.y = n.groundY;
    n.yaw = Math.atan2(dx, dz);
    return false;
  }

  /** Someone who walks towards a person steps to one side, the same side for both, so they pass. */
  private passBy(n: NPC, toX: number, toZ: number, d: number): void {
    if (!n.walking) return;
    const hx = Math.sin(n.yaw), hz = Math.cos(n.yaw);
    const ahead = (toX * hx + toZ * hz) / d;
    if (ahead < 0.35) return;
    // How far the other is to the left. Straight ahead counts as left: everyone keeps right.
    const left = toX * hz - toZ * hx;
    const side = left > -0.12 ? -1 : 1;
    const push = 0.085 * ahead * Math.min(1, (1.25 - d) * 2);
    n.pushX += hz * side * push;
    n.pushZ -= hx * side * push;
  }

  /**
   * Local avoidance. Nothing here stops a character from moving; it nudges
   * overlaps apart so bodies never interpenetrate, and makes walkers step
   * around the visitor and the guide instead of walking straight through them.
   * Seated staff and customers are pushed only by direct overlap, so queues
   * and crowds still flow.
   */
  private separate(dt: number, world: World): void {
    const R = 0.72; // shoulder-to-shoulder clearance between two bodies
    const NEAR = 1.15; // from here on, someone who walks starts to step aside
    const mobile: NPC[] = [];
    for (const n of this.npcs) {
      n.pushX = 0;
      n.pushZ = 0;
      if (n.role !== "staff" && n.role !== "sitter") mobile.push(n);
    }
    // Body-to-body: split the overlap between the pair.
    for (let i = 0; i < this.npcs.length; i++) {
      const a = this.npcs[i];
      for (let j = i + 1; j < this.npcs.length; j++) {
        const b = this.npcs[j];
        if (Math.abs(a.pos.y - b.pos.y) > 1.6) continue;
        const dx = a.pos.x - b.pos.x;
        const dz = a.pos.z - b.pos.z;
        const d2 = dx * dx + dz * dz;
        if (d2 >= NEAR * NEAR || d2 < 1e-6) continue;
        const d = Math.sqrt(d2);
        // Those on a chair are part of the furniture, which routes already lead around.
        if (b.role !== "staff" && b.role !== "sitter") this.passBy(a, -dx, -dz, d);
        if (a.role !== "staff" && a.role !== "sitter") this.passBy(b, dx, dz, d);
        // Two people who stand still come to rest a little closer, instead of trembling at the limit.
        const over = R - d - (a.walking || b.walking ? 0 : 0.06);
        if (over <= 0) continue;
        // Whoever walks makes room for whoever stands.
        const share = a.walking === b.walking ? 0.5 : a.walking ? 0.9 : 0.1;
        const px = (dx / d) * over;
        const pz = (dz / d) * over;
        if (a.role !== "staff" && a.role !== "sitter") { a.pushX += px * share; a.pushZ += pz * share; }
        if (b.role !== "staff" && b.role !== "sitter") { b.pushX -= px * (1 - share); b.pushZ -= pz * (1 - share); }
      }
    }
    // Keep clear of the visitor and the guide.
    for (const n of mobile) {
      for (const other of this.obstacles) {
        const dx = n.pos.x - other.x;
        const dz = n.pos.z - other.z;
        const d2 = dx * dx + dz * dz;
        if (Math.abs(n.pos.y - other.y) > 1.6 || d2 >= NEAR * NEAR || d2 < 1e-6) continue;
        const d = Math.sqrt(d2);
        this.passBy(n, -dx, -dz, d);
        const over = R - d - (n.walking ? 0 : 0.06);
        if (over <= 0) continue;
        n.pushX += (dx / d) * over;
        n.pushZ += (dz / d) * over;
      }
    }
    // Relaxation passes: the first moves most of the overlap, later ones settle
    // pairs that were pushed into each other's path.
    for (let pass = 0; pass < 3; pass++) {
      for (const n of mobile) {
        if (n.pushX === 0 && n.pushZ === 0) continue;
        moveBody(world.spatial, n.body, n.pushX * dt * 14, n.pushZ * dt * 14, n.groundY, {
          stepHeight: 0.22,
          snapDown: 0.3,
        });
        resolveVertical(world.spatial, n.body, dt, n.groundY, { stepHeight: 0.22, snapDown: 0.3 });
        if (pass < 2) {
          n.pushX *= 0.3;
          n.pushZ *= 0.3;
        } else {
          n.pushX = 0;
          n.pushZ = 0;
        }
      }
    }
  }

  /** Characters the crowd must not walk through. Updated each frame. */
  setObstacles(points: THREE.Vector3[]): void {
    this.obstacles = points;
  }

  private obstacles: THREE.Vector3[] = [];
}
