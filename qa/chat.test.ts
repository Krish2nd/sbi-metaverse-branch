import assert from "node:assert/strict";
import {
  addMessage, addThread, applyContext, applyTitle, contextOf, createInitialChatState,
  DEFAULT_TITLE, GREETING, loadChatState, newThread, pickActive, removeThread, restoreChatState,
  saveChatState, setActiveThread, type ChatState,
} from "../src/sbi/chat";

class MemoryStorage {
  private data = new Map<string, string>();
  getItem(k: string) { return this.data.has(k) ? this.data.get(k)! : null; }
  setItem(k: string, v: string) { this.data.set(k, v); }
  removeItem(k: string) { this.data.delete(k); }
}

// 1. fresh state
let s: ChatState = createInitialChatState();
assert.equal(s.threads.length, 1);
assert.equal(pickActive(s).messages[0].text, GREETING);
assert.equal(pickActive(s).context, "");

// 2. a conversation gets a title and a context, messages land in that thread only
const a = s.active;
s = applyContext(addMessage(s, { from: "you", text: "tell me about home loans" }, a), a, "Loans");
s = applyTitle(s, a, "tell me about home loans");
assert.equal(pickActive(s).title, "tell me about home loans");
assert.equal(contextOf(s, a), "Loans");

// 3. switching to a new conversation gives a clean context and keeps the old one intact
s = addThread(s);
const b = s.active;
assert.notEqual(a, b);
assert.equal(pickActive(s).context, "", "new conversation starts with no topic");
assert.equal(pickActive(s).title, DEFAULT_TITLE);
assert.equal(contextOf(s, a), "Loans", "first conversation keeps its topic");
assert.equal(s.threads.find(t => t.id === a)!.messages.length, 2);

// 4. the second conversation develops its own context
s = applyContext(addMessage(s, { from: "you", text: "locker rent" }, b), b, "Lockers & vault");
assert.equal(contextOf(s, b), "Lockers & vault");
assert.equal(contextOf(s, a), "Loans");

// 5. switching back restores the first conversation's history *and* context
s = setActiveThread(s, a);
assert.equal(s.active, a);
assert.equal(contextOf(s, s.active), "Loans");
assert.equal(pickActive(s).messages.at(-1)!.text, "tell me about home loans");

// 6. switching to an unknown id is ignored
assert.equal(setActiveThread(s, "nope").active, a);

// 7. persistence round-trip: threads, transcripts, topics all survive
const store = new MemoryStorage();
saveChatState(s, store as unknown as Storage);
const restored = restoreChatState(store as unknown as Storage);
assert.equal(restored.active, a);
assert.equal(restored.threads.length, 2);
assert.equal(contextOf(restored, a), "Loans");
assert.equal(contextOf(restored, b), "Lockers & vault");
assert.equal(restored.threads.find(t => t.id === b)!.messages.length, 2);

// 8. a reply pinned to the old thread after switching still goes to that thread
let s8 = addThread(s);
const activeBeforeReply = s8.active;
s8 = addMessage(s8, { from: "guide", text: "reply to old thread" }, a);
assert.equal(s8.active, activeBeforeReply, "active conversation unchanged by a late reply");
assert.equal(s8.threads.find(t => t.id === a)!.messages.at(-1)!.text, "reply to old thread");
assert.equal(s8.threads.find(t => t.id === activeBeforeReply)!.messages.length, 1);

// 9. deleting the active conversation falls back to another and keeps working
const del = removeThread(s8, s8.active);
assert.equal(del.threads.length, 2);
assert.notEqual(del.active, activeBeforeReply);
assert.ok(del.threads.some(t => t.id === del.active));
// deleting the last one leaves a fresh conversation
let only = createInitialChatState();
only = removeThread(only, only.active);
assert.equal(only.threads.length, 1);
assert.equal(pickActive(only).messages.length, 1);

// 10. corrupt or foreign storage never throws and falls back cleanly
const bad = new MemoryStorage();
bad.setItem("sbi.guideChat.v2", "{not json");
assert.equal(loadChatState(bad as unknown as Storage), null);
const weird = new MemoryStorage();
weird.setItem("sbi.guideChat.v2", JSON.stringify({ threads: [{ id: 1 }, { id: "ok", title: "x", messages: [{ from: "you", text: "hi" }], context: 5 }], active: "missing" }));
const recovered = loadChatState(weird as unknown as Storage);
assert.ok(recovered && recovered.threads.length === 1 && recovered.threads[0].id === "ok");
assert.equal(recovered!.active, "ok");
assert.equal(recovered!.threads[0].context, "", "non-string context discarded");

// 11. at most six conversations are kept; the newest is active
let many = createInitialChatState();
for (let i = 0; i < 10; i++) many = addThread(many);
assert.equal(many.threads.length, 6);
assert.equal(many.active, many.threads.at(-1)!.id);

// 12. an identical consecutive line (the guide's repeated greeting) is not stacked
let dup = createInitialChatState();
const dupId = dup.active;
const beforeDup = pickActive(dup).messages.length;
dup = addMessage(dup, { from: "guide", text: GREETING }, dupId);
assert.equal(pickActive(dup).messages.length, beforeDup, "duplicate consecutive message ignored");
dup = addMessage(dup, { from: "you", text: "hi" }, dupId);
dup = addMessage(dup, { from: "guide", text: GREETING }, dupId);
assert.equal(pickActive(dup).messages.length, beforeDup + 2, "a real follow-up still gets through");

console.log("chat thread/context unit tests: 12 groups passed");
