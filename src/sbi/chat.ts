/**
 * Chat threads for the AI guide.
 *
 * One conversation is not enough: a visitor may ask about a loan, then start a
 * fresh conversation about lockers, then come back. Each thread therefore owns
 * its own transcript *and* its own guide context (the topic the guide is
 * following up on), so switching conversations never leaks one into another.
 * Threads are plain serialisable data; persistence lives at the bottom.
 */

export interface ChatMessage {
  from: "you" | "guide";
  text: string;
  actionHotspot?: string;
  /** A practice activity that goes with the answer. */
  desk?: string;
  /** Written by an AI model instead of taken from the prepared answers. */
  ai?: boolean;
}

export interface ChatThread {
  id: string;
  title: string;
  messages: ChatMessage[];
  /** The guide's conversation topic for this thread (empty until something is discussed). */
  context: string;
  updated: number;
}

export interface ChatState {
  threads: ChatThread[];
  active: string;
}

export const DEFAULT_TITLE = "Branch visit";
export const GREETING = "Namaste! I'm Eva, your SBI guide. Ask me anything and I'll come to you — or press 'Start Guided Tour'.";

const STORAGE_KEY = "sbi.guideChat.v2";
const MAX_THREADS = 6;
const MAX_STORED_MESSAGES = 40;
const MAX_LIVE_MESSAGES = 60;

let sequence = 0;

function makeId(now: number): string {
  sequence += 1;
  return `t${now.toString(36)}-${sequence}`;
}

export function newThread(now: number = Date.now()): ChatThread {
  return {
    id: makeId(now),
    title: DEFAULT_TITLE,
    messages: [{ from: "guide", text: GREETING }],
    context: "",
    updated: now,
  };
}

export function createInitialChatState(): ChatState {
  const t = newThread();
  return { threads: [t], active: t.id };
}

export function pickActive(state: ChatState): ChatThread {
  return state.threads.find((t) => t.id === state.active) ?? state.threads[0];
}

export function contextOf(state: ChatState, threadId: string): string {
  return state.threads.find((t) => t.id === threadId)?.context ?? "";
}

/** Appends a message. The reply path passes an explicit thread id so a reply cannot land in the wrong chat. */
export function addMessage(state: ChatState, message: ChatMessage, threadId: string = state.active): ChatState {
  // Ignore an identical consecutive line: the guide re-greets on every page
  // load, and that must not stack up in a conversation restored from storage.
  const target = state.threads.find((t) => t.id === threadId);
  const last = target?.messages[target.messages.length - 1];
  if (last && last.from === message.from && last.text === message.text) return state;
  return {
    ...state,
    threads: state.threads.map((t) =>
      t.id === threadId
        ? { ...t, messages: [...t.messages.slice(-(MAX_LIVE_MESSAGES - 1)), message], updated: Date.now() }
        : t
    ),
  };
}

export function isDefaultTitle(title: string): boolean {
  return !title || title === DEFAULT_TITLE;
}

/** Names a still-unnamed thread after its first question. Later messages leave the title alone. */
export function applyTitle(state: ChatState, threadId: string, text: string): ChatState {
  return {
    ...state,
    threads: state.threads.map((t) => {
      if (t.id !== threadId || !isDefaultTitle(t.title)) return t;
      const title = text.trim().replace(/\s+/g, " ").slice(0, 30);
      return title ? { ...t, title } : t;
    }),
  };
}

export function applyContext(state: ChatState, threadId: string, context: string): ChatState {
  return { ...state, threads: state.threads.map((t) => (t.id === threadId ? { ...t, context } : t)) };
}

export function setActiveThread(state: ChatState, threadId: string): ChatState {
  return state.threads.some((t) => t.id === threadId) ? { ...state, active: threadId } : state;
}

/** Starts a new conversation with a clean context; existing threads are kept. */
export function addThread(state: ChatState, now: number = Date.now()): ChatState {
  const t = newThread(now);
  return { threads: [...state.threads.slice(-(MAX_THREADS - 1)), t], active: t.id };
}

/** Removes a conversation. Always leaves at least one behind. */
export function removeThread(state: ChatState, threadId: string): ChatState {
  const remaining = state.threads.filter((t) => t.id !== threadId);
  if (remaining.length === 0) return createInitialChatState();
  const active = state.active === threadId ? remaining[remaining.length - 1].id : state.active;
  return { threads: remaining, active };
}

// ---------------------------------------------------------------------------
// Persistence: conversations survive a reload. Storage failures (private mode,
// full quota) are never fatal — the chat simply stays in memory.
// ---------------------------------------------------------------------------
function browserStorage(): Storage | null {
  try {
    return typeof localStorage !== "undefined" ? localStorage : null;
  } catch {
    return null;
  }
}

function isMessage(m: unknown): m is ChatMessage {
  if (!m || typeof m !== "object") return false;
  const x = m as Record<string, unknown>;
  return (x.from === "you" || x.from === "guide") && typeof x.text === "string";
}

function parseThread(raw: unknown): ChatThread | null {
  if (!raw || typeof raw !== "object") return null;
  const x = raw as Record<string, unknown>;
  if (typeof x.id !== "string" || !x.id) return null;
  if (typeof x.title !== "string") return null;
  if (!Array.isArray(x.messages)) return null;
  const messages = x.messages
    .filter(isMessage)
    .slice(-MAX_STORED_MESSAGES)
    .map((m) => ({
      from: m.from,
      text: m.text,
      ...(typeof m.actionHotspot === "string" ? { actionHotspot: m.actionHotspot } : {}),
      ...(typeof m.desk === "string" ? { desk: m.desk } : {}),
      ...(m.ai === true ? { ai: true } : {}),
    }));
  if (messages.length === 0) messages.push({ from: "guide", text: GREETING });
  return {
    id: x.id,
    title: x.title || DEFAULT_TITLE,
    messages,
    context: typeof x.context === "string" ? x.context : "",
    updated: typeof x.updated === "number" ? x.updated : Date.now(),
  };
}

export function loadChatState(storage: Storage | null = browserStorage()): ChatState | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as { threads?: unknown; active?: unknown };
    if (!Array.isArray(data.threads)) return null;
    const threads = data.threads
      .map(parseThread)
      .filter((t): t is ChatThread => t !== null)
      .slice(-MAX_THREADS);
    if (threads.length === 0) return null;
    const active = threads.some((t) => t.id === data.active) ? (data.active as string) : threads[threads.length - 1].id;
    return { threads, active };
  } catch {
    return null;
  }
}

export function saveChatState(state: ChatState, storage: Storage | null = browserStorage()): void {
  if (!storage) return;
  try {
    const threads = state.threads.slice(-MAX_THREADS).map((t) => ({
      ...t,
      messages: t.messages.slice(-MAX_STORED_MESSAGES),
    }));
    storage.setItem(STORAGE_KEY, JSON.stringify({ threads, active: state.active }));
  } catch {
    /* storage unavailable or full: keep working in memory */
  }
}

/** Restores a saved chat, falling back to a fresh one. */
export function restoreChatState(storage: Storage | null = browserStorage()): ChatState {
  return loadChatState(storage) ?? createInitialChatState();
}
