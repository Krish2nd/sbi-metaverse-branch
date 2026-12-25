import * as THREE from "three";
import { buildWorld } from "../src/sbi/world";
import { Guide } from "../src/sbi/guide";
import { AvatarLibrary } from "../src/sbi/avatar";
import { DESK } from "../src/sbi/manners";
import { GREETING } from "../src/sbi/chat";

/** Eva's desk-first behaviour: silent at her desk until called, then she comes and greets; dismissed, she sits back down. */
const noop = () => {};
let failed = 0;
const ok = (cond: boolean, what: string) => {
  console.log(`${cond ? "ok  " : "FAIL"} ${what}`);
  if (!cond) failed++;
};

export function run() {
  const world = buildWorld({ onHotspot: noop, onDoor: noop, onToken: noop, onServing: noop, onSay: noop, onAccess: noop, onNotice: noop } as never);
  const guide = new Guide(world.root, new AvatarLibrary());
  const lines: string[] = [];
  guide.attach(world, { speak: () => 3 } as never, (m) => lines.push(m));
  world.elevators.riders.push(guide.pos);
  const me = new THREE.Vector3(0, 0, 9.6); // the lobby, a few steps from her desk
  let t = 0;
  const step = (seconds: number) => {
    for (let i = 0; i < seconds * 60; i++) {
      guide.update(1 / 60, me);
      world.update(1 / 60, (t += 1 / 60), [me, guide.pos]);
    }
  };
  const until = (seconds: number, done: () => boolean) => {
    for (let i = 0; i < seconds * 60 && !done(); i++) {
      guide.update(1 / 60, me);
      world.update(1 / 60, (t += 1 / 60), [me, guide.pos]);
    }
  };

  ok(guide.mode === "desk" && guide.seated, "she starts at her desk, not following");
  ok(guide.pos.distanceTo(DESK.chair) < 0.01, "seated in her desk chair");
  step(8);
  ok(guide.mode === "desk" && guide.seated && lines.length === 0, "no greeting while she is not called");

  guide.summon();
  ok(guide.mode === "follow" && !guide.seated, "called, she rises from her desk");
  until(30, () => guide.pos.distanceTo(me) <= 4);
  ok(guide.pos.distanceTo(me) <= 4, `she walks to the visitor (${guide.pos.distanceTo(me).toFixed(1)} m)`);
  step(2);
  ok(lines.some((l) => l.includes("Eva") && l.includes("Namaste")), "and greets them by her new name on arrival");

  guide.setCompany(false);
  until(45, () => guide.seated);
  ok(guide.mode === "desk" && guide.seated && guide.pos.distanceTo(DESK.chair) < 0.3, "dismissed, she returns to her desk and sits");

  // Asking a question from her desk (chat / help screen) calls her too.
  guide.answer("where is the atm?", me);
  ok(guide.mode === "follow" && !guide.seated, "answering from her desk calls her to the visitor");

  // A stray teleport must not strand her seated in mid-air (the ramp bug):
  // seated at her desk, moved away behind her back, she stands and walks home.
  guide.setCompany(false);
  until(45, () => guide.seated && guide.pos.distanceTo(DESK.chair) < 0.3);
  guide.pos.set(1.45, -0.32, 18.1);
  step(2);
  ok(!guide.seated || guide.pos.distanceTo(DESK.chair) < 0.6, "moved from her chair, she is no longer seated in mid-air");
  until(45, () => guide.seated && guide.pos.distanceTo(DESK.chair) < 0.3);
  ok(guide.seated && guide.pos.distanceTo(DESK.chair) < 0.3, "and she walks back to her desk and sits");

  ok(!GREETING.includes("Riya") && GREETING.includes("Eva"), "the chat greeting names Eva");
  if (failed) throw new Error(`${failed} failed`);
}
