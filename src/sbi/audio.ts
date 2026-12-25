import type { Voice } from "./voices";
import { whenIdle } from "./lean";

/** Male-coded characters; everyone else uses a female-profile voice. */
const MALE: ReadonlySet<Voice> = new Set(["raj", "dev", "sunil", "guard", "man", "caller"]);
/** Small rate/pitch differences so regulars sound different without sounding cartoonish. */
const PROFILE: Record<Voice, { pitch: number; rate: number }> = {
  eva: { pitch: 1.06, rate: 1.0 },
  speaker: { pitch: 1.0, rate: 0.94 },
  caller: { pitch: 0.9, rate: 0.98 },
  guard: { pitch: 0.82, rate: 0.96 },
  teller: { pitch: 1.04, rate: 1.0 },
  woman: { pitch: 1.1, rate: 1.02 },
  man: { pitch: 0.86, rate: 1.02 },
  anita: { pitch: 1.02, rate: 1.0 },
  meera: { pitch: 1.08, rate: 0.98 },
  kiran: { pitch: 1.0, rate: 1.03 },
  raj: { pitch: 0.84, rate: 1.0 },
  dev: { pitch: 0.8, rate: 1.05 },
  sunil: { pitch: 0.87, rate: 0.97 },
};
const FEMALE_HINT = /female|zira|jenny|aria|samantha|veena|heera|priya|priyamvada|swara|neerja|kavya|ananya|aashi|isha|madhumita|tara|lindsay|emma|allison|susan|ava|ana|elsa|ines|kate|serena/;
const MALE_HINT = /male|david|guy|daniel|ravi|hemant|prabhat|madhur|arjun|manohar|aarav|deep|christopher|eric|brian|andrew|alex|fred|thomas|george|harry|liam|michael|rohit|omkar/;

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

  /** The dull knock of a car meeting a wall, another car or a railing — harder the faster the hit. */
  thud(level = 1): void {
    if (!this.ctx || !this.master || !this.enabled) return;
    const now = performance.now();
    if (now - this.lastThud < 150) return;
    this.lastThud = now;
    const ctx = this.ctx;
    const lv = Math.max(0.06, Math.min(1, level));
    const t = ctx.currentTime;
    // Body thump: a falling sine.
    const o = ctx.createOscillator();
    o.type = "sine";
    o.frequency.setValueAtTime(96, t);
    o.frequency.exponentialRampToValueAtTime(46, t + 0.17);
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.0001, t);
    og.gain.exponentialRampToValueAtTime(0.5 * lv, t + 0.009);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
    o.connect(og);
    og.connect(this.master);
    o.start(t);
    o.stop(t + 0.26);
    // Crunch: a short noise burst through a lowpass.
    if (!this.thudBuf) {
      const len = Math.floor(ctx.sampleRate * 0.22);
      this.thudBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = this.thudBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.32));
    }
    const src = ctx.createBufferSource();
    src.buffer = this.thudBuf;
    const f = ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = 420;
    const g = ctx.createGain();
    g.gain.value = 0.38 * lv;
    src.connect(f);
    f.connect(g);
    g.connect(this.master);
    src.start(t);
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

  private busyUntil = 0;
  /** Generation of the current spoken line; stale chunks and timers check it. */
  private speechGen = 0;
  private speechTimers: ReturnType<typeof setTimeout>[] = [];
  private speechHeartbeat: ReturnType<typeof setInterval> | null = null;
  private lastThud = 0;
  private thudBuf: AudioBuffer | null = null;
  /** Announcements over the loudspeakers can be switched off on their own. */
  announcements = true;
  /** True only while the visitor is on bank premises; loudspeakers stay silent outside. */
  inBranch = true;
  private trafficVoices: { src: AudioBufferSourceNode; gain: GainNode; filter: BiquadFilterNode; pan: StereoPannerNode | null }[] = [];
  private planeVoice: { src: AudioBufferSourceNode; gain: GainNode; filter: BiquadFilterNode } | null = null;
  private surfVoice: { src: AudioBufferSourceNode; gain: GainNode; filter: BiquadFilterNode } | null = null;
  /** Real recorded birdsong (decoded lazily); null while loading, [] when unavailable. */
  private birdBuffers: AudioBuffer[] | null = null;

  stopSpeech(): void {
    this.speechGen++;
    this.busyUntil = 0;
    for (const t of this.speechTimers) clearTimeout(t);
    this.speechTimers = [];
    this.stopHeartbeat();
    try {
      window.speechSynthesis?.cancel();
    } catch {
      /* ignore */
    }
  }

  private stopHeartbeat(): void {
    if (this.speechHeartbeat !== null) {
      clearInterval(this.speechHeartbeat);
      this.speechHeartbeat = null;
    }
  }

  /** Rough speaking time for a line the device voice will read. */
  private estimate(text: string): number {
    const words = text.trim().split(/\s+/).filter(Boolean).length;
    return Math.min(30, Math.max(1.5, 1.2 + words * 0.42 + text.length * 0.012));
  }

  /**
   * Passing traffic, streamed from two reusable noise voices. Volume follows distance,
   * pitch/filter follow speed and closing rate (the Doppler rise and fall), and the
   * stereo position follows which side the car passes on. Nothing is downloaded.
   */
  traffic(cars: readonly { dist: number; speed: number; closing: number; pan: number }[]): void {
    if (!this.ctx || !this.master) return;
    if (!this.trafficVoices.length) {
      const len = this.ctx.sampleRate * 2;
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        last = (last + 0.35 * w) / 1.35;
        d[i] = last * 2.4;
      }
      for (let i = 0; i < 2; i++) {
        const src = this.ctx.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        const filter = this.ctx.createBiquadFilter();
        filter.type = "bandpass";
        filter.frequency.value = 420;
        filter.Q.value = 0.7;
        const gain = this.ctx.createGain();
        gain.gain.value = 0;
        const pan = typeof this.ctx.createStereoPanner === "function" ? this.ctx.createStereoPanner() : null;
        src.connect(filter);
        filter.connect(gain);
        if (pan) {
          gain.connect(pan);
          pan.connect(this.master);
        } else gain.connect(this.master);
        src.start();
        this.trafficVoices.push({ src, gain, filter, pan });
      }
    }
    const now = this.ctx.currentTime;
    this.trafficVoices.forEach((v, i) => {
      const c = cars[i];
      if (!c || !this.enabled) {
        v.gain.gain.setTargetAtTime(0, now, 0.08);
        return;
      }
      const near = Math.max(0, 1 - c.dist / 40);
      const vol = 0.16 * near * near * Math.min(1.3, 0.35 + c.speed / 13);
      v.gain.gain.setTargetAtTime(vol, now, 0.07);
      v.filter.frequency.setTargetAtTime(300 + c.speed * 30 + Math.max(-8, Math.min(10, c.closing)) * 14, now, 0.08);
      v.src.playbackRate.setTargetAtTime(Math.max(0.55, Math.min(1.35, 0.74 + c.speed * 0.018 + c.closing * 0.006)), now, 0.08);
      v.pan?.pan.setTargetAtTime(Math.max(-0.85, Math.min(0.85, c.pan)), now, 0.08);
    });
  }

  /**
   * A distant airliner: one looping brown-noise voice through a low muffled filter.
   * The swell follows the plane's nearness (see Planes.soundLevel), so something is
   * faintly heard long before the aircraft itself is easy to see. Nothing downloaded.
   */
  plane(level: number): void {
    if (!this.ctx || !this.master) return;
    if (!this.planeVoice) {
      const len = this.ctx.sampleRate * 3;
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        last = (last + 0.08 * w) / 1.08;
        d[i] = last * 3.2;
      }
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const filter = this.ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 200;
      const gain = this.ctx.createGain();
      gain.gain.value = 0;
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.master);
      src.start();
      this.planeVoice = { src, gain, filter };
    }
    const v = this.planeVoice;
    const now = this.ctx.currentTime;
    const audible = this.enabled ? Math.pow(Math.max(0, Math.min(1, level)), 1.5) * 0.045 : 0;
    v.gain.gain.setTargetAtTime(audible, now, 0.5);
    v.filter.frequency.setTargetAtTime(170 + level * 190, now, 0.5);
    v.src.playbackRate.setTargetAtTime(0.55 + level * 0.3, now, 0.5);
  }

  /**
   * A short bird song: a few rising sine notes, panned to one side. Synthesized on the
   * spot, so it costs no download and never repeats the same recording.
   */
  chirp(loud = 1): void {
    if (!this.ctx || !this.master || !this.enabled) return;
    const ctx = this.ctx;
    const bus = ctx.createGain();
    bus.gain.value = 0.05 * loud;
    if (typeof ctx.createStereoPanner === "function") {
      const pan = ctx.createStereoPanner();
      pan.pan.value = Math.random() * 1.4 - 0.7;
      bus.connect(pan);
      pan.connect(this.master);
    } else bus.connect(this.master);
    let t = ctx.currentTime + 0.03;
    const base = 2400 + Math.random() * 1500;
    const notes = 2 + Math.floor(Math.random() * 4);
    for (let n = 0; n < notes; n++) {
      const osc = ctx.createOscillator();
      osc.type = "sine";
      const f0 = base * (0.9 + Math.random() * 0.25);
      const dur = 0.05 + Math.random() * 0.07;
      osc.frequency.setValueAtTime(f0, t);
      osc.frequency.exponentialRampToValueAtTime(f0 * (1.15 + Math.random() * 0.45), t + dur * 0.6);
      osc.frequency.exponentialRampToValueAtTime(Math.max(300, f0 * 0.9), t + dur);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.8 + Math.random() * 0.4, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      osc.connect(g);
      g.connect(bus);
      osc.start(t);
      osc.stop(t + dur + 0.02);
      t += dur + 0.03 + Math.random() * 0.07;
    }
  }

  /** A gull's descending cry, heard faintly near the shore. */
  cry(): void {
    if (!this.ctx || !this.master || !this.enabled) return;
    const ctx = this.ctx;
    const bus = ctx.createGain();
    bus.gain.value = 0.035;
    if (typeof ctx.createStereoPanner === "function") {
      const pan = ctx.createStereoPanner();
      pan.pan.value = Math.random() * 1.2 - 0.6;
      bus.connect(pan);
      pan.connect(this.master);
    } else bus.connect(this.master);
    let t = ctx.currentTime + 0.03;
    for (let n = 0; n < 2; n++) {
      const osc = ctx.createOscillator();
      osc.type = "sawtooth";
      const f0 = 1350 + Math.random() * 250;
      osc.frequency.setValueAtTime(f0, t);
      osc.frequency.exponentialRampToValueAtTime(620, t + 0.38);
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 1800;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.55, t + 0.05);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
      osc.connect(filter);
      filter.connect(g);
      g.connect(bus);
      osc.start(t);
      osc.stop(t + 0.46);
      t += 0.52;
    }
  }

  /** Fetches and decodes the recorded birds (American robin, common blackbird). */
  private loadBirds(): void {
    if (!this.ctx) return;
    const ctx = this.ctx;
    this.birdBuffers = [];
    const one = async (f: string): Promise<AudioBuffer | null> => {
      try {
        const res = await fetch(new URL(`./audio/${f}`, document.baseURI).href);
        if (!res.ok) return null;
        return await ctx.decodeAudioData(await res.arrayBuffer());
      } catch {
        return null;
      }
    };
    // The robin first; the blackbird (the larger file) waits for an idle moment,
    // so the first distant song never stalls on two downloads at once.
    void one("robin.ogg").then((buf) => {
      if (buf && this.birdBuffers) this.birdBuffers.push(buf);
      void whenIdle(4000)
        .then(() => one("blackbird.ogg"))
        .then((bb) => {
          if (bb && this.birdBuffers) this.birdBuffers.push(bb);
        });
    });
  }

  /**
   * Real birdsong from far across the grounds: a few seconds of an actual robin or
   * blackbird recording, softened by distance (lowpass, drifting stereo) and faded
   * in and out so no loop edge is ever heard. Falls back to small synthesized notes
   * on browsers that cannot decode the recordings.
   */
  farChirp(): void {
    if (!this.ctx || !this.master || !this.enabled) return;
    if (this.birdBuffers === null) {
      this.loadBirds();
      return;
    }
    if (!this.birdBuffers.length) {
      this.farChirpSynth();
      return;
    }
    const ctx = this.ctx;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 2400;
    lp.Q.value = 0.4;
    lp.connect(this.master);
    const sing = (at: number, vol: number, delay: number): void => {
      const buf = this.birdBuffers![Math.floor(Math.random() * this.birdBuffers!.length)];
      const seg = Math.min(11, Math.max(3, buf.duration - delay - 0.5));
      const off = Math.random() * Math.max(0.1, buf.duration - seg - 0.4);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = 0.92 + Math.random() * 0.16;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(vol, at + 2.2);
      g.gain.setValueAtTime(vol, at + Math.max(2.4, seg - 2.4));
      g.gain.exponentialRampToValueAtTime(0.0001, at + seg);
      let out: AudioNode = g;
      if (typeof ctx.createStereoPanner === "function") {
        const pan = ctx.createStereoPanner();
        const p0 = Math.random() * 1.2 - 0.6;
        pan.pan.setValueAtTime(p0, at);
        pan.pan.linearRampToValueAtTime(Math.max(-0.8, Math.min(0.8, p0 + (Math.random() * 0.5 - 0.25))), at + seg);
        g.connect(pan);
        out = pan;
      }
      src.connect(g);
      out.connect(lp);
      src.start(at, off, seg + 0.1);
    };
    const t0 = ctx.currentTime + 0.03;
    sing(t0, 0.13, 0);
    if (Math.random() < 0.45) sing(t0 + 5 + Math.random() * 4, 0.06, 3);
  }

  /** Synthesized distant notes, used only where the recordings cannot be decoded. */
  private farChirpSynth(): void {
    if (!this.ctx || !this.master || !this.enabled) return;
    const ctx = this.ctx;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 1500;
    lp.Q.value = 0.5;
    lp.connect(this.master);
    const bird = (at: number, base: number, vol: number, panFrom: number, panTo: number): void => {
      let out: AudioNode = lp;
      if (typeof ctx.createStereoPanner === "function") {
        const pan = ctx.createStereoPanner();
        pan.pan.setValueAtTime(panFrom, at);
        pan.pan.linearRampToValueAtTime(panTo, at + 1.4);
        pan.connect(lp);
        out = pan;
      }
      const n = 3 + Math.floor(Math.random() * 3);
      for (let i = 0; i < n; i++) {
        const st = at + i * (0.2 + Math.random() * 0.12);
        const o = ctx.createOscillator();
        o.type = "sine";
        const f = base * (0.92 + Math.random() * 0.2);
        o.frequency.setValueAtTime(f, st);
        o.frequency.exponentialRampToValueAtTime(f * 1.22, st + 0.06);
        o.frequency.exponentialRampToValueAtTime(f * 0.9, st + 0.16);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, st);
        g.gain.exponentialRampToValueAtTime(vol, st + 0.035);
        g.gain.exponentialRampToValueAtTime(0.0001, st + 0.22);
        o.connect(g);
        g.connect(out);
        o.start(st);
        o.stop(st + 0.26);
      }
    };
    const t0 = ctx.currentTime + 0.03;
    const pan0 = Math.random() * 1.4 - 0.7;
    bird(t0, 1400 + Math.random() * 450, 0.05, pan0, pan0 + (Math.random() * 0.6 - 0.3));
    if (Math.random() < 0.7) bird(t0 + 1.1 + Math.random() * 0.9, 1200 + Math.random() * 400, 0.03, -pan0, -pan0 + (Math.random() * 0.6 - 0.3));
  }
  /**
   * The sea breathing: brown noise through a soft lowpass, swelling and easing with a
   * slow double rhythm like lines of surf rolling in. Gentle by design — the level
   * (0 inland to 1 at the water) comes from the caller's distance to the shore.
   */
  surf(level: number): void {
    if (!this.ctx || !this.master) return;
    if (!this.surfVoice) {
      const len = this.ctx.sampleRate * 4;
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        last = (last + 0.16 * w) / 1.16;
        d[i] = last * 3.0;
      }
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const filter = this.ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 420;
      const gain = this.ctx.createGain();
      gain.gain.value = 0;
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.master);
      src.start();
      this.surfVoice = { src, gain, filter };
    }
    const v = this.surfVoice;
    const ph = performance.now() / 1000;
    const swell = Math.max(0.3, Math.min(1.1, 0.72 + 0.26 * Math.sin(ph * 0.34) + 0.12 * Math.sin(ph * 0.83 + 1.3)));
    const target = this.enabled ? Math.max(0, Math.min(1, level)) * swell * 0.055 : 0;
    v.gain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.7);
    v.filter.frequency.setTargetAtTime(340 + Math.max(0, Math.min(1, level)) * 340, this.ctx.currentTime, 0.9);
  }

  /** Told about every spoken line, so it can be shown as a caption even with sound off. */
  onLine: ((text: string, seconds: number) => void) | null = null;

  /** Says a line and returns how long it takes. Every line is read dynamically, in the character's voice profile. */
  speak(text: string, lang = "en-IN", voice: Voice = "eva"): number {
    const dur = this.estimate(text);
    this.onLine?.(text, dur);
    if (!this.enabled) return dur;
    this.stopSpeech();
    this.busyUntil = performance.now() + dur * 1000;
    // Chrome needs a moment to let the cancel settle, or it swallows the first
    // words of the next line — staff answers seemed to vanish after a word or two.
    const gen = this.speechGen;
    this.speechTimers.push(setTimeout(() => { if (gen === this.speechGen) this.device(text, lang, voice); }, 70));
    return dur;
  }

  /**
   * The voice that the phone or computer brings along, matched by language and gender.
   * Long lines are read sentence by sentence: Android Chrome cuts long utterances
   * short, so each chunk waits for the previous one to finish.
   */
  private device(text: string, lang: string, voice: Voice): void {
    try {
      if (!("speechSynthesis" in window)) return;
      const synth = window.speechSynthesis;
      synth.resume();
      const gen = this.speechGen;
      const chunks = this.chunks(text);
      const step = (i: number): void => {
        if (gen !== this.speechGen) return;
        if (i >= chunks.length) return;
        const u = this.utterance(chunks[i], lang, voice);
        if (!u) return;
        let advanced = false;
        const next = (): void => { if (!advanced) { advanced = true; step(i + 1); } };
        u.onend = next;
        u.onerror = next;
        // A chunk that never reports back (seen on some Android voices) must not stall the line.
        this.speechTimers.push(setTimeout(next, 2500 + chunks[i].length * 120));
        synth.speak(u);
      };
      // Chrome pauses very long speech unless it is regularly nudged.
      if (this.speechHeartbeat === null) {
        this.speechHeartbeat = setInterval(() => {
          if (gen !== this.speechGen) { this.stopHeartbeat(); return; }
          try { window.speechSynthesis?.resume(); } catch { /* ignore */ }
        }, 3500);
      }
      step(0);
    } catch {
      /* speech unavailable: the lips and the caption still follow the time */
    }
  }

  /** Splits a line into sentence-sized pieces the device voice can read in one go. */
  private chunks(text: string): string[] {
    const out: string[] = [];
    for (const part of text.match(/[^.!?…।]+[.!?…।]*\s*/g) ?? [text]) {
      let t = part.trim();
      while (t.length > 180) {
        let cut = Math.max(t.lastIndexOf(", ", 180), t.lastIndexOf(";", 180), t.lastIndexOf(" ", 180));
        if (cut < 60) cut = 180;
        out.push(t.slice(0, cut).trim());
        t = t.slice(cut).trim();
      }
      if (t) out.push(t);
    }
    return out.length ? out : [text];
  }

  /** One chunk in the character's device voice, or null when speech is unavailable. */
  private utterance(text: string, lang: string, voice: Voice): SpeechSynthesisUtterance | null {
    if (!("speechSynthesis" in window)) return null;
    const u = new SpeechSynthesisUtterance(text);
    const base = lang.slice(0, 2).toLowerCase();
    const male = MALE.has(voice);
    const all = window.speechSynthesis.getVoices();
    let pool = all.filter((v) => v.lang.toLowerCase().replace("_", "-").startsWith(base));
    if (!pool.length && base === "mr") pool = all.filter((v) => v.lang.toLowerCase().replace("_", "-").startsWith("hi"));
    if (!pool.length) pool = all;
    const genderOf = (v: SpeechSynthesisVoice): number => {
      const n = v.name.toLowerCase();
      if (/female|women/.test(n)) return -1;
      if (/\bmale\b|men/.test(n)) return 1;
      if (FEMALE_HINT.test(n)) return -1;
      if (MALE_HINT.test(n)) return 1;
      return 0;
    };
    const score = (v: SpeechSynthesisVoice): number => {
      const n = v.name.toLowerCase();
      const vl = v.lang.replace("_", "-").toLowerCase();
      const g = genderOf(v);
      let sc = 0;
      if (vl === lang.toLowerCase()) sc += 6;
      else if (vl.startsWith(base)) sc += 3;
      if (g === (male ? 1 : -1)) sc += 11;
      else if (g === (male ? -1 : 1)) sc -= 12;
      if (/natural|neural|premium|enhanced|online/.test(n)) sc += 4;
      if (/google|siri|microsoft/.test(n)) sc += 1;
      if (v.localService) sc += 1;
      return sc;
    };
    const best = pool.slice().sort((a, b) => score(b) - score(a))[0];
    u.lang = best?.lang ?? lang;
    if (best) u.voice = best;
    const pr = (PROFILE[voice] ?? PROFILE.eva) ?? { pitch: 1, rate: 1 };
    const g = best ? genderOf(best) : 0;
    const matched = g === (male ? 1 : -1);
    u.pitch = matched ? Math.max(0.78, Math.min(1.16, pr.pitch)) : male ? Math.min(pr.pitch, 0.72) : Math.max(pr.pitch, 1.14);
    u.rate = pr.rate;
    return u;
  }

  /** Over the loudspeakers. It never talks over someone who is speaking to the visitor, and it stays inside the bank. */
  announce(text: string): void {
    if (!this.enabled || !this.announcements || !this.inBranch || performance.now() < this.busyUntil) return;
    this.beep(660, 0.14, 0.1);
    setTimeout(() => this.beep(660, 0.14, 0.1), 240);
    this.onLine?.(text, this.estimate(text));
    setTimeout(() => {
      if (!this.enabled || !this.announcements || !this.inBranch || performance.now() < this.busyUntil) return;
      this.device(text, "en-IN", "speaker");
    }, 600);
  }
}
