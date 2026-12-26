import * as THREE from "three";
import type { World } from "./world";
import type { Job } from "../bank/staff";
import type { Avatar, AvatarLibrary, AnimState } from "./avatar";
import { moveBody, resolveVertical, type PhysicsBody } from "./physics";
import { GY } from "./city";
import type { Seat } from "./types";
import type { CitySystem } from "./city";

/** Beyond this range a character stops being drawn at all. */
const CHAR_CULL = 26;
/** Where customers stand at the counters, and in front of the token machine. */
const COUNTER_X = 15.45;
const BAYS = [-7.3, -5.1, -2.9, -0.7];
/** Where they are between two visits, down the street on both sides. */
const AWAY = [[-20, 21.6], [-16.5, 22.4], [-12.5, 21.4], [13, 21.4], [16.5, 22.4], [20, 21.6]];
const TOKEN = [3.6, 9.35] as const;
/** Desks with papers to stamp. */
const STAMPERS: ReadonlySet<Job> = new Set(["acc_open", "loan", "cservice", "insur", "credit", "cash", "ops"] as Job[]);
/** People on the other storey are mostly hidden by the floor between. */
const FLOOR_CULL = 15;
/** Beyond this range a character stops casting shadows. */
const CHAR_SHADOW = 13;

/** Umbrella colours, one shared material each. */
const UMBRELLA_COLOURS = [0x1c2733, 0x3a0f14, 0x14261c, 0x2b2140, 0x101418];
const umbrellaMats = new Map<number, THREE.MeshStandardMaterial>();
const umbrellaPoleMat = new THREE.MeshStandardMaterial({ color: 0x2a2d33, roughness: 0.45, metalness: 0.6 });
const umbrellaCanopyGeo = new THREE.ConeGeometry(0.64, 0.24, 10, 1, true);
const umbrellaPoleGeo = new THREE.CylinderGeometry(0.011, 0.011, 1.18, 6).translate(0, 0.59, 0);
const umbrellaTipGeo = new THREE.CylinderGeometry(0.008, 0.008, 0.17, 6).translate(0, 0.085, 0);

/**
 * A handheld umbrella in avatar space (+z ahead, feet at the origin): the
 * pole rises from the right hand and leans in over the head; the canopy sits
 * above it, tipped slightly forward.
 */
export function makeUmbrella(hex: number): THREE.Group {
  let mat = umbrellaMats.get(hex);
  if (!mat) {
    mat = new THREE.MeshStandardMaterial({ color: hex, roughness: 0.9, side: THREE.DoubleSide });
    umbrellaMats.set(hex, mat);
  }
  const g = new THREE.Group();
  g.name = "umbrella";
  g.position.set(-0.27, 0.92, 0.16);
  const pole = new THREE.Mesh(umbrellaPoleGeo, umbrellaPoleMat);
  pole.rotation.z = -0.14; // top leans in toward the head (the hand is at -x)
  const canopy = new THREE.Mesh(umbrellaCanopyGeo, mat);
  canopy.position.set(0.17, 1.08, 0.03);
  canopy.castShadow = true;
  const tip = new THREE.Mesh(umbrellaTipGeo, umbrellaPoleMat);
  tip.position.set(0.185, 1.19, 0.03);
  tip.rotation.z = -0.14;
  g.add(pole, canopy, tip);
  g.rotation.x = 0.15; // tipped forward, into the rain
  g.visible = false;
  return g;
}

/** What a customer has come to do: a token, a seat, a counter, and home again. */
interface Errand {
  step: "token" | "seat" | "wait" | "counter" | "served" | "leave" | "away";
  goal: THREE.Vector3;
  until: number;
  ticket: number;
  seat: Seat | null;
  bay: number;
}

