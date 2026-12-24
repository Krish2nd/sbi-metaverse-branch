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

  stopSpeech(): void {
    try {
      window.speechSynthesis?.cancel();
    } catch {
      /* ignore */
    }
  }

  /** Told about every spoken line, so it can be shown as a caption even with sound off. */
  onLine: ((text: string, seconds: number) => void) | null = null;

  speak(text: string, lang = "en-IN", pitch = 1.06): number {
    const dur = Math.min(13, 2.6 + text.length * 0.048);
    this.onLine?.(text, dur);
    if (!this.enabled) return dur;
    try {
      if ("speechSynthesis" in window) {
        window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(text);
        const voices = window.speechSynthesis.getVoices();
        const pick = (tag: string) => voices.find((v) => v.lang.replace("_", "-").toLowerCase().startsWith(tag));
        // Few devices have a Marathi voice. Hindi shares the script and reads it well enough.
        const base = lang.slice(0, 2);
        const voice = pick(lang.toLowerCase()) ?? pick(base) ?? (base === "mr" ? pick("hi") : undefined);
        u.lang = voice?.lang ?? lang;
        if (voice) u.voice = voice;
        u.rate = base === "en" ? 1.05 : 0.95;
        u.pitch = pitch;
        u.volume = 0.92;
        window.speechSynthesis.speak(u);
      }
    } catch {
      /* speech unavailable — lip sync still animates via duration */
    }
    return dur;
  }

  announce(text: string): void {
    if (!this.enabled) return;
    this.beep(660, 0.14, 0.1);
    setTimeout(() => this.beep(660, 0.14, 0.1), 240);
    setTimeout(() => this.speak(text), 600);
  }
}
