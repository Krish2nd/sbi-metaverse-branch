import { Saved, type Lang } from "../bank/lang";
import { LEAN } from "../sbi/lean";
import { checkAnswer, hideNumbers, instructions, type Turn } from "./facts";

/**
 * Real AI answers without a server of our own. Either the visitor's own free Google AI key,
 * called straight from this page, or a model that runs on the visitor's graphics card.
 */

export interface AiChoice {
  mode: "off" | "google" | "device";
  key: string;
}
export const aiStore = new Saved<AiChoice>("sbi-ai", { mode: "off", key: "" }, (v): v is AiChoice => {
  const a = v as AiChoice | null;
  return !!a && ["off", "google", "device"].includes(a.mode) && typeof a.key === "string";
});

export type Trouble = "key" | "busy" | "offline" | "refused" | "slow" | "failed";
export class AiError extends Error {
  constructor(readonly trouble: Trouble) {
    super(trouble);
  }
}

// The steady name first, then Google's own "latest" name in case the first is retired.
const MODELS = ["gemini-3.5-flash-lite", "gemini-flash-lite-latest"];

async function askGoogle(key: string, system: string, turns: Turn[], signal: AbortSignal): Promise<string> {
  const body = JSON.stringify({
    systemInstruction: { parts: [{ text: system }] },
    contents: turns.map((t) => ({ role: t.from === "you" ? "user" : "model", parts: [{ text: t.text }] })),
    generationConfig: { maxOutputTokens: 1200, temperature: 0.4 },
  });
  for (const model of MODELS) {
    let res: Response;
    try {
      res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": key },
        body,
        signal,
        referrerPolicy: "strict-origin-when-cross-origin",
      });
    } catch {
      throw new AiError(signal.aborted ? "slow" : "offline");
    }
    if (res.status === 404) continue;
    if (res.status === 429 || res.status === 503) throw new AiError("busy");
    if (res.status === 400 || res.status === 401 || res.status === 403) {
      const why = await res.text().catch(() => "");
      throw new AiError(res.status !== 400 || /API_KEY|API key/i.test(why) ? "key" : "failed");
    }
    if (!res.ok) throw new AiError("failed");
    const data = (await res.json().catch(() => null)) as { candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[] } | null;
    const text = data?.candidates?.[0]?.content?.parts?.filter((p) => !p.thought).map((p) => p.text ?? "").join("");
    if (!text) throw new AiError("refused");
    return text;
  }
  throw new AiError("failed");
}

// ---------------------------------------------------------------- on this device

export interface DeviceState {
  status: "idle" | "checking" | "unsupported" | "loading" | "ready" | "failed";
  /** 0 to 1 while loading. */
  progress: number;
}
export const DEVICE_MODEL = "Qwen3.5-2B-q4f16_1-MLC";
const DEVICE_MODEL_F32 = "Qwen3.5-2B-q4f32_1-MLC";

type FromWorker = { type: "progress"; value: number } | { type: "ready" } | { type: "error"; id?: number } | { type: "token"; id: number; text: string } | { type: "done"; id: number; text: string };

class DeviceBrain {
  private state: DeviceState = { status: "idle", progress: 0 };
  private readonly subs = new Set<() => void>();
  private worker: Worker | null = null;
  private nextId = 0;
  private readonly waiting = new Map<number, { onText: (t: string) => void; done: (t: string) => void; fail: (e: Error) => void }>();

  get = (): DeviceState => this.state;
  subscribe = (f: () => void): (() => void) => {
    this.subs.add(f);
    return () => this.subs.delete(f);
  };
  private set(status: DeviceState["status"], progress = 0): void {
    this.state = { status, progress };
    this.subs.forEach((f) => f());
  }

