import * as THREE from "three";
import { ICONS, type IconName } from "./icons";
import { drawSbiLogo, makeCanvas, toTex } from "./materials";
import { aoUnder, placeCollider, Placer, type PropEnv } from "./props";

export interface ScreenAnswer {
  text: string;
  hotspotId?: string;
}

export interface HelpScreenActions {
  /** Answers a question; the branch guide supplies most of the knowledge. */
  answer: (question: string) => ScreenAnswer;
  takeToken: () => { token: number; serving: number };
  walkTo: (hotspotId: string) => void;
  onType: () => void;
  onTap: () => void;
  onAnswer: (text: string) => void;
  /** The page on the glass changed. */
  onPage: () => void;
}

/** Common bank questions that the guide's branch directory does not cover. */
const FAQ: { test: RegExp; text: string; hotspotId?: string }[] = [
  {
    test: /fraud|scam|cheat|phish|unauthori[sz]ed|cyber/,
    text: "Report it straight away. Call the SBI contact centre on 1800 1234 or 1800 2100 so the account can be secured, then call the national cybercrime helpline on 1930 or report it at cybercrime.gov.in. Bank staff never ask for your PIN, OTP or password.",
    hotspotId: "cservice",
  },
  {
    test: /(lost|lose|stolen|block|missing|replace).*card|card.*(lost|stolen|block|missing|replace)/,
    text: "Block the card first. Call the SBI contact centre on 1800 1234 or 1800 2100, open round the clock, or block it in YONO or net banking. Then ask for a replacement card at the Customer Service desk.",
    hotspotId: "cservice",
  },
  {
    test: /\bkyc\b|aadhaar|change.*address|address.*change|update.*(mobile|address|phone)/,
    text: "To update your KYC, bring your PAN and one identity document with your current address, such as Aadhaar, passport, voter ID or driving licence. The Customer Service desk checks them and updates your record.",
    hotspotId: "cservice",
  },
  {
    test: /\bpin\b|\botp\b/,
    text: "You can set a new debit card PIN at an ATM with an OTP sent to your registered mobile number. Keep both to yourself. Bank staff never ask for a PIN or OTP.",
    hotspotId: "atm1",
  },
  {
    test: /statement|transaction history/,
    text: "Print a mini statement at an ATM, or use a Self-Service Kiosk on the east wall. For every entry in one place, update your passbook at the kiosk next to them. YONO and net banking also show your statement.",
    hotspotId: "kiosk1",
  },
];

export const faqAnswer = (question: string): ScreenAnswer | null => {
  const s = question.toLowerCase();
  const hit = FAQ.find((f) => f.test.test(s));
  return hit ? { text: hit.text, hotspotId: hit.hotspotId } : null;
};

interface Topic {
  label: string;
  icon: IconName;
  question: string;
}

const TOPICS: Topic[] = [
  { label: "Open an account", icon: "user", question: "How do I open an account?" },
  { label: "Loans and EMI", icon: "home", question: "Which loans can I apply for?" },
  { label: "Withdraw cash", icon: "cash", question: "Where can I withdraw cash?" },
  { label: "Deposit cash", icon: "deposit", question: "How do I deposit cash?" },
  { label: "Interest rates", icon: "percent", question: "What is the FD interest rate?" },
  { label: "Lockers", icon: "lock", question: "How do lockers work?" },
  { label: "YONO and UPI", icon: "phone", question: "How do I set up YONO and UPI?" },
  { label: "Lost my card", icon: "card", question: "I lost my card. What should I do?" },
  { label: "Update KYC", icon: "id", question: "How do I update my KYC?" },
  { label: "Opening hours", icon: "clock", question: "What are the branch timings?" },
];

