import * as THREE from "three";
import type { GeometryBatcher, Rect } from "./geometry";
import { makeCanvas, toTex, type MaterialLib } from "./materials";

/** Clipped hedges with real leaves on the outside, and tufts of grass on the lawns. */

const rng = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
};

function leafTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 512);
  const r = rng(17);
  ctx.fillStyle = "#16260f";
  ctx.fillRect(0, 0, 512, 512);
  // Dark leaves first and light ones last, as if the inside of the hedge were in shade
  for (let i = 0; i < 5200; i++) {
    const k = i / 5200;
    const x = r() * 512;
    const y = r() * 512;
    const s = 7 + r() * 7;
    const a = r() * Math.PI * 2;
    const tone = 0.35 + k * 0.65 + (r() - 0.5) * 0.18;
    ctx.fillStyle = `rgb(${(74 * tone) | 0},${(112 * tone) | 0},${(46 * tone) | 0})`;
    // Draw again across the edges, so the tile has no seam
    for (const ox of [-512, 0, 512])
      for (const oy of [-512, 0, 512]) {
        if (x + ox < -20 || x + ox > 532 || y + oy < -20 || y + oy > 532) continue;
        ctx.beginPath();
        ctx.ellipse(x + ox, y + oy, s, s * 0.45, a, 0, 7);
        ctx.fill();
      }
  }
  return toTex(c);
}

