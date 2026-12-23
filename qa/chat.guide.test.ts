import assert from "node:assert/strict";
import * as THREE from "three";
import { buildWorld } from "../src/sbi/world";
import { Guide } from "../src/sbi/guide";
import { AvatarLibrary } from "../src/sbi/avatar";
import { addThread, applyContext, addMessage, contextOf, createInitialChatState, setActiveThread, type ChatState } from "../src/sbi/chat";

export function run() {
  const noop = () => {};
  const world = buildWorld({ onHotspot: noop, onDoor: noop, onToken: noop, onServing: noop, onSay: noop, onAccess: noop, onNotice: noop } as any);
  const guide = new Guide(world.root, new AvatarLibrary());
  guide.attach(world, { speak: () => 3 } as any, noop);
  const pos = new THREE.Vector3(0, 0, 9);

  // Speak to the guide using a thread's stored context, exactly as sendChat does.
  const ask = (state: ChatState, threadId: string, text: string) => {
    guide.setContextTopic(contextOf(state, threadId));
    const res = guide.answer(text, pos);
    return { res, context: guide.getContextTopic() };
  };

  // Thread A: loan question
  let state = createInitialChatState();
  const a = state.active;
  let r = ask(state, a, "tell me about home loans");
  state = applyContext(addMessage(state, { from: "guide", text: r.res.text }, a), a, r.context);
  assert.equal(r.context, "Loans");
  assert.equal(r.res.hotspotId, "loan");
  // follow-up in the same thread resolves against Loans
  r = ask(state, a, "tell me more");
  state = applyContext(addMessage(state, { from: "guide", text: r.res.text }, a), a, r.context);
  assert.equal(r.res.hotspotId, "loan", "follow-up in thread A points at the loan desk");
  assert.match(r.res.text, /Loans/);

  // Thread B: a different topic, clean start
  state = addThread(state);
  const b = state.active;
  assert.equal(contextOf(state, b), "");
  r = ask(state, b, "where are the lockers");
  state = applyContext(addMessage(state, { from: "guide", text: r.res.text }, b), b, r.context);
  assert.equal(r.context, "Lockers & vault");
  assert.equal(r.res.hotspotId, "vault");
  r = ask(state, b, "tell me more");
  state = applyContext(addMessage(state, { from: "guide", text: r.res.text }, b), b, r.context);
  assert.equal(r.res.hotspotId, "vault", "follow-up in thread B points at the vault");
  assert.match(r.res.text, /Lockers/);

  // Switch back to A: context is restored from the thread, so follow-up is a loan again
  state = setActiveThread(state, a);
  r = ask(state, state.active, "tell me more");
  assert.equal(r.context, "Loans");
  assert.equal(r.res.hotspotId, "loan", "switching back restores thread A's context");
  assert.match(r.res.text, /Loans/);
  assert.equal(contextOf(state, a), "Loans");
  assert.equal(contextOf(state, b), "Lockers & vault", "thread B untouched by switching");

  // A new thread does not inherit the previous topic: its first answer starts
  // from an empty context, so a greeting is treated as a greeting.
  const fresh = addThread(state);
  r = ask(fresh, fresh.active, "hello");
  assert.equal(r.context, "Welcome", "greeting starts its own context, not the previous thread's topic");
  assert.notEqual(r.context, "Loans");
  assert.equal(r.res.hotspotId, undefined);

  console.log("guide context switching: all assertions passed");
  console.log(`  thread A context: ${contextOf(state, a)} | thread B context: ${contextOf(state, b)}`);
}