const PLACES: { label: string; sub: string; id: string }[] = [
  { label: "Reception", sub: "Ground floor", id: "reception" },
  { label: "Cash counter", sub: "Ground floor", id: "teller1" },
  { label: "ATM lobby", sub: "Ground floor", id: "atm1" },
  { label: "Loan desk", sub: "Ground floor", id: "loan" },
  { label: "Lifts", sub: "Ground floor", id: "lifts_gf" },
  { label: "Washrooms", sub: "Ground floor", id: "wc_acc_gf" },
  { label: "Waiting lounge", sub: "Ground floor", id: "lounge" },
  { label: "Conference hall", sub: "First floor", id: "conf" },
  { label: "Loan adviser", sub: "First floor", id: "rm3" },
  { label: "Parking", sub: "Outside", id: "parking" },
];

const W = 832;
const H = 1280;
const PANEL_W = 1.1;
const PANEL_H = (PANEL_W * H) / W;
const PANEL_Y = 1.41; // centre of the glass: every target sits between knee and eye height
const FONT = '"Segoe UI", Inter, Roboto, Arial, sans-serif';
const GOLD = "#f5b82e";

type View =
  | { kind: "home" }
  | { kind: "places" }
  | { kind: "token"; token: number; serving: number }
  | { kind: "answer"; question: string; text: string; hotspotId?: string };

interface Target {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  run: () => void;
}

/** Floor-standing touch screen: topics, free questions, a queue token and directions. */
export class HelpScreen {
  readonly mesh: THREE.Mesh;
  /** Where a visitor stands to use the screen, and the direction the glass faces. */
  readonly centre: THREE.Vector3;
  readonly normal: THREE.Vector3;
  readonly width = PANEL_W;
  readonly height = PANEL_H;
  actions: HelpScreenActions | null = null;

  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly tex: THREE.CanvasTexture;
  private view: View = { kind: "home" };
  private targets: Target[] = [];
  private pressed = "";
  private pressTimer: ReturnType<typeof setTimeout> | null = null;
  private serving = 0;
  private stamp = "";
  private idle = 0;
  private clock = 1;

