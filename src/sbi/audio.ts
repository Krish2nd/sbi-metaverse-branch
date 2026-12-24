import { clipKey, type Voice } from "./voices";

const DEEP: readonly Voice[] = ["raj", "dev", "sunil", "guard", "man", "caller"];

export class BranchAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  enabled = false;
  private ambienceStarted = false;
  private rain: GainNode | null = null;
  private indoors = false;
  private raining = false;

  ensure(): void {
    if (!this.ctx) {
      try {
        const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = 0;
        this.master.connect(this.ctx.destination);
      } catch {
        this.ctx = null;
      }
    }
    if (this.ctx && this.ctx.state === "suspended") void this.ctx.resume();
  }

  toggle(): boolean {
    this.ensure();
    this.enabled = !this.enabled;
    if (this.master && this.ctx) {
      this.master.gain.linearRampToValueAtTime(this.enabled ? 0.5 : 0, this.ctx.currentTime + 0.25);
    }
    if (this.enabled) this.startAmbience();
    else this.stopSpeech();
    return this.enabled;
  }

  /** Silent while the page is in the background. */
  sleep(on: boolean): void {
    if (on) this.stopSpeech();
    if (!this.ctx) return;
    if (on) void this.ctx.suspend().catch(() => undefined);
    else if (this.enabled) void this.ctx.resume().catch(() => undefined);
  }

  private startAmbience(): void {
    if (!this.ctx || !this.master || this.ambienceStarted) return;
    this.ambienceStarted = true;
    const ctx = this.ctx;
    const len = ctx.sampleRate * 4;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      last = (last + 0.02 * w) / 1.02;
      d[i] = last * 3.1;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 280;
    const g = ctx.createGain();
    g.gain.value = 0.05;
    src.connect(lp);
    lp.connect(g);
    g.connect(this.master);
    src.start();

    const src2 = ctx.createBufferSource();
    src2.buffer = buf;
    src2.loop = true;
    src2.playbackRate.value = 0.75;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 480;
    bp.Q.value = 1.2;
    const g2 = ctx.createGain();
    g2.gain.value = 0.01;
    src2.connect(bp);
    bp.connect(g2);
    g2.connect(this.master);
    src2.start();

    // Rain: the same length of plain white noise, with the low end removed
    const white = ctx.createBuffer(1, len, ctx.sampleRate);
    const wd = white.getChannelData(0);
    for (let i = 0; i < len; i++) wd[i] = Math.random() * 2 - 1;
    const src3 = ctx.createBufferSource();
    src3.buffer = white;
    src3.loop = true;
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 1400;
    this.rain = ctx.createGain();
    this.rain.gain.value = this.raining ? (this.indoors ? 0.012 : 0.05) : 0;
    src3.connect(hp);
    hp.connect(this.rain);
    this.rain.connect(this.master);
    src3.start();
  }

  /** Rain outside. */
  setRain(on: boolean): void {
    this.raining = on;
    if (this.rain && this.ctx) this.rain.gain.setTargetAtTime(on ? (this.indoors ? 0.012 : 0.05) : 0, this.ctx.currentTime, 0.5);
  }

  /** Rain is muffled once the visitor is under the roof. */
  setRainIndoors(indoors: boolean): void {
    if (indoors === this.indoors) return;
    this.indoors = indoors;
    this.setRain(this.raining);
  }

  private motor: { a: OscillatorNode; b: OscillatorNode; tone: BiquadFilterNode; gain: GainNode } | null = null;
  /** The engine of the car the visitor drives. `speed` in metres a second, or null when they got out. */
  engine(speed: number | null, push = 0): void {
    if (!this.ctx || !this.master) return;
    const now = this.ctx.currentTime;
    if (speed === null) {
      if (this.motor) {
        const { a, b, gain } = this.motor;
        gain.gain.setTargetAtTime(0, now, 0.12);
        a.stop(now + 0.7);
        b.stop(now + 0.7);
        this.motor = null;
      }
      return;
    }
    if (!this.motor) {
      const a = this.ctx.createOscillator(), b = this.ctx.createOscillator();
      const tone = this.ctx.createBiquadFilter(), gain = this.ctx.createGain();
      a.type = "sawtooth";
      b.type = "triangle";
      tone.type = "lowpass";
      gain.gain.value = 0;
      a.connect(tone);
      b.connect(tone);
      tone.connect(gain);
      gain.connect(this.master);
      a.start();
      b.start();
      this.motor = { a, b, tone, gain };
    }
    // Four gears, so the note climbs and falls back as a car's does.
    const v = Math.abs(speed), gear = v < 4 ? 0 : v < 8 ? 1 : v < 13 ? 2 : 3;
    const [lo, hi] = [[0, 4], [4, 8], [8, 13], [13, 24]][gear];
    const hz = 42 + ((v - lo) / (hi - lo)) * 34 + gear * 5;
    this.motor.a.frequency.setTargetAtTime(hz, now, 0.09);
    this.motor.b.frequency.setTargetAtTime(hz * 0.5, now, 0.09);
    this.motor.tone.frequency.setTargetAtTime(190 + v * 16 + push * 160, now, 0.1);
    this.motor.gain.gain.setTargetAtTime(0.045 + push * 0.035 + v * 0.0012, now, 0.1);
  }

  /** The horn of the visitor's own car. */
  honk(): void {
    this.beep(415, 0.42, 0.09, "square");
    this.beep(523, 0.42, 0.07, "square");
  }

  /** A short, distant car horn. */
  horn(): void {
    this.beep(392, 0.28, 0.035, "square");
    this.beep(494, 0.28, 0.028, "square");
  }

  beep(freq = 880, dur = 0.1, vol = 0.12, type: OscillatorType = "sine"): void {
    if (!this.ctx || !this.master || !this.enabled) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g);
    g.connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  click(): void {
    this.beep(1350, 0.04, 0.05, "triangle");
  }

  tokenBeep(): void {
    this.beep(988, 0.12, 0.14);
    setTimeout(() => this.beep(1318, 0.2, 0.14), 130);
  }

  doorChime(): void {
    this.beep(1175, 0.08, 0.09);
    setTimeout(() => this.beep(1568, 0.12, 0.09), 90);
  }

  liftDing(): void {
    this.beep(1046.5, 0.35, 0.14);
    setTimeout(() => this.beep(783.99, 0.45, 0.14), 220);
  }

  /** Water running into a cup, or a sip of it. */
  water(kind: "pour" | "sip"): void {
    if (!this.ctx || !this.master || !this.enabled) return;
    const t = this.ctx.currentTime;
    const drops = kind === "pour" ? 26 : 4;
    for (let i = 0; i < drops; i++) {
      const at = t + (i / drops) * (kind === "pour" ? 1.1 : 0.3) + Math.random() * 0.03;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      // The note climbs as the cup fills.
      const f = (kind === "pour" ? 420 + i * 26 : 260) * (0.85 + Math.random() * 0.3);
      o.frequency.setValueAtTime(f, at);
      o.frequency.exponentialRampToValueAtTime(f * 1.7, at + 0.05);
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(0.045, at + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, at + 0.07);
      o.connect(g);
      g.connect(this.master);
      o.start(at);
      o.stop(at + 0.09);
    }
  }
  /** Paper being picked up. */
  paper(): void {
    this.beep(2400, 0.03, 0.02, "triangle");
    this.footstep(false);
  }
  footstep(run: boolean): void {
    if (!this.ctx || !this.master || !this.enabled) return;
    const t = this.ctx.currentTime;
    const len = Math.floor(this.ctx.sampleRate * 0.06);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.25));
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const f = this.ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = run ? 900 : 650;
    const g = this.ctx.createGain();
    g.gain.value = run ? 0.12 : 0.075;
    src.connect(f);
    f.connect(g);
    g.connect(this.master);
    src.start(t);
  }

  /** Seconds of every recorded line, by its short name. */
  private clips: Record<string, number> = {};
  private readonly heard = new Map<string, AudioBuffer>();
  private talking: AudioBufferSourceNode | null = null;
  private calling: AudioBufferSourceNode | null = null;
  /** Counts up with every line, so one that arrives late is dropped. */
  private turn = 0;
  private busyUntil = 0;
  /** Announcements over the loudspeakers can be switched off on their own. */
  announcements = true;

  /** Which lines were recorded. Without this list the voice of the device is used. */
  async loadVoices(): Promise<void> {
    try {
      const r = await fetch(new URL("./voice/list.json", document.baseURI).href);
      if (r.ok) this.clips = await r.json();
    } catch {
      /* offline before the first visit: the device's own voice still works */
    }
  }

  private async clip(key: string): Promise<AudioBuffer> {
    const known = this.heard.get(key);
    if (known) return known;
    const r = await fetch(new URL(`./voice/${key}.mp3`, document.baseURI).href);
    if (!r.ok) throw new Error(`voice ${r.status}`);
    const buf = await this.ctx!.decodeAudioData(await r.arrayBuffer());
    if (this.heard.size > 24) this.heard.delete(this.heard.keys().next().value!);
    this.heard.set(key, buf);
    return buf;
  }

  private play(buf: AudioBuffer, gain: number, hall: boolean): AudioBufferSourceNode {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const g = ctx.createGain();
    g.gain.value = gain;
    if (hall) {
      // Ceiling loudspeakers: no deep notes, and the hall answers a moment later.
      const thin = ctx.createBiquadFilter();
      thin.type = "highpass";
      thin.frequency.value = 320;
      const late = ctx.createDelay(0.4);
      late.delayTime.value = 0.085;
      const echo = ctx.createGain();
      echo.gain.value = 0.22;
      src.connect(thin);
      thin.connect(g);
      thin.connect(late);
      late.connect(echo);
      echo.connect(g);
      echo.connect(late);
    } else src.connect(g);
    g.connect(this.master!);
    src.start();
    return src;
  }

  private static end(src: AudioBufferSourceNode | null): null {
    try {
      src?.stop();
    } catch {
      /* it has already ended */
    }
    return null;
  }

  stopSpeech(): void {
    this.turn++;
    this.busyUntil = 0;
    this.talking = BranchAudio.end(this.talking);
    this.calling = BranchAudio.end(this.calling);
    try {
      window.speechSynthesis?.cancel();
    } catch {
      /* ignore */
    }
  }

  /** Told about every spoken line, so it can be shown as a caption even with sound off. */
  onLine: ((text: string, seconds: number) => void) | null = null;

  /** Says a line and returns how long it takes. Fixed lines were recorded; the device reads the others. */
  speak(text: string, lang = "en-IN", voice: Voice = "riya"): number {
    const key = clipKey(voice, lang.slice(0, 2), text);
    const secs = this.clips[key];
    const dur = secs ? secs + 0.25 : Math.min(13, 2.6 + text.length * 0.048);
    this.onLine?.(text, dur);
    if (!this.enabled) return dur;
    this.stopSpeech();
    this.busyUntil = performance.now() + dur * 1000;
    if (!secs || !this.ctx) {
      this.device(text, lang, voice);
      return dur;
    }
    const turn = this.turn;
    this.clip(key).then(
      (buf) => {
        if (turn === this.turn && this.enabled) this.talking = this.play(buf, 2, false);
      },
      () => {
        if (turn === this.turn && this.enabled) this.device(text, lang, voice);
      }
    );
    return dur;
  }

  /** The voice that the phone or computer brings along. */
  private device(text: string, lang: string, voice: Voice): void {
    try {
      if (!("speechSynthesis" in window)) return;
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      const base = lang.slice(0, 2);
      const all = window.speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith(base) || (base === "mr" && v.lang.toLowerCase().startsWith("hi")));
      // Newer voices sound far more natural, and they say so in their names.
      const score = (v: SpeechSynthesisVoice): number =>
        (/natural|neural|premium|enhanced|online/i.test(v.name) ? 4 : /google|siri/i.test(v.name) ? 2 : 0) + (v.lang.replace("_", "-").toLowerCase() === lang.toLowerCase() ? 3 : 0) + (v.lang.toLowerCase().startsWith(base) ? 2 : 0);
      const best = all.sort((a, b) => score(b) - score(a))[0];
      u.lang = best?.lang ?? lang;
      if (best) u.voice = best;
      u.rate = 1;
      u.pitch = DEEP.includes(voice) ? 0.85 : 1.03;
      window.speechSynthesis.speak(u);
    } catch {
      /* speech unavailable: the lips and the caption still follow the time */
    }
  }

  /** Over the loudspeakers. It never talks over someone who is speaking to the visitor. */
  announce(text: string): void {
    if (!this.enabled || !this.announcements || performance.now() < this.busyUntil) return;
    this.beep(660, 0.14, 0.1);
    setTimeout(() => this.beep(660, 0.14, 0.1), 240);
    const key = clipKey("speaker", "en", text);
    const secs = this.clips[key];
    this.onLine?.(text, secs ?? 5);
    if (!secs) {
      setTimeout(() => this.device(text, "en-IN", "speaker"), 600);
      return;
    }
    void this.clip(key).then(
      (buf) =>
        setTimeout(() => {
          if (!this.enabled || !this.announcements || performance.now() < this.busyUntil) return;
          this.calling = BranchAudio.end(this.calling);
          this.calling = this.play(buf, 1.25, true);
        }, 600),
      () => undefined
    );
  }
}
