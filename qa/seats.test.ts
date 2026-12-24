import * as THREE from "three";
import { buildWorld } from "../src/sbi/world";
import { Player, type InputState } from "../src/sbi/player";
import { AvatarLibrary } from "../src/sbi/avatar";
import { AutoWalk } from "../src/sbi/autowalk";
import { Chairs } from "../src/sbi/chairs";
import { overlapsAt } from "../src/sbi/physics";
import { readSession } from "../src/sbi/session";
import { companyWish, hello } from "../src/sbi/greetings";

/** Sitting down and getting up, going back to a visit, and asking Riya for company. */
const noop = () => {};
let failed = 0;
const ok = (cond: boolean, what: string) => {
  console.log(`${cond ? "ok  " : "FAIL"} ${what}`);
  if (!cond) failed++;
};

export function run() {
  const world = buildWorld({ onHotspot: noop, onDoor: noop, onToken: noop, onServing: noop, onSay: noop, onAccess: noop, onNotice: noop } as never);
  const player = new Player(world.root, new AvatarLibrary());
  const still: InputState = { f: 0, b: 0, l: 0, r: 0, run: false, jump: false };
  const go: InputState = { ...still, f: 1 };
  const free = world.seats.filter((s) => !s.taken);
  ok(free.length > 40 && world.seats.length - free.length === world.staffPosts.filter((s) => s.state !== "stand").length + world.sitters.length, `${free.length} free seats, ${world.seats.length - free.length} taken`);

  let bad = 0, far = 0, wrongWay = 0;
  for (const s of free) {
    // Come from in front of it
    player.teleport(s.pos.x + Math.sin(s.rotY) * 1.4, s.pos.y, s.pos.z + Math.cos(s.rotY) * 1.4, 0);
    player.sit(s);
    for (let i = 0; i < 60; i++) player.update(1 / 60, world.spatial, still, world.baseGround);
    if (player.pos.distanceTo(s.pos) > 0.01 || Math.abs(player.smoothEyeY - s.pos.y - 1.2) > 0.01) bad++;
    if (Math.cos(player.yaw + Math.PI - s.rotY) < 0.99) wrongWay++;
    for (let i = 0; i < 60; i++) player.update(1 / 60, world.spatial, i < 5 ? go : still, world.baseGround);
    if (player.seat || overlapsAt(world.spatial, player.pos.x, player.pos.y, player.pos.z, 0.29, 1.74, 0.25) || Math.abs(player.pos.y - s.pos.y) > 0.3) {
      bad++;
      console.log("     stuck at", s.pos.toArray().map((v) => v.toFixed(2)).join(" "), player.pos.toArray().map((v) => v.toFixed(2)).join(" "));
    }
    if (player.pos.distanceTo(s.pos) > 1.9) {
      far++;
      console.log("     far", player.pos.distanceTo(s.pos).toFixed(2), s.pos.toArray().map((v) => v.toFixed(2)).join(" "), "rot", s.rotY.toFixed(2), player.pos.toArray().map((v) => v.toFixed(2)).join(" "));
    }
  }
  ok(!bad, "every free seat can be used, and left onto free floor");
  ok(!far, "getting up never throws the visitor across the room");
  ok(!wrongWay, "sitting down turns to the front");

  // ---- From one chair to another: up, a few steps, and down again
  const walk = new AutoWalk(world);
  let through = 0, failedMoves = 0, moves = 0, longest = 0;
  const chairs = new Chairs(world, walk, player, (seat) => player.sit(seat));
  walk.onEnd = (to) => chairs.ended(to.seat!);
  for (const a of free) {
    const near = free.filter((b) => b !== a && Math.abs(b.pos.y - a.pos.y) < 0.5 && Math.hypot(b.pos.x - a.pos.x, b.pos.z - a.pos.z) < 3.4).slice(0, 3);
    for (const b of near) {
      moves++;
      player.teleport(a.pos.x + Math.sin(a.rotY), a.pos.y, a.pos.z + Math.cos(a.rotY), 0);
      player.sit(a);
      for (let i = 0; i < 60; i++) player.update(1 / 60, world.spatial, { ...still }, world.baseGround);
      chairs.go(b);
      let stood = false;
      for (let i = 0; i < 60 * 14 && (!stood || player.seat !== b || player.pos.distanceTo(b.pos) > 0.01); i++) {
        longest = Math.max(longest, i / 60);
        const input = { ...still };
        if (chairs.update(1 / 60)) break;
        if (walk.trip) walk.update(1 / 60, player, input);
        player.update(1 / 60, world.spatial, input, world.baseGround);
        if (!player.seat) stood = true;
        else if (player.seat === b && !stood) through++;
      }
      if (player.seat !== b || player.pos.distanceTo(b.pos) > 0.01) {
        failedMoves++;
        console.log("     not there", a.pos.toArray().map((v) => v.toFixed(1)).join(" "), "to", b.pos.toArray().map((v) => v.toFixed(1)).join(" "), "at", player.pos.toArray().map((v) => v.toFixed(1)).join(" "), !!walk.trip);
      }
      walk.stop();
    }
  }
  ok(!through, "nobody changes chairs without getting up first");
  ok(!failedMoves, `${moves} moves from one chair to another end on the new one within ${longest.toFixed(1)} s`);

  player.sit(free[0]);
  for (let i = 0; i < 90; i++) player.update(1 / 60, world.spatial, go, world.baseGround);
  ok(player.seat === free[0], "a key that is still held does not end sitting at once");
  player.teleport(0, 0, 9);
  ok(player.seat === null, "going somewhere else gets up");

  // ---- Going back to a visit
  const now = Date.now();
  const s = { at: now - 5000, pos: [1, 0, 2], yaw: 1, pitch: 0, mode: "tp", seat: -1, sky: "night", rain: true, sound: true, serving: 14, token: 21, access: ["vault"], met: true, company: false, tour: -1, desk: "loan", chat: false };
  ok(JSON.stringify(readSession(JSON.stringify(s), now)) === JSON.stringify(s), "a saved visit is read back unchanged");
  const broken: unknown[] = [null, 5, {}, { ...s, pos: [1e9, 0, 0] }, { ...s, pos: "x" }, { ...s, mode: "fly" }, { ...s, sky: 3 }, { ...s, at: now - 9e9 }, { ...s, token: "T" }, { ...s, yaw: null }];
  ok(broken.every((b) => readSession(JSON.stringify(b), now) === null) && readSession("{oops", now) === null && readSession(null, now) === null, "damaged or old visits are ignored");
  world.restore({ serving: 14, token: 21, access: ["vault"] });
  ok(world.serving === 14 && world.myToken === 21 && world.hasAccess("vault") && world.issueToken() === 22, "the queue goes on from there");

  // ---- Company
  for (const t of ["stop following me", "Don't follow me please", "wait here", "please stay here", "leave me alone", "पीछे मत आओ", "यहीं रुको", "इथेच थांब", "yahin ruko"]) ok(companyWish(t, "en")?.company === false, `stay: ${t}`);
  for (const t of ["come with me", "follow me", "walk with me", "मेरे साथ चलो", "माझ्यासोबत ये", "mere saath chalo"]) ok(companyWish(t, "en")?.company === true, `come: ${t}`);
  for (const t of ["where is the ATM", "how long is the wait", "what documents do I need", "take me to the lockers", "do I have to wait in line", "come tomorrow?", "मुझे खाता खोलना है", "खाते कसे उघडायचे?", "I lost my card", "is a co-applicant needed"]) ok(companyWish(t, "en") === null, `other: ${t}`);
  ok(new Set([hello("guard", "en"), hello("guard", "en")]).size === 2, "people say different things");
  if (failed) throw new Error(`${failed} failed`);
}
