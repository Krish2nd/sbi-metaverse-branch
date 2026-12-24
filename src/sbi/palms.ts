import * as THREE from "three";

/**
 * Coconut palms: a curved, ringed trunk under a crown of fronds. Each frond is a bent strip
 * that carries a picture of a real leaf, so single leaflets show against the sky.
 * The same shape is photographed by `tools/bake-trees.cjs` for the palms further away.
 */

const TRUNK = 7.6;
const lean = (y: number): number => 1.05 * (y / TRUNK) ** 1.8;

const rng = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
};

class Shape {
  readonly p: number[] = [];
  readonly n: number[] = [];
  readonly uv: number[] = [];
  readonly c: number[] = [];
  readonly i: number[] = [];
  get count(): number {
    return this.p.length / 3;
  }
  add(p: THREE.Vector3, n: THREE.Vector3, u: number, v: number, c: readonly number[]): void {
    this.p.push(p.x, p.y, p.z);
    this.n.push(n.x, n.y, n.z);
    this.uv.push(u, v);
    this.c.push(c[0], c[1], c[2]);
  }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.c, 3));
    g.setIndex(this.i);
    return g;
  }
}

export function palmGeometry(seed = 4): { wood: THREE.BufferGeometry; crown: THREE.BufferGeometry } {
  const r = rng(seed);
  const wood = new Shape();
  const at = new THREE.Vector3();
  const n = new THREE.Vector3();

  const RINGS = 26;
  const SIDES = 9;
  for (let i = 0; i <= RINGS; i++) {
    const k = i / RINGS;
    const y = k * TRUNK;
    // Swollen at the root, then slim, with the scar of an old leaf at every second ring
    const rad = 0.145 + 0.17 * Math.exp(-k * 13) + 0.035 * (1 - k) + (i % 2 ? 0.008 : 0) + 0.035 * Math.max(0, k - 0.94) * 16;
    for (let s = 0; s <= SIDES; s++) {
      const a = (s / SIDES) * Math.PI * 2;
      n.set(Math.cos(a), 0.05, Math.sin(a));
      at.set(lean(y) + n.x * rad, y - 0.1, n.z * rad);
      const g = (i % 2 ? 1 : 0.8) * (0.82 + 0.18 * Math.min(1, k * 5)) * (k > 0.93 ? 0.7 : 1);
      wood.add(at, n, (s / SIDES) * 2, y * 0.55, [g, g, g]);
      if (i < RINGS && s < SIDES) {
        const q = i * (SIDES + 1) + s;
        wood.i.push(q, q + SIDES + 1, q + 1, q + 1, q + SIDES + 1, q + SIDES + 2);
      }
    }
  }
  const top = new THREE.Vector3(lean(TRUNK), TRUNK - 0.05, 0);
  // A bunch of coconuts under the leaves
  const nut = new THREE.IcosahedronGeometry(0.125, 1);
  const np = nut.getAttribute("position");
  for (let k = 0; k < 8; k++) {
    const a = k * 2.4;
    const o = new THREE.Vector3(Math.cos(a) * 0.25, -0.18 - (k % 3) * 0.13, Math.sin(a) * 0.25).add(top);
    const base = wood.count;
    for (let i = 0; i < np.count; i++) {
      n.fromBufferAttribute(np, i).normalize();
      at.copy(n).multiply(new THREE.Vector3(0.12, 0.15, 0.12)).add(o);
      wood.add(at, n, n.x * 0.1, n.y * 0.1, k % 3 ? [0.62, 0.78, 0.3] : [0.95, 0.72, 0.36]);
      wood.i.push(base + i);
    }
  }
  nut.dispose();

  const crown = new Shape();
  const COLS = [-1, -0.5, 0, 0.5, 1];
  const ROWS = 8;
  const FRONDS = 27;
  const out = new THREE.Vector3();
  const side = new THREE.Vector3();
  const upward = new THREE.Vector3();
  const mid = new THREE.Vector3();
  for (let f = 0; f < FRONDS; f++) {
    // The youngest leaves stand up in the middle, the oldest hang down against the trunk.
    const age = f / (FRONDS - 1);
    const a = f * 2.399963 + (r() - 0.5) * 0.35;
    let tilt = 1.36 - age * 1.62 + (r() - 0.5) * 0.16;
    const sag = 1.25 + age * 0.35 + r() * 0.35;
    const length = (age < 0.12 ? 2.9 : 3.95) * (0.9 + r() * 0.18);
    const twist = (r() - 0.5) * 0.7;
    const wide = 0.86 * (0.9 + r() * 0.2);
    const dry = age > 0.9 ? 1 : 0;
    const tone = 0.82 + r() * 0.24;
    out.set(Math.cos(a), 0, Math.sin(a));
    mid.copy(top).addScaledVector(out, 0.1);
    const base = crown.count;
    for (let i = 0; i <= ROWS; i++) {
      const u = i / ROWS;
      side.set(-out.z, 0, out.x);
      upward.set(-out.x * Math.sin(tilt), Math.cos(tilt), -out.z * Math.sin(tilt));
      const turn = twist * u;
      const s2 = side.clone().multiplyScalar(Math.cos(turn)).addScaledVector(upward, Math.sin(turn));
      const u2 = upward.clone().multiplyScalar(Math.cos(turn)).addScaledVector(side, -Math.sin(turn));
      for (const e of COLS) {
        const x = Math.abs(e);
        at.copy(mid).addScaledVector(s2, e * wide * (x > 0.6 ? 0.93 : 1)).addScaledVector(u2, x < 0.6 ? x * 0.12 : -0.12);
        at.y -= x * x * 0.3; // leaflets hang from the rib
        // Soft light for the crown as a whole rather than for every strip
        n.copy(at).sub(top).setY(at.y - top.y + 0.9).normalize().multiplyScalar(0.65).addScaledVector(u2, 0.45).normalize();
        const shade = (0.5 + 0.5 * Math.min(1, u * 1.7)) * tone * (1 - age * 0.22);
        crown.add(at, n, (e + 1) / 2, u, dry ? [1.35 * shade, 0.95 * shade, 0.75 * shade] : [(1.04 - age * 0.14) * shade, 1.12 * shade, 0.62 * shade]);
      }
      if (i < ROWS)
        for (let c = 0; c < COLS.length - 1; c++) {
          const q = base + i * COLS.length + c;
          crown.i.push(q, q + 1, q + COLS.length, q + 1, q + COLS.length + 1, q + COLS.length);
        }
      const step = length / ROWS;
      mid.addScaledVector(out, Math.cos(tilt) * step);
      mid.y += Math.sin(tilt) * step;
      tilt = Math.max(-1.45, tilt - (sag / ROWS) * (0.55 + u * 0.95));
    }
  }
  return { wood: wood.build(), crown: crown.build() };
}

/** Grey, fibrous bark with the rings that old leaves leave behind. */
export function palmBark(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 256;
  const x = c.getContext("2d")!;
  const r = rng(71);
  x.fillStyle = "#8d8071";
  x.fillRect(0, 0, 128, 256);
  for (let i = 0; i < 2600; i++) {
    const v = 95 + r() * 85;
    x.fillStyle = `rgba(${v + 8},${v - 4},${v - 20},0.35)`;
    x.fillRect(r() * 128, r() * 256, 1 + r(), 4 + r() * 16);
  }
  for (let k = 0; k < 8; k++) {
    const y = k * 32 + 6;
    for (let i = 0; i < 128; i++) {
      const dy = Math.sin((i / 128) * Math.PI * 2 + k) * 2;
      x.fillStyle = "rgba(52,44,36,0.62)";
      x.fillRect(i, y + dy, 1, 2.5 + r() * 2);
      x.fillStyle = "rgba(196,184,165,0.4)";
      x.fillRect(i, y + dy + 5, 1, 2);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}
