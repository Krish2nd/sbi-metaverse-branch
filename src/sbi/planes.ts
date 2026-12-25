import * as THREE from "three";
import type { SkyTime } from "./horizon";

/** One airliner, 38 m long, nose towards +z: tapered fuselage with an upswept tail cone,
 * swept tapered wings with winglets, under-wing engines, a blue tail fin and a window band. */
function airliner(): THREE.BufferGeometry {
  const parts: [THREE.BufferGeometry, number][] = [];
  const white = 0xf4f6f8, grey = 0xb6bec7, blue = 0x1d4f9c, dark = 0x22344a, engine = 0xe8ecf0;
  parts.push([new THREE.CylinderGeometry(1.95, 1.95, 25, 14).rotateX(Math.PI / 2), white]);
  parts.push([new THREE.SphereGeometry(1.95, 14, 10).scale(1, 1, 2.1).translate(0, 0, 12.4), white]);
  // Tail cone upswept, so the underside line rises towards the back like a real jet.
  parts.push([new THREE.ConeGeometry(1.95, 9.5, 14).rotateX(-Math.PI / 2 + 0.16).translate(0, 0.75, -16.6), white]);
  // Wing-root fairing along the belly.
  parts.push([new THREE.BoxGeometry(2.3, 0.75, 11).translate(0, -1.7, 0.5), grey]);
  /** A flat wing with four corners, a little thick. */
  const wing = (pts: [number, number, number][], thick: number, hex: number): void => {
    const g = new THREE.BufferGeometry();
    const v: number[] = [];
    const up = pts.map(([x, y, z]) => [x, y + thick / 2, z]), low = pts.map(([x, y, z]) => [x, y - thick / 2, z]);
    const tri = (a: number[], b: number[], c: number[]) => v.push(...a, ...b, ...c, ...a, ...c, ...b);
    tri(up[0], up[1], up[2]); tri(up[0], up[2], up[3]);
    tri(low[0], low[2], low[1]); tri(low[0], low[3], low[2]);
    g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
    g.computeVertexNormals();
    parts.push([g, hex]);
  };
  for (const s of [-1, 1]) {
    // Main wing: long chord at the root tapering to the tip, leading edge swept back, tip raised.
    wing([[s * 1.8, -0.7, 6.5], [s * 17.5, 0.9, -4.0], [s * 17.5, 0.9, -6.2], [s * 1.8, -0.7, -3.2]], 0.5, grey);
    // Winglet standing up at the tip.
    parts.push([new THREE.BoxGeometry(0.18, 2.4, 1.7).rotateZ(s * -0.18).translate(s * 17.4, 1.9, -5.2), blue]);
    // Engine nacelle under the inner wing, dark intake at the front.
    parts.push([new THREE.CylinderGeometry(1.18, 1.02, 4.8, 12).rotateX(Math.PI / 2).translate(s * 6.1, -1.9, 3.9), engine]);
    parts.push([new THREE.CylinderGeometry(1.0, 1.0, 0.16, 12).rotateX(Math.PI / 2).translate(s * 6.1, -1.9, 6.3), dark]);
    // Horizontal stabiliser at the tail.
    wing([[s * 0.7, 1.1, -17.5], [s * 6.2, 1.5, -20.3], [s * 6.2, 1.5, -21.6], [s * 0.7, 1.1, -20.5]], 0.3, grey);
    // Window band along the cabin.
    parts.push([new THREE.BoxGeometry(0.1, 0.52, 17).translate(s * 1.9, 0.5, 1.2), dark]);
  }
  // Vertical fin in airline blue.
  const fin = new THREE.BufferGeometry();
  const f = [[0, 1.2, -13.5], [0, 7.6, -18.9], [0, 7.6, -20.7], [0, 1.2, -19.9]];
  fin.setAttribute("position", new THREE.Float32BufferAttribute([...f[0], ...f[1], ...f[2], ...f[0], ...f[2], ...f[3], ...f[0], ...f[2], ...f[3]], 3));
  fin.computeVertexNormals();
  parts.push([fin, blue]);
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

const SPEED = 105;
/** Half of the way across the visible sky. Was 3600: planes spent most of a pass too far away to see. */
const REACH = 1500;

interface Flight {
  group: THREE.Group;
  trail: THREE.Mesh;
  lamps: THREE.Points;
  /** Seconds until it appears, or since it did. */
  wait: number;
  at: number;
  dir: THREE.Vector3;
  mid: THREE.Vector3;
}

/** Airliners crossing the sky on different routes, each with its white trail —
 * plus one big jet that passes low and close, for the cinematic moment. */
export class Planes {
  readonly group = new THREE.Group();
  private readonly flights: Flight[] = [];
  private readonly body = new THREE.MeshLambertMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide });
  private readonly shape = airliner();
  private readonly smoke: THREE.ShaderMaterial;
  private readonly bulbs = new THREE.PointsMaterial({ size: 3, sizeAttenuation: false, vertexColors: true, transparent: true, fog: false, toneMapped: false });
  private time: SkyTime = "day";
  /** Passes the big jet has made, to vary its route without touching Math.random. */
  private bigPasses = 0;

  constructor() {
    this.group.name = "planes";
    this.smoke = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false,
      uniforms: { uOn: { value: 0.5 }, uTint: { value: new THREE.Color(0xffffff) } },
      vertexShader: "varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }",
      fragmentShader: "varying vec2 vU; uniform float uOn; uniform vec3 uTint; void main(){ float across = 1.0-abs(vU.x*2.0-1.0); float a = smoothstep(0.0,0.7,across)*pow(vU.y,1.4)*smoothstep(1.0,0.985,vU.y); gl_FragColor = vec4(uTint, a*uOn); }",
    });
    for (let i = 0; i < 5; i++) {
      const g = new THREE.Group();
      // The fifth is the big one: twice the size, crossing low and close for
      // the cinematic pass over the branch (see update()).
      g.scale.setScalar(i === 4 ? 2.1 : 1.3);
      g.visible = false;
      g.add(new THREE.Mesh(this.shape, this.body));
      // Two strips at right angles, so the trail shows from every side.
      const strip = new THREE.PlaneGeometry(20, 760, 1, 1).rotateX(Math.PI / 2).translate(0, 0, -400);
      const trail = new THREE.Mesh(strip, this.smoke);
      const uv = strip.getAttribute("uv") as THREE.BufferAttribute, p = strip.getAttribute("position") as THREE.BufferAttribute;
      for (let k = 0; k < 4; k++) uv.setY(k, p.getZ(k) > -200 ? 1 : 0);
      g.add(trail);
      const lamp = new THREE.BufferGeometry();
      lamp.setAttribute("position", new THREE.Float32BufferAttribute([17.5, 0.5, -6, -17.5, 0.5, -6, 0, -2.2, 0], 3));
      lamp.setAttribute("color", new THREE.Float32BufferAttribute([1, 0.15, 0.1, 0.1, 1, 0.3, 1, 1, 1], 3));
      const lamps = new THREE.Points(lamp, this.bulbs);
      g.add(lamps);
      this.group.add(g);
      this.flights.push({ group: g, trail, lamps, wait: [8, 35, 75, 130, 24][i], at: 0, dir: new THREE.Vector3(), mid: new THREE.Vector3() });
    }
  }

  setTime(time: SkyTime, rain: boolean): void {
    this.time = time;
    this.group.visible = !rain;
    this.smoke.uniforms.uOn.value = time === "night" ? 0.05 : 0.85;
    (this.smoke.uniforms.uTint.value as THREE.Color).setHex(time === "sunset" ? 0xffd9b8 : 0xffffff);
    this.body.emissive.setHex(time === "night" ? 0x05070a : time === "sunset" ? 0x3a2a24 : 0x59626c);
    this.bulbs.opacity = time === "day" ? 0 : 1;
  }

  /** Sends the next one off at once. Used by tests. */
  now(i = 0): void {
    this.flights[i].wait = 0;
  }

  update(dt: number, t: number, eye: THREE.Vector3): void {
    this.flights.forEach((f, i) => {
      if (!f.group.visible) {
        if ((f.wait -= dt) > 0) return;
        // It passes high up, to one side of the visitor, on its own route:
        // each airliner keeps to its part of the sky, with a little variation each time.
        const big = i === 4;
        const bases = [0.4, 1.9, 3.1, 4.6];
        // The big jet keeps a fixed rotation of routes: a scheduled cinematic,
        // and no Math.random spent on it (other systems share that stream).
        const a = big ? 0.9 + ((this.bigPasses++ * 0.37) % 1.4) : bases[i % bases.length] + (Math.random() - 0.5) * 0.9;
        f.dir.set(Math.sin(a), 0, Math.cos(a));
        const off = big ? 50 + ((this.bigPasses * 53) % 65) : 150 + Math.random() * 280;
        f.mid.set(eye.x + f.dir.z * off, big ? eye.y + 118 + ((this.bigPasses * 29) % 42) : 380 + i * 70 + Math.random() * 130, eye.z - f.dir.x * off);
        f.at = -REACH;
        f.group.visible = true;
        f.group.rotation.y = a;
        f.trail.visible = i % 2 === 0 || Math.random() < 0.4;
      }
      f.at += SPEED * dt;
      f.group.position.copy(f.mid).addScaledVector(f.dir, f.at);
      const blink = (t * 0.9 + i * 0.4) % 1;
      f.lamps.visible = this.time !== "day" && blink < 0.75;
      if (f.at > REACH) {
        f.group.visible = false;
        f.wait = i === 4 ? 55 : 18 + Math.random() * 35;
      }
    });
  }

  /** How loud the nearest airliner feels from `eye`, 0 (nothing) to 1 (passing close overhead). */
  soundLevel(eye: THREE.Vector3): number {
    if (!this.group.visible) return 0;
    let level = 0;
    for (const f of this.flights) {
      if (!f.group.visible) continue;
      const d = f.group.position.distanceTo(eye);
      level = Math.max(level, Math.max(0, Math.min(1, 1.15 - d / 1900)));
    }
    return level;
  }

  dispose(): void {
    this.shape.dispose();
    this.body.dispose();
    this.smoke.dispose();
    this.bulbs.dispose();
    for (const f of this.flights) {
      f.trail.geometry.dispose();
      f.lamps.geometry.dispose();
    }
  }
}
