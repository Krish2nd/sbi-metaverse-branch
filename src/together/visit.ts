import * as THREE from "three";
import { FACE } from "../sbi/face";
import { getRelaySockets, joinRoom, type MessageAction, type Room } from "trystero";
import type { Avatar, AvatarLibrary } from "../sbi/avatar";
import { CAST, readLook, type Look } from "../sbi/look";
import { Allowance, cleanText, MAX_FRIENDS, readHello, readPose, wireHello, type Hello } from "./protocol";

/**
 * Visiting the branch with friends, without a server of our own. Browsers find each other
 * through public relays, which only see scrambled messages, and then talk to each other
 * directly. The code in the invite link is the key to the visit.
 */

const APP_ID = "krish2nd/sbi-metaverse-branch";
const SEND_EVERY = 0.1;
const WAVE_SECONDS = 2.6;

export interface Friend extends Hello {
  id: string;
}
export interface VisitLine {
  id: number;
  name: string;
  text: string;
  mine: boolean;
}
export interface VisitState {
  code: string | null;
  /** connecting: no relay answers yet. ready: friends can join. offline: relays cannot be reached. */
  status: "idle" | "connecting" | "ready" | "offline";
  friends: Friend[];
  lines: VisitLine[];
}

interface Body extends Friend {
  avatar: Avatar;
  tag: THREE.Sprite;
  target: THREE.Vector3;
  yaw: number;
  seen: boolean;
  waveUntil: number;
  said: string;
  saidUntil: number;
  drawn: string;
  poses: Allowance;
  talk: Allowance;
}

const IDLE: VisitState = { code: null, status: "idle", friends: [], lines: [] };

export class SharedVisit {
  private state: VisitState = IDLE;
  private readonly subs = new Set<() => void>();
  private readonly bodies = new Map<string, Body>();
  private room: Room | null = null;
  private pose?: MessageAction<number[]>;
  private hello?: MessageAction<Record<string, string | number>>;
  private say?: MessageAction<string>;
  private waveTo?: MessageAction<number>;
  private me: Hello = readHello(null);
  private clock = 0;
  private sinceSent = 0;
  private last = "";
  private lineId = 0;
  private relayTimer = 0;
  private leaving: Promise<unknown> = Promise.resolve();
  private waving = 0;
  /** The direction of the chair at a place, if there is one. A friend who is there sits on it. */
  seatAt: (p: THREE.Vector3) => number | undefined = () => undefined;
  onEvent: (kind: "join" | "leave" | "say" | "wave" | "full", name: string, text?: string) => void = () => {};

  constructor(private readonly scene: THREE.Object3D, private readonly people: AvatarLibrary) {}

  get = (): VisitState => this.state;
  subscribe = (f: () => void): (() => void) => {
    this.subs.add(f);
    return () => this.subs.delete(f);
  };
  private set(next: Partial<VisitState>): void {
    this.state = { ...this.state, ...next };
    this.subs.forEach((f) => f());
  }
  private publishFriends(): void {
    this.set({ friends: [...this.bodies.values()].map(({ id, name, look }) => ({ id, name, look })) });
  }

  /** Clean a name and a look of our own. */
  private own(me: Hello): Hello {
    return readHello(wireHello(me));
  }