export interface NPC {
  errand?: Errand;
  /** On a chair for now. */
  seated?: boolean;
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
  /** Their umbrella, up only outdoors in the rain. */
  umbrella?: THREE.Group;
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

/** On a chair or at a post: others go round them. */
const fixed = (n: NPC): boolean => n.role === "staff" || n.role === "sitter" || !!n.seated;

export class NPCManager {
  group = new THREE.Group();
  npcs: NPC[] = [];
  private indoorTargets: THREE.Vector3[] = [];
  /** The guard at the door welcomes someone who comes in. */
  onWelcome: () => void = () => {};
  private welcomed = -Infinity;
  /** Small things in the hands of people at work. */
  private readonly tools: { who: NPC; notes: THREE.Mesh; stamp: THREE.Mesh }[] = [];
  /** It is raining: everyone who is out opens their umbrella. */
  raining = false;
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
        seat: role === "staff" && state !== "talk" ? "desk" : role === "sitter" ? "bench" : undefined,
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
      if (role === "customer") this.doorTriggers.push(pos);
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
        sp.state === "type" ? "type" : sp.state === "stand" ? "talk" : "sit",
        i,
        sp.style === "manager"
      );
      n.job = sp.job;
    });

    // 2) Security guards (inside lobby near security arch and outside porch)
    addNPC(true, 2.3, 0, 6.8, 0, "guard", "idle", 30);
    addNPC(false, -2.95, 0, 13.0, 0, "guard", "idle", 31);

    // 3) Seated customers on lounge benches (sit pose with feet on floor, buttocks on 0.45m cushion)
    world.sitters.forEach((s, i) => {
      const nx = s.x + (Math.abs(s.rotY - Math.PI / 2) < 0.1 ? 0.04 : 0);
      addNPC(i % 2 === 0, nx, s.y, s.z, s.rotY, "sitter", "sit", 50 + i);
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
    // The day has already begun: one is at a counter, two wait, one takes a token, one is on the way.
    this.benches = world.seats.filter((s) => s.pos.y < 0.1 && !s.taken && world.loungeSeats.some((l) => Math.hypot(l.x - s.pos.x, l.z - s.pos.z) < 0.3));
    const begin: [Errand["step"], number, number][] = [["served", COUNTER_X, BAYS[1]], ["seat", -5.4, 2.2], ["token", 3.6, 7.0], ["seat", -8.6, 0.9], ["token", 1.6, 19.2]];
    begin.forEach(([step, x, z], i) => {
      const n = addNPC(i % 2 === 1, x, z > 12 ? GY : 0, z, 0, "customer", "idle", 70 + i);
      n.groundY = GY;
      n.errand = { step, goal: new THREE.Vector3(x, 0, z), until: 9, ticket: 0, seat: null, bay: step === "served" ? 1 : -1 };
      if (step === "seat") {
        n.errand.ticket = world.takeTicket();
        this.findSeat(n, []);
      } else if (step === "token") n.errand.goal.set(TOKEN[0], 0, TOKEN[1]);
    });

    // Visitors upstairs walk between the lounge, the cabins and the desks
    const upstairs = [[-9.2, 0.2], [-3.4, -6.6], [6.4, -7.0], [15.4, 1.0], [13.6, 7.2], [-6.2, 4.6], [3.0, 10.4], [-16.2, 1.2]].map(([x, z]) => new THREE.Vector3(x, 5.1, z));
    this.indoorTargets.push(...upstairs);
    for (let i = 0; i < 2; i++) {
      const s = upstairs[i * 3];
      const n = addNPC(i === 0, s.x, 5.1, s.z, 0, "customer", "idle", 76 + i);
      n.timer = 2 + i * 3;
    }

    // Notes and stamps
    const paper = new THREE.MeshStandardMaterial({ color: 0xb9a7c9, roughness: 0.8 });
    const wood = new THREE.MeshStandardMaterial({ color: 0x5a3820, roughness: 0.5 });
    const pack = new THREE.BoxGeometry(0.15, 0.012, 0.068).rotateX(-0.7);
    const seal = new THREE.CylinderGeometry(0.013, 0.024, 0.085, 10);
    for (const who of this.npcs)
      if (who.job && (/^teller/.test(who.job) || STAMPERS.has(who.job))) {
        const notes = new THREE.Mesh(pack, paper), stamp = new THREE.Mesh(seal, wood);
        notes.visible = stamp.visible = false;
        who.avatar.group.add(notes, stamp);
        this.tools.push({ who, notes, stamp });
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

    // Remember everyone exactly as they stood at first, for "start over".
    this.homes = this.npcs.map((n) => ({
      pos: n.pos.clone(),
      yaw: n.yaw,
      groundY: n.groundY,
      timer: n.timer,
      lineIdx: n.lineIdx,
      crossPhase: n.crossPhase,
      crossFromZ: n.crossFromZ,
      crossToZ: n.crossToZ,
      footTargetX: n.footTargetX,
      laneX: n.laneX,
      arrived: n.arrived,
      destination: n.destination.clone(),
      errand: n.errand ? { ...n.errand, goal: n.errand.goal.clone() } : undefined,
    }));
  }

  private now = 0;
  private benches: Seat[] = [];
  private homes: {
    pos: THREE.Vector3;
    yaw: number;
    groundY: number;
    timer: number;
    lineIdx: number;
    crossPhase: number;
    crossFromZ: number;
    crossToZ: number;
    footTargetX: number;
    laneX: number;
    arrived: boolean;
    destination: THREE.Vector3;
    errand?: Errand;
  }[] = [];

  /** Everyone back at their post, their bench or their kerb, as at the very start. */
  reset(): void {
    for (const n of this.npcs) if (n.errand?.seat) n.errand.seat.taken = false;
    this.npcs.forEach((n, i) => {
      const h = this.homes[i];
      if (!h) return;
      n.pos.copy(h.pos);
      n.vel.set(0, 0, 0);
      n.yaw = n.baseYaw = h.yaw;
      n.groundY = h.groundY;
      n.timer = h.timer;
      n.route = [];
      n.destination.copy(h.destination);
      n.lineIdx = h.lineIdx;
      n.crossPhase = h.crossPhase;
      n.crossFromZ = h.crossFromZ;
      n.crossToZ = h.crossToZ;
      n.footTargetX = h.footTargetX;
      n.laneX = h.laneX;
      n.arrived = h.arrived;
      n.walking = false;
      n.seated = false;
      n.pace = 0;
      n.held = 0;
      n.blocked = 0;
      n.pushX = n.pushZ = 0;
      n.saluteUntil = 0;
      n.helloUntil = 0;
      n.talkUntil = 0;
      n.headYaw = 0;
      n.errand = h.errand ? { ...h.errand, goal: h.errand.goal.clone() } : undefined;
      n.avatar.group.position.copy(n.pos);
      n.avatar.group.rotation.set(0, n.yaw, 0);
    });
    this.welcomed = -Infinity;
  }

  /** Sends someone to a free waiting seat, away from `others`. False when there is none. */
  private findSeat(n: NPC, others: readonly THREE.Vector3[]): boolean {
    const e = n.errand!;
    if (e.seat) e.seat.taken = false; // give back any earlier pick before reserving the next
    const free = this.benches.filter((s) => !s.taken && !s.noSit && !others.some((p) => p.distanceToSquared(s.pos) < 0.8));
    e.seat = free[Math.floor(Math.random() * free.length)] ?? null;
    if (e.seat) {
      // Reserved from this moment on, so nobody takes it while they walk there.
      e.seat.taken = true;
      e.goal.set(e.seat.pos.x + Math.sin(e.seat.rotY) * 0.66, 0, e.seat.pos.z + Math.cos(e.seat.rotY) * 0.66);
    }
    return !!e.seat;
  }

  /** They get up and stand in front of their seat. */
  private rise(n: NPC): void {
    const e = n.errand!;
    if (n.seated && e.seat) {
      n.pos.set(e.seat.pos.x + Math.sin(e.seat.rotY) * 0.62, 0, e.seat.pos.z + Math.cos(e.seat.rotY) * 0.62);
      e.seat.taken = false;
    }
    n.seated = false;
    e.seat = null;
  }

  /** The next thing a customer does, once they have arrived. Gives back what the body does meanwhile. */
  private errandStep(n: NPC, t: number, world: World, visitor: THREE.Vector3): AnimState {
    const e = n.errand!;
    if (e.step === "token") {
      // A short line, one behind the other
      const mine = Math.hypot(n.pos.x - TOKEN[0], n.pos.z - TOKEN[1]);
      let place = 0;
      if (mine < 5) for (const o of this.npcs) if (o !== n && o.errand?.step === "token" && Math.hypot(o.pos.x - TOKEN[0], o.pos.z - TOKEN[1]) < mine) place++;
      e.goal.set(TOKEN[0] - place * 0.35, 0, TOKEN[1] - place * 0.95);
      if (place) e.until = 0;
    }
    const here = Math.hypot(n.pos.x - e.goal.x, n.pos.z - e.goal.z);
    if (e.step !== "wait" && here > (e.step === "token" ? 0.6 : e.step === "leave" || e.step === "away" ? 2 : 0.95)) {
      // Not there yet: look for the way again, now and then
      if (n.timer <= 0) {
        n.destination.copy(e.goal);
        n.route = world.nav.pathOn(world.nav.floorOf(n.pos.y), n.pos, e.goal);
        n.timer = 1.5 + Math.random();
      }
      e.until = 0;
      return "idle";
    }
    if (!e.until) e.until = t + { token: 3, seat: 0.3, wait: 0, counter: 0.4, served: 0, leave: 1, away: 18 + Math.random() * 30 }[e.step];
    switch (e.step) {
      case "token":
        n.yaw = Math.atan2(3.8 - n.pos.x, 10.6 - n.pos.z);
        if (t < e.until || e.goal.x !== TOKEN[0]) break;
        e.ticket = world.takeTicket();
        e.step = "seat";
        e.until = 0;
        if (!this.findSeat(n, this.obstacles)) e.goal.set(-4.6 + Math.random(), 0, -1 + Math.random() * 2);
        break;
      case "seat": {
        if (t < e.until) break;
        const s = e.seat;
        if (s && this.obstacles.some((p) => p.distanceToSquared(s.pos) < 0.5)) { // taken is already ours (reserved in findSeat); only a body on the seat sends them elsewhere
          e.until = 0;
          if (this.findSeat(n, this.obstacles)) break;
        }
        if (e.seat) {
          n.seated = true;
          e.seat.taken = true;
          n.pos.copy(e.seat.pos);
          n.yaw = e.seat.rotY;
        }
        e.step = "wait";
        e.until = t + 5;
        break;
      }
      case "wait": {
        if (t < e.until || world.serving < e.ticket) return n.seated ? "sit" : "idle";
        // A counter that is free, and where the visitor is not
        const bay = BAYS.findIndex((z, i) => !this.npcs.some((o) => o !== n && o.errand && o.errand.bay === i) && Math.hypot(visitor.x - COUNTER_X, visitor.z - z) > 1.9);
        if (bay < 0) return n.seated ? "sit" : "idle";
        this.rise(n);
        e.bay = bay;
        e.step = "counter";
        e.until = 0;
        e.goal.set(COUNTER_X, 0, BAYS[bay]);
        n.timer = 0;
        break;
      }
      case "counter":
        if (t < e.until) break;
        e.step = "served";
        e.until = t + 16 + Math.random() * 14;
        break;
      case "served": {
        n.yaw = Math.PI / 2;
        n.avatar.arms = null; // being served: hands down, attention on the teller
        // Makes room when the visitor comes to this counter
        if (Math.hypot(visitor.x - n.pos.x, visitor.z - n.pos.z) < 1.7) e.until = Math.min(e.until, t + 2.5);
        if (t < e.until) break;
        e.bay = -1;
        e.step = "leave";
        e.until = 0;
        e.goal.set(Math.random() > 0.5 ? 2 + Math.random() * 2 : -4 + Math.random() * 2, GY, 17.4);
        break;
      }
      case "leave":
        if (t < e.until) break;
        e.step = "away";
        e.until = 0;
        {
          const free = AWAY.filter(([x]) => !this.npcs.some((o) => o !== n && o.errand?.step === "away" && o.errand.goal.x === x));
          const [x, z] = free[Math.floor(Math.random() * free.length)];
          e.goal.set(x, GY, z);
        }
        break;
      case "away":
        if (t < e.until) break;
        e.step = "token";
        e.until = 0;
        e.goal.set(TOKEN[0], 0, TOKEN[1]);
        break;
    }
    return "idle";
  }

  /** What someone at a desk is busy with. Tellers do more while a customer stands in front of them. */
  private deskWork(n: NPC, t: number): "type" | "stamp" | "count" | null {
    const teller = n.job && /^teller(\d)/.exec(n.job);
    const busy = teller && this.npcs.some((o) => o.errand?.step === "served" && o.errand.bay === Number(teller[1]) - 1);
    const k = Math.floor((t + n.avatar.group.id * 3.1) / (busy ? 4 : 6)) % 6;
    if (teller) return (busy ? (["type", "count", "stamp", "type", "count", "stamp"] as const) : ([null, "type", "count", null, "type", null] as const))[k];
    if (n.job && STAMPERS.has(n.job)) return (["type", "type", "stamp", "type", null, "stamp"] as const)[k];
    return n.baseState === "type" ? "type" : null;
  }

  /** The person a ray meets first, within `far` metres. */
  pick(origin: THREE.Vector3, dir: THREE.Vector3, far: number): { person: NPC; distance: number } | null {
    let best: { person: NPC; distance: number } | null = null;
    for (const n of this.npcs) {
      const d = rayPerson(origin, dir, n.pos, (n.role === "staff" && n.baseState !== "talk") || n.role === "sitter" || n.seated ? 1.35 : 1.75);
      if (d !== null && d < (best?.distance ?? far)) best = { person: n, distance: d };
    }
    return best;
  }

  /** The person who does a job in this branch. */
  at(job: Job): NPC | undefined {
    return this.npcs.find((n) => n.job === job);
  }
  /** A member of staff speaks, with their hands too. */
  talk(person: NPC, seconds: number, text = ""): void {
    person.helloUntil = 0;
    person.talkUntil = this.now + seconds;
    if (text) person.avatar.speak(text, this.now, seconds);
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
      n.avatar.arms =
        n.role !== "staff" && n.role !== "sitter" && !n.seated
          ? null
          : hello
            ? n.role === "staff" || n.role === "sitter"
              ? "namaste"
              : "wave"
            : talking
              ? "talk"
              : null;
      // Out in the rain the right hand holds the umbrella (unless waving hello).
      if (
        this.raining && !hello && !n.seated &&
        (n.role === "pedestrian" || n.role === "guard" || n.role === "customer") &&
        (Math.abs(n.pos.x) > 20.4 || n.pos.z > 14.2 || n.pos.z < -14.4)
      )
        n.avatar.arms = "hold";
      const facing = Math.atan2(playerPos.x - n.pos.x, playerPos.z - n.pos.z);
      if (hello && !n.seated && (n.role === "customer" || (n.role === "pedestrian" && n.crossPhase !== 2))) {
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
          n.headYaw = Math.max(-0.9, Math.min(0.9, diff));
          if (n.baseState === "talk") {
            // The teacher stands, so he turns to whoever comes up to him
            state = talking ? "talk" : "idle";
            n.yaw = facing;
          }
        } else if (n.baseState === "talk") {
          // Explains for a while, then lets it sink in
          n.yaw = n.baseYaw;
          state = Math.sin(t * 0.42) > -0.45 ? "talk" : "idle";
        } else {
          const work = this.deskWork(n, t);
          state = work === "type" ? "type" : "sit";
          if (work === "stamp" || work === "count") n.avatar.arms = work;
        }
      } else if (n.role === "sitter") {
        state = "sit";
        if (hello) n.headYaw = Math.max(-0.9, Math.min(0.9, Math.atan2(Math.sin(facing - n.baseYaw), Math.cos(facing - n.baseYaw))));
      } else if (n.role === "guard") {
        state = "idle";
        const d = Math.hypot(n.pos.x - playerPos.x, n.pos.z - playerPos.z);
        if (d < 3.0 && Math.abs(n.pos.y - playerPos.y) < 2 && n.saluteCooldown <= 0) {
          n.saluteUntil = t + 1.8;
          n.saluteCooldown = 10;
        }
        n.saluteCooldown -= dt;
        if (t < n.saluteUntil) state = "wave";
        // The one at the door sees people come up the steps, and turns to them
        if (n.pos.z > 12) {
          const coming = d < 6.5 && Math.abs(n.pos.y - playerPos.y) < 2 && playerPos.z > 11;
          n.yaw = coming ? facing : n.baseYaw;
          if (coming && d < 4.6 && playerPos.z > n.pos.z - 0.6 && t - this.welcomed > 120) {
            this.welcomed = t;
            n.saluteUntil = t + 2.6;
            n.saluteCooldown = 10;
            this.onWelcome();
          }
        }
      } else if (n.role === "customer" && n.seated) {
        state = this.errandStep(n, t, world, playerPos);
      } else if (n.role === "customer") {
        // Two people face to face in a narrow gap: after a while one turns round and goes elsewhere.
        if (!n.route.length || Math.hypot(n.pos.x - n.onX, n.pos.z - n.onZ) > 0.4) {
          n.onX = n.pos.x;
          n.onZ = n.pos.z;
          n.held = -Math.random() * 1.5;
        } else if ((n.held += dt) > 2) {
          n.held = -2;
          const hx = Math.sin(n.yaw), hz = Math.cos(n.yaw);
          const back = this.indoorTargets.filter((c) => Math.abs(c.y - n.pos.y) < 1 && (c.x - n.pos.x) * hx + (c.z - n.pos.z) * hz < -1);
          const to = back[Math.floor(Math.random() * back.length)] ?? this.indoorTargets.filter((c) => Math.abs(c.y - n.pos.y) < 1)[Math.floor(Math.random() * 8)] ?? this.indoorTargets[0];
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
                // Cooldown after replanning: a walker pinned by the crowd must not
                // re-run A* twice a second; that burst was a periodic hitch.
                n.blocked = -1.2;
                n.route = world.nav.pathOn(world.nav.floorOf(n.pos.y), n.pos, n.destination);
                if (n.route.length === 0) n.route = [];
              }
            }
          }
        } else if (n.errand) {
          state = this.errandStep(n, t, world, playerPos);
        } else if (n.timer <= 0) {
          // Choose the least crowded goal so the crowd spreads across the hall
          // instead of everyone converging on the same kiosk.
          let dest = n.pos;
          let best = Infinity;
          for (const c of this.indoorTargets) {
            const gap = Math.hypot(c.x - n.pos.x, c.z - n.pos.z);
            if (gap < 2.5 || Math.abs(c.y - n.pos.y) > 1) continue;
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

      // While greeting or answering, look at the visitor: head for those fixed in place,
      // a turn of the head (the body does the rest) for everyone else.
      if ((hello || talking) && Math.abs(playerPos.y - n.pos.y) < 2.5) {
        const rel = Math.atan2(Math.sin(facing - n.avatar.group.rotation.y), Math.cos(facing - n.avatar.group.rotation.y));
        const fixedInPlace = n.seated || n.role === "staff" || n.role === "sitter";
        n.headYaw = THREE.MathUtils.clamp(rel, -0.9, 0.9) * (fixedInPlace ? 1 : 0.35);
      }

      if (dt > 0) n.pace += (Math.hypot(n.pos.x - prevX, n.pos.z - prevZ) / dt - n.pace) * (1 - Math.exp(-dt * 9));
      n.avatar.group.position.copy(n.pos);
      const rotation = n.yaw - n.avatar.group.rotation.y;
      n.avatar.group.rotation.y += Math.atan2(Math.sin(rotation), Math.cos(rotation)) * (1 - Math.exp(-dt * 10));
      // Umbrellas are made on the first rainy frame outdoors, not at setup:
      // building two dozen of them while the crowd forms perturbs the very
      // first seconds of crowd behaviour (the crowd test caught exactly that).
      if (this.raining && !n.seated && (n.role === "pedestrian" || n.role === "guard" || n.role === "customer")) {
        const outside = Math.abs(n.pos.x) > 20.4 || n.pos.z > 14.2 || n.pos.z < -14.4;
        if (outside && !n.umbrella) {
          n.umbrella = makeUmbrella(UMBRELLA_COLOURS[Math.abs(Math.round(n.pos.x * 7 + n.pos.z * 13)) % UMBRELLA_COLOURS.length]);
          n.avatar.group.add(n.umbrella);
        }
      }
      if (n.umbrella) {
        const outside = Math.abs(n.pos.x) > 20.4 || n.pos.z > 14.2 || n.pos.z < -14.4;
        n.umbrella.visible = this.raining && outside && !n.seated;
      }

      // Level of detail: a skinned character costs real GPU time even when it
      // covers a few pixels, and there are dozens of them spread across the
      // campus. Hide what is far away, drop shadow casting beyond the near
      // range, and slow the pose refresh with distance.
      const distSq = n.pos.distanceToSquared(viewer);
      const dist = Math.sqrt(distSq);
      n.avatar.group.visible = dist < (Math.abs(n.pos.y - viewer.y) > 3.6 ? FLOOR_CULL : CHAR_CULL);
      const castShadows = dist < CHAR_SHADOW;
      if (n.avatar.group.visible) {
        // Posed every presented frame: the old distance-based cadence (30/20/10 Hz)
        // held each skinned pose for several frames, so even near people moved
        // in visible steps on a 60 Hz+ screen. The crowd is small and culled
        // beyond CHAR_CULL, so the steady per-frame cost is affordable.
        n.avatar.update(state === "walk" && n.pace < 0.18 ? "idle" : state, t, dt, n.headYaw, n.pace);
        // The pole sits in the gripping hand and sways with the stride:
        // fixed to the body it drifted while the arm swung beneath it.
        if (n.umbrella?.visible && n.avatar.ready) {
          n.umbrella.position.copy(n.avatar.grip);
          n.umbrella.rotation.x = 0.14 + n.pace * 0.05;
          n.umbrella.rotation.z = -0.04 + Math.sin(t * 3.4 + n.pos.x * 0.7 + n.pos.z) * 0.03 * Math.min(1, n.pace);
        }
        if (n.shadowCasting !== castShadows) {
          n.shadowCasting = castShadows;
          for (const mesh of n.avatar.meshes) mesh.castShadow = castShadows;
        }
      }
    }

    for (const { who, notes, stamp } of this.tools) {
      const a = who.avatar.arms;
      notes.visible = a === "count" && who.avatar.ready;
      stamp.visible = a === "stamp" && who.avatar.ready;
      if (notes.visible) notes.position.copy(who.avatar.grip);
      if (stamp.visible) stamp.position.copy(who.avatar.grip).y -= 0.045;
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
      if (!fixed(n)) mobile.push(n);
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
        if (!fixed(b)) this.passBy(a, -dx, -dz, d);
        if (!fixed(a)) this.passBy(b, dx, dz, d);
        // Two people who stand still come to rest a little closer, instead of trembling at the limit.
        const over = R - d - (a.walking || b.walking ? 0 : 0.06);
        if (over <= 0) continue;
        // Whoever walks makes room for whoever stands.
        const share = a.walking === b.walking ? 0.5 : a.walking ? 0.9 : 0.1;
        const px = (dx / d) * over;
        const pz = (dz / d) * over;
        if (!fixed(a)) { a.pushX += px * share; a.pushZ += pz * share; }
        if (!fixed(b)) { b.pushX -= px * (1 - share); b.pushZ -= pz * (1 - share); }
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