  constructor(env: PropEnv, x: number, z: number, rotY: number, group = "GF") {
    [this.canvas, this.ctx] = makeCanvas(W, H);
    this.tex = toTex(this.canvas);
    this.tex.wrapS = this.tex.wrapT = THREE.ClampToEdgeWrapping;
    this.normal = new THREE.Vector3(Math.sin(rotY), 0, Math.cos(rotY));

    const m = env.mats.mats;
    const p = new Placer(env, x, 0, z, rotY, group);
    p.box(m.steelDark, 1.34, 0.05, 0.62, 0, 0.025, 0);
    p.box(m.blueGlow, 1.24, 0.012, 0.52, 0, 0.056, 0);
    p.box(m.plasticDark, 1.2, 2.26, 0.09, 0, 1.18, 0);
    p.box(m.sbiBlue, 1.2, 0.42, 0.13, 0, 0.27, 0);
    p.box(m.sbiGold, 1.2, 0.018, 0.135, 0, 0.49, 0);
    for (const sx of [-0.615, 0.615]) p.box(m.chrome, 0.03, 2.26, 0.13, sx, 1.18, 0);
    p.box(m.chrome, 1.26, 0.03, 0.13, 0, 2.325, 0);
    p.screen(env.mats.sign("DIGITAL HELP SCREEN", "Touch to ask", { logo: true, fs: 0.72 }), 1.04, 0.24, 0, 0.27, 0.068);
    p.screen(env.mats.sign("DIGITAL HELP SCREEN", "Use the other side", { logo: true, fs: 0.72 }), 1.04, 0.3, 0, 1.55, -0.048, 0, Math.PI);
    placeCollider(env, x, 0, z, rotY, 1.28, 0.3, 2.35, "Digital help screen");
    aoUnder(env, x, 0, z, rotY, 1.8, 1.1);

    this.centre = new THREE.Vector3(x, PANEL_Y, z).addScaledVector(this.normal, 0.05);
    this.mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(PANEL_W, PANEL_H),
      new THREE.MeshBasicMaterial({ map: this.tex, toneMapped: false })
    );
    this.mesh.position.copy(this.centre);
    this.mesh.rotation.y = rotY;
    this.mesh.userData.helpScreen = this;
    this.draw();
  }

  /** The question and answer on the glass, for the accessible copy in the page. */
  get current(): { question: string; text: string; hotspotId?: string } | null {
    return this.view.kind === "answer" ? { question: this.view.question, text: this.view.text, hotspotId: this.view.hotspotId } : null;
  }

  get page(): View["kind"] {
    return this.view.kind;
  }

  /** Button centres in screen coordinates (0 to 1, origin top left). */
  get buttons(): { id: string; u: number; v: number }[] {
    return this.targets.map((t) => ({ id: t.id, u: (t.x + t.w / 2) / W, v: (t.y + t.h / 2) / H }));
  }

  /** Handles a touch at a texture coordinate. Returns whether it hit something. */
  tap(uv: THREE.Vector2): boolean {
    const x = uv.x * W;
    const y = (1 - uv.y) * H;
    const t = this.targets.find((q) => x >= q.x && x <= q.x + q.w && y >= q.y && y <= q.y + q.h);
    if (!t || this.pressed) return false;
    this.idle = 0;
    this.pressed = t.id;
    this.actions?.onTap();
    this.draw();
    this.pressTimer = setTimeout(() => {
      this.pressTimer = null;
      this.pressed = "";
      t.run();
      this.draw();
    }, 130);
    return true;
  }

  ask(question: string): void {
    const q = question.trim().slice(0, 160);
    if (!q || !this.actions) return;
    this.idle = 0;
    const res = this.actions.answer(q);
    this.show({ kind: "answer", question: q, text: res.text, hotspotId: res.hotspotId });
    this.actions.onAnswer(res.text);
  }

  home(): void {
    this.show({ kind: "home" });
  }

  update(dt: number, serving: number, inUse: boolean): void {
    this.idle = inUse ? 0 : this.idle + dt;
    this.clock += dt;
    if (this.clock < 0.5) return;
    this.clock = 0;
    const time = new Date().toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
    if (this.view.kind !== "home" && this.idle > 60) this.show({ kind: "home" });
    else if (time === this.stamp && serving === this.serving) return;
    this.stamp = time;
    this.serving = serving;
    this.draw();
  }

  dispose(): void {
    if (this.pressTimer) clearTimeout(this.pressTimer);
    this.tex.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }

  private show(view: View): void {
    this.view = view;
    this.draw();
    this.actions?.onPage();
  }

  // ---------------- Drawing ----------------
  private rect(x: number, y: number, w: number, h: number, r: number, fill: string, stroke?: string): void {
    const c = this.ctx;
    c.beginPath();
    c.roundRect(x, y, w, h, r);
    c.fillStyle = fill;
    c.fill();
    if (stroke) {
      c.strokeStyle = stroke;
      c.lineWidth = 2;
      c.stroke();
    }
  }

  private icon(name: IconName, x: number, y: number, size: number, color: string): void {
    const c = this.ctx;
    c.save();
    c.translate(x, y);
    c.scale(size / 24, size / 24);
    c.strokeStyle = color;
    c.lineWidth = 1.8;
    c.lineCap = c.lineJoin = "round";
    c.stroke(new Path2D(ICONS[name]));
    c.restore();
  }

  private text(s: string, x: number, y: number, size: number, weight: number, color: string, align: CanvasTextAlign = "left"): void {
    const c = this.ctx;
    c.font = `${weight} ${size}px ${FONT}`;
    c.fillStyle = color;
    c.textAlign = align;
    c.fillText(s, x, y);
  }

  private wrap(s: string, width: number, size: number, weight: number): string[] {
    const c = this.ctx;
    c.font = `${weight} ${size}px ${FONT}`;
    const lines: string[] = [];
    let line = "";
    for (const word of s.split(/\s+/)) {
      const next = line ? `${line} ${word}` : word;
      if (line && c.measureText(next).width > width) {
        lines.push(line);
        line = word;
      } else line = next;
    }
    if (line) lines.push(line);
    return lines;
  }

  private target(id: string, x: number, y: number, w: number, h: number, run: () => void): boolean {
    this.targets.push({ id, x, y, w, h, run });
    return this.pressed === id;
  }

  private button(id: string, label: string, icon: IconName, x: number, y: number, w: number, h: number, gold: boolean, run: () => void): void {
    const down = this.target(id, x, y, w, h, run);
    this.rect(x, y, w, h, 26, gold ? (down ? "#ffd56e" : GOLD) : down ? "#3f6fc4" : "rgba(255,255,255,0.10)", gold ? undefined : "rgba(255,255,255,0.18)");
    const color = gold ? "#1d1503" : "#ffffff";
    this.ctx.font = `700 34px ${FONT}`;
    const tw = this.ctx.measureText(label).width;
    const left = x + (w - tw - 56) / 2;
    this.icon(icon, left, y + h / 2 - 21, 42, color);
    this.text(label, left + 56, y + h / 2 + 12, 34, 700, color);
  }

  private draw(): void {
    const c = this.ctx;
    this.targets = [];
    const bg = c.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, "#0c3f97");
    bg.addColorStop(0.42, "#07265f");
    bg.addColorStop(1, "#041536");
    c.fillStyle = bg;
    c.fillRect(0, 0, W, H);

    // Header
    c.beginPath();
    c.arc(84, 82, 42, 0, Math.PI * 2);
    c.fillStyle = "#ffffff";
    c.fill();
    drawSbiLogo(c, 84, 82, 36);
    this.text("Help Screen", 146, 78, 40, 700, "#ffffff");
    this.text("Branch services and directions", 146, 116, 26, 500, "#a9c6f5");
    this.text(this.stamp, W - 40, 78, 32, 600, "#ffffff", "right");
    this.text(this.serving ? `Serving T-${String(this.serving).padStart(3, "0")}` : "", W - 40, 116, 26, 600, GOLD, "right");
    c.fillStyle = "rgba(255,255,255,0.14)";
    c.fillRect(40, 156, W - 80, 2);

    if (this.view.kind === "home") this.drawHome();
    else if (this.view.kind === "places") this.drawPlaces();
    else if (this.view.kind === "token") this.drawToken(this.view.token, this.view.serving);
    else this.drawAnswer(this.view);

    this.text("Demo information. Never share your PIN or OTP.", W / 2, H - 28, 24, 500, "#8fb0e6", "center");
    this.tex.needsUpdate = true;
  }

  private drawHome(): void {
    this.text("How can we help you?", 40, 232, 56, 700, "#ffffff");
    const down = this.target("type", 40, 264, W - 80, 92, () => this.actions?.onType());
    this.rect(40, 264, W - 80, 92, 46, down ? "#d7e5ff" : "#ffffff");
    this.text("Type or speak your question", 78, 322, 34, 500, "#5a6a86");
    this.icon("mic", W - 116, 286, 48, "#0d4fc0");

    const cw = (W - 80 - 20) / 2;
    TOPICS.forEach((t, i) => {
      const x = 40 + (i % 2) * (cw + 20);
      const y = 384 + Math.floor(i / 2) * 142;
      const hit = this.target(t.label, x, y, cw, 124, () => this.ask(t.question));
      this.rect(x, y, cw, 124, 26, hit ? "#3f6fc4" : "rgba(255,255,255,0.09)", "rgba(255,255,255,0.15)");
      this.rect(x + 20, y + 28, 68, 68, 20, "rgba(245,184,46,0.17)");
      this.icon(t.icon, x + 33, y + 41, 42, GOLD);
      this.text(t.label, x + 104, y + 73, 30, 600, "#ffffff");
    });

    const y = 1102;
    this.button("token", "Queue token", "ticket", 40, y, cw, 100, true, () => {
      const r = this.actions?.takeToken();
      if (r) this.show({ kind: "token", token: r.token, serving: r.serving });
    });
    this.button("places", "Find a place", "pin", 60 + cw, y, cw, 100, false, () => this.show({ kind: "places" }));
  }

  private drawPlaces(): void {
    this.text("Where would you like to go?", 40, 232, 50, 700, "#ffffff");
    this.text("Pick a place and the guide will walk you there.", 40, 282, 30, 500, "#c5d8f8");
    const cw = (W - 80 - 20) / 2;
    PLACES.forEach((q, i) => {
      const x = 40 + (i % 2) * (cw + 20);
      const y = 322 + Math.floor(i / 2) * 148;
      const hit = this.target(q.label, x, y, cw, 130, () => this.actions?.walkTo(q.id));
      this.rect(x, y, cw, 130, 26, hit ? "#3f6fc4" : "rgba(255,255,255,0.09)", "rgba(255,255,255,0.15)");
      this.rect(x + 20, y + 31, 68, 68, 20, "rgba(245,184,46,0.17)");
      this.icon("pin", x + 33, y + 44, 42, GOLD);
      this.text(q.label, x + 106, y + 62, 32, 600, "#ffffff");
      this.text(q.sub, x + 106, y + 98, 25, 500, "#a9c6f5");
    });
    this.button("home", "All topics", "back", 40, 1102, W - 80, 100, false, () => this.home());
  }

  private drawToken(token: number, serving: number): void {
    const ahead = Math.max(0, token - serving - 1);
    this.rect(40, 210, W - 80, 640, 36, "#ffffff");
    this.text("Your queue token", W / 2, 306, 40, 600, "#33415c", "center");
    this.text(`T-${String(token).padStart(3, "0")}`, W / 2, 516, 180, 800, "#0d3f97", "center");
    this.ctx.fillStyle = "#d9e2f1";
    this.ctx.fillRect(90, 580, W - 180, 3);
    this.text(`Now serving T-${String(serving).padStart(3, "0")}`, W / 2, 668, 40, 600, "#33415c", "center");
    this.text(ahead === 1 ? "1 person ahead of you" : `${ahead} people ahead of you`, W / 2, 732, 34, 500, "#5a6a86", "center");
    this.text("Please wait in the lounge.", W / 2, 790, 34, 500, "#5a6a86", "center");
    this.button("walk", "Walk me to the lounge", "walk", 40, 978, W - 80, 104, true, () => this.actions?.walkTo("lounge"));
    this.button("home", "Ask something else", "back", 40, 1102, W - 80, 100, false, () => this.home());
  }

  private drawAnswer(v: { question: string; text: string; hotspotId?: string }): void {
    const q = this.wrap(v.question, W - 120, 42, 700).slice(0, 3);
    let y = 226;
    for (const line of q) {
      this.text(line, 40, y, 42, 700, "#ffffff");
      y += 52;
    }
    const top = y - 14;
    const bottom = v.hotspotId ? 950 : 1070;
    // Largest type that fits, so long answers stay on one page.
    let size = 38;
    let lines = this.wrap(v.text, W - 152, size, 500);
    while (size > 24 && lines.length * size * 1.42 > bottom - top - 64) {
      size -= 1;
      lines = this.wrap(v.text, W - 152, size, 500);
    }
    const h = Math.min(bottom - top, lines.length * size * 1.42 + 64);
    this.rect(40, top, W - 80, h, 32, "#ffffff");
    lines.forEach((line, i) => this.text(line, 76, top + 32 + size + i * size * 1.42, size, 500, "#1c2a44"));

    if (v.hotspotId) {
      const id = v.hotspotId;
      this.button("walk", "Walk me there", "walk", 40, 978, W - 80, 104, true, () => this.actions?.walkTo(id));
    }
    const cw = (W - 80 - 20) / 2;
    this.button("home", "All topics", "back", 40, 1102, cw, 100, false, () => this.home());
    this.button("type", "Ask again", "mic", 60 + cw, 1102, cw, 100, false, () => this.actions?.onType());
  }
}
