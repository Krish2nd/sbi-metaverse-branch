import { ARRIVED } from "./voices";
import * as THREE from "three";
import { FACE, loadFace } from "./face";
import type { World } from "./world";
import type { Avatar, AvatarLibrary, AnimState } from "./avatar";
import { moveBody, resolveVertical, type PhysicsBody } from "./physics";
import { FLOOR_HEIGHTS } from "./elevators";
import type { BranchAudio } from "./audio";
import { DESK, indoors, OUTING, postFor, type Post, type Waiting } from "./manners";
import { makeUmbrella } from "./npcs";

interface WalkTask {
  kind: "walk";
  pts: THREE.Vector3[];
}
interface LiftTask {
  kind: "lift";
  totalTime?: number;
  liftId: number;
  fromFloor: number;
  toFloor: number;
  stage: number;
  timer: number;
  subPts: THREE.Vector3[];
}
type Task = WalkTask | LiftTask;

function makeTagSprite(): THREE.Sprite {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext("2d")!;
  const draw = () => {
    ctx.clearRect(0, 0, 512, 128);
    ctx.fillStyle = "#1558d6";
    ctx.beginPath();
    ctx.roundRect(66, 18, 380, 92, 34);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.font = `600 52px ${FACE}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("Eva, guide", 256, 74);
  };
  draw();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  void loadFace().then(() => {
    draw();
    tex.needsUpdate = true;
  });
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: true }));
  sp.scale.set(1.06, 0.265, 1);
  return sp;
}

/** Seconds she waits for someone who does not come along, on one walk. */
const PATIENCE = 12;

export class Guide {
  avatar: Avatar;
  /** She begins (and by default stays) seated at her own desk by the entrance. */
  pos = DESK.chair.clone();
  /** Her desk chair itself, for seat lookups. */
  readonly deskChair = DESK.chair;
  vel = new THREE.Vector3();
  body: PhysicsBody;
  yaw = 0; // avatar faces local +Z -> forward = (sin(yaw), cos(yaw))
  mode: "idle" | "follow" | "tour" | "escort" | "desk" = "desk";
  /** Seated at her desk right now (the sit pose, facing the entrance). */
  seated = true;
  /** Gliding the last step into her chair after walking home to the desk. */
  private seating = false;
  /** Her desk chair is hers while she sits in it, glides into it, or walks home to it. */
  get deskBusy(): boolean {
    return this.mode === "desk";
  }
  /** Greet the visitor in words when she first reaches them after being called from her desk. */
  private pendingGreet = false;
  /** Just wave when she reaches them (she was waved at from her desk). */
  private pendingWave = false;
  tourIdx = -1;
  dwell = 0;
  dwellNeed = 0;
  private tasks: Task[] = [];
  private onRouteDone: (() => void) | null = null;
  private stuck = 0;
  private followPath: THREE.Vector3[] = [];
  private followStuck = 0;
  private shadowCasting = true;
  private lastPos = new THREE.Vector3();
  speakingUntil = 0;
  lastLine = "";
  private headTurn = 0;
  private pointTimer = 0;
  private greetWaveTimer = 0;
  private lastTopic = "";

  /**
   * The topic the guide is currently following up on. Chat threads read and
   * write this when you switch conversations so each keeps its own context.
   */
  getContextTopic(): string {
    return this.lastTopic;
  }

  setContextTopic(topic: string): void {
    this.lastTopic = topic;
  }
  private readonly tag = makeTagSprite();
  private readonly umbrella = makeUmbrella(0x1c2733);
  /** It is raining: up goes the umbrella whenever she is out of doors. */
  raining = false;

  constructor(scene: THREE.Object3D, people: AvatarLibrary) {
    this.avatar = people.create({ role: "guide", female: true }, 2);
    this.avatar.group.position.copy(this.pos);
    this.tag.position.set(0, 1.91, 0);
    this.tag.visible = false;
    this.avatar.group.add(this.tag);
    this.avatar.group.add(this.umbrella);
    scene.add(this.avatar.group);
    this.body = { pos: this.pos, vel: this.vel, radius: 0.28, height: 1.72, grounded: true };
    // Seated at her desk, facing the entrance doors.
    this.targetYaw = Math.atan2(DESK.look.x - DESK.chair.x, DESK.look.z - DESK.chair.z);
  }

  attach(world: World, audio: BranchAudio, onSayText: (text: string) => void): void {
    this.world = world;
    this.audio = audio;
    this.pushText = onSayText;
  }

  private world!: World;
  private audio!: BranchAudio;
  private pushText: (t: string) => void = () => {};

  say(text: string): void {
    this.pushText(text);
    this.speakLine(text);
  }

  speakLine(text: string, lang?: string): void {
    this.lastLine = text;
    const duration = this.audio?.speak(text, lang) ?? 5;
    const now = performance.now() / 1000;
    this.speakingUntil = now + duration;
    this.avatar.speak(text, now, duration);
  }

  dispose(): void {
    this.tag.material.map?.dispose();
    this.tag.material.dispose();
  }

  /**
   * Called by the visitor (a chat question, the company switch, a wave at her desk):
   * she rises and walks to them, greeting them when she arrives. While she is
   * already with the visitor this only confirms she should walk along.
   */
  summon(): void {
    if (this.mode !== "desk") {
      this.walksAlong = true;
      return;
    }
    this.standUp();
    this.mode = "follow";
    this.walksAlong = true;
    this.tasks = [];
    this.followPath = [];
    this.followRepath = 0;
    this.outing = null;
    this.pendingGreet = true;
    this.pendingWave = false;
  }

  /** Gets up from the desk chair to the clear standing spot behind it. */
  private standUp(): void {
    if (!this.seated && !this.seating) return;
    this.seated = false;
    this.seating = false;
    this.pos.copy(DESK.approach);
    this.vel.set(0, 0, 0);
  }

  /** Walks back to her own desk by the entrance and sits down there. */
  goToDesk(): void {
    this.walksAlong = false;
    this.pendingGreet = false;
    this.pendingWave = false;
    if (this.mode === "desk" && this.seated) return;
    this.mode = "desk";
    this.seated = false;
    this.seating = false;
    this.tasks = this.legsToTasks(this.world.nav.planRoute(this.pos, DESK.approach, 0));
    this.tasks.push({ kind: "walk", pts: [DESK.approach.clone()] });
    this.followPath = [];
    this.onRouteDone = () => {
      this.seating = true;
    };
  }

  startTour(from = 0): void {
    this.standUp();
    this.pendingGreet = false;
    this.pendingWave = false;
    this.mode = "tour";
    this.walksAlong = true;
    this.tourIdx = Math.min(from, this.world.tourStops.length - 1);
    this.tasks = [];
    this.followPath = [];
    this.beginStop(this.tourIdx);
  }

  /** Stops the tour. By default she walks back to her desk; `false` keeps her at the visitor's side. */
  stopTour(toDesk = true): void {
    this.tourIdx = -1;
    this.tasks = [];
    this.followPath = [];
    this.onRouteDone = null;
    if (toDesk) this.goToDesk();
    else this.mode = "follow";
  }

  nextStop(): void {
    if (this.mode !== "tour") return;
    this.tourIdx++;
    if (this.tourIdx >= this.world.tourStops.length) {
      this.finishTour();
      return;
    }
    this.beginStop(this.tourIdx);
  }

  private finishTour(): void {
    this.tourIdx = -1;
    this.tasks = [];
    this.say("That completes the tour. I will be at my desk by the entrance if you need anything else.");
    this.goToDesk();
  }

  get currentTourTitle(): string {
    return this.tourIdx >= 0 && this.tourIdx < this.world.tourStops.length ? this.world.tourStops[this.tourIdx].title : "";
  }

  private beginStop(i: number) {
    const stop = this.world.tourStops[i];
    // Grant permissions up front when heading to a restricted zone so doors open for guide and visitor
    if (stop.grant) this.world.grant(stop.grant);
    if (stop.id === "tellers") this.world.grant("staff");
    const legs = this.world.nav.planRoute(this.pos, stop.pos, 0);
    this.tasks = this.legsToTasks(legs);
    this.tasks.push({ kind: "walk", pts: [stop.pos.clone()] });
    this.followPath = [];
    this.dwell = 0;
    this.dwellNeed = Math.min(13, 6 + stop.text.length * 0.038);
    this.onRouteDone = () => {
      if (this.mode !== "tour") return;
      this.faceTowards(stop.look);
      this.say(stop.text);
      if (stop.id === "tokens") {
        this.world.issueToken();
      }
      this.pointTimer = 3.2;
      this.dwell = 0.001;
    };
  }

  escortTo(targetStand: THREE.Vector3, lookAt: THREE.Vector3 | null): void {
    this.standUp();
    this.pendingGreet = false;
    this.pendingWave = false;
    this.mode = "escort";
    this.walksAlong = true;
    this.escortGoal.copy(targetStand);
    this.escortPause = 0;
    this.followPath = [];
    const legs = this.world.nav.planRoute(this.pos, targetStand, 0);
    this.tasks = this.legsToTasks(legs);
    // A grid path can end on the last walkable cell short of the stand (steps,
    // planters and door thresholds are not walkable). Close the gap on foot.
    this.tasks.push({ kind: "walk", pts: [targetStand.clone()] });
    this.onRouteDone = () => {
      if (this.mode !== "escort") return;
      if (lookAt) this.faceTowards(lookAt);
      this.mode = "follow";
      if (!indoors(targetStand)) this.outing = { at: targetStand.clone(), left: 40 };
      this.pointTimer = 3.0;
      this.say(ARRIVED);
    };
  }

  /** Waves back at the visitor. From her desk, being waved at calls her to them (quietly). */
  wave(): void {
    if (this.mode === "desk") {
      this.summon();
      this.pendingGreet = false;
      this.pendingWave = true;
      return;
    }
    this.greetWaveTimer = 2.4;
    this.avatar.planGesture("wave");
  }

  /** Stands near the visitor at once, or at the place where she would wait for them. */
  joinAt(playerPos: THREE.Vector3): void {
    this.standUp();
    this.pendingGreet = false;
    this.pendingWave = false;
    this.mode = "follow";
    this.walksAlong = true;
    this.tasks = [];
    this.followPath = [];
    const post = postFor(playerPos, { met: this.met, asked: !this.walksAlong });
    if (post) this.pos.copy(post.at);
    else {
      const near = this.world.nav.pathOn(this.world.nav.floorOf(playerPos.y), playerPos, new THREE.Vector3(playerPos.x + 1.6, playerPos.y, playerPos.z + 1.2)).pop();
      const spot = near && near.distanceTo(playerPos) > 0.9 ? near : new THREE.Vector3(playerPos.x + 1.2, playerPos.y, playerPos.z);
      this.pos.set(spot.x, this.nearestFloorY(playerPos.y), spot.z);
    }
    this.vel.set(0, 0, 0);
  }

  /** While she shows the way, true for as long as she should let the visitor catch up. */
  private leadPause(dt: number, playerPos: THREE.Vector3): boolean {
    if (this.mode !== "escort" || this.tasks[0].kind !== "walk") return false;
    const goal = this.escortGoal;
    const behind = Math.hypot(playerPos.x - this.pos.x, playerPos.z - this.pos.z);
    const visitorNearer = Math.hypot(playerPos.x - goal.x, playerPos.z - goal.z) < Math.hypot(this.pos.x - goal.x, this.pos.z - goal.z);
    const wait = !visitorNearer && Math.abs(playerPos.y - this.pos.y) < 2.2 && behind > (this.escortPause > 0 ? 4.5 : 8);
    if (!wait) {
      if (this.escortPause > 0 && this.escortPause < PATIENCE) this.escortPause = 0;
      return false;
    }
    this.escortPause += dt;
    return this.escortPause < PATIENCE;
  }
  private escortGoal = new THREE.Vector3();

  private legsToTasks(legs: ReturnType<World["nav"]["planRoute"]>): Task[] {
    const out: Task[] = [];
    for (const l of legs) {
      if (l.type === "walk") {
        if (l.points.length) out.push({ kind: "walk", pts: l.points });
      } else {
        out.push({ kind: "lift", liftId: l.liftId, fromFloor: l.fromFloor, toFloor: l.toFloor, stage: 0, timer: 0, subPts: [] });
      }
    }
    return out;
  }

  private faceTowards(target: THREE.Vector3) {
    const dx = target.x - this.pos.x,
      dz = target.z - this.pos.z;
    if (Math.hypot(dx, dz) > 0.05) this.targetYaw = Math.atan2(dx, dz);
  }
  private targetYaw: number | null = null;

  private stepToward(dt: number, tx: number, tz: number, speed: number): void {
    const dx = tx - this.pos.x,
      dz = tz - this.pos.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.02) {
      this.vel.x *= 0.8;
      this.vel.z *= 0.8;
      return;
    }
    const nx = (dx / d) * speed,
      nz = (dz / d) * speed;
    this.vel.x = nx;
    this.vel.z = nz;
    moveBody(this.world.spatial, this.body, nx * dt, nz * dt, this.world.baseGround, { stepHeight: 0.25, snapDown: 0.4 });
    this.targetYaw = Math.atan2(nx, nz);
  }

  private walkTaskStep(dt: number, task: WalkTask): boolean {
    while (task.pts.length > 0) {
      const p = task.pts[0];
      if (Math.hypot(p.x - this.pos.x, p.z - this.pos.z) < 0.45) task.pts.shift();
      else break;
    }
    if (task.pts.length === 0) {
      this.vel.x = 0;
      this.vel.z = 0;
      return true;
    }
    const next = task.pts[0];
    this.stepToward(dt, next.x, next.z, 2.45);
    // Stuck detection: blocked long enough, re-plan the whole leg from here.
    // Skipping waypoints let the guide "arrive" without ever reaching the stop.
    const moved = Math.hypot(this.pos.x - this.lastPos.x, this.pos.z - this.lastPos.z);
    if (moved < dt * 0.35) this.stuck += dt;
    else this.stuck = 0;
    if (this.stuck > 0.7 && task.pts.length > 0) {
      this.stuck = 0;
      const floor = this.world.nav.floorOf(this.pos.y);
      const replanned = this.world.nav.pathOn(floor, this.pos, task.pts[task.pts.length - 1]);
      if (replanned.length > 1) {
        task.pts = replanned;
      } else if (task.pts.length > 1) {
        // Only give up on an intermediate waypoint; never skip the destination.
        task.pts.shift();
      }
    }
    return task.pts.length === 0;
  }

  private liftTaskStep(dt: number, task: LiftTask): boolean {
    const elev = this.world.elevators;
    const car = elev.cars[task.liftId];
    task.timer += dt;
    const fy0 = FLOOR_HEIGHTS[task.fromFloor];

    switch (task.stage) {
      case 0: {
        const dest = elev.outsideSpot(task.liftId, task.fromFloor);
        if (Math.hypot(dest.x - this.pos.x, dest.z - this.pos.z) < 0.6 && Math.abs(this.pos.y - fy0) < 0.6) {
          task.stage = 1;
          task.timer = 0;
        } else {
          if (task.subPts.length === 0) task.subPts = this.world.nav.pathOn(task.fromFloor, this.pos, dest);
          const wt: WalkTask = { kind: "walk", pts: task.subPts };
          if (this.walkTaskStep(dt, wt)) task.subPts = [];
          if (Math.hypot(dest.x - this.pos.x, dest.z - this.pos.z) < 0.6) {
            task.stage = 1;
            task.timer = 0;
          }
        }
        this.vel.x *= 0.6;
        this.vel.z *= 0.6;
        break;
      }
      case 1: {
        elev.callTo(task.liftId, task.fromFloor);
        this.vel.x = 0;
        this.vel.z = 0;
        // keep standing slightly back from door line
        if (task.timer > 1.5 || elev.isReadyAt(task.liftId, task.fromFloor)) {
          if (elev.isReadyAt(task.liftId, task.fromFloor)) {
            task.stage = 2;
            task.timer = 0;
          }
        }
        break;
      }
      case 2: {
        // Walk fully inside cab (x < -17.78 is past cab floor edge -17.62)
        this.stepToward(dt, -18.5, car.z, 2.3);
        if (this.pos.x < -18.05 && Math.abs(this.pos.z - car.z) < 0.85 && Math.abs(this.pos.y - FLOOR_HEIGHTS[task.fromFloor]) < 0.45) {
          elev.selectFloor(task.liftId, task.toFloor);
          task.stage = 3;
          task.timer = 0;
        } else if (task.timer > 11) {
          // safety fallback: keep guiding by waiting nearby
          elev.callTo(task.liftId, task.fromFloor);
          task.stage = 1;
          task.timer = 0;
        }
        break;
      }
      case 3: {
        this.vel.x = 0;
        this.vel.z = 0;
        if (elev.isReadyAt(task.liftId, task.toFloor)) {
          task.stage = 4;
          task.timer = 0;
        }
        break;
      }
      case 4: {
        const exit = elev.outsideSpot(task.liftId, task.toFloor);
        this.stepToward(dt, -16.0, car.z, 2.2);
        if (this.pos.x > -16.6 && Math.abs(this.pos.z - car.z) < 0.7) {
          this.pos.y = FLOOR_HEIGHTS[task.toFloor];
          this.vel.set(0, 0, 0);
          return true;
        }
        void exit;
        break;
      }
    }
    resolveVertical(this.world.spatial, this.body, dt, this.world.baseGround, { stepHeight: 0.25, snapDown: 0.5 });
    return false;
  }

  update(dt: number, playerPos: THREE.Vector3) {
    const t = performance.now() / 1000;
    if (!this.world) return;
    this.lastPos.copy(this.pos);
    // Self-heal: "seated" is only true in her desk chair. If anything ever moves
    // her away from it while she believes she is seated (a stray reset once
    // left her sitting in mid-air on the entrance ramp), stand up and go home.
    if (this.seated && this.pos.distanceTo(DESK.chair) > 0.6) {
      this.seated = false;
      this.mode = "desk";
      this.goToDesk();
    }
    let moving = false;
    const speaking = t < this.speakingUntil;
    if (!speaking) this.lastLine = "";
    if (this.greetWaveTimer > 0) this.greetWaveTimer -= dt;
    if (this.pointTimer > 0) this.pointTimer -= dt;

    // Called from her desk: greet (or just wave) on first reaching the visitor, never on the way.
    if (this.pendingGreet || this.pendingWave) {
      const near = Math.hypot(playerPos.x - this.pos.x, playerPos.z - this.pos.z) < 5 && Math.abs(playerPos.y - this.pos.y) < 2.2;
      if (near) {
        const greet = this.pendingGreet;
        this.pendingGreet = false;
        this.pendingWave = false;
        this.greetWaveTimer = greet ? 3.5 : 2.4;
        this.avatar.planGesture("wave");
        if (greet)
          this.say(
            "Namaste! I am Eva, your guide. I will walk with you and answer your questions. Start the tour to see both floors, or simply ask me anything."
          );
      }
    }

    const post = this.currentPost(playerPos, dt);
    const why = this.mode === "follow" && this.tasks.length === 0 ? (post?.why ?? null) : null;
    if (why !== this.waiting && (this.mode !== "follow" || this.tasks.length === 0)) {
      this.waiting = why;
      this.followPath = [];
      this.followRepath = 0;
      this.onWait(why);
    }

    // Coming out of the lift she stops a few steps short of the visitor.
    if (this.mode === "follow" && !post && this.tasks.length === 1 && this.tasks[0].kind === "walk" && this.pos.distanceTo(playerPos) < 2.6) {
      this.tasks = [];
      this.vel.set(0, 0, 0);
    }

    // Waiting at the desk for her chair to free up: glide in once it does.
    if (this.mode === "desk" && !this.seated && !this.seating && this.tasks.length === 0 && this.pos.distanceToSquared(DESK.approach) < 2.25 && playerPos.distanceToSquared(DESK.chair) > 0.2) this.seating = true;
    if (this.seating) {
      // Settling into her desk chair: pathing stops short of the (solid) chair, so the last step is a short glide in.
      // If the visitor is in the chair (sat there while she was away), she waits at the approach instead of settling onto them.
      const occupied = playerPos.distanceToSquared(DESK.chair) < 0.2 && Math.abs(playerPos.y - DESK.chair.y) < 1;
      const goal = occupied ? DESK.approach : DESK.chair;
      const dx = goal.x - this.pos.x;
      const dz = goal.z - this.pos.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.08) {
        this.seating = false;
        this.vel.set(0, 0, 0);
        if (!occupied) {
          this.pos.set(DESK.chair.x, DESK.chair.y, DESK.chair.z);
          this.seated = true;
        }
        this.faceTowards(DESK.look);
      } else {
        const sp = 1.1;
        this.pos.x += (dx / d) * sp * dt;
        this.pos.z += (dz / d) * sp * dt;
        this.targetYaw = Math.atan2(dx, dz);
      }
      resolveVertical(this.world.spatial, this.body, dt, this.world.baseGround, { stepHeight: 0.25, snapDown: 0.4 });
    } else if (this.tasks.length > 0 && this.leadPause(dt, playerPos)) {
      // Showing the way: she stops until the visitor has caught up.
      this.vel.set(0, 0, 0);
      this.faceTowards(playerPos);
      resolveVertical(this.world.spatial, this.body, dt, this.world.baseGround, { stepHeight: 0.25, snapDown: 0.4 });
    } else if (this.tasks.length > 0) {
      const head = this.tasks[0];
      if (head.kind === "lift") {
        head.totalTime = (head.totalTime ?? 0) + dt;
        if (head.totalTime > 55) {
          // Self-healing: re-plan from current physical position (never leave tour stuck)
          this.tasks = [];
          this.followRepath = 0;
          if (this.mode === "tour" && this.tourIdx >= 0) this.beginStop(this.tourIdx);
          return;
        }
      }
      let done = false;
      if (head.kind === "walk") {
        done = this.walkTaskStep(dt, head);
        if (!done) resolveVertical(this.world.spatial, this.body, dt, this.world.baseGround, { stepHeight: 0.25, snapDown: 0.4 });
      } else {
        done = this.liftTaskStep(dt, head);
      }
      moving = Math.hypot(this.vel.x, this.vel.z) > 0.2 && head.kind !== "lift" || (head.kind === "lift" && head.stage === 2 || head.kind === "lift" && head.stage === 4);
      if (done) {
        this.tasks.shift();
        this.vel.x = 0;
        this.vel.z = 0;
        if (this.tasks.length === 0) {
          const cb = this.onRouteDone;
          this.onRouteDone = null;
          cb?.();
        }
      }
    } else if ((this.mode === "follow" || this.mode === "escort") && post) {
      this.trailing = false;
      moving = this.waitAt(dt, post);
      resolveVertical(this.world.spatial, this.body, dt, this.world.baseGround, { stepHeight: 0.25, snapDown: 0.4 });
    } else if (this.mode === "follow" || this.mode === "escort") {
      const dXZ = Math.hypot(playerPos.x - this.pos.x, playerPos.z - this.pos.z);
      const dY = Math.abs(playerPos.y - this.pos.y);
      if (dY > 2.2) {
        // Player is on a different floor — plan a lift route (throttled re-plan)
        if ((this.followRepath -= dt) <= 0) {
          this.followRepath = 2.5;
          const legs = this.world.nav.planRoute(this.pos, new THREE.Vector3(playerPos.x, this.nearestFloorY(playerPos.y), playerPos.z), 0);
          this.tasks = this.legsToTasks(legs);
        }
      } else if (dXZ > (this.trailing ? 3.0 : 4.2)) {
        this.trailing = true;
        // No upper bound: a distant visitor is followed, not abandoned.
        if (dXZ > 9) {
          // Far away: route properly so walls and furniture are respected.
          if ((this.followRepath -= dt) <= 0 || this.followPath.length === 0) {
            this.followRepath = 1.0;
            this.followPath = this.world.nav.pathOn(this.world.nav.floorOf(this.pos.y), this.pos, playerPos);
          }
        } else if ((this.followRepath -= dt) <= 0) {
          this.followRepath = 0.6;
          // Nearby: steer straight when the line of travel is clear, otherwise route.
          const grid = this.world.nav.grids[this.world.nav.floorOf(this.pos.y)];
          this.followPath = grid.segmentClear(this.pos.x, this.pos.z, playerPos.x, playerPos.z)
            ? []
            : this.world.nav.pathOn(this.world.nav.floorOf(this.pos.y), this.pos, playerPos);
        }
        // Follow the polyline one waypoint at a time. Steering straight at the
        // far end cut corners through benches and columns and left the guide
        // leaning on them; walking to the next node is what makes the tour leg
        // work, so follow mode uses the same rule.
        if (this.followPath.length > 0) {
          const next = this.followPath[0];
          if (Math.hypot(next.x - this.pos.x, next.z - this.pos.z) < 0.6) this.followPath.shift();
        }
        // A guide who has fallen behind hurries; close up, she walks with you.
        // The player runs at 4.35 m/s, so the chase cap has to clear it or a
        // sprinting visitor outruns her for the rest of the tour.
        const chase = dXZ > 4.2 ? Math.min(5.6, 2.5 + (dXZ - 3.2) * 0.5) : 2.5;
        if (this.followPath.length > 0) {
          const node = this.followPath[0];
          this.stepToward(dt, node.x, node.z, chase);
        } else {
          this.stepToward(dt, playerPos.x, playerPos.z, chase);
        }
        moving = true;
        // Pressed against geometry: drop the node that is blocking the corner,
        // and re-plan once the route is spent.
        const gained = Math.hypot(this.pos.x - this.lastPos.x, this.pos.z - this.lastPos.z);
        if (gained < dt * 0.25) {
          this.followStuck += dt;
          if (this.followStuck > 0.4) {
            this.followStuck = 0;
            if (this.followPath.length > 1) this.followPath.shift();
            else {
              this.followPath = [];
              this.followRepath = 0;
            }
          }
        } else this.followStuck = 0;
      } else this.trailing = false;
      resolveVertical(this.world.spatial, this.body, dt, this.world.baseGround, { stepHeight: 0.25, snapDown: 0.4 });
      if (!moving && dXZ < 6 && dY < 2) {
        this.targetYaw = Math.atan2(playerPos.x - this.pos.x, playerPos.z - this.pos.z);
      }
    } else if (this.mode === "tour" && this.dwell >= 0) {
      this.dwell += dt;
      resolveVertical(this.world.spatial, this.body, dt, this.world.baseGround, { stepHeight: 0.25, snapDown: 0.4 });
      const distPlayer = this.pos.distanceTo(playerPos);
      const waitExtra = distPlayer > 13 && this.dwell < this.dwellNeed + 14 ? 10 : 0;
      if (this.dwell >= this.dwellNeed + waitExtra) {
        this.dwell = -1;
        this.nextStop();
      }
    } else {
      resolveVertical(this.world.spatial, this.body, dt, this.world.baseGround, { stepHeight: 0.25, snapDown: 0.4 });
    }

    // Smooth turn
    if (this.targetYaw !== null) {
      let diff = this.targetYaw - this.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.yaw += diff * Math.min(1, dt * 8);
    }

    // Lip sync & head eye-contact toward visitor while talking
    let lookYaw = 0;
    const dp = Math.hypot(playerPos.x - this.pos.x, playerPos.z - this.pos.z);
    if ((speaking || this.pointTimer > 0) && dp < 10 && Math.abs(playerPos.y - this.pos.y) < 3) {
      const want = Math.atan2(playerPos.x - this.pos.x, playerPos.z - this.pos.z) - this.yaw;
      let norm = want;
      while (norm > Math.PI) norm -= Math.PI * 2;
      while (norm < -Math.PI) norm += Math.PI * 2;
      if (Math.abs(norm) < 1.6) this.headTurn += (norm - this.headTurn) * Math.min(1, dt * 6);
    } else {
      this.headTurn *= 1 - Math.min(1, dt * 5);
    }
    lookYaw = this.headTurn;

    const speed = dt > 0 ? Math.hypot(this.pos.x - this.lastPos.x, this.pos.z - this.lastPos.z) / dt : 0;
    let state: AnimState = "idle";
    if (speed > 0.18) state = "walk";
    else if (this.greetWaveTimer > 0) state = this.avatar.gesture === "wave" ? "wave" : "talk";
    else if (this.pointTimer > 0) {
      // At a stop she points at the thing she has just described.
      this.avatar.planGesture("point");
      state = "talk";
    }
    else if (speaking) state = "talk";
    if (this.seated) state = "sit";

    this.avatar.group.position.set(this.pos.x, this.pos.y, this.pos.z);
    this.avatar.group.rotation.y = this.yaw;
    this.umbrella.visible = this.raining && !indoors(this.pos) && !this.seated && !this.seating;
    // In her right hand while she walks; free again when she speaks or points.
    this.avatar.arms = this.umbrella.visible && !speaking && this.pointTimer <= 0 && this.greetWaveTimer <= 0 ? "hold" : null;
    // The guide stays visible (she is the point of the demo) but stops casting
    // shadows from across the building.
    const castShadows = this.pos.distanceTo(playerPos) < 14;
    if (this.shadowCasting !== castShadows) {
      this.shadowCasting = castShadows;
      for (const mesh of this.avatar.meshes) mesh.castShadow = castShadows;
    }
    this.tag.visible = this.avatar.ready;
    this.tag.position.y = this.seated ? 1.5 : 1.91;
    this.avatar.update(state, t, dt, lookYaw, speed);
    // Pole in the gripping hand, swaying with her stride.
    if (this.umbrella.visible && this.avatar.ready) {
      this.umbrella.position.copy(this.avatar.grip);
      this.umbrella.rotation.x = 0.14 + Math.min(0.1, speed * 0.03);
      this.umbrella.rotation.z = -0.04 + Math.sin(t * 3.1) * 0.025 * Math.min(1, speed);
    }
  }

  private followRepath = 2;

  /** False while she is at her desk, not yet called to the visitor. */
  walksAlong = false;
  /** Set once the visitor has been inside; before that she waits at the front. */
  met = false;
  /** She starts to wait somewhere, or is back at the visitor's side (null). */
  onWait: (why: Waiting | null) => void = () => {};
  /** Why she is standing somewhere else right now. */
  waiting: Waiting | null = null;
  /** Following in progress. She lets the visitor get a few steps away before she sets off. */
  private trailing = false;
  /** An outdoor place she has just led the visitor to, and how long she still stays there. */
  private outing: { at: THREE.Vector3; left: number } | null = null;
  private escortPause = 0;

  /** Called to the visitor, or sent back to her desk. */
  setCompany(on: boolean): void {
    if (on) {
      this.summon();
      return;
    }
    this.walksAlong = false;
    if (this.mode === "tour") this.stopTour();
    else this.goToDesk();
  }

  private currentPost(playerPos: THREE.Vector3, dt: number): Post | null {
    if (indoors(playerPos)) this.met = true;
    if (this.outing) {
      this.outing.left -= dt;
      if (this.outing.left < 0 || indoors(playerPos) || this.outing.at.distanceTo(playerPos) > OUTING + 4 || !this.walksAlong) this.outing = null;
      else if (this.outing.at.distanceTo(playerPos) < OUTING) return null;
      else return { why: "outside", at: this.outing.at, look: playerPos };
    }
    return postFor(playerPos, { met: this.met, asked: !this.walksAlong });
  }

  /** Walks to where she waits, and stays there facing the door. */
  private waitAt(dt: number, post: Post): boolean {
    const floors = Math.abs(post.at.y - this.pos.y) > 2.2;
    const away = Math.hypot(post.at.x - this.pos.x, post.at.z - this.pos.z);
    this.followRepath -= dt;
    if (floors) {
      if (this.followRepath <= 0) {
        this.followRepath = 2.5;
        this.tasks = this.legsToTasks(this.world.nav.planRoute(this.pos, post.at, 0));
      }
      return false;
    }
    if (away < 0.45) {
      this.followPath = [];
      this.faceTowards(post.look);
      return false;
    }
    if (this.followPath.length === 0 || this.followRepath <= 0) {
      this.followRepath = 1.4;
      this.followPath = this.world.nav.pathOn(this.world.nav.floorOf(this.pos.y), this.pos, post.at);
    }
    while (this.followPath.length > 0 && Math.hypot(this.followPath[0].x - this.pos.x, this.followPath[0].z - this.pos.z) < 0.4) this.followPath.shift();
    const next = this.followPath[0] ?? post.at;
    this.stepToward(dt, next.x, next.z, away > 6 ? 2.6 : 1.7);
    return true;
  }

  private nearestFloorY(y: number): number {
    return y < 2.5 ? 0 : 5.1;
  }

  // ---------------- Conversational banking intelligence (simulated, no sensitive data collected) ----------------
  answer(q: string, playerPos?: THREE.Vector3): { text: string; hotspotId?: string } {
    // Asked from afar (chat, help screen): she comes to the visitor as she answers.
    if (this.mode === "desk") this.summon();
    const s = q.toLowerCase().trim();
    const has = (...words: string[]) => words.some((w) => s.includes(w));

    let text = "";
    let hotspotId: string | undefined;
    let topic = this.lastTopic;

    const qlen = s.split(/\s+/).length;
    if (/^(tell me more|more|what else|where is it|take me there)$/.test(s) && this.lastTopic) {
      const h = this.hotspotForTopic(this.lastTopic);
      return { text: `Sure — press "Walk me there" below and I'll lead you right to ${this.lastTopic}!`, hotspotId: h };
    }

    // Explicit escort-to request takes priority over generic info
    const escortIntent = has("take me", "walk me", "bring me", "escort me", "guide me to", "show me where", "lead me");
    const wantsTour = s === "tour" || s.includes("guided tour") || s.includes("start tour") || s.includes("begin tour") || s.includes("walkthrough") || s.includes("full tour");
    if (wantsTour) {
      this.startTour();
      return { text: "Let us start. Walk with me, we will see both floors." };
    }

    const escortMap: [string[], string][] = [
      [["atm"], "atm1"],
      [["cdm", "deposit"], "cdm"],
      [["passbook"], "passbook"],
      [["locker", "vault"], "vault"],
      [["loan"], "loan"],
      [["account"], "acc_open"],
      [["manager"], "mgr"],
      [["washroom", "toilet", "wc"], playerPos && playerPos.y > 2.5 ? "wc_ff_a" : "wc_acc_gf"],
      [["conference"], "conf"],
      [["lounge", "seat"], "lounge"],
      [["reception", "help"], "reception"],
      [["yono"], "yono"],
      [["lift", "elevator", "floor 1", "upstairs"], "lifts_gf"],
    ];
    if (escortIntent) {
      for (const [ws, hid] of escortMap) {
        if (ws.some((w) => s.includes(w))) {
          const h = this.world.hotspots.find((x) => x.id === hid);
          if (h) {
            if (h.area) this.world.grant(h.area);
            this.escortTo(h.stand, h.look);
            return { text: `Of course — follow me! I'll walk you to the ${h.title}${Math.abs(h.floorY - this.pos.y) > 2 ? " (we'll ride a lift up if needed)" : ""}.` };
          }
        }
      }
    }

    if (has("atm", "cash withdraw", "withdraw cash", "balance enquiry", "cardless")) {
      text = "The cash machines are in the glass room at the front right corner, open day and night. You can go in from the hall or from the street. They use pretend money here, so you can practise safely.";
      hotspotId = "atm1";
      topic = "ATM services";
    } else if (has("cdm", "cash deposit machine", "deposit cash", "deposit money", "cash deposit")) {
      text = "Use the deposit machine in the ATM room at the front right corner. It takes notes by card or by account number and counts them at once. Counter two takes deposits as well.";
      hotspotId = "cdm";
      topic = "Cash deposits";
    } else if (has("cheque", "cheque book", "demand draft", "dd ")) {
      text = "Drop your cheque in the box in the ATM room, at any hour. Write your account number on the back. For a new cheque book, use a kiosk or go to counter three.";
      hotspotId = "cheque";
      topic = "Cheques & demand drafts";
    } else if (has("token", "queue", "number", "wait time")) {
      text = "The token machine is just inside the main doors, on the right. Take a number, sit down and watch the screens. We call your number when it is your turn.";
      hotspotId = "token";
      topic = "Tokens & queue";
    } else if (has("account open", "open account", "open an account", "new account", "open savings", "open current", "jan dhan", "minor account", "savings account", "open a bank") || (s.includes("account") && s.includes("open"))) {
      text = "You can open an account at the account opening desk in the hall, or on your phone with help from the YONO desk. Bring your PAN, your Aadhaar and one photo. It takes about fifteen minutes.";
      hotspotId = "acc_open";
      topic = "Account opening";
    } else if (has("loan", "home loan", "personal loan", "mortgage", "emi", "housing")) {
      text = "The loan desk in the hall helps with home, personal, gold and education loans. For a home loan, you can also see Deepak on the first floor. Bring your PAN, Aadhaar, proof of income and bank statements.";
      hotspotId = playerPos && playerPos.y > 2.5 ? "rm3" : "loan";
      topic = "Loans";
    } else if (has("yono", "digital app", "upi", "online banking", "net banking")) {
      text = "YONO is the bank's own app for accounts, payments and loans. Install it only from the Play Store or App Store. The YONO desk by the back wall helps you set it up.";
      hotspotId = "yono";
      topic = "YONO & digital banking";
    } else if (has("locker", "vault", "safe deposit")) {
      text = "The lockers are in the strong room, in the middle of the back wall. It opens with two keys and only with permission. Come on the tour and I will show you inside.";
      hotspotId = "vault";
      topic = "Lockers & vault";
    } else if (has("manager", "grievance", "complaint", "escalate")) {
      text = "The branch manager sits on the first floor, in the room at the far right. If something went wrong, start at the customer service desk. The manager sees people by appointment.";
      hotspotId = "mgr";
      topic = "Branch Manager & grievances";
    } else if (has("passbook")) {
      text = "The passbook kiosk is on the right wall, close to the ATM room. Put the passbook in with the barcode facing up, and it prints your new entries in a few seconds.";
      hotspotId = "passbook";
      topic = "Passbook update";
    } else if (has("kiosk", "self service", "self-service", "digital machine")) {
      text = "Two self-service kiosks and the passbook kiosk stand along the right wall. You need no token for them.";
      hotspotId = "kiosk1";
      topic = "Self-service kiosks";
    } else if (has("print", "photocopy", "xerox", "scan")) {
      text = "There is a printer for customers next to the ATM room, and more printers on the first floor.";
      hotspotId = "print";
      topic = "Printing & scanning";
    } else if (has("washroom", "toilet", "restroom", "wc", "lavatory")) {
      text = "The washrooms on this floor are along the back wall, left of the strong room. Upstairs they are close to the lifts. Both floors have one for wheelchair users.";
      hotspotId = playerPos && playerPos.y > 2.5 ? "wc_ff_a" : "wc_acc_gf";
      topic = "Washrooms";
    } else if (has("wheelchair", "disabled", "divyangjan", "accessible", "ramp", "senior citizen", "elderly")) {
      text = "There is a gentle ramp in the middle of the entrance, two lifts, a lower counter for people who sit, sofas beside the lifts, and a washroom for wheelchair users on both floors.";
      hotspotId = "ramp";
      topic = "Accessibility";
    } else if (has("lift", "elevator", "upstairs", "first floor", "1st floor", "floor 1")) {
      text = "The lifts are on the left side of the hall. Walk up to a door and it opens when the lift is here. Then choose your floor. The first floor has the managers, the lounge and the class on safe banking.";
      hotspotId = playerPos && playerPos.y > 2.5 ? "lifts_ff" : "lifts_gf";
      topic = "Lifts";
    } else if (has("stairs", "staircase", "emergency exit", "fire exit", "fire", "extinguisher")) {
      text = "The fire stairs are on the left side, behind the lifts. Follow the green signs to the way out. Those doors are never locked from inside.";
      hotspotId = "exit_gf";
      topic = "Emergency exits & fire safety";
    } else if (has("hours", "hour", "timing", "timings", "what time", "close", "closing", "working day", "holiday")) {
      text = "Most branches serve customers from ten to four on working days. Banks are closed on Sundays and on the second and fourth Saturday. The ATM room is open day and night.";
      topic = "Branch timings";
    } else if (has("interest", "fd", "fixed deposit", "deposit rate", "senior citizen rate")) {
      text = "Fixed deposit rates depend on how long you leave the money, and senior citizens get a little more. Ask at the account opening desk for today's rate before you decide.";
      hotspotId = "lounge";
      topic = "Interest rates";
    } else if (has("insurance", "invest", "mutual fund", "sip")) {
      text = "The insurance and investment desk is in the hall. They explain life and health cover and monthly plans. Remember that funds can lose value, so take your time.";
      hotspotId = "insur";
      topic = "Insurance & investments";
    } else if (has("security", "cctv", "camera", "safe")) {
      text = "There is a security arch at the door, a guard, cameras on both floors and a strong room. But your best protection is your own. Never tell anyone your PIN or OTP, not even bank staff.";
      hotspotId = "lobby";
      topic = "Security";
    } else if (has("reception", "help", "enquiry", "customer service", "where do i")) {
      text = "The reception desk is on the left as you come in. For changes to your account or a complaint, go to the customer service desk in the hall.";
      hotspotId = "reception";
      topic = "Reception & customer service";
    } else if (has("lounge", "sit", "seat")) {
      text = "There are benches in the hall facing the counters, and sofas beside the lifts. Upstairs you find the premium lounge with coffee and a view of the sea.";
      hotspotId = "lounge";
      topic = "Seating & lounges";
    } else if (has("conference", "meeting", "training")) {
      text = "The conference hall is upstairs, at the back on the left. Sanjay teaches a class on safe banking there, and you can join at any time.";
      hotspotId = "conf";
      topic = "First floor facilities";
    } else if (has("parking", "car", "vehicle", "drive")) {
      text = "The parking area is on the left side of the building. You can get into a car there and drive around the town.";
      hotspotId = "parking";
      topic = "Parking";
    } else if (has("hello", "hi", "hey", "namaste", "good morning", "good evening")) {
      text = "Namaste! I am Eva. Shall I show you both floors, or are you looking for something, such as the cash machine, a loan or a new account?";
      topic = "Welcome";
    } else if (has("who are you", "your name")) {
      text = "I am Eva, the guide of this branch. I am a computer voice, not a person. I can walk with you, answer questions and take you to any place here.";
      topic = "Guide";
    } else if (qlen <= 5 && this.lastTopic) {
      const h = this.hotspotForTopic(this.lastTopic);
      return { text: `Regarding ${this.lastTopic}: press "Walk me there" and I'll take you there directly, or ask me a specific question about it!`, hotspotId: h };
    } else {
      text = "I can help with cash, deposits, cheques, opening an account, loans, lockers, YONO, opening hours, lifts and washrooms. Say tour, and I will show you around.";
    }

    if (topic) this.lastTopic = topic;
    return { text, hotspotId };
  }

  private hotspotForTopic(topic: string): string | undefined {
    if (topic.includes("ATM")) return "atm1";
    if (topic.includes("Cash")) return "cdm";
    if (topic.includes("Locker")) return "vault";
    if (topic.includes("Loan")) return "loan";
    if (topic.includes("Account")) return "acc_open";
    return undefined;
  }


}