/** A clump of separate, curved blades: dark at the root and light at the tip. */
function tuftGeometry(): THREE.BufferGeometry {
  const r = rng(5);
  const p: number[] = [];
  const n: number[] = [];
  const col: number[] = [];
  for (let i = 0; i < 11; i++) {
    const a = r() * Math.PI * 2;
    const out = Math.sqrt(r()) * 0.13;
    const bx = Math.cos(a) * out;
    const bz = Math.sin(a) * out;
    const face = r() * Math.PI;
    const w = 0.0045 + r() * 0.003;
    const wx = Math.cos(face) * w;
    const wz = Math.sin(face) * w;
    const h = 0.055 + r() * 0.055;
    const lean = 0.015 + r() * 0.045;
    const lx = Math.cos(a + r() - 0.5) * lean;
    const lz = Math.sin(a + r() - 0.5) * lean;
    const tone = 0.85 + r() * 0.3;
    // Two pieces to a blade: an upright lower half and a tip that bends over
    const A = [bx - wx, 0, bz - wz];
    const B = [bx + wx, 0, bz + wz];
    const C = [bx + lx * 0.3 + wx * 0.75, h * 0.6, bz + lz * 0.3 + wz * 0.75];
    const D = [bx + lx * 0.3 - wx * 0.75, h * 0.6, bz + lz * 0.3 - wz * 0.75];
    const T = [bx + lx, h, bz + lz];
    for (const v of [A, B, C, A, C, D, D, C, T]) {
      p.push(...v);
      n.push(0, 1, 0);
      const k = (0.8 + 0.45 * (v[1] / h)) * tone;
      col.push(0.2 * k, 0.33 * k, 0.105 * k);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(n, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  return g;
}

/** A clipped hedge: straight from a distance, uneven up close. */
function hedge(b: GeometryBatcher, mat: THREE.Material, cx: number, y0: number, cz: number, w: number, h: number, d: number): void {
  const g = new THREE.BoxGeometry(w, h, d, Math.round(w / 0.22), 4, 4);
  const pos = g.getAttribute("position");
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const wx = v.x + cx;
    const bump = (Math.sin(wx * 9.1 + v.y * 7) * Math.sin(wx * 3.7 + v.z * 11) + Math.sin(wx * 17.3 + v.z * 5 + v.y * 13) * 0.6) * 0.022;
    // Rounded shoulders
    const top = Math.max(0, v.y / h) * 2;
    v.z *= 1 - 0.16 * top * top;
    v.y -= Math.abs(v.z / d) > 0.35 && top > 0.9 ? 0.05 : 0;
    v.y += bump * (top > 0.2 ? 1.2 : 0);
    v.z += Math.sign(v.z) * bump;
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  b.solid(cx, y0 - 0.1, cz, w, h + 0.1, d, "hedge");
  b.place(g, mat, new THREE.Matrix4().makeTranslation(cx, y0 + h / 2, cz), "EXT");
  g.dispose();
}

export interface Greenery {
  group: THREE.Group;
  /** Grass tufts are drawn only where the device has time for them. */
  setTufts(share: number): void;
  update(t: number): void;
  dispose(): void;
}

export function buildGreenery(b: GeometryBatcher, mats: MaterialLib, groundY: number, lawns: Rect[], trees: readonly (readonly [number, number, number])[]): Greenery {
  const m = mats.mats;
  const leaves = leafTexture();
  const hedgeMat = (m.hedgeLeaf = new THREE.MeshStandardMaterial({ map: leaves, bumpMap: leaves, bumpScale: 2.2, roughness: 0.95 }));
  hedgeMat.userData.uvScale = 1 / 0.9;
  for (const l of lawns) hedge(b, hedgeMat, (l.x0 + l.x1) / 2, groundY + 0.06, l.z0 + 0.65, l.x1 - l.x0 - 0.8, 0.56, 0.52);

  const wind = { value: 0 };
  const tuftMat = (m.tuft = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 1 }));
  tuftMat.onBeforeCompile = (sh) => {
    sh.uniforms.uWind = wind;
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float uWind;")
      .replace("#include <beginnormal_vertex>", "vec3 objectNormal = vec3(0.0, 1.0, 0.0);")
      .replace(
        "#include <begin_vertex>",
        "vec3 transformed = position;\n{ vec3 r = instanceMatrix[3].xyz; transformed.x += position.y*position.y*2.2*(sin(uWind*1.7+r.x*0.9+r.z*0.7)+0.5*sin(uWind*3.9+r.x*2.3)); }"
      );
    // Both sides of a blade take the light of the lawn under it
    sh.fragmentShader = sh.fragmentShader.replace("#include <normal_fragment_begin>", "#include <normal_fragment_begin>\nnormal = normalize(vNormal);");
  };
  const card = tuftGeometry();
  const spots: THREE.Matrix4[] = [];
  const r = rng(91);
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  for (const l of lawns) {
    const count = Math.round((l.x1 - l.x0) * (l.z1 - l.z0) * 11);
    for (let i = 0; i < count; i++) {
      const x = l.x0 + 0.25 + r() * (l.x1 - l.x0 - 0.5);
      const z = l.z0 + 0.25 + r() * (l.z1 - l.z0 - 0.5);
      if (z < l.z0 + 0.95 || trees.some(([tx, tz]) => Math.hypot(tx - x, tz - z) < 0.45)) continue;
      const s = 0.55 + r() * 0.6;
      spots.push(new THREE.Matrix4().compose(new THREE.Vector3(x, groundY + 0.075, z), q.setFromAxisAngle(up, r() * Math.PI), new THREE.Vector3(1, s, 1)));
    }
  }
  // Shuffled, so that a smaller share still covers every lawn evenly
  for (let i = spots.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [spots[i], spots[j]] = [spots[j], spots[i]];
  }
  const tufts = new THREE.InstancedMesh(card, tuftMat, spots.length);
  const tint = new THREE.Color();
  spots.forEach((s, i) => {
    tufts.setMatrixAt(i, s);
    tufts.setColorAt(i, tint.setHSL(0.2 + r() * 0.1, 0.25, 0.75 + r() * 0.2));
  });
  tufts.receiveShadow = true;
  tufts.visible = false;
  tufts.name = "grass tufts";
  const group = new THREE.Group();
  group.add(tufts);

  return {
    group,
    setTufts(share) {
      tufts.count = Math.round(spots.length * share);
      tufts.visible = share > 0;
    },
    update(t) {
      wind.value = t;
    },
    dispose() {
      card.dispose();
      tufts.dispose();
      leaves.dispose();
    },
  };
}