  async join(code: string, me: Hello): Promise<void> {
    if (this.room) this.leave();
    this.me = this.own(me);
    this.set({ ...IDLE, code, status: "connecting" });
    await this.leaving;
    if (this.state.code !== code || this.room) return;
    let room: Room;
    try {
      room = joinRoom({ appId: APP_ID, password: code, relayConfig: { redundancy: 7, warnOnRelayFailure: false }, maxReceiveBytes: 4096 }, `visit-${code}`);
    } catch {
      this.set({ status: "offline" });
      return;
    }
    this.room = room;
    this.hello = room.makeAction<Record<string, string | number>>("hello");
    this.hello.onMessage((data, { peerId }) => {
        const b = this.bodies.get(peerId);
        if (!b || !b.talk.take(performance.now())) return;
        const known = b.name;
        const next = readHello(data);
        this.dress(b, next.look);
        b.name = next.name;
        this.publishFriends();
        if (!known) this.onEvent("join", b.name);
    });
    this.pose = room.makeAction<number[]>("pose");
    this.pose.onMessage((data, { peerId }) => {
        const b = this.bodies.get(peerId);
        const p = readPose(data);
        if (!b || !p || !b.poses.take(performance.now())) return;
        b.target.set(p[0], p[1], p[2]);
        b.yaw = p[3];
        // The first position, and a jump across the branch, are not walked.
        if (!b.seen || b.avatar.group.position.distanceTo(b.target) > 6) {
          b.avatar.group.position.copy(b.target);
          b.avatar.group.rotation.y = b.yaw;
        }
        b.seen = true;
    });
    this.say = room.makeAction<string>("say");
    this.say.onMessage((data, { peerId }) => {
        const b = this.bodies.get(peerId);
        const text = cleanText(data, 160);
        if (!b || !text || !b.talk.take(performance.now())) return;
        b.said = text;
        b.saidUntil = this.clock + 4 + text.length * 0.06;
        this.addLine(b.name, text, false);
        this.onEvent("say", b.name, text);
    });
    this.waveTo = room.makeAction<number>("wave");
    this.waveTo.onMessage((_, { peerId }) => {
        const b = this.bodies.get(peerId);
        if (!b || !b.talk.take(performance.now())) return;
        b.waveUntil = this.clock + WAVE_SECONDS;
        this.onEvent("wave", b.name);
    });
    room.onPeerJoin(({ peerId: id }) => {
      if (this.bodies.size >= MAX_FRIENDS) {
        this.onEvent("full", "");
        return;
      }
      this.addBody(id);
      void this.hello?.send(wireHello(this.me), { target: id }).catch(() => undefined);
      this.last = ""; // send the newcomer our position even when standing still
    });
    room.onPeerLeave(({ peerId: id }) => {
      const b = this.bodies.get(id);
      if (!b) return;
      this.drop(b);
      this.publishFriends();
      if (b.name) this.onEvent("leave", b.name);
    });
    const started = performance.now();
    this.relayTimer = window.setInterval(() => {
      const open = Object.values(getRelaySockets()).some((s) => (s as WebSocket | undefined)?.readyState === 1);
      const status = open || this.bodies.size ? "ready" : performance.now() - started > 12000 ? "offline" : "connecting";
      if (status !== this.state.status) this.set({ status });
    }, 700);
  }

  leave(): void {
    window.clearInterval(this.relayTimer);
    const room = this.room;
    this.room = null;
    this.pose = this.hello = this.say = this.waveTo = undefined;
    if (room) {
      this.leaving = room.leave().catch(() => undefined);
    }
    for (const b of [...this.bodies.values()]) this.drop(b);
    this.set(IDLE);
  }

  /** Changes the name or the look while visiting. */
  rename(me: Hello): void {
    this.me = this.own(me);
    void this.hello?.send(wireHello(this.me)).catch(() => undefined);
  }

  talk(text: string): boolean {
    const line = cleanText(text, 160);
    if (!line || !this.say) return false;
    void this.say.send(line).catch(() => undefined);
    this.addLine(this.me.name, line, true);
    return true;
  }
  wave(): void {
    if (this.clock < this.waving) return;
    this.waving = this.clock + 1.5;
    void this.waveTo?.send(1).catch(() => undefined);
  }

  /** Where a friend stands, for walking over to them. */
  /** True while a friend is at this place. */
  isAt(p: THREE.Vector3, reach = 0.4): boolean {
    for (const b of this.bodies.values()) if (b.seen && b.target.distanceTo(p) < reach) return true;
    return false;
  }

  /** Adds where every friend stands to `out`. */
  addPlaces(out: THREE.Vector3[]): void {
    for (const b of this.bodies.values()) if (b.seen) out.push(b.avatar.group.position);
  }

  placeOf(id: string): { pos: THREE.Vector3; yaw: number } | null {
    const b = this.bodies.get(id);
    return b?.seen ? { pos: b.target.clone(), yaw: b.yaw } : null;
  }

  private addLine(name: string, text: string, mine: boolean): void {
    this.set({ lines: [...this.state.lines.slice(-39), { id: ++this.lineId, name, text, mine }] });
  }

