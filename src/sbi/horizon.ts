import * as THREE from "three";
import { FarTrees, PALM, type FarTree } from "./farTrees";
import { LEAN } from "./lean";
import { palmBark, palmGeometry } from "./palms";
import { Planes } from "./planes";
import { JETTY_Z, LIMIT, onRoad } from "./roads";
import type { TreeSpot } from "./street";
import type { Collider } from "./types";

export type SkyTime = "day" | "sunset" | "night";

/**
 * The world beyond the campus: a curved Earth that falls away to a true horizon,
 * a bay with a sea bridge to the west, a road and skyline to the east, distant
 * hills, and a sky with sun, clouds and stars. Everything here is generated, so it
 * adds nothing to the download, and it takes about ten draw calls.
 */

/** Planet radius. Smaller than Earth's, so the curve can be seen from street level. */
const RADIUS = 250_000;
const REACH = 9_000;
const SEA_DROP = 3.4;

export const drop = (x: number, z: number): number => (x * x + z * z) / (2 * RADIUS);
/** The waterline: a wide bay whose two arms carry the skyline round the water. */
export const shoreX = (z: number): number => -100 - z * z * 0.00045 + Math.sin(z * 0.021) * 5;

const SHORE_GLSL = "float shoreX(float z){ return -100.0 - z*z*0.00045 + sin(z*0.021)*5.0; }";

const NOISE_GLSL = `
float h21(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ float a=0.5, s=0.0; for(int i=0;i<5;i++){ s+=a*vnoise(p); p=mat2(1.6,1.2,-1.2,1.6)*p; a*=0.5; } return s; }`;

interface Look {
  sun: [number, number, number];
  zenith: number;
  mid: number;
  haze: number;
  glow: number;
  disc: number;
  cloud: number;
  shade: number;
  cover: number;
  fog: number;
  sea: number;
  hills: [number, number];
}

const LOOKS: Record<SkyTime | "rain", Look> = {
  day: { sun: [42, 55, 36], zenith: 0x2f74c4, mid: 0x7fb4e6, haze: 0xcfe0ec, glow: 0xfff3d6, disc: 0xffffff, cloud: 0xffffff, shade: 0xa9bacb, cover: 0.47, fog: 0.00036, sea: 0x1f6f8c, hills: [0x8fa9be, 0xa9bfd0] },
  sunset: { sun: [-76, 11, 9], zenith: 0x2c4378, mid: 0xc98a86, haze: 0xf0b48a, glow: 0xff9a4a, disc: 0xfff0c8, cloud: 0xffc79a, shade: 0x7d6684, cover: 0.52, fog: 0.00042, sea: 0x3f5670, hills: [0x8a6f86, 0xb58a8c] },
  night: { sun: [-32, 44, -24], zenith: 0x050a18, mid: 0x0d1a33, haze: 0x243149, glow: 0x9fb8e8, disc: 0xf4f2e6, cloud: 0x27354f, shade: 0x121b2e, cover: 0.42, fog: 0.0005, sea: 0x0b1a2c, hills: [0x111b2e, 0x18243a] },
  rain: { sun: [42, 55, 36], zenith: 0x6f7f8e, mid: 0x93a2ae, haze: 0xb3bfc7, glow: 0x9fa9b0, disc: 0xa8b2b8, cloud: 0xa7b1b9, shade: 0x68757f, cover: 0.86, fog: 0.0016, sea: 0x4b646f, hills: [0x97a5af, 0xa6b2ba] },
};

