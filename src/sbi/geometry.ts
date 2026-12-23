import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { Collider } from "./types";

export interface Rect {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

/** Subtract axis-aligned holes from outer rectangle, producing disjoint non-overlapping rectangles. */
export function subtractRects(outer: Rect, holes: Rect[]): Rect[] {
  let rects: Rect[] = [{ ...outer }];
  for (const h of holes) {
    const next: Rect[] = [];
    for (const r of rects) {
      if (h.x1 <= r.x0 || h.x0 >= r.x1 || h.z1 <= r.z0 || h.z0 >= r.z1) {
        next.push(r);
        continue;
      }
      const ix0 = Math.max(r.x0, h.x0);
      const ix1 = Math.min(r.x1, h.x1);
      const iz0 = Math.max(r.z0, h.z0);
      const iz1 = Math.min(r.z1, h.z1);
      if (iz0 > r.z0) next.push({ x0: r.x0, z0: r.z0, x1: r.x1, z1: iz0 });
      if (iz1 < r.z1) next.push({ x0: r.x0, z0: iz1, x1: r.x1, z1: r.z1 });
      if (ix0 > r.x0) next.push({ x0: r.x0, z0: iz0, x1: ix0, z1: iz1 });
      if (ix1 < r.x1) next.push({ x0: ix1, z0: iz0, x1: r.x1, z1: iz1 });
    }
    rects = next;
  }
  return rects;
}

/** Re-project UVs on box geometry in local meters * scale so textures never stretch. */
export function applyBoxUV(geo: THREE.BufferGeometry, scale: number): void {
  const pos = geo.getAttribute("position") as THREE.BufferAttribute;
  const norm = geo.getAttribute("normal") as THREE.BufferAttribute;
  const uv = geo.getAttribute("uv") as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const nx = Math.abs(norm.getX(i));
    const ny = Math.abs(norm.getY(i));
    const nz = Math.abs(norm.getZ(i));
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    if (ny >= nx && ny >= nz) uv.setXY(i, x * scale, z * scale);
    else if (nx >= nz) uv.setXY(i, z * scale, y * scale);
    else uv.setXY(i, x * scale, y * scale);
  }
  uv.needsUpdate = true;
}

interface BatchEntry {
  material: THREE.Material;
  geos: THREE.BufferGeometry[];
  castShadow: boolean;
  receiveShadow: boolean;
}

export class GeometryBatcher {
  private batches = new Map<string, BatchEntry>();
  private aoGeos: THREE.BufferGeometry[] = [];
  colliders: Collider[] = [];

  constructor(private aoMat: THREE.Material) {}

  solid(
    cx: number,
    yBottom: number,
    cz: number,
    w: number,
    h: number,
    d: number,
    label?: string,
    extra?: Partial<Collider>
  ): Collider {
    const c: Collider = {
      min: new THREE.Vector3(cx - w / 2, yBottom, cz - d / 2),
      max: new THREE.Vector3(cx + w / 2, yBottom + h, cz + d / 2),
      enabled: true,
      label,
      ...extra,
    };
    this.colliders.push(c);
    return c;
  }

  private key(m: THREE.Material, group: string, shadow: boolean): string {
    return `${group}|${m.uuid}|${shadow ? 1 : 0}`;
  }