  /** Downloads the model the first time; later it comes from the browser's own storage. */
  async load(): Promise<void> {
    if (LEAN) {
      // A 2B model and a WebGL metaverse compete for the same phone CPU/GPU.
      // Keep the saved setting from silently starting a hot model on a phone.
      this.stop("unsupported");
      return;
    }
    if (this.worker || this.state.status === "checking") return;
    this.set("checking");
    type Gpu = { requestAdapter(o?: object): Promise<{ features: Set<string>; limits: { maxStorageBufferBindingSize: number } } | null> };
    const gpu = (navigator as Navigator & { gpu?: Gpu }).gpu;
    const adapter = await gpu?.requestAdapter({ powerPreference: "high-performance" }).catch(() => null);
    if (!adapter) return this.set("unsupported");
    void navigator.storage?.persist?.().catch(() => false);
    const worker = (this.worker = new Worker(new URL("./ai/riya-worker.js", document.baseURI), { type: "module" }));
    worker.onmessage = (e: MessageEvent<FromWorker>) => {
      if (this.worker !== worker) return;
      const m = e.data;
      if (m.type === "progress") this.set("loading", m.value);
      else if (m.type === "ready") this.set("ready", 1);
      else if (m.type === "token") this.waiting.get(m.id)?.onText(m.text);
      else if (m.type === "done") this.waiting.get(m.id)?.done(m.text);
      else if (m.id !== undefined) this.waiting.get(m.id)?.fail(new AiError("failed"));
      else this.stop("failed");
    };
    worker.onerror = () => {
      if (this.worker === worker) this.stop("failed");
    };
    this.set("loading");
    worker.postMessage({ type: "load", model: adapter.features.has("shader-f16") ? DEVICE_MODEL : DEVICE_MODEL_F32 });
  }

  stop(status: DeviceState["status"] = "idle"): void {
    this.worker?.terminate();
    this.worker = null;
    for (const w of [...this.waiting.values()]) w.fail(new AiError("failed"));
    this.set(status);
  }

  ask(system: string, turns: Turn[], onText: (t: string) => void, signal: AbortSignal): Promise<string> {
    const worker = this.worker;
    if (!worker || this.state.status !== "ready") return Promise.reject(new AiError("failed"));
    const id = ++this.nextId;
    return new Promise<string>((done, fail) => {
      this.waiting.set(id, { onText, done, fail });
      signal.addEventListener("abort", () => {
        worker.postMessage({ type: "stop" });
        fail(new AiError("slow"));
      });
      worker.postMessage({ type: "ask", id, system, turns });
    }).finally(() => this.waiting.delete(id));
  }
}
export const device = new DeviceBrain();

/** Whether a question in this language goes to the AI at the moment. */
export function aiReady(lang: Lang): boolean {
  const { mode, key } = aiStore.get();
  if (mode === "google") return key.length > 0 && navigator.onLine !== false;
  // The small model writes poor Hindi and Marathi, so those keep the prepared answers.
  return !LEAN && mode === "device" && lang === "en" && device.get().status === "ready";
}

export async function askAi(question: string, history: Turn[], lang: Lang, serving: number, onText: (t: string) => void): Promise<string> {
  const { mode, key } = aiStore.get();
  const stop = new AbortController();
  const timer = window.setTimeout(() => stop.abort(), mode === "google" ? 20000 : 60000);
  // A conversation must start with the visitor and take turns.
  const turns: Turn[] = [];
  for (const t of [...history.slice(mode === "google" ? -8 : -2), { from: "you" as const, text: question }]) {
    const text = hideNumbers(t.text).slice(0, 600);
    const last = turns[turns.length - 1];
    if (last?.from === t.from) last.text += `\n${text}`;
    else if (last || t.from === "you") turns.push({ from: t.from, text });
  }
  try {
    const system = instructions(lang, serving);
    const raw = mode === "google" ? await askGoogle(key, system, turns, stop.signal) : await device.ask(system, turns, onText, stop.signal);
    const text = checkAnswer(raw);
    if (!text) throw new AiError("refused");
    return text;
  } finally {
    window.clearTimeout(timer);
  }
}

/** Tries a key once before it is kept. */
export async function tryKey(key: string): Promise<Trouble | null> {
  const stop = new AbortController();
  const timer = window.setTimeout(() => stop.abort(), 20000);
  try {
    await askGoogle(key, "Reply with one word.", [{ from: "you", text: "Hello" }], stop.signal);
    return null;
  } catch (e) {
    const t = e instanceof AiError ? e.trouble : "failed";
    // Out of today's free answers still means that the key itself is good.
    return t === "busy" || t === "refused" ? null : t;
  } finally {
    window.clearTimeout(timer);
  }
}