const srgb = (hex: number, out = new THREE.Vector3()): THREE.Vector3 =>
  out.set(((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255);

const rng = (seed: number) => () => {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
};

export interface HorizonLook {
  haze: THREE.Color;
  fogDensity: number;
  sun: THREE.Vector3;
}

/** Merges coloured parts into one geometry, the way the airliner model is built. */
function mergeParts(parts: [THREE.BufferGeometry, number][]): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], col: number[] = [];
  const c = new THREE.Color();
  for (const [g, hex] of parts) {
    const flat = g.index ? g.toNonIndexed() : g;
    pos.push(...(flat.getAttribute("position").array as Float32Array));
    nor.push(...(flat.getAttribute("normal").array as Float32Array));
    c.setHex(hex);
    for (let i = 0; i < flat.getAttribute("position").count; i++) col.push(c.r, c.g, c.b);
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  return out;
}

/** A small modelled bird body: plump ellipsoid, round head, beak and a fanned tail. */
function birdBodyGeometry(): THREE.BufferGeometry {
  return mergeParts([
    [new THREE.SphereGeometry(0.16, 10, 8).scale(1, 0.92, 2.6), 0xb9c4cf],
    [new THREE.SphereGeometry(0.115, 9, 7).translate(0, 0.07, 0.4), 0xd3dbe2],
    [new THREE.ConeGeometry(0.05, 0.26, 6).rotateX(Math.PI / 2).translate(0, 0.05, 0.6), 0xd18a33],
    [new THREE.BoxGeometry(0.36, 0.03, 0.38).rotateX(-0.3).translate(0, 0.05, -0.55), 0x7d8a97],
  ]);
}

/** One wing, root at the body: a broad inner panel and a swept, tapered outer panel. */
function birdWingGeometry(side: 1 | -1): THREE.BufferGeometry {
  return mergeParts([
    [new THREE.BoxGeometry(0.68, 0.04, 0.32).rotateZ(side * 0.14).rotateY(side * 0.1).translate(side * 0.46, 0.05, -0.02), 0x9aa6b2],
    [new THREE.BoxGeometry(0.72, 0.03, 0.22).rotateZ(side * 0.32).rotateY(side * 0.34).translate(side * 1.04, 0.14, -0.17), 0x6d7987],
  ]);
}

const Z_AXIS = new THREE.Vector3(0, 0, 1);

export class Horizon {
  readonly group = new THREE.Group();
  /** The parts near the campus that a visitor can bump into. */
  readonly colliders: Collider[] = [];
  /** Footprints of the town, for the map: x, z, width, depth. */
  readonly buildings: [number, number, number, number][] = [];
  readonly planes = new Planes();
  private readonly u = {
    uTime: { value: 0 },
    uSun: { value: new THREE.Vector3(0, 1, 0) },
    uZen: { value: new THREE.Vector3() },
    uMid: { value: new THREE.Vector3() },
    uHaze: { value: new THREE.Vector3() },
    uGlow: { value: new THREE.Vector3() },
    uDisc: { value: new THREE.Vector3() },
    uCloud: { value: new THREE.Vector3() },
    uShade: { value: new THREE.Vector3() },
    uSea: { value: new THREE.Vector3() },
    uCover: { value: 0.5 },
    uNight: { value: 0 },
    uWet: { value: 0 },
    uFog: { value: 0.0004 },
  };
  private readonly rain: THREE.LineSegments;
  private readonly rainU = { uTime: this.u.uTime, uEye: { value: new THREE.Vector3() } };
  private readonly bowMats: THREE.ShaderMaterial[] = [];
  private readonly bows: THREE.Mesh[] = [];
  private bowFade = 0;
  private bowOn = false;
  private bowLastT = 0;
  private readonly bridgeLights = new THREE.MeshLambertMaterial({ color: 0xe9e6da, emissive: 0xffd49a, emissiveIntensity: 0 });
  private readonly hillMats: THREE.MeshBasicMaterial[] = [];
  private readonly own: { dispose: () => void }[] = [];
  private readonly birds: THREE.InstancedMesh;
  private readonly birdData: { flock: number; back: number; side: number; h: number; phase: number; scale: number }[] = [];
  /** Palm-to-palm hoppers along the shore: offset along the loop, direction, size, flap phase. */
  private readonly hoppers: { off: number; dir: 1 | -1; scale: number; phase: number }[] = [];
  private hopperCurve!: THREE.CatmullRomCurve3;
  private hopperLen = 1;
  /** Where the flocks fly: elliptical circuits at a bird's pace, so they never hang about in one corner. */
  private readonly gulls: THREE.InstancedMesh;
  private birdWingL!: THREE.InstancedMesh;
  private birdWingR!: THREE.InstancedMesh;
  private gullWingL!: THREE.InstancedMesh;
  private gullWingR!: THREE.InstancedMesh;
  private birdBodyGeo!: THREE.BufferGeometry;
  private birdWingLGeo!: THREE.BufferGeometry;
  private birdWingRGeo!: THREE.BufferGeometry;
  private readonly gullData: { circuit: number; back: number; side: number; h: number; phase: number; scale: number }[] = [];
  /** Seagull circuits over the bay and low along the shore. */
  private readonly gullCircuits = [
    { cx: -150, cz: 40, rx: 85, rz: 55, h: 16, w: 0.085, ph: 1 },
    { cx: -105, cz: 95, rx: 55, rz: 40, h: 11, w: -0.11, ph: 3 },
  ];
  private readonly circuits = [
    { cx: -5, cz: 72, rx: 48, rz: 26, h: 15, w: 0.17, ph: 0 }, // low over the sea front
    { cx: 55, cz: 33, rx: 75, rz: 16, h: 21, w: -0.12, ph: 2 }, // along the avenue
    { cx: -10, cz: -58, rx: 58, rz: 30, h: 33, w: 0.13, ph: 4 }, // over the north towers
    { cx: -165, cz: 55, rx: 65, rz: 28, h: 24, w: -0.14, ph: 1 }, // by the sea bridge
    { cx: 150, cz: -15, rx: 55, rz: 34, h: 31, w: 0.11, ph: 3 }, // east over the town
  ];
  /** City trees close enough to need the full model. The street loader adds them. */
  readonly nearTrees: TreeSpot[] = [];
  farTrees!: FarTrees;

  constructor(private readonly groundY: number, grass: THREE.Texture | null) {
    this.group.name = "horizon";
    this.group.add(this.planes.group);
    this.own.push(this.planes);
    this.addSky();
    this.addLand(grass);
    this.addSea();
    this.addHills();
    this.addSkyline();
    this.addBridge();
    this.addPlanting();
    this.birds = this.addBirds();
    this.gulls = this.addGulls();
    this.rain = this.addRain();
    this.addRainbows();
  }

  /** Applies a time of day and returns what the scene's own fog and sun should use. */
  set(time: SkyTime, rain: boolean): HorizonLook {
    const base = LOOKS[time];
    this.planes.setTime(time, rain);
    const wet = LOOKS.rain;
    const k = rain ? (time === "night" ? 0.25 : 0.85) : 0;
    const mix = (a: number, b: number, out: THREE.Vector3) => srgb(a, out).lerp(srgb(b), k);
    const u = this.u;
    mix(base.zenith, wet.zenith, u.uZen.value);
    mix(base.mid, wet.mid, u.uMid.value);
    mix(base.haze, wet.haze, u.uHaze.value);
    mix(base.glow, wet.glow, u.uGlow.value).multiplyScalar(rain ? 0.25 : 1);
    mix(base.disc, wet.disc, u.uDisc.value).multiplyScalar(rain ? 0 : 1);
    mix(base.cloud, wet.cloud, u.uCloud.value);
    mix(base.shade, wet.shade, u.uShade.value);
    mix(base.sea, wet.sea, u.uSea.value);
    u.uCover.value = rain ? wet.cover : base.cover;
    u.uNight.value = time === "night" ? 1 : time === "sunset" ? 0.35 : 0;
    u.uWet.value = rain ? 1 : 0;
    u.uFog.value = rain ? wet.fog : base.fog;
    u.uSun.value.set(...base.sun).normalize();
    this.rain.visible = rain;
    // Birds are done for the day: nothing flies at midnight but aeroplanes.
    const night = time === "night";
    this.birds.visible = this.birdWingL.visible = this.birdWingR.visible = !night;
    this.gulls.visible = this.gullWingL.visible = this.gullWingR.visible = !night;
    this.bowOn = rain && time !== "night" && base.sun[1] > 8;
    this.bridgeLights.emissiveIntensity = time === "night" ? 0.85 : time === "sunset" ? 0.25 : 0;
    const tmp = new THREE.Vector3();
    this.hillMats.forEach((m, i) => {
      mix(base.hills[i], wet.hills[i], tmp);
      m.color.setRGB(tmp.x, tmp.y, tmp.z, THREE.SRGBColorSpace);
      m.visible = !rain;
    });
    const h = u.uHaze.value;
    return { haze: new THREE.Color().setRGB(h.x, h.y, h.z, THREE.SRGBColorSpace), fogDensity: u.uFog.value, sun: new THREE.Vector3(...base.sun) };
  }

  /** Moves the sun in the sky, during the day. */
  sunAt(p: THREE.Vector3): void {
    this.u.uSun.value.copy(p).normalize();
  }

  update(t: number, eye: THREE.Vector3): void {
    this.planes.update(Math.min(0.1, Math.max(0, t - this.u.uTime.value)), t, eye);
    this.u.uTime.value = t;
    this.rainU.uEye.value.copy(eye);
    this.updateRainbows(t, eye);
    this.updateBirds(t);
    this.updateGulls(t);
  }

  /** Rainbows opposite the sun while it rains, lingering a few seconds after. */
  private addRainbows(): void {
    // A shader bow, not vertex paint: the old ring had one segment across its
    // width, so from most angles it read as a flat red strip. Here the
    // spectrum is computed per pixel across the band, with soft edges.
    const bowShader = {
      vertexShader: "varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: `
        varying vec2 vP;
        uniform float uOpacity, uFlip, uInner, uOuter;
        vec3 spectrum(float t){
          vec3 c = mix(vec3(0.42, 0.12, 0.85), vec3(0.08, 0.30, 0.98), smoothstep(0.00, 0.18, t));
          c = mix(c, vec3(0.05, 0.75, 0.88), smoothstep(0.18, 0.36, t));
          c = mix(c, vec3(0.08, 0.85, 0.35), smoothstep(0.36, 0.52, t));
          c = mix(c, vec3(1.00, 0.88, 0.18), smoothstep(0.52, 0.66, t));
          c = mix(c, vec3(1.00, 0.50, 0.08), smoothstep(0.66, 0.82, t));
          c = mix(c, vec3(0.96, 0.13, 0.08), smoothstep(0.82, 1.00, t));
          return c;
        }
        void main(){
          float t = clamp((length(vP) - uInner) / (uOuter - uInner), 0.0, 1.0);
          if (uFlip > 0.5) t = 1.0 - t;
          float edge = pow(sin(3.14159 * t), 0.65);
          gl_FragColor = vec4(spectrum(t) * 1.12, edge * uOpacity);
        }`,
    };
    const bow = (radius: number, width: number, flip: boolean, maxOpacity: number): void => {
      const inner = radius - width / 2, outer = radius + width / 2;
      const geo = this.keep(new THREE.RingGeometry(inner, outer, 96, 1, 0, Math.PI));
      const mat = this.keep(new THREE.ShaderMaterial({
        ...bowShader,
        uniforms: { uOpacity: { value: 0 }, uFlip: { value: flip ? 1 : 0 }, uInner: { value: inner }, uOuter: { value: outer } },
        transparent: true, depthWrite: false, side: THREE.DoubleSide,
      }));
      mat.userData.max = maxOpacity;
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = flip ? "rainbow2" : "rainbow";
      mesh.renderOrder = 8;
      mesh.frustumCulled = false;
      mesh.visible = false;
      this.group.add(mesh);
      this.bows.push(mesh);
      this.bowMats.push(mat);
    };
    bow(1035, 66, false, 0.8); // primary bow: red on the outer edge
    bow(1420, 100, true, 0.3); // secondary bow: fainter, colours reversed
  }

  private updateRainbows(t: number, eye: THREE.Vector3): void {
    const dt = Math.min(0.1, Math.max(0, t - this.bowLastT));
    this.bowLastT = t;
    this.bowFade = THREE.MathUtils.clamp(this.bowFade + (this.bowOn ? dt * 0.35 : -dt * 0.22), 0, 1);
    const sun = this.u.uSun.value;
    for (let i = 0; i < this.bows.length; i++) {
      const mesh = this.bows[i];
      mesh.visible = this.bowFade > 0.02;
      if (!mesh.visible) continue;
      // Centred on the antisolar point, far off over the bay; it follows the visitor.
      mesh.position.copy(eye).addScaledVector(sun, -1150);
      mesh.lookAt(mesh.position.x + sun.x, mesh.position.y + sun.y, mesh.position.z + sun.z);
      this.bowMats[i].uniforms.uOpacity.value = this.bowFade * (this.bowMats[i].userData.max as number);
    }
  }

  private addBirds(): THREE.InstancedMesh {
    // Modelled birds, not flat silhouettes: body mesh plus left/right wing meshes
    // that rotate at the shoulder, so the flap is a real wingbeat.
    this.birdBodyGeo = this.keep(birdBodyGeometry());
    this.birdWingLGeo = this.keep(birdWingGeometry(-1));
    this.birdWingRGeo = this.keep(birdWingGeometry(1));
    const mat = this.keep(new THREE.MeshBasicMaterial({ vertexColors: true, color: 0x35465e, side: THREE.DoubleSide }));
    const mk = (geo: THREE.BufferGeometry, name: string): THREE.InstancedMesh => {
      const m = new THREE.InstancedMesh(geo, mat, 45);
      m.name = name;
      m.frustumCulled = false;
      this.group.add(m);
      this.own.push(m);
      return m;
    };
    this.birdWingL = mk(this.birdWingLGeo, "birdWingsL");
    this.birdWingR = mk(this.birdWingRGeo, "birdWingsR");
    const mesh = mk(this.birdBodyGeo, "birds");
    const r = rng(4242);
    for (let flock = 0; flock < 5; flock++) {
      for (let i = 0; i < 7; i++) {
        const rank = Math.ceil(i / 2);
        this.birdData.push({
          flock,
          back: -rank * (2.1 + r() * 0.7),
          side: (i % 2 ? -1 : 1) * rank * (1.7 + r() * 0.8) + (r() - 0.5) * 1.6,
          h: (r() - 0.5) * 3.4,
          phase: r() * Math.PI * 2,
          scale: 0.55 + r() * 0.3,
        });
      }
    }
    // Small shore birds that keep flying from palm crown to palm crown near the branch.
    const crowns: THREE.Vector3[] = [];
    for (const z of [-46, -20, 6, 32, 58, 84]) {
      const x = shoreX(z) + 25 + (r() - 0.5) * 3;
      crowns.push(new THREE.Vector3(x, this.groundY - drop(x, z) + 8.1, z + (r() - 0.5) * 4));
    }
    this.hopperCurve = new THREE.CatmullRomCurve3(crowns, true, "catmullrom", 0.35);
    this.hopperLen = Math.max(1, this.hopperCurve.getLength());
    for (let i = 0; i < 10; i++) {
      this.hoppers.push({ off: i / 10 + r() * 0.03, dir: i % 2 ? -1 : 1, scale: 0.34 + r() * 0.14, phase: r() * Math.PI * 2 });
    }
    return mesh;
  }

  private addGulls(): THREE.InstancedMesh {
    // The same modelled bird, bigger and white, in lambert so night dims it.
    const mat = this.keep(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
    const mk = (geo: THREE.BufferGeometry, name: string): THREE.InstancedMesh => {
      const m = new THREE.InstancedMesh(geo, mat, 14);
      m.name = name;
      m.frustumCulled = false;
      this.group.add(m);
      this.own.push(m);
      return m;
    };
    this.gullWingL = mk(this.birdWingLGeo, "gullWingsL");
    this.gullWingR = mk(this.birdWingRGeo, "gullWingsR");
    const mesh = mk(this.birdBodyGeo, "gulls");
    const r = rng(777);
    for (let circuit = 0; circuit < 2; circuit++) {
      for (let i = 0; i < 7; i++) {
        const rank = Math.ceil(i / 2);
        this.gullData.push({
          circuit,
          back: -rank * (3 + r()),
          side: (i % 2 ? -1 : 1) * rank * (2.4 + r()) + (r() - 0.5) * 2,
          h: (r() - 0.5) * 3,
          phase: r() * Math.PI * 2,
          scale: 0.7 + r() * 0.3,
        });
      }
    }
    return mesh;
  }

  private readonly birdM = new THREE.Matrix4();
  private readonly birdMW = new THREE.Matrix4();
  private readonly birdQ = new THREE.Quaternion();
  private readonly birdQ2 = new THREE.Quaternion();
  private readonly birdQF = new THREE.Quaternion();
  private readonly birdE = new THREE.Euler();
  private readonly birdP = new THREE.Vector3();
  private readonly birdS = new THREE.Vector3();
  private readonly birdT = new THREE.Vector3();
  private readonly birdT2 = new THREE.Vector3();

  /** Writes one bird's body and flapping wings at the current birdP/yaw/bank/scale. */
  private setBird(body: THREE.InstancedMesh, wl: THREE.InstancedMesh, wr: THREE.InstancedMesh, i: number, yaw: number, bank: number, flap: number, scale: number): void {
    this.birdE.set(0, yaw, bank, "YXZ");
    this.birdQ.setFromEuler(this.birdE);
    this.birdS.set(scale, scale, scale);
    this.birdM.compose(this.birdP, this.birdQ, this.birdS);
    body.setMatrixAt(i, this.birdM);
    for (const side of [-1, 1] as const) {
      this.birdQF.setFromAxisAngle(Z_AXIS, side * flap);
      this.birdQ2.copy(this.birdQ).multiply(this.birdQF);
      this.birdMW.compose(this.birdP, this.birdQ2, this.birdS);
      (side < 0 ? wl : wr).setMatrixAt(i, this.birdMW);
    }
  }

  private updateBirds(t: number): void {
    let i = 0;
    for (const b of this.birdData) {
      const c = this.circuits[b.flock];
      const a = c.w * t + c.ph;
      const cx = c.cx + Math.cos(a) * c.rx;
      const cz = c.cz + Math.sin(a) * c.rz;
      const cy = c.h + Math.sin(t * 0.45 + c.ph * 2) * 1.6;
      // Heading from the direction of travel; banked into the turn.
      const yaw = Math.atan2(-Math.sin(a) * c.w * c.rx, Math.cos(a) * c.w * c.rz);
      const sy = Math.sin(yaw), cyw = Math.cos(yaw);
      const ox = b.side * cyw + b.back * sy;
      const oz = -b.side * sy + b.back * cyw;
      const s = Math.sin(t * 9 + b.phase);
      const flap = s < -0.35 ? 0.1 : -0.08 + 0.6 * s;
      const bank = -Math.sign(c.w) * 0.38 + Math.sin(t * 9 + b.phase) * 0.06;
      this.birdP.set(cx + ox, cy + b.h + Math.sin(t * 5.2 + b.phase) * 0.35, cz + oz);
      this.setBird(this.birds, this.birdWingL, this.birdWingR, i++, yaw, bank, flap, b.scale);
    }
    for (const h of this.hoppers) {
      const u = (((h.off + h.dir * (t * 6.8) / this.hopperLen) % 1) + 1) % 1;
      this.hopperCurve.getPointAt(u, this.birdP);
      this.hopperCurve.getTangentAt(u, this.birdT);
      const yaw = Math.atan2(this.birdT.x, this.birdT.z);
      this.hopperCurve.getTangentAt((((u + h.dir * 0.012) % 1) + 1) % 1, this.birdT2);
      const dyaw = Math.atan2(Math.sin(Math.atan2(this.birdT2.x, this.birdT2.z) - yaw), Math.cos(Math.atan2(this.birdT2.x, this.birdT2.z) - yaw));
      const bank = THREE.MathUtils.clamp(-dyaw * h.dir * 7, -0.55, 0.55);
      const flap = -0.05 + 0.7 * Math.sin(t * 13 + h.phase);
      this.birdP.y += Math.sin(t * 13 + h.phase) * 0.14;
      this.setBird(this.birds, this.birdWingL, this.birdWingR, i++, yaw, bank, flap, h.scale);
    }
    for (const m of [this.birds, this.birdWingL, this.birdWingR]) m.instanceMatrix.needsUpdate = true;
  }

  private updateGulls(t: number): void {
    let i = 0;
    for (const b of this.gullData) {
      const c = this.gullCircuits[b.circuit];
      const a = c.w * t + c.ph;
      const cx = c.cx + Math.cos(a) * c.rx;
      const cz = c.cz + Math.sin(a) * c.rz;
      const cy = c.h + Math.sin(t * 0.4 + c.ph * 2) * 1.4;
      const yaw = Math.atan2(-Math.sin(a) * c.w * c.rx, Math.cos(a) * c.w * c.rz);
      const sy = Math.sin(yaw), cyw = Math.cos(yaw);
      const ox = b.side * cyw + b.back * sy;
      const oz = -b.side * sy + b.back * cyw;
      // Slow wingbeats with flat-winged glides between them.
      const s = Math.sin(t * 2.3 + b.phase);
      const flap = s < -0.2 ? 0.12 : -0.04 + 0.42 * s;
      const bank = -Math.sign(c.w) * 0.3 + Math.sin(t * 2.3 + b.phase) * 0.04;
      this.birdP.set(cx + ox, cy + b.h, cz + oz);
      this.setBird(this.gulls, this.gullWingL, this.gullWingR, i++, yaw, bank, flap, b.scale);
    }
    for (const m of [this.gulls, this.gullWingL, this.gullWingR]) m.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    for (const o of this.own) o.dispose();
  }

  private keep<T extends { dispose: () => void }>(o: T): T {
    this.own.push(o);
    return o;
  }

  private add(geo: THREE.BufferGeometry, mat: THREE.Material, name: string): THREE.Mesh {
    const mesh = new THREE.Mesh(this.keep(geo), this.keep(mat));
    mesh.name = name;
    mesh.frustumCulled = false;
    this.group.add(mesh);
    return mesh;
  }

  // ---------------- Sky ----------------
  private addSky(): void {
    // Colours are written in display space, like three's fog, so the haze on the
    // ground and the haze at the foot of the sky are exactly the same colour.
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      toneMapped: false,
      uniforms: this.u,
      vertexShader: `varying vec3 vDir;
void main(){ vDir = position; vec4 p = projectionMatrix * vec4(mat3(modelViewMatrix)*position, 1.0); gl_Position = p.xyww; gl_Position.z *= 0.999999; }`,
      fragmentShader: `varying vec3 vDir;
uniform vec3 uSun,uZen,uMid,uHaze,uGlow,uDisc,uCloud,uShade; uniform float uTime,uCover,uNight,uWet;
${NOISE_GLSL}
void main(){
  vec3 d = normalize(vDir); float y = d.y, up = max(y,0.0);
  vec3 c = mix(uHaze, uMid, 1.0-exp(-up*7.0));
  c = mix(c, uZen, 1.0-exp(-max(up-0.04,0.0)*2.3));
  float s = max(dot(d,uSun),0.0);
  float low = 1.0-smoothstep(0.0,0.45,uSun.y);
  c += uGlow*(pow(s,5.0)*0.10 + pow(s,40.0)*0.22)*(1.0+low*1.2)*(1.0-0.8*step(0.9,uNight));
  // Stars and the moon
  if(uNight>0.9 && y>0.02){
    vec2 g = vec2(atan(d.z,d.x)*95.0, asin(d.y)*110.0); vec2 id=floor(g);
    float r=h21(id); vec2 o=fract(g)-0.5-(vec2(h21(id+3.1),h21(id+7.7))-0.5)*0.6;
    float tw=0.7+0.3*sin(uTime*(1.0+r*3.0)+r*40.0);
    c += vec3(0.85,0.9,1.0)*smoothstep(0.13,0.0,length(o))*step(0.93,r)*tw*smoothstep(0.02,0.35,y)*(1.0-uWet);
  }
  float disc = smoothstep(0.99925,0.99955,s);
  c = mix(c, uDisc, disc*step(0.01,uDisc.r)); c += uDisc*disc*0.4;
  // Puffy clouds: warped noise for cauliflower tops, finer detail on the edges,
  // shaded on the side away from the sun with a soft bright rim.
  if(y>0.004){
    vec2 p = d.xz/(y+0.11);
    vec2 wind = vec2(uTime*0.007, uTime*0.0015);
    vec2 warp = vec2(
      fbm(p*0.32 + wind*0.7),
      fbm(p*0.32 + vec2(9.2,3.7) - wind*0.5)
    );
    float puffs = fbm(p*0.78 + (warp-0.5)*0.85 + wind);
    vec2 sunDir = normalize(uSun.xz + vec2(0.0013,0.0013));
    float puffsSun = fbm(p*0.78 + (warp-0.5)*0.85 + wind + sunDir*0.3);
    float shapeN = puffs;
    float body = smoothstep(0.98-uCover, 1.32-uCover, shapeN);
    float lit = clamp(0.58 + (puffs-puffsSun)*3.1, 0.0, 1.0);
    vec3 cc = mix(uShade,uCloud,lit) + uGlow*pow(s,8.0)*0.22*low;
    float rim = body*(1.0-body)*4.0;
    cc += uGlow*rim*0.10*(1.0-uNight*0.7);
    float wisps = smoothstep(0.6,0.94,fbm(vec2(p.x*0.22 + uTime*0.0025, p.y*1.35) + 4.7));
    float dens = clamp(body + wisps*0.22*(1.0-body), 0.0, 1.0);
    float fade = smoothstep(0.004,0.15,y);
    c = mix(c, cc, dens*fade*0.94);
  }
  c = mix(uHaze, c, smoothstep(-0.002,0.035,y));
  c += (h21(gl_FragCoord.xy)-0.5)/255.0;
  gl_FragColor = vec4(c,1.0);
}`,
    });
    const sky = this.add(new THREE.SphereGeometry(1, 48, 32), mat, "sky");
    sky.renderOrder = 50; // after the opaque scene, so hidden sky costs nothing
  }

  // ---------------- Land ----------------
  private addLand(grass: THREE.Texture | null): void {
    const rings: number[] = [0];
    for (let r = 24; r < 80; r += 14) rings.push(r);
    for (let r = 80; r < 220; r += 5) rings.push(r);
    for (let r = 220; r < REACH; r *= 1.085) rings.push(r);
    rings.push(REACH);
    const seg = 192;
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    rings.forEach((r, i) => {
      for (let s = 0; s <= seg; s++) {
        const a = (s / seg) * Math.PI * 2;
        const x = Math.cos(a) * r;
        const z = Math.sin(a) * r;
        const sd = x - shoreX(z);
        const beach = THREE.MathUtils.smoothstep(12 - sd, 0, 30);
        pos.push(x, this.groundY - 0.04 - drop(x, z) - beach * (SEA_DROP + 5), z);
        uv.push(x / 4, -z / 4);
        if (i > 0 && s < seg) {
          const a0 = (i - 1) * (seg + 1) + s;
          const b0 = i * (seg + 1) + s;
          idx.push(a0, a0 + 1, b0, b0, a0 + 1, b0 + 1);
        }
      }
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    geo.setAttribute("normal", new THREE.Float32BufferAttribute(new Float32Array(pos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    geo.setIndex(idx);
    const mat = new THREE.MeshLambertMaterial({ map: grass });
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, { uWet: this.u.uWet, uNight: this.u.uNight });
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vW;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvW = position;");
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", `#include <common>\nvarying vec3 vW; uniform float uWet,uNight;\n${NOISE_GLSL}\n${SHORE_GLSL}
float band(float d, float w, float px){ return 1.0-smoothstep(w-px, w+px, abs(d)); }`)
        .replace(
          "#include <map_fragment>",
          `#include <map_fragment>
  vec2 w = vW.xz; float rr = length(w); float px = max(length(fwidth(w))*0.7, 0.03);
  float sd = w.x - shoreX(w.y);
  vec3 lawn = mix(vec3(dot(diffuseColor.rgb,vec3(0.3,0.6,0.1)))*vec3(1.08,1.0,0.72), diffuseColor.rgb, 0.62) * (0.7+0.42*vnoise(w*0.05)+0.2*vnoise(w*0.6));
  // Town: blocks between streets, with parks
  vec2 cell = abs(fract(w/62.0+0.5)-0.5)*62.0; float street = max(band(cell.x,4.2,px), band(cell.y,4.2,px));
  float park = smoothstep(0.52,0.62,vnoise(floor(w/62.0+0.5)*0.73+3.0));
  vec3 plot = mix(vec3(0.33,0.31,0.28)*(0.75+0.5*vnoise(w*0.11)), lawn*0.9, park);
  float cd = distance(w, cameraPosition.xz);
  float far = smoothstep(420.0,1500.0,cd);
  vec3 town = mix(plot, vec3(0.105,0.11,0.12), street*(1.0-far*0.8));
  float lane = max(band(cell.x,0.07,px)*step(0.5,fract(w.y/6.2))*step(9.0,cell.y), band(cell.y,0.07,px)*step(0.5,fract(w.x/6.2))*step(9.0,cell.x));
  town = mix(town, vec3(0.6,0.6,0.58), lane*(1.0-smoothstep(50.0,170.0,cd)));
  town = mix(town, vec3(0.17,0.21,0.15)*(0.8+0.5*vnoise(w*0.004)), far*0.75);
  vec3 g = mix(lawn, town, smoothstep(0.0,14.0,max(abs(w.x)-86.0, abs(w.y-2.0)-82.0)));
  // The two avenues run on to the horizon
  float ex = step(63.9,abs(w.x));
  float roadS = w.y-33.0, roadN = w.y+30.0;
  float land = step(40.0,sd);
  vec3 tar = vec3(0.118,0.12,0.13)*(0.9+0.2*vnoise(w*1.7));
  vec3 pave = vec3(0.47,0.46,0.44);
  float eastOnly = step(0.0,w.x);
  g = mix(g, pave, ex*max(band(roadS,11.0,px), band(roadN,10.0,px)*eastOnly)*max(eastOnly,land));
  g = mix(g, tar, ex*max(band(roadS,7.0,px), band(roadN,6.0,px)*eastOnly)*max(eastOnly,land));
  float dash = mix(step(0.53,fract(w.x/6.0+0.267)), 0.4, smoothstep(70.0,150.0,cd))*ex*eastOnly*(1.0-smoothstep(120.0,420.0,cd));
  g = mix(g, vec3(0.78,0.6,0.13), band(roadS,0.09,px)*dash);
  // Promenade, then sand down to the water
  g = mix(g, vec3(0.55,0.51,0.45)*(0.92+0.12*step(0.5,fract(w.y/1.6)))*(0.94+0.1*step(0.5,fract(sd/1.6))), band(sd-17.0,5.0,px));
  vec3 sand = vec3(0.62,0.5,0.34)*(0.9+0.2*vnoise(w*0.9));
  sand = mix(sand, sand*0.55, smoothstep(4.0,-3.0,sd));
  g = mix(sand, g, smoothstep(11.6-px,11.6+px,sd));
  diffuseColor.rgb = g*(1.0-0.35*uWet);`
        )
        .replace(
          "#include <opaque_fragment>",
          `// Street lamps and traffic of the town below, from above at night
  { vec2 l = abs(fract(vW.xz/31.0)-0.5)*31.0; float lamp = (1.0-smoothstep(0.0,7.0,length(l)))*smoothstep(90.0,170.0,length(vW.xz))*step(0.9,uNight);
    outgoingLight += vec3(1.0,0.62,0.27)*lamp*0.16;
    float pr = vW.x-shoreX(vW.z)-15.0; float pz = (fract(vW.z/26.0)-0.5)*26.0;
    outgoingLight += diffuseColor.rgb*vec3(1.0,0.72,0.4)*exp(-(pr*pr+pz*pz)*0.022)*1.5*smoothstep(0.3,1.0,uNight)*step(length(vW.xz),700.0); }
  #include <opaque_fragment>`
        );
    };
    const land = this.add(geo, mat, "land");
    land.receiveShadow = true;
  }

  // ---------------- Sea ----------------
  private addSea(): void {
    const rings: number[] = [];
    for (let r = 70; r < REACH * 1.05; r *= 1.07) rings.push(r);
    const seg = 128;
    const pos: number[] = [];
    const idx: number[] = [];
    rings.forEach((r, i) => {
      for (let s = 0; s <= seg; s++) {
        const a = Math.PI * 0.5 + (s / seg) * Math.PI; // the western half
        const x = Math.cos(a) * r;
        const z = Math.sin(a) * r;
        pos.push(x, this.groundY - SEA_DROP - drop(x, z), z);
        if (i > 0 && s < seg) {
          const a0 = (i - 1) * (seg + 1) + s;
          const b0 = i * (seg + 1) + s;
          idx.push(a0, a0 + 1, b0, b0, a0 + 1, b0 + 1);
        }
      }
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    const mat = new THREE.ShaderMaterial({
      fog: false,
      toneMapped: false,
      uniforms: this.u,
      vertexShader: "varying vec3 vW; void main(){ vW = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }",
      fragmentShader: `varying vec3 vW;
uniform vec3 uSun,uZen,uMid,uHaze,uGlow,uDisc,uSea; uniform float uTime,uNight,uWet,uFog;
${NOISE_GLSL}
${SHORE_GLSL}
void main(){
  vec3 toEye = cameraPosition - vW; float dist = length(toEye); vec3 V = toEye/dist;
  vec2 p = vW.xz; float t = uTime;
  float calm = 1.0/(1.0+dist*0.006);
  // Swell and ripples as a slope field
  vec2 e = vec2(0.35,0.0);
  #define H(q) (vnoise((q)*0.16+vec2(t*0.35,t*0.12))*0.9+vnoise((q)*0.55-vec2(t*0.5,t*0.3))*0.35+vnoise((q)*1.7+vec2(t*0.9))*0.12)
  float h = H(p); vec2 sl = vec2(H(p+e.xy)-h, H(p+e.yx)-h)/e.x;
  vec3 N = normalize(vec3(-sl.x*(0.10+0.55*calm), 1.0, -sl.y*(0.10+0.55*calm)));
  float f = 0.02+0.98*pow(1.0-max(dot(N,V),0.0),5.0);
  vec3 R = reflect(-V,N); R.y = abs(R.y);
  vec3 sky = mix(mix(uHaze,uMid,1.0-exp(-R.y*7.0)), uZen, 1.0-exp(-max(R.y-0.04,0.0)*2.3));
  float sd = p.x - shoreX(p.y);
  vec3 deep = mix(uSea*0.62, uSea*1.25+vec3(0.02,0.06,0.05)*(1.0-uNight), smoothstep(-90.0,-4.0,sd));
  vec3 c = mix(deep, sky, clamp(f*0.86,0.0,1.0));
  // Sun or moon path
  float g = pow(max(dot(normalize(R),uSun),0.0), 90.0) + 0.35*pow(max(dot(normalize(vec3(R.x,R.y*0.35,R.z)),normalize(vec3(uSun.x,uSun.y*0.35,uSun.z))),0.0),60.0);
  float sp = smoothstep(0.55,0.95,vnoise(p*vec2(0.9,2.2)/(1.0+dist*0.01)+t*1.3));
  c += mix(uGlow,uDisc,0.4)*g*(0.35+0.9*sp)*(1.0-uWet);
  // Breakers rolling in
  float lap = sd + vnoise(p*0.09+t*0.12)*7.0;
  float wave = smoothstep(0.80,1.0,sin(lap*0.42+t*0.85))*smoothstep(-34.0,-6.0,sd);
  float wash = smoothstep(-5.0,-0.5,sd+sin(t*0.6+p.y*0.05)*1.6);
  float foam = clamp(wave*0.75+wash,0.0,1.0)*(0.55+0.45*vnoise(p*2.3+t*0.4));
  c = mix(c, mix(vec3(0.95),uHaze*1.1,0.25)*(1.0-0.72*step(0.9,uNight)), foam*0.85);
  float fogK = 1.0-exp(-pow(dist*uFog*0.8,2.0));
  c = mix(c, uHaze, fogK);
  gl_FragColor = vec4(c,1.0);
}`,
    });
    this.add(geo, mat, "sea");
  }

  // ---------------- Hills ----------------
  private addHills(): void {
    const make = (r: number, height: number, seed: number) => {
      const seg = 260;
      const pos: number[] = [];
      const idx: number[] = [];
      for (let s = 0; s <= seg; s++) {
        // From north through east to south; the west is open sea.
        const a = -Math.PI * 0.72 + (s / seg) * Math.PI * 1.44;
        const edge = Math.min(1, Math.sin((s / seg) * Math.PI) * 3.2);
        const n = (k: number, p: number) => Math.abs(Math.sin(a * k + seed + p));
        const h = height * edge * (0.3 + 0.34 * (1 - n(5.3, 0)) + 0.24 * (1 - n(11.7, 1.3)) + 0.1 * (1 - n(29, 2.1)) + 0.04 * n(71, 0.4));
        const x = Math.cos(a) * r;
        const z = Math.sin(a) * r;
        const y = this.groundY - drop(x, z);
        pos.push(x, y - 60, z, x, y + h, z);
        if (s < seg) {
          const i = s * 2;
          idx.push(i, i + 1, i + 2, i + 2, i + 1, i + 3);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      geo.setIndex(idx);
      const mat = new THREE.MeshBasicMaterial({ fog: false, toneMapped: false, side: THREE.DoubleSide });
      this.hillMats.push(mat);
      this.add(geo, mat, "hills").renderOrder = 40;
    };
    make(6200, 560, 1.7);
    make(8200, 1050, 4.4);
  }

  // ---------------- Skyline ----------------
  private addSkyline(): void {
    const r = rng(20417);
    const spots: { x: number; z: number; w: number; d: number; h: number; c: number }[] = [];
    const cores = [
      [430, -520, 230], [760, 420, 280], [-120, 900, 260], [-260, -960, 300], [1500, -200, 420], [-900, 1500, 420], [-1050, -1650, 460],
    ];
    const step = 62;
    for (let gx = -52; gx <= 52; gx++) {
      for (let gz = -52; gz <= 52; gz++) {
        const cx = (gx + 0.5) * step;
        const cz = (gz + 0.5) * step;
        const far = Math.hypot(cx, cz);
        const near = Math.max(Math.abs(cx) - 84, Math.abs(cz - 2) - 80);
        const roll = r();
        if (far > 3200 || near < 24 || cx < shoreX(cz) + 58) continue;
        if (cx > 0 && (Math.abs(cz - 33) < 30 || Math.abs(cz + 30) < 28)) {
          // Buildings line the two avenues instead of standing on them.
          if (Math.abs(cz) > 60 || roll < 0.2) continue;
        }
        const core = Math.max(0, ...cores.map(([x, z, s]) => 1 - Math.hypot(cx - x, cz - z) / s));
        const waterfront = cx < shoreX(cz) + 58 + step * 2;
        const keep = far < 520 ? 0.86 : far < 1200 ? 0.4 : 0.13;
        if (roll > keep + core * 0.8 + (waterfront ? 0.5 : 0)) continue;
        const big = far > 1200 ? 1.55 : 1;
        const w = (16 + r() * 16) * big;
        const d = (16 + r() * 16) * big;
        const h = 11 + r() * r() * 52 + core * core * (60 + r() * 150) + (waterfront ? r() * 26 : 0) + (far > 1200 ? 18 : 0);
        let z = cz + (r() - 0.5) * (step - d - 12) * 0.8;
        if (cx > 0 && Math.abs(z) < 62) {
          // Keep both avenues clear all the way to the vanishing point.
          if (z > 0) z = z > 33 ? Math.max(z, 46 + d / 2) : Math.min(z, 21 - d / 2);
          else z = z < -30 ? Math.min(z, -42 - d / 2) : Math.max(z, -18 + d / 2);
        }
        spots.push({ x: cx + (r() - 0.5) * (step - w - 12) * 0.8, z, w, d, h, c: r() });
      }
    }
    const geo = this.keep(new THREE.BoxGeometry(1, 1, 1));
    geo.translate(0, 0.5, 0);
    const mat = this.keep(new THREE.MeshLambertMaterial());
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, { uNight: this.u.uNight, uHaze: this.u.uHaze });
      sh.vertexShader = sh.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vL; varying vec3 vNl; varying float vId;")
        .replace(
          "#include <begin_vertex>",
          `#include <begin_vertex>
  vL = position*vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz)); vNl = normal; vId = instanceMatrix[3].x*0.37+instanceMatrix[3].z*0.11;`
        );
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", `#include <common>\nvarying vec3 vL; varying vec3 vNl; varying float vId; uniform float uNight;\n${NOISE_GLSL}\nfloat lit;`)
        .replace(
          "#include <color_fragment>",
          `#include <color_fragment>
  lit = 0.0;
  if (abs(vNl.y) < 0.5) {
    vec2 q = vec2(abs(vNl.x)>0.5 ? vL.z : vL.x, vL.y)/vec2(3.3,3.5);
    vec2 id = floor(q), f = fract(q); float px = clamp(max(fwidth(q.x),fwidth(q.y))*1.2,0.0,1.0);
    float win = smoothstep(0.16,0.2,f.x)*smoothstep(0.86,0.82,f.x)*smoothstep(0.3,0.34,f.y)*smoothstep(0.86,0.82,f.y);
    float seed = h21(id+floor(vId)*1.7);
    float pane = mix(win, 0.36, smoothstep(0.35,0.9,px));
    diffuseColor.rgb = mix(diffuseColor.rgb*(0.93+0.07*step(0.12,f.y)), vec3(0.09,0.13,0.18)*(0.8+0.7*seed), pane*0.85);
    float block = h21(floor(q/vec2(3.0,2.0))+floor(vId));
    lit = pane*mix(step(0.55,seed), 1.5*step(0.62,block), smoothstep(0.35,0.9,px));
  } else diffuseColor.rgb *= 0.62;`
        )
        .replace("#include <opaque_fragment>", "outgoingLight += vec3(1.0,0.74,0.42)*lit*uNight*uNight*1.05;\n#include <opaque_fragment>");
    };
    const mesh = new THREE.InstancedMesh(geo, mat, spots.length);
    mesh.name = "skyline";
    const paint = [0xd6cfc2, 0xb9b4aa, 0xc7bba6, 0xa8adb3, 0xdcd8d0, 0xb59c86, 0xc9d0d4, 0x9aa7b2].map((h) => new THREE.Color(h));
    const m = new THREE.Matrix4();
    spots.forEach((s, i) => {
      this.block(s.x - s.w / 2, s.x + s.w / 2, s.z - s.d / 2, s.z + s.d / 2, s.h, "building");
      this.buildings.push([s.x, s.z, s.w, s.d]);
      m.makeScale(s.w, s.h, s.d).setPosition(s.x, this.groundY - drop(s.x, s.z) - 0.4, s.z);
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, paint[Math.floor(s.c * paint.length)]);
    });
    mesh.frustumCulled = false;
    this.group.add(mesh);
    this.own.push(mesh);
  }

  /** Makes something solid, when it stands where a visitor can walk. */
  private block(x0: number, x1: number, z0: number, z1: number, h: number, label: string): void {
    if (Math.min(Math.abs(x0), Math.abs(x1)) > LIMIT + 20 || Math.min(Math.abs(z0), Math.abs(z1)) > LIMIT + 20) return;
    const y = this.groundY - drop((x0 + x1) / 2, (z0 + z1) / 2);
    this.colliders.push({ min: new THREE.Vector3(x0, y - 0.3, z0), max: new THREE.Vector3(x1, y + h, z1), enabled: true, label });
  }

  // ---------------- Sea bridge ----------------
  private addBridge(): void {
    const deck: THREE.Matrix4[] = [];
    const tar: THREE.Matrix4[] = [];
    const line: THREE.Matrix4[] = [];
    const put = (list: THREE.Matrix4[], x: number, y: number, z: number, sx: number, sy: number, sz: number, rz = 0, rx = 0) =>
      list.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, 0, rz)), new THREE.Vector3(sx, sy, sz)));
    const gy = this.groundY;
    const Z = 33;
    const start = -80;
    const end = -4200;
    // Shorter spans near the shore, longer ones where nobody can tell.
    for (let x = start; x > end; ) {
      const len = x > -700 ? 30 : 120;
      const mid = x - len / 2;
      const y = gy - drop(mid, Z);
      const tilt = -Math.atan2(drop(x - len, Z) - drop(x, Z), len);
      put(deck, mid, y - 0.65, Z, len + 0.2, 1.2, 15.6, -tilt);
      put(tar, mid, y - 0.035, Z, len + 0.2, 0.05, 14, -tilt);
      for (const s of [-1, 1]) {
        put(deck, mid, y + 0.42, Z + s * 7.5, len + 0.2, 0.9, 0.3, -tilt);
        this.block(mid - len / 2, mid + len / 2, Z + s * 7.5 - 0.16, Z + s * 7.5 + 0.16, 1.1, "bridge parapet");
        if (x > -700) for (let k = 0; k < len; k += 6) put(line, x - k - 1.5, y + 0.02, Z + s * 0.0, 2.8, 0.02, s > 0 ? 0.16 : 0.001);
      }
      if (x < -112) for (const s of [-1, 1]) put(deck, mid, y - 14, Z + s * 4.4, 2.2, 26, 2.2);
      x -= len;
    }
    // Two cable-stayed towers
    for (const tx of [-460, -760]) {
      const y = gy - drop(tx, Z);
      for (const s of [-1, 1]) {
        put(deck, tx, y + 26, Z + s * 6.2, 3.2, 76, 2.4, 0, -s * 0.155);
        for (let k = 1; k <= 9; k++) {
          const reach = k * 14;
          const top = y + 28 + k * 3.6;
          for (const dir of [-1, 1]) {
            // Stays fan from the tower leg (z ±6.2) down to the parapet (z ±7.5):
            // anchored at the road's edge, never in the middle of it.
            const len = Math.hypot(reach, top - y);
            put(line, tx + (dir * reach) / 2, (top + y) / 2, Z + s * 6.8, len, 0.22, 0.22, -dir * Math.atan2(top - y, reach), -s * Math.atan2(1.2, top - y));
          }
        }
      }
      put(deck, tx, y - 14, Z, 9, 26, 17);
    }
    const box = this.keep(new THREE.BoxGeometry(1, 1, 1));
    const paint: [THREE.Matrix4[], number][] = [[deck, 0xc9c8c2], [tar, 0x62656c], [line, 0xe9e6da]];
    for (const [list, hex] of paint) {
      const inst = new THREE.InstancedMesh(box, this.keep(list === line ? this.bridgeLights : new THREE.MeshLambertMaterial({ color: hex })), list.length);
      list.forEach((m, i) => inst.setMatrixAt(i, m));
      inst.frustumCulled = false;
      inst.name = "bridge";
      this.group.add(inst);
      this.own.push(inst);
    }
  }

  // ---------------- Palms, street trees and the promenade railing ----------------
  private addPlanting(): void {
    const r = rng(733);
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);

    const palms: [number, number, number][] = [];
    for (let z = -620; z <= 620; z += 13) {
      if (Math.abs(z - 33) < 12) continue;
      palms.push([shoreX(z) + 25 + r() * 2, z + r() * 4, 0.85 + r() * 0.4]);
    }
    // Palms along the walk are full models. Those further round the bay are pictures of them.
    const far: FarTree[] = [];
    const close: [number, number, number][] = [];
    for (const [x, z, s] of palms) {
      if (z > -95 && z < 125) close.push([x, z, s]);
      else far.push({ x, y: this.groundY - 0.05 - drop(x, z), z, s, kind: PALM });
      this.block(x - 0.2, x + 0.2, z - 0.2, z + 0.2, 3, "palm");
    }
    this.addPalms(close, r);

    const trees: [number, number, number][] = [];
    for (let x = 72; x < 900; x += 11 + x * 0.012) for (const z of [20, 46, -18, -42]) if (r() > 0.2) trees.push([x + r() * 3, z, 1.9 + r() * 1.1]);
    for (let i = 0; i < 900 && trees.length < 420; i++) {
      const a = r() * Math.PI * 2;
      const d = 110 + r() * r() * 900;
      const x = Math.cos(a) * d;
      const z = Math.sin(a) * d;
      if (x < shoreX(z) + 34 || (Math.abs(z - 33) < 14 && x > 0) || (Math.abs(z + 30) < 13 && x > 0)) continue;
      const near = Math.max(Math.abs(x) - 82, Math.abs(z - 2) - 78);
      const size = 1.8 + r() * 1.8;
      if (near > 6 && ![[0, 0], [2, 2], [-2, -2], [2, -2], [-2, 2]].some(([a, b]) => onRoad(x + a, z + b))) trees.push([x, z, size]);
    }
    // The nearest ones are the same 3D trees as in the grounds, and the rest are pictures of those.
    for (const [x, z, size] of trees) {
      const near = Math.hypot(Math.max(0, x - 58, -86 - x), Math.max(0, z - 78, -42 - z));
      const y = this.groundY - drop(x, z);
      const s = size * 0.5;
      this.block(x - 0.22, x + 0.22, z - 0.22, z + 0.22, 3, "tree");
      if (near < (LEAN ? 30 : 46)) this.nearTrees.push({ x, y, z, s });
      else far.push({ x, y, z, s, kind: Math.floor(r() * PALM) });
    }
    this.farTrees = new FarTrees(far, r);
    this.group.add(this.farTrees.group);
    this.own.push(this.farTrees);

    // Railing along the promenade
    const rail: THREE.Matrix4[] = [];
    for (let z = -130; z < 130; z += 2) {
      const x0 = shoreX(z) + 12.6;
      const x1 = shoreX(z + 2) + 12.6;
      if (Math.abs(z + 1 - 33) < 9) continue;
      // A gate where the jetty meets the promenade: the railing used to run
      // straight across the pier head, and the only way through was a jump.
      if (Math.abs(z + 1 - JETTY_Z) < 2.6) continue;
      const y = this.groundY - drop(x0, z);
      rail.push(new THREE.Matrix4().makeScale(0.09, 1.05, 0.09).setPosition(x0, y + 0.5, z));
      const yaw = Math.atan2(x1 - x0, 2);
      this.block(Math.min(x0, x1) - 0.05, Math.max(x0, x1) + 0.05, z, z + 2, 1.15, "railing");
      for (const h of [0.55, 1.0])
        rail.push(new THREE.Matrix4().compose(new THREE.Vector3((x0 + x1) / 2, y + h, z + 1), q.setFromAxisAngle(up, yaw).clone(), new THREE.Vector3(0.06, 0.06, 2.05)));
    }
    const railMesh = new THREE.InstancedMesh(this.keep(new THREE.BoxGeometry(1, 1, 1)), this.keep(new THREE.MeshLambertMaterial({ color: 0xdfe5ea })), rail.length);
    rail.forEach((k, i) => railMesh.setMatrixAt(i, k));

    railMesh.name = "railing";
    railMesh.frustumCulled = false;
    this.group.add(railMesh);
    this.own.push(railMesh);
  }

  private addPalms(list: [number, number, number][], r: () => number): void {
    const shape = palmGeometry();
    const leaf = this.keep(new THREE.TextureLoader().load(new URL("./models/street/palm-leaf.webp", document.baseURI).href));
    leaf.colorSpace = THREE.SRGBColorSpace;
    leaf.anisotropy = 8;
    const wood = this.keep(new THREE.MeshLambertMaterial({ map: this.keep(palmBark()), vertexColors: true }));
    const crown = this.keep(new THREE.MeshLambertMaterial({ map: leaf, vertexColors: true, side: THREE.DoubleSide, alphaTest: 0.35, alphaToCoverage: true, color: new THREE.Color(1.22, 1.22, 1.22) }));
    for (const mat of [wood, crown])
      mat.onBeforeCompile = (sh) => {
        sh.uniforms.uTime = this.u.uTime;
        // The crown has soft light of its own, which must not flip on the back of a leaf.
        sh.fragmentShader = sh.fragmentShader.replace("#include <normal_fragment_begin>", THREE.ShaderChunk.normal_fragment_begin.replace(/normal \*= faceDirection;/g, ""));
        sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nuniform float uTime;").replace(
          "#include <begin_vertex>",
          `#include <begin_vertex>
  { float g = instanceMatrix[3].z*0.7; float h = position.y*position.y*0.0016;
    transformed.x += h*sin(uTime*0.9+g); transformed.z += h*0.7*cos(uTime*0.7+g);
    float tip = max(0.0, length(position.xz-vec2(1.05,0.0))-0.6)*step(6.0,position.y); transformed.y += tip*0.05*sin(uTime*2.3+g+position.x*2.0+position.z); }`
        );
      };
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    // Half of them to each side, so that a view up the coast does not draw those behind.
    for (const south of [false, true]) {
      const some = list.filter(([, z]) => z > 15 === south);
      const places = some.map(([x, z, s]) => {
        // Palms by the sea lean towards it, more or less.
        const turn = Math.PI + (r() - 0.5) * 2.6;
        return m.clone().compose(new THREE.Vector3(x, this.groundY - drop(x, z), z), q.setFromAxisAngle(up, turn), new THREE.Vector3(s, s, s));
      });
      for (const [geo, mat] of [[shape.wood, wood], [shape.crown, crown]] as const) {
        const mesh = new THREE.InstancedMesh(geo, mat, some.length);
        places.forEach((p, i) => mesh.setMatrixAt(i, p));
        mesh.computeBoundingSphere();
        mesh.name = "palms";
        this.group.add(mesh);
        this.own.push(mesh);
      }
    }
    this.own.push(shape.wood, shape.crown);
  }

  // ---------------- Rain ----------------
  private addRain(): THREE.LineSegments {
    const n = 1500;
    const r = rng(99);
    const pos = new Float32Array(n * 6);
    for (let i = 0; i < n; i++) {
      const p = [r(), r(), r()];
      for (let k = 0; k < 2; k++) pos.set([p[0], p[1] + k * 10, p[2]], i * 6 + k * 3); // +10 marks the tail
    }
    const geo = this.keep(new THREE.BufferGeometry());
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const mat = this.keep(
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        fog: false,
        toneMapped: false,
        uniforms: this.rainU,
        vertexShader: `uniform float uTime; uniform vec3 uEye; varying float vA;
void main(){
  float tail = step(5.0, position.y); vec3 s = vec3(position.x, position.y-tail*10.0, position.z);
  vec3 box = vec3(34.0,18.0,34.0);
  vec3 p = s*box; p.y -= uTime*(15.0+s.x*5.0); p.x += uTime*1.2;
  p = mod(p-uEye+box*0.5, box)-box*0.5+uEye;
  // Nothing falls through the roof or the porch.
  bool dry = p.x>-20.3 && p.x<20.3 && p.z>-14.3 && p.z<12.3;
  dry = dry || (abs(p.x)<8.0 && p.z<17.6 && p.z>12.0 && p.y<5.4);
  p.y += tail*0.62; p.x -= tail*0.05;
  vA = dry ? 0.0 : 0.34*(1.0-smoothstep(8.0,17.0,distance(p.xz,uEye.xz)));
  gl_Position = dry ? vec4(2.0,2.0,2.0,1.0) : projectionMatrix*modelViewMatrix*vec4(p,1.0);
}`,
        fragmentShader: "varying float vA; void main(){ gl_FragColor = vec4(0.82,0.87,0.92,vA); }",
      })
    );
    const rain = new THREE.LineSegments(geo, mat);
    rain.name = "rain";
    rain.frustumCulled = false;
    rain.visible = false;
    this.group.add(rain);
    return rain;
  }
}
