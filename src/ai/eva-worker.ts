/** Runs the on-device model away from the page, so walking around stays smooth while it thinks. */
import { CreateMLCEngine, type MLCEngine } from "@mlc-ai/web-llm";
import type { Turn } from "./facts";

type ToWorker = { type: "load"; model: string } | { type: "stop" } | { type: "ask"; id: number; system: string; turns: Turn[] };

let engine: MLCEngine | null = null;
let queue: Promise<void> = Promise.resolve();
const post = (m: object) => self.postMessage(m);

async function answer(m: Extract<ToWorker, { type: "ask" }>): Promise<void> {
  if (!engine) return post({ type: "error", id: m.id });
  try {
    const chunks = await engine.chat.completions.create({
      stream: true,
      temperature: 0.3,
      frequency_penalty: 0.4,
      max_tokens: 160,
      messages: [
        { role: "system", content: m.system },
        ...m.turns.map((t) => (t.from === "you" ? { role: "user" as const, content: t.text } : { role: "assistant" as const, content: t.text })),
      ],
      extra_body: { enable_thinking: false },
    });
    let text = "";
    for await (const c of chunks) {
      text += c.choices[0]?.delta.content ?? "";
      post({ type: "token", id: m.id, text });
    }
    post({ type: "done", id: m.id, text });
  } catch (e) {
    console.warn("On-device answer failed", e);
    post({ type: "error", id: m.id });
  }
}

self.onmessage = (e: MessageEvent<ToWorker>) => {
  const m = e.data;
  if (m.type === "stop") engine?.interruptGenerate();
  else if (m.type === "ask") queue = queue.then(() => answer(m));
  else
    CreateMLCEngine(m.model, { initProgressCallback: (p) => post({ type: "progress", value: p.progress }), logLevel: "WARN" }, { context_window_size: 4096 })
      .then((loaded) => {
        engine = loaded;
        post({ type: "ready" });
      })
      .catch((err) => {
        console.warn("On-device model could not start", err);
        post({ type: "error" });
      });
};