  private addBody(id: string): void {
    const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(document.createElement("canvas")), transparent: true, depthWrite: false, toneMapped: false, fog: false }));
    tag.renderOrder = 20;
    const look = readLook({}, 0);
    const avatar = this.people.create({ role: "customer", female: true, look }, 0);
    const b: Body = {
      id, name: "", look, avatar, tag, target: new THREE.Vector3(), yaw: 0, seen: false, waveUntil: 0, said: "", saidUntil: 0, drawn: "",
      poses: new Allowance(30, 20), talk: new Allowance(8, 1.5),
    };
    avatar.group.visible = tag.visible = false;
    this.scene.add(avatar.group, tag);
    this.bodies.set(id, b);
    void this.people.load();
    this.publishFriends();
  }

  private dress(b: Body, look: Look): void {
    if (b.look.who === look.who) {
      b.look = look;
      b.avatar.wear(look);
      return;
    }
    const at = b.avatar.group.position.clone();
    const turn = b.avatar.group.rotation.y;
    this.people.remove(b.avatar);
    b.look = look;
    b.avatar = this.people.create({ role: "customer", female: CAST[look.who].female, look }, 0);
    b.avatar.group.position.copy(at);
    b.avatar.group.rotation.y = turn;
    this.scene.add(b.avatar.group);
    void this.people.load();
  }

  private drop(b: Body): void {
    this.bodies.delete(b.id);
    this.people.remove(b.avatar);
    b.tag.removeFromParent();
    b.tag.material.map?.dispose();
    b.tag.material.dispose();
  }

  private drawTag(b: Body): void {
    const said = b.saidUntil > this.clock ? b.said : "";
    const key = `${b.name}|${said}`;
    if (key === b.drawn) return;
    b.drawn = key;
    const c = document.createElement("canvas");
    const ctx = c.getContext("2d")!;
    const nameFont = `600 36px ${FACE}`;
    const textFont = `400 34px ${FACE}`;
    ctx.font = textFont;
    const rows: string[] = [];
    for (const word of said ? said.split(" ") : []) {
      const cur = rows[rows.length - 1];
      if (cur !== undefined && ctx.measureText(`${cur} ${word}`).width < 460) rows[rows.length - 1] = `${cur} ${word}`;
      else rows.push(word);
    }
    if (rows.length > 4) rows.splice(4, rows.length, "…");
    const widest = Math.max(0, ...rows.map((r) => ctx.measureText(r).width));
    ctx.font = nameFont;
    const nameW = ctx.measureText(b.name || "…").width;
    const w = (c.width = Math.ceil(Math.min(620, Math.max(nameW + 44, widest + 48))));
    const bubble = rows.length ? rows.length * 40 + 28 : 0;
    const h = (c.height = bubble + 62);
    const pill = (x: number, y: number, pw: number, ph: number, fill: string) => {
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.roundRect(x, y, pw, ph, 20);
      ctx.fill();
    };
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    if (rows.length) {
      pill(0, 0, w, bubble, "#ffffff");
      ctx.fillStyle = "#12151c";
      ctx.font = textFont;
      rows.forEach((r, i) => ctx.fillText(r, w / 2, 34 + i * 40, w - 24));
    }
    pill((w - nameW - 40) / 2, h - 52, nameW + 40, 50, "#1558d6");
    ctx.fillStyle = "#ffffff";
    ctx.font = nameFont;
    ctx.fillText(b.name || "…", w / 2, h - 23);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    b.tag.material.map?.dispose();
    b.tag.material.map = tex;
    b.tag.material.needsUpdate = true;
    b.tag.center.set(0.5, 0);
    b.tag.scale.set(w / 200, h / 200, 1);
  }

  update(dt: number, me: THREE.Vector3, yaw: number): void {
    this.clock += dt;
    if (!this.room) return;
    this.sinceSent += dt;
    if (this.sinceSent >= SEND_EVERY && this.bodies.size && this.pose) {
      this.sinceSent = 0;
      // Three's camera looks along -z, a body along +z.
      const p = [me.x, me.y, me.z, yaw + Math.PI].map((n) => Math.round(n * 100) / 100);
      const key = p.join();
      if (key !== this.last) {
        this.last = key;
        void this.pose.send(p).catch(() => undefined);
      }
    }
    const now = performance.now() / 1000;
    for (const b of this.bodies.values()) {
      const g = b.avatar.group;
      g.visible = b.tag.visible = b.seen;
      if (!b.seen) continue;
      const x = g.position.x;
      const z = g.position.z;
      g.position.lerp(b.target, 1 - Math.exp(-dt * 9));
      const pace = dt > 0 ? Math.hypot(g.position.x - x, g.position.z - z) / dt : 0;
      const moving = pace > 0.25;
      const seat = moving ? undefined : this.seatAt(b.target);
      const turn = (moving ? Math.atan2(g.position.x - x, g.position.z - z) : (seat ?? b.yaw)) - g.rotation.y;
      g.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-dt * 10));
      const waving = b.waveUntil > this.clock;
      // On a chair, or on the move, only the arm waves.
      const stands = !moving && seat === undefined;
      b.avatar.arms = waving && !stands ? "wave" : null;
      b.avatar.update(moving ? (pace > 2.6 ? "run" : "walk") : !stands ? "sit" : waving ? "wave" : "idle", now, dt, 0, pace);
      this.drawTag(b);
      b.tag.position.set(g.position.x, g.position.y + 1.98, g.position.z);
    }
  }

  dispose(): void {
    this.leave();
    this.subs.clear();
  }
}