  addGeo(
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    group = "main",
    castShadow = true,
    receiveShadow = true,
    keepLocalUV = false
  ): void {
    let g = geo.index ? geo.toNonIndexed() : geo;
    if (g === geo) g = geo.clone();
    for (const name of Object.keys(g.attributes)) {
      if (name !== "position" && name !== "normal" && name !== "uv") g.deleteAttribute(name);
    }
    if (!g.getAttribute("uv")) {
      const cnt = g.getAttribute("position").count;
      g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(cnt * 2), 2));
    }
    if (!keepLocalUV) {
      const s = (mat.userData?.uvScale as number) || 0;
      if (s > 0) applyBoxUV(g, s);
    }
    const key = this.key(mat, group, castShadow);
    let b = this.batches.get(key);
    if (!b) {
      b = { material: mat, geos: [], castShadow, receiveShadow };
      this.batches.set(key, b);
    }
    b.geos.push(g);
  }

  /** Add axis-aligned box centered at (cx, cy, cz). */
  box(
    mat: THREE.Material,
    w: number,
    h: number,
    d: number,
    cx: number,
    cy: number,
    cz: number,
    opts: { group?: string; shadow?: boolean; solid?: boolean; label?: string; uvScale?: number } = {}
  ): THREE.BufferGeometry {
    const g = new THREE.BoxGeometry(w, h, d);
    if (opts.uvScale !== undefined) {
      applyBoxUV(g, opts.uvScale);
      g.translate(cx, cy, cz);
      this.addGeoRawUV(g, mat, opts.group ?? "main", opts.shadow !== false);
    } else {
      g.translate(cx, cy, cz);
      this.addGeo(g, mat, opts.group ?? "main", opts.shadow !== false);
    }
    g.dispose();
    if (opts.solid) {
      this.solid(cx, cy - h / 2, cz, w, h, d, opts.label);
    }
    return g;
  }

  private addGeoRawUV(g: THREE.BufferGeometry, mat: THREE.Material, group: string, shadow: boolean): void {
    const key = this.key(mat, group, shadow);
    let b = this.batches.get(key);
    if (!b) {
      b = { material: mat, geos: [], castShadow: shadow, receiveShadow: true };
      this.batches.set(key, b);
    }
    b.geos.push(g);
  }

  /** Add a geometry already in world coordinates (with rotation baked into vertices). */
  place(
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    matrix: THREE.Matrix4,
    group = "main",
    castShadow = true,
    keepLocalUV = false
  ): void {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const name of Object.keys(g.attributes)) {
      if (name !== "position" && name !== "normal" && name !== "uv") g.deleteAttribute(name);
    }
    if (!g.getAttribute("uv")) {
      const cnt = g.getAttribute("position").count;
      g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(cnt * 2), 2));
    }
    g.applyMatrix4(matrix);
    const s = (mat.userData?.uvScale as number) || 0;
    if (!keepLocalUV && s > 0) applyBoxUV(g, s);
    const key = this.key(mat, group, castShadow);
    let b = this.batches.get(key);
    if (!b) {
      b = { material: mat, geos: [], castShadow, receiveShadow: true };
      this.batches.set(key, b);
    }
    b.geos.push(g);
    g.dispose();
  }


  cyl(mat: THREE.Material, rt: number, rb: number, h: number, cx: number, cy: number, cz: number, opts: { group?: string; shadow?: boolean; solid?: boolean; label?: string } = {}): void {
    const geo = new THREE.CylinderGeometry(rt, rb, h, 18);
    geo.translate(cx, cy, cz);
    const m4 = new THREE.Matrix4();
    this.place(geo, mat, m4, opts.group ?? "main", opts.shadow !== false, true);
    geo.dispose();
    if (opts.solid) this.solid(cx, cy - h / 2, cz, Math.max(rt, rb) * 2, h, Math.max(rt, rb) * 2, opts.label);
  }

  /** Soft contact shadow decal on a horizontal floor plane. */
  ao(cx: number, floorY: number, cz: number, w: number, d: number): void {
    const g = new THREE.PlaneGeometry(w, d);
    g.rotateX(-Math.PI / 2);
    g.translate(cx, floorY + 0.012, cz);
    this.aoGeos.push(g);
  }

  finalize(parent: THREE.Object3D): THREE.Mesh[] {
    const out: THREE.Mesh[] = [];
    for (const [key, b] of this.batches) {
      if (!b.geos.length) continue;
      const merged = mergeGeometries(b.geos, false);
      for (const g of b.geos) g.dispose();
      b.geos.length = 0;
      if (!merged) continue;
      merged.computeBoundingSphere();
      merged.computeBoundingBox();
      const m = new THREE.Mesh(merged, b.material);
      m.userData.batch = key.split("|")[0];
      m.castShadow = b.castShadow;
      m.receiveShadow = b.receiveShadow;
      parent.add(m);
      out.push(m);
    }
    this.batches.clear();
    if (this.aoGeos.length) {
      const merged = mergeGeometries(this.aoGeos, false);
      for (const g of this.aoGeos) g.dispose();
      this.aoGeos.length = 0;
      if (merged) {
        const m = new THREE.Mesh(merged, this.aoMat);
        m.renderOrder = 1;
        m.receiveShadow = false;
        m.castShadow = false;
        parent.add(m);
        out.push(m);
      }
    }
    return out;
  }
}
