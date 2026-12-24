import * as THREE from "three";
import { FACE, loadFace } from "./face";
import type { World } from "./world";
import type { Avatar, AvatarLibrary, AnimState } from "./avatar";
import { moveBody, resolveVertical, type PhysicsBody } from "./physics";
import { FLOOR_HEIGHTS } from "./elevators";
import type { BranchAudio } from "./audio";
import { indoors, OUTING, postFor, type Post, type Waiting } from "./manners";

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
    ctx.fillText("Riya, guide", 256, 74);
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
  pos = new THREE.Vector3(1.8, 0, 9.0);
  vel = new THREE.Vector3();
  body: PhysicsBody;
  yaw = 0; // avatar faces local +Z -> forward = (sin(yaw), cos(yaw))
  mode: "idle" | "follow" | "tour" | "escort" = "idle";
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

  constructor(scene: THREE.Object3D, people: AvatarLibrary) {
    this.avatar = people.create({ role: "guide", female: true }, 2);
    this.avatar.group.position.copy(this.pos);
    this.tag.position.set(0, 1.91, 0);
    this.tag.visible = false;
    this.avatar.group.add(this.tag);
    scene.add(this.avatar.group);
    this.body = { pos: this.pos, vel: this.vel, radius: 0.28, height: 1.72, grounded: true };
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

  greet(): void {
    this.mode = "follow";
    this.greetWaveTimer = 3.5;
    this.say(
      "Namaste! Welcome to the SBI flagship branch. I'm Riya, your AI guide — I'm here to walk with you and answer questions. Tap 'Start Tour' for a full guided visit of both floors, or ask me anything!"
    );
  }

  startTour(from = 0): void {
    this.mode = "tour";
    this.walksAlong = true;
    this.tourIdx = Math.min(from, this.world.tourStops.length - 1);
    this.tasks = [];
    this.followPath = [];
    this.beginStop(this.tourIdx);
  }

  stopTour(toFollow = true): void {
    this.mode = toFollow ? "follow" : "idle";
    this.tourIdx = -1;
    this.tasks = [];
    this.followPath = [];
    this.onRouteDone = null;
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
    this.mode = "follow";
    this.tourIdx = -1;
    this.tasks = [];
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

  escortTo(targetStand: THREE.Vector3, lookAt: THREE.Vector3 | null, title: string): void {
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
      this.say(`We have arrived at the ${title}. Feel free to explore it or click on it to interact!`);
    };
  }

  /** Waves back at the visitor. */
  wave(): void {
    this.greetWaveTimer = 2.4;
  }

  /** Stands near the visitor at once, or at the place where she would wait for them. */
  joinAt(playerPos: THREE.Vector3): void {
    this.mode = "follow";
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
    let moving = false;
    const speaking = t < this.speakingUntil;
    if (this.greetWaveTimer > 0) this.greetWaveTimer -= dt;
    if (this.pointTimer > 0) this.pointTimer -= dt;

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

    if (this.tasks.length > 0 && this.leadPause(dt, playerPos)) {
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
    else if (this.greetWaveTimer > 0) state = "wave";
    else if (this.pointTimer > 0) state = "point";
    else if (speaking) state = "talk";

    this.avatar.group.position.set(this.pos.x, this.pos.y, this.pos.z);
    this.avatar.group.rotation.y = this.yaw;
    // The guide stays visible (she is the point of the demo) but stops casting
    // shadows from across the building.
    const castShadows = this.pos.distanceTo(playerPos) < 14;
    if (this.shadowCasting !== castShadows) {
      this.shadowCasting = castShadows;
      for (const mesh of this.avatar.meshes) mesh.castShadow = castShadows;
    }
    this.tag.visible = this.avatar.ready;
    this.avatar.update(state, t, dt, lookYaw, speed);
  }

  private followRepath = 2;

  /** False while the visitor has asked to walk alone. */
  walksAlong = true;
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

  /** The visitor wants company again, or would rather be alone. */
  setCompany(on: boolean): void {
    this.walksAlong = on;
    if (this.mode === "tour" && !on) this.stopTour(true);
    this.tasks = [];
    this.followPath = [];
    this.followRepath = 0;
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
    const s = q.toLowerCase().trim();
    const has = (...words: string[]) => words.some((w) => s.includes(w));
    const floorHint = playerPos ? (playerPos.y > 2.5 ? " You're currently on the First Floor (1F)." : playerPos.y < -0.1 ? " You're outside near the forecourt." : " You're on the Ground Floor banking hall.") : "";
    const contextLead = this.lastTopic ? "Continuing from our chat — " : "";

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
      return { text: "Starting our full guided tour now! Follow me — we'll cover both floors, including a lift ride up." };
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
            this.escortTo(h.stand, h.look, h.title);
            return { text: `Of course — follow me! I'll walk you to the ${h.title}${Math.abs(h.floorY - this.pos.y) > 2 ? " (we'll ride a lift up if needed)" : ""}.` };
          }
        }
      }
    }

    if (has("atm", "cash withdraw", "withdraw cash", "balance enquiry", "cardless")) {
      text = "We have two ATMs in the 24×7 glass self-banking suite in the south-east corner of Ground Floor — reachable from the street 24×7 through its own glass door or from inside the hall. You can withdraw by card, cardless OTP, or UPI QR. Here it uses a practice account, so you can try it safely." + floorHint;
      hotspotId = "atm1";
      topic = "ATM services";
    } else if (has("cdm", "cash deposit machine", "deposit cash", "deposit money", "cash deposit")) {
      text = "Use the Cash Deposit Machine (CDM) inside the 24×7 ATM lobby (Ground Floor, south-east corner). Deposit by debit card or by entering your account number — notes are counted instantly and credited on the spot. Teller Counter 2 also takes counter deposits during branch hours.";
      hotspotId = "cdm";
      topic = "Cash deposits";
    } else if (has("cheque", "cheque book", "demand draft", "dd ")) {
      text = "For cheque deposits, use the Cheque Drop Box inside the 24×7 ATM lobby — available 24×7 for crossed cheques payable to SBI accounts. Cheques clear via CTS on working days. For a new cheque book, use a Digital Kiosk or Counter 3 (non-cash).";
      hotspotId = "cheque";
      topic = "Cheques & demand drafts";
    } else if (has("token", "queue", "number", "wait time")) {
      text = "The Token Machine is in the entrance lobby near the main glass doors (right side). Tap it or click the hotspot to get a token number. The 'Now Serving' boards show the current number and our PA calls it out — priority tokens are given to senior citizens and Divyangjan visitors.";
      hotspotId = "token";
      topic = "Tokens & queue";
    } else if (has("account open", "open account", "open an account", "new account", "open savings", "open current", "jan dhan", "minor account", "savings account", "open a bank") || (s.includes("account") && s.includes("open"))) {
      text = "Open a savings, current or Jan Dhan account at the Account Opening Desk on Ground Floor (south-east cluster) or on YONO with our YONO Digital Assistance Desk! Keep PAN (or Form 60), Aadhaar for KYC and one photo handy. Video-KYC is also available — about 15–20 minutes at the desk.";
      hotspotId = "acc_open";
      topic = "Account opening";
    } else if (has("loan", "home loan", "personal loan", "mortgage", "emi", "housing")) {
      text = "SBI offers home loans from around 8.35% p.a., personal loans (often sanctioned within 24 hours for eligible customers), gold loans with minimal documents, education loans and MSME credit. Visit the Loan Desk on Ground Floor or Home Loan Advisory on First Floor. Carry PAN, Aadhaar, income proof/salary slips, bank statements and property papers.";
      hotspotId = playerPos && playerPos.y > 2.5 ? "rm3" : "loan";
      topic = "Loans";
    } else if (has("yono", "digital app", "upi", "online banking", "net banking")) {
      text = "YONO by SBI is our all-in-one digital app — accounts, UPI payments, investments and loans. Download from Play Store / App Store, verify with your registered mobile OTP and debit card details. Our YONO Digital Assistance Desk on Ground Floor helps you set it up step-by-step.";
      hotspotId = "yono";
      topic = "YONO & digital banking";
    } else if (has("locker", "vault", "safe deposit")) {
      text = "The Safe Deposit Lockers and strong room vault are on Ground Floor at the north wall (look for the red 'LOCKERS / VAULT' sign). Lockers are rented annually with dual-key operation and CCTV security, generally accessible 9:00–17:00 on working days. This strong room is restricted — on our guided tour I obtain permission to take you inside!";
      hotspotId = "vault";
      topic = "Lockers & vault";
    } else if (has("manager", "grievance", "complaint", "escalate")) {
      text = "The Branch Manager's cabin is on the First Floor at the north-east of the cabin corridor. For complaints, please start at the Customer Service Desk on Ground Floor first, and escalate to the Branch Manager by appointment. During the guided tour I unlock the manager's cabin for you.";
      hotspotId = "mgr";
      topic = "Branch Manager & grievances";
    } else if (has("passbook")) {
      text = "Use the Passbook Update Kiosk on the east wall of Ground Floor (just above the self-service kiosks, near the ATM lobby). Insert your passbook in the horizontal slot with the barcode facing up — entries print automatically in seconds.";
      hotspotId = "passbook";
      topic = "Passbook update";
    } else if (has("kiosk", "self service", "self-service", "digital machine")) {
      text = "Along the east wall of Ground Floor are two Self-Service Digital Kiosks and the Passbook Update Kiosk, plus a Printer/Scanner station — self-service without a counter token!";
      hotspotId = "kiosk1";
      topic = "Self-service kiosks";
    } else if (has("print", "photocopy", "xerox", "scan")) {
      text = "There's a public Printer / Scanner station against the north wall of the 24×7 ATM lobby on Ground Floor, and additional office print zones in the Staff Cash Office and on the First Floor.";
      hotspotId = "print";
      topic = "Printing & scanning";
    } else if (has("washroom", "toilet", "restroom", "wc", "lavatory")) {
      text = "Ground Floor washrooms (Men's, Women's and wheelchair-accessible) are along the north wall to the left of the vault. First Floor has Men's, Women's and Accessible washrooms in the south-west corner — a short walk from the lifts. Doors open automatically as you approach!";
      hotspotId = playerPos && playerPos.y > 2.5 ? "wc_ff_a" : "wc_acc_gf";
      topic = "Washrooms";
    } else if (has("wheelchair", "disabled", "divyangjan", "accessible", "ramp", "senior citizen", "elderly")) {
      text = "Accessibility is built in throughout: the wide 1:12 outdoor wheelchair ramp with handrails runs right up the centre of the porch (aligned with the main doors!), level thresholds, two accessible lifts to Floor 1, a lowered 0.78m priority counter (Window 5), a Priority Sofa Lounge beside the lifts on Ground Floor, and accessible washrooms with grab bars on both floors.";
      hotspotId = "ramp";
      topic = "Accessibility";
    } else if (has("lift", "elevator", "upstairs", "first floor", "1st floor", "floor 1")) {
      text = "Two passenger lifts connect Ground Floor (G) and First Floor (1) on the west side beside the lifts lobby. Click 'Call Lift' or walk up to the doors — they open automatically when the cab is here. Use the Lift Panel on screen to choose G or 1 from inside! On First Floor you'll find RM cabins, Manager's cabin, Conference Hall, Credit Office and washrooms.";
      hotspotId = playerPos && playerPos.y > 2.5 ? "lifts_ff" : "lifts_gf";
      topic = "Lifts";
    } else if (has("stairs", "staircase", "emergency exit", "fire exit", "fire", "extinguisher")) {
      text = "The fire staircase on the west side connects Ground Floor and Floor 1 — fire doors auto-open as you approach. Emergency exits at the south-west, west stairwell and staff side are always unlocked from inside with green EXIT signs. Fire extinguishers are placed along walls on both floors.";
      hotspotId = "exit_gf";
      topic = "Emergency exits & fire safety";
    } else if (has("hours", "hour", "timing", "timings", "what time", "close", "closing", "working day", "holiday")) {
      text = "Normal SBI branch banking hours are 10:00 AM to 4:00 PM on working days (Monday–Friday, and Saturday except 2nd & 4th Saturdays). Lockers operate 9:00 AM–5:00 PM. ATMs, CDMs and the cheque drop box in the 24×7 lobby are open round the clock!";
      topic = "Branch timings";
    } else if (has("interest", "fd", "fixed deposit", "deposit rate", "senior citizen rate")) {
      text = "SBI fixed deposit rates vary by tenure — special tenures like 444 days often offer attractive rates, with an additional 0.50% p.a. benefit for senior citizens. Check the digital rate boards in the hall or ask at the Account Opening desk for today's exact card.";
      hotspotId = "lounge";
      topic = "Interest rates";
    } else if (has("insurance", "invest", "mutual fund", "sip")) {
      text = "The Insurance & Investment Advisory pod on Ground Floor handles SBI Life insurance, health cover and mutual fund SIPs with certified advisors. Please note mutual fund investments are subject to market risks.";
      hotspotId = "insur";
      topic = "Insurance & investments";
    } else if (has("security", "cctv", "camera", "safe")) {
      text = "Security includes the metal-detector arch at entry, uniformed guards, CCTV dome cameras on both floors, laminated teller glass and a strong-room vault with dual-key lockers. Always protect your PIN and OTP — bank staff never ask for them.";
      hotspotId = "lobby";
      topic = "Security";
    } else if (has("reception", "help", "enquiry", "customer service", "where do i")) {
      text = "Our 'May I Help You' reception desk is on the left near the entrance — ideal for quick directions. For account changes or complaints visit the Customer Service pod on the hall floor.";
      hotspotId = "reception";
      topic = "Reception & customer service";
    } else if (has("lounge", "sit", "seat")) {
      text = "General cushioned benches are in the west-central banking hall facing the teller counters, and a quieter Priority Lounge with sofas and a coffee table is beside the lifts on the west side.";
      hotspotId = "lounge";
      topic = "Seating & lounges";
    } else if (has("conference", "meeting", "training")) {
      text = "The First Floor Conference Hall hosts financial literacy camps, MSME workshops and meetings. Along the same corridor you'll find RM cabins, Manager's office, Wealth Lounge and Credit Office.";
      hotspotId = "conf";
      topic = "First floor facilities";
    } else if (has("parking", "car", "vehicle", "drive")) {
      text = "Visitor parking is on the west side of the forecourt with marked bays. Outside, the South Main Road has a signal-controlled zebra crossing — pedestrians cross on the green walking signal while cars stop on red!";
      hotspotId = "parking";
      topic = "Parking";
    } else if (has("hello", "hi", "hey", "namaste", "good morning", "good evening")) {
      text = "Namaste! I'm Riya, your SBI metaverse branch guide. Would you like a guided tour of both floors, or help finding a service like ATMs, lockers, loans or account opening?" + floorHint;
      topic = "Welcome";
    } else if (has("who are you", "your name")) {
      text = "I'm Riya — the SBI AI Guide avatar of this metaverse branch. I can walk, talk, point things out, ride lifts with you and lead a destination-based tour.";
      topic = "Guide";
    } else if (qlen <= 5 && this.lastTopic) {
      const h = this.hotspotForTopic(this.lastTopic);
      return { text: `Regarding ${this.lastTopic}: press "Walk me there" and I'll take you there directly, or ask me a specific question about it!`, hotspotId: h };
    } else {
      text = contextLead + "I can help with: ATMs & cash deposit, cheques, tokens, account opening, YONO/UPI, loans, lockers/vault, passbook kiosks, branch timings, washrooms, lifts, parking, security and emergency exits. Say 'tour' and I'll walk you around both floors!";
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
