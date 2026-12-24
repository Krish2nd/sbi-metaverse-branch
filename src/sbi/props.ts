import * as THREE from "three";
import type { Seat } from "./types";
import type { GeometryBatcher } from "./geometry";
import type { MaterialLib } from "./materials";
import { makeCanvas, toTex, drawSbiLogo } from "./materials";

export const SOUTH = 0; // local +Z faces world +Z
export const EAST = Math.PI / 2; // local +Z faces world +X
export const NORTH = Math.PI; // local +Z faces world -Z
export const WEST = -Math.PI / 2; // local +Z faces world -X

export interface PropEnv {
  b: GeometryBatcher;
  mats: MaterialLib;
  /** Collects the places to sit as furniture is put down. */
  seats?: Seat[];
}

/** Notes a cushion at (lx, lz) of a piece of furniture. */
export function addSeat(env: PropEnv, x: number, y: number, z: number, rotY: number, lx = 0, lz = 0): void {
  const c = Math.cos(rotY);
  const s = Math.sin(rotY);
  env.seats?.push({ pos: new THREE.Vector3(x + lx * c + lz * s, y, z - lx * s + lz * c), rotY, taken: false });
}

type M = THREE.Material;

const unitMatrix = new THREE.Matrix4();
const localMatrix = new THREE.Matrix4();
const posV = new THREE.Vector3();
const quatV = new THREE.Quaternion();
const eulerV = new THREE.Euler();
const scaleOne = new THREE.Vector3(1, 1, 1);

/** Places a detail-built asset whose local +Z is the user-facing front. */
export class Placer {
  private base = new THREE.Matrix4();
  constructor(
    private env: PropEnv,
    x: number,
    y: number,
    z: number,
    rotY: number,
    private group: string
  ) {
    this.base.makeRotationY(rotY).setPosition(x, y, z);
  }

  part(geo: THREE.BufferGeometry, mat: M, lx: number, ly: number, lz: number, rx = 0, ry = 0, rz = 0): void {
    eulerV.set(rx, ry, rz);
    quatV.setFromEuler(eulerV);
    posV.set(lx, ly, lz);
    localMatrix.compose(posV, quatV, scaleOne);
    unitMatrix.multiplyMatrices(this.base, localMatrix);
    this.env.b.place(geo, mat, unitMatrix, this.group, true, false);
    geo.dispose();
  }

  box(mat: M, w: number, h: number, d: number, lx: number, ly: number, lz: number, rx = 0, ry = 0, rz = 0): void {
    this.part(new THREE.BoxGeometry(w, h, d), mat, lx, ly, lz, rx, ry, rz);
  }

  cyl(mat: M, rt: number, rb: number, h: number, lx: number, ly: number, lz: number, rx = 0, ry = 0, rz = 0, seg = 14): void {
    this.part(new THREE.CylinderGeometry(rt, rb, h, seg), mat, lx, ly, lz, rx, ry, rz);
  }

  /** Screen quad with texture preserved (keepLocalUV = true). */
  screen(mat: M, w: number, h: number, lx: number, ly: number, lz: number, rx = 0, ry = 0): void {
    eulerV.set(rx, ry, 0);
    quatV.setFromEuler(eulerV);
    posV.set(lx, ly, lz);
    localMatrix.compose(posV, quatV, scaleOne);
    unitMatrix.multiplyMatrices(this.base, localMatrix);
    this.env.b.place(new THREE.PlaneGeometry(w, h), mat, unitMatrix, this.group, false, true);
  }


}

export function placeCollider(env: PropEnv, x: number, y: number, z: number, rotY: number, w: number, d: number, h: number, label: string): void {
  const c = Math.abs(Math.cos(rotY));
  const s = Math.abs(Math.sin(rotY));
  const ww = w * c + d * s;
  const dd = w * s + d * c;
  env.b.solid(x, y, z, ww, h, dd, label);
}

export function aoUnder(env: PropEnv, x: number, y: number, z: number, rotY: number, w: number, d: number): void {
  const c = Math.abs(Math.cos(rotY));
  const s = Math.abs(Math.sin(rotY));
  env.b.ao(x, y, z, w * c + d * s, w * s + d * c);
}

const screenCache = new Map<string, THREE.MeshBasicMaterial>();
export function screenMat(kind: "atm" | "cdm" | "passbook" | "kiosk" | "token"): THREE.MeshBasicMaterial {
  const ex = screenCache.get(kind);
  if (ex) return ex;
  const [c, ctx] = makeCanvas(512, 384);
  const g = ctx.createLinearGradient(0, 0, 0, 384);
  g.addColorStop(0, "#0d4aa8");
  g.addColorStop(1, "#062a68");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 384);
  drawSbiLogo(ctx, 62, 58, 38);
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 34px Arial";
  ctx.textAlign = "left";
  const head = kind === "atm" ? "SBI ATM" : kind === "cdm" ? "CASH DEPOSIT" : kind === "passbook" ? "PASSBOOK" : kind === "token" ? "QUEUE TOKEN" : "YONO KIOSK";
  ctx.fillText(head, 116, 70);
  ctx.fillStyle = "#f2b632";
  ctx.fillRect(24, 110, 464, 4);
  const items =
    kind === "atm"
      ? ["Balance Enquiry", "Cash Withdrawal", "Mini Statement", "Fund Transfer"]
      : kind === "cdm"
      ? ["Deposit by Card", "Deposit by A/C No.", "Up to ₹49,900/day", "Instant Credit"]
      : kind === "passbook"
      ? ["Insert Passbook →", "Barcode Side UP", "Auto Print", "All Transactions"]
      : kind === "token"
      ? ["Touch Screen", "Select Service", "Get Queue No."]
      : ["Accounts & Balance", "YONO Services", "Card & UPI", "Statement"];
  items.forEach((t, i) => {
    ctx.fillStyle = "rgba(255,255,255,0.95)";
    ctx.fillStyle = "#0b3c8c";
    ctx.fillRect(36, 134 + i * 54, 440, 42);
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 24px Arial";
    ctx.fillText(t, 56, 164 + i * 54);
  });
  const tex = toTex(c);
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  const m = new THREE.MeshBasicMaterial({ map: tex });
  screenCache.set(kind, m);
  return m;
}

export function exitSignMat(): THREE.MeshBasicMaterial {
  const ex = screenCache.get("exitSign" as never);
  if (ex) return ex;
  const [c, ctx] = makeCanvas(512, 192);
  ctx.fillStyle = "#07a14a";
  ctx.fillRect(0, 0, 512, 192);
  ctx.fillStyle = "#ffffff";
  // running man pictogram
  ctx.beginPath();
  ctx.arc(108, 42, 16, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 15;
  ctx.strokeStyle = "#ffffff";
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(106, 64);
  ctx.lineTo(92, 112);
  ctx.moveTo(106, 68);
  ctx.lineTo(144, 84);
  ctx.moveTo(98, 74);
  ctx.lineTo(66, 86);
  ctx.moveTo(92, 112);
  ctx.lineTo(130, 128);
  ctx.lineTo(118, 158);
  ctx.moveTo(92, 112);
  ctx.lineTo(62, 146);
  ctx.stroke();
  ctx.font = "bold 82px Arial";
  ctx.textAlign = "left";
  ctx.fillText("EXIT", 200, 124);
  const tex = toTex(c);
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  const m = new THREE.MeshBasicMaterial({ map: tex });
  screenCache.set("exitSign" as never, m);
  return m;
}

export function disposePropCaches(): void {
  for (const m of screenCache.values()) {
    m.map?.dispose();
    m.dispose();
  }
  screenCache.clear();
}

// ---------- Detailed furniture builders (all grounded on y = floorY) ----------

export function taskChair(env: PropEnv, x: number, y: number, z: number, rotY: number, group = "GF", colorMat?: M): void {
  const m = env.mats.mats;
  const p = new Placer(env, x, y, z, rotY, group);
  const cushion = colorMat ?? m.sofaBlue;
  // 5-star base (grounded casters)
  p.cyl(m.steelDark, 0.05, 0.06, 0.06, 0, 0.09, 0);
  for (let i = 0; i < 5; i++) {
    const a = (i * Math.PI * 2) / 5;
    const lx = Math.sin(a) * 0.17;
    const lz = Math.cos(a) * 0.17;
    p.box(m.steelDark, 0.05, 0.03, 0.32, lx, 0.06, lz, 0, a, 0);
    p.cyl(m.plasticDark, 0.03, 0.03, 0.06, Math.sin(a) * 0.31, 0.03, Math.cos(a) * 0.31, Math.PI / 2, 0, 0, 8);
  }
  p.cyl(m.chrome, 0.025, 0.025, 0.32, 0, 0.26, 0);
  // seat & back (person faces local +Z)
  p.box(cushion, 0.48, 0.07, 0.46, 0, 0.45, 0);
  p.box(m.plasticDark, 0.46, 0.03, 0.44, 0, 0.405, 0);
  p.box(cushion, 0.45, 0.52, 0.06, 0, 0.75, -0.23, -0.12);
  p.box(m.plasticDark, 0.08, 0.28, 0.04, 0, 0.55, -0.24);
  for (const sx of [-0.25, 0.25]) {
    p.box(m.plasticDark, 0.04, 0.24, 0.04, sx, 0.58, -0.05);
    p.box(m.leatherBlack, 0.06, 0.03, 0.26, sx, 0.7, -0.02);
  }
  placeCollider(env, x, y, z, rotY, 0.62, 0.62, 1.0, "task chair");
  addSeat(env, x, y, z, rotY, 0, -0.03);
  aoUnder(env, x, y, z, rotY, 0.95, 0.95);
}

export function visitorChair(env: PropEnv, x: number, y: number, z: number, rotY: number, group = "GF"): void {
  const m = env.mats.mats;
  const p = new Placer(env, x, y, z, rotY, group);
  p.box(m.sofaBlue, 0.46, 0.06, 0.44, 0, 0.45, 0);
  p.box(m.sofaBlue, 0.45, 0.46, 0.06, 0, 0.7, -0.21, -0.1);
  // chrome sled frame grounded
  for (const sx of [-0.2, 0.2]) {
    p.box(m.chrome, 0.03, 0.43, 0.03, sx, 0.225, -0.18);
    p.box(m.chrome, 0.03, 0.03, 0.48, sx, 0.015, 0.02);
    p.box(m.chrome, 0.03, 0.43, 0.03, sx, 0.235, 0.22);
    p.box(m.chrome, 0.03, 0.03, 0.44, sx, 0.44, 0);
  }
  placeCollider(env, x, y, z, rotY, 0.52, 0.56, 0.94, "chair");
  addSeat(env, x, y, z, rotY);
  aoUnder(env, x, y, z, rotY, 0.85, 0.85);
}

export function bench3Seat(env: PropEnv, x: number, y: number, z: number, rotY: number, group = "GF"): void {
  const m = env.mats.mats;
  const p = new Placer(env, x, y, z, rotY, group);
  // main beam + legs grounded
  p.box(m.chrome, 1.85, 0.06, 0.1, 0, 0.37, -0.05);
  for (const lx of [-0.82, 0.82]) {
    p.box(m.steelDark, 0.05, 0.36, 0.06, lx, 0.18, -0.05);
    p.box(m.steelDark, 0.07, 0.03, 0.56, lx, 0.015, 0.02);
  }
  for (const sx of [-0.6, 0, 0.6]) {
    p.box(m.sofaBlue, 0.54, 0.06, 0.46, sx, 0.43, 0.03);
    p.box(m.sofaBlue, 0.54, 0.42, 0.055, sx, 0.68, -0.24, -0.14);
  }
  for (const ax of [-0.9, -0.3, 0.3, 0.9]) {
    p.box(m.chrome, 0.03, 0.22, 0.04, ax, 0.51, -0.12);
    p.box(m.chrome, 0.04, 0.03, 0.34, ax, 0.62, 0.0);
  }
  placeCollider(env, x, y, z, rotY, 1.88, 0.64, 0.92, "lounge bench");
  for (const sx of [-0.6, 0, 0.6]) addSeat(env, x, y, z, rotY, sx, 0.04);
  aoUnder(env, x, y, z, rotY, 2.2, 1.0);
}

export function sofa(env: PropEnv, x: number, y: number, z: number, rotY: number, group = "GF", leather = false): void {
  const m = env.mats.mats;
  const p = new Placer(env, x, y, z, rotY, group);
  const mat = leather ? m.leatherTan : m.sofaBlue;
  for (const sx of [-0.88, 0.88])
    for (const sz of [-0.34, 0.34]) p.box(m.woodDark, 0.06, 0.09, 0.06, sx, 0.045, sz);
  p.box(mat, 2.0, 0.26, 0.86, 0, 0.22, 0);
  for (const cx of [-0.56, 0, 0.56]) {
    p.box(mat, 0.54, 0.12, 0.66, cx, 0.4, 0.06);
    p.box(mat, 0.54, 0.42, 0.16, cx, 0.65, -0.31, -0.1);
  }
  p.box(mat, 0.2, 0.32, 0.86, -0.9, 0.5, 0);
  p.box(mat, 0.2, 0.32, 0.86, 0.9, 0.5, 0);
  placeCollider(env, x, y, z, rotY, 2.02, 0.88, 0.88, "sofa");
  for (const cx of [-0.56, 0, 0.56]) addSeat(env, x, y, z, rotY, cx, 0.1);
  aoUnder(env, x, y, z, rotY, 2.4, 1.25);
}

export function coffeeTable(env: PropEnv, x: number, y: number, z: number, group = "GF"): void {
  const m = env.mats.mats;
  const p = new Placer(env, x, y, z, 0, group);
  p.box(m.wood, 1.2, 0.05, 0.65, 0, 0.42, 0);
  p.box(m.woodDark, 1.05, 0.03, 0.55, 0, 0.14, 0);
  for (const sx of [-0.53, 0.53])
    for (const sz of [-0.26, 0.26]) p.box(m.chrome, 0.04, 0.42, 0.04, sx, 0.21, sz);
  p.box(m.paper, 0.24, 0.025, 0.3, -0.22, 0.46, 0.04, 0, 0.15, 0);
  p.box(m.sbiBlue, 0.2, 0.02, 0.26, 0.24, 0.46, -0.06, 0, -0.1, 0);
  placeCollider(env, x, y, z, 0, 1.22, 0.66, 0.45, "coffee table");
  aoUnder(env, x, y, z, 0, 1.5, 0.95);
}

/** Desk workstation with monitor(s), keyboard, mouse, drawers. rotY = direction staff sit & face (+Z). */
export function workstation(env: PropEnv, x: number, y: number, z: number, rotY: number, group = "GF", w = 1.6): void {
  const m = env.mats.mats;
  const p = new Placer(env, x, y, z, rotY, group);
  const d = 0.75;
  p.box(m.woodLight, w, 0.05, d, 0, 0.73, 0);
  // legs & modesty panel (back at -Z, user sits at -Z facing +Z? person faces local +Z so back panel on -Z side)
  for (const sx of [-w / 2 + 0.05, w / 2 - 0.05])
    for (const sz of [-d / 2 + 0.06, d / 2 - 0.06]) p.box(m.steelDark, 0.05, 0.71, 0.05, sx, 0.355, sz);
  p.box(m.wood, w - 0.15, 0.48, 0.03, 0, 0.46, 0.28);
  // pedestal drawers on left under table (inside collider)
  p.box(m.wood, 0.4, 0.64, 0.62, -w / 2 + 0.26, 0.32, -0.02);
  for (let i = 0; i < 3; i++) {
    p.box(m.woodDark, 0.36, 0.18, 0.015, -w / 2 + 0.26, 0.12 + i * 0.2, -0.34);
    p.box(m.chrome, 0.14, 0.018, 0.025, -w / 2 + 0.26, 0.17 + i * 0.2, -0.35);
  }
  // monitor facing seated person at -Z (screen normal toward -Z)
  p.box(m.plasticDark, 0.58, 0.36, 0.035, 0.1, 1.0, -0.16, -0.08);
  p.screen(m.screenGlow, 0.53, 0.31, 0.1, 1.0, -0.18, -0.08, Math.PI);
  p.cyl(m.plasticDark, 0.09, 0.11, 0.02, 0.1, 0.765, -0.12);
  p.box(m.plasticDark, 0.05, 0.16, 0.04, 0.1, 0.84, -0.13);
  // keyboard & mouse on staff side (z = -0.24)
  p.box(m.plasticDark, 0.42, 0.018, 0.14, 0.1, 0.765, -0.25, 0.06);
  p.box(m.plasticDark, 0.065, 0.03, 0.1, 0.42, 0.77, -0.25);
  // small files & phone
  p.box(m.sbiBlue, 0.22, 0.08, 0.3, -0.42, 0.795, 0.12);
  p.box(m.plasticDark, 0.2, 0.06, 0.2, w / 2 - 0.2, 0.78, 0.14);
  placeCollider(env, x, y, z, rotY, w, d, 1.05, "workstation");
  aoUnder(env, x, y, z, rotY, w + 0.4, d + 0.5);
}

export function execDesk(env: PropEnv, x: number, y: number, z: number, rotY: number, group = "FF", w = 2.3): void {
  const m = env.mats.mats;
  const p = new Placer(env, x, y, z, rotY, group);
  const d = 1.1;
  p.box(m.wood, w, 0.07, d, 0, 0.74, 0);
  p.box(m.leatherBlack, w * 0.55, 0.012, 0.62, 0, 0.78, 0.04);
  p.box(m.wood, 0.5, 0.7, d - 0.1, -w / 2 + 0.28, 0.35, 0);
  p.box(m.wood, 0.5, 0.7, d - 0.1, w / 2 - 0.28, 0.35, 0);
  p.box(m.wood, w - 1.0, 0.52, 0.05, 0, 0.44, -0.42);
  // gold brand bar on front panel
  p.box(m.sbiGold, w * 0.35, 0.04, 0.02, 0, 0.6, 0.51);
  // monitor (screen faces local -Z where boss sits? boss faces +Z -> screen faces -Z)
  p.box(m.plasticDark, 0.62, 0.38, 0.035, 0.3, 1.04, -0.2, -0.08);
  p.screen(m.screenGlow, 0.57, 0.33, 0.3, 1.04, -0.22, -0.08, Math.PI);
  p.cyl(m.chrome, 0.09, 0.11, 0.025, 0.3, 0.79, -0.18);
  p.box(m.plasticDark, 0.05, 0.18, 0.04, 0.3, 0.88, -0.2);
  p.box(m.plasticDark, 0.42, 0.02, 0.14, 0.28, 0.79, -0.32);
  p.box(m.woodDark, 0.3, 0.14, 0.02, -0.45, 0.85, 0.42);
  placeCollider(env, x, y, z, rotY, w, d, 1.1, "executive desk");
  aoUnder(env, x, y, z, rotY, w + 0.4, d + 0.5);
}

export function cabinetCredenza(env: PropEnv, x: number, y: number, z: number, rotY: number, group = "FF", w = 1.8, h = 1.05): void {
  const m = env.mats.mats;
  const p = new Placer(env, x, y, z, rotY, group);
  const d = 0.45;
  p.box(m.wood, w, h - 0.06, d, 0, 0.06 + (h - 0.06) / 2, 0);
  p.box(m.woodDark, w + 0.02, 0.04, d + 0.02, 0, h, 0);
  for (const sx of [-w * 0.24, w * 0.24]) p.box(m.chrome, 0.03, 0.2, 0.02, sx, h * 0.58, d / 2 + 0.01);
  placeCollider(env, x, y, z, rotY, w, d, h, "credenza");
  aoUnder(env, x, y, z, rotY, w + 0.3, d + 0.3);
}

// ---------- Banking equipment ----------

export function atmMachine(env: PropEnv, x: number, y: number, z: number, rotY: number, group = "GF", label = "ATM"): void {
  const m = env.mats.mats;
  const p = new Placer(env, x, y, z, rotY, group);
  p.box(m.steelDark, 1.08, 0.1, 0.88, 0, 0.05, 0);
  p.box(m.sbiBlue, 0.98, 1.22, 0.78, 0, 0.71, -0.02);
  p.box(m.plasticDark, 1.04, 0.78, 0.84, 0, 1.72, 0);
  // side blue trims & privacy wings
  for (const sx of [-0.5, 0.5]) {
    p.box(m.sbiBlue, 0.05, 1.5, 0.85, sx, 1.15, 0);
    p.box(m.sbiBlue, 0.035, 0.82, 0.26, sx * 1.08, 1.46, 0.44);
  }
  // top brand light bar
  p.box(m.sbiBlueDark, 1.06, 0.2, 0.86, 0, 2.18, 0);
  p.box(m.goldGlow, 0.96, 0.035, 0.05, 0, 2.08, 0.43);
  // recessed screen frame & screen
  p.box(m.steel, 0.68, 0.54, 0.06, 0, 1.62, 0.4);
  p.screen(screenMat("atm"), 0.56, 0.42, 0, 1.62, 0.435);
  // keypad with metallic keys
  p.box(m.steel, 0.26, 0.04, 0.22, -0.14, 1.26, 0.43, 0.3);
  for (let r = 0; r < 4; r++)
    for (let c = 0; c < 3; c++)
      p.box(m.chrome, 0.045, 0.015, 0.038, -0.21 + c * 0.07, 1.285 - r * 0.014, 0.48 - r * 0.045, 0.3);
  // card slot with green glow + NFC symbol bar
  p.box(m.plasticDark, 0.2, 0.07, 0.03, 0.28, 1.4, 0.42);
  p.box(m.greenGlow, 0.19, 0.012, 0.035, 0.28, 1.435, 0.422);
  p.box(m.plasticDark, 0.1, 0.1, 0.025, 0.3, 1.22, 0.42);
  // receipt slot + cash dispenser hood
  p.box(m.steel, 0.3, 0.08, 0.05, -0.26, 1.08, 0.39);
  p.box(m.plasticDark, 0.24, 0.02, 0.04, -0.26, 1.08, 0.42);
  p.box(m.steel, 0.6, 0.05, 0.12, 0, 0.94, 0.44);
  p.box(m.plasticDark, 0.54, 0.16, 0.04, 0, 0.8, 0.38);
  p.box(m.greenGlow, 0.52, 0.015, 0.03, 0, 0.885, 0.42);
  // ATM decal on upper bezel
  p.screen(env.mats.sign("SBI", "ATM", { logo: false, fs: 0.85 }), 0.88, 0.19, 0, 2.18, 0.432);
  placeCollider(env, x, y, z, rotY, 1.12, 0.88, 2.28, label);
  aoUnder(env, x, y, z, rotY, 1.5, 1.3);
}

export function cdmMachine(env: PropEnv, x: number, y: number, z: number, rotY: number, group = "GF"): void {
  const m = env.mats.mats;
  const p = new Placer(env, x, y, z, rotY, group);
  p.box(m.steelDark, 1.32, 0.1, 0.98, 0, 0.05, 0);
  p.box(m.steel, 1.24, 1.55, 0.9, 0, 0.875, -0.02);
  p.box(m.sbiBlue, 1.28, 0.36, 0.94, 0, 1.88, -0.02);
  p.box(m.plasticDark, 0.74, 0.56, 0.08, -0.16, 1.52, 0.44);
  p.screen(screenMat("cdm"), 0.62, 0.46, -0.16, 1.52, 0.482);
  // cash deposit shutter module
  p.box(m.steelDark, 1.02, 0.42, 0.16, 0, 0.98, 0.45);
  p.box(m.plasticDark, 0.88, 0.16, 0.05, 0, 1.0, 0.52);
  p.box(m.blueGlow, 0.86, 0.018, 0.06, 0, 1.085, 0.53);
  p.box(m.chrome, 0.34, 0.035, 0.04, 0.35, 1.32, 0.46);
  p.screen(env.mats.sign("CASH DEPOSIT MACHINE", "CDM • 24×7"), 1.2, 0.32, 0, 1.88, 0.452);
  placeCollider(env, x, y, z, rotY, 1.34, 1.04, 2.08, "Cash Deposit Machine");
  aoUnder(env, x, y, z, rotY, 1.8, 1.4);
}

export function passbookKiosk(env: PropEnv, x: number, y: number, z: number, rotY: number, group = "GF"): void {
  const m = env.mats.mats;
  const p = new Placer(env, x, y, z, rotY, group);
  p.box(m.steelDark, 0.88, 0.06, 0.64, 0, 0.03, 0);
  p.box(m.sbiBlue, 0.8, 1.28, 0.56, 0, 0.7, -0.01);
  p.box(m.plasticLight, 0.86, 0.52, 0.62, 0, 1.6, 0);
  // screen on front of upper housing
  p.box(m.plasticDark, 0.6, 0.44, 0.05, 0, 1.6, 0.3);
  p.screen(screenMat("passbook"), 0.52, 0.38, 0, 1.6, 0.328);
  // passbook insertion slot on sloped lower shelf
  p.box(m.steel, 0.44, 0.12, 0.2, 0, 1.22, 0.28, 0.35);
  p.box(m.plasticDark, 0.3, 0.035, 0.04, 0, 1.23, 0.385, 0.35);
  p.box(m.greenGlow, 0.26, 0.012, 0.03, 0, 1.255, 0.39);
  p.box(m.steelDark, 0.5, 0.12, 0.16, 0, 0.98, 0.28);
  placeCollider(env, x, y, z, rotY, 0.88, 0.68, 1.86, "Passbook Update Kiosk");
  aoUnder(env, x, y, z, rotY, 1.2, 1.0);
}

export function selfKiosk(env: PropEnv, x: number, y: number, z: number, rotY: number, group = "GF"): void {
  const m = env.mats.mats;
  const p = new Placer(env, x, y, z, rotY, group);
  p.box(m.steelDark, 0.6, 0.045, 0.48, 0, 0.0225, 0);
  p.box(m.sbiBlue, 0.16, 1.06, 0.16, 0, 0.57, -0.1);
  p.box(m.plasticDark, 0.64, 0.86, 0.07, 0, 1.24, 0.02, -0.24);
  p.screen(screenMat("kiosk"), 0.56, 0.76, 0, 1.245, 0.066, -0.24);
  p.box(m.sbiBlue, 0.36, 0.06, 0.16, 0, 0.86, 0.12);
  placeCollider(env, x, y, z, rotY, 0.68, 0.52, 1.72, "Digital Banking Kiosk");
  aoUnder(env, x, y, z, rotY, 1.0, 0.9);
}

export function chequeBox(env: PropEnv, x: number, y: number, z: number, rotY: number, group = "GF"): void {
  const m = env.mats.mats;
  const p = new Placer(env, x, y, z, rotY, group);
  p.box(m.steelDark, 0.92, 0.04, 0.56, 0, 0.02, 0);
  p.box(m.sbiBlueDark, 0.86, 1.2, 0.5, 0, 0.64, 0);
  p.box(m.steel, 0.5, 0.1, 0.08, 0, 1.06, 0.24);
  p.box(m.plasticDark, 0.42, 0.04, 0.06, 0, 1.05, 0.26);
  p.box(m.sbiGold, 0.06, 0.08, 0.04, 0, 0.82, 0.26);
  p.screen(env.mats.sign("CHEQUE DROP BOX", "24 × 7 Cheque Collection"), 0.8, 0.2, 0, 1.32, 0.255);
  placeCollider(env, x, y, z, rotY, 0.92, 0.56, 1.44, "Cheque Deposit Box");
  aoUnder(env, x, y, z, rotY, 1.2, 0.85);
}

export function tokenMachine(env: PropEnv, x: number, y: number, z: number, rotY: number, group = "GF"): void {
  const m = env.mats.mats;
  const p = new Placer(env, x, y, z, rotY, group);
  p.box(m.steelDark, 0.66, 0.05, 0.5, 0, 0.025, 0);
  p.box(m.sbiBlue, 0.58, 1.2, 0.42, 0, 0.65, -0.02);
  p.box(m.plasticDark, 0.62, 0.54, 0.34, 0, 1.42, 0.02, -0.2);
  p.screen(screenMat("token"), 0.52, 0.4, 0, 1.43, 0.198, -0.2);
  p.box(m.sbiGold, 0.62, 0.04, 0.44, 0, 1.13, 0);
  p.box(m.plasticDark, 0.36, 0.05, 0.05, 0, 0.95, 0.2);
  p.box(m.paper, 0.14, 0.015, 0.12, 0, 0.94, 0.25, 0.2);
  placeCollider(env, x, y, z, rotY, 0.68, 0.54, 1.72, "Token Machine");
  aoUnder(env, x, y, z, rotY, 1.0, 0.9);
}

export function printerMFP(env: PropEnv, x: number, y: number, z: number, rotY: number, group = "GF"): void {
  const m = env.mats.mats;
  const p = new Placer(env, x, y, z, rotY, group);
  for (const sx of [-0.28, 0.28])
    for (const sz of [-0.25, 0.25]) p.cyl(m.plasticDark, 0.035, 0.035, 0.07, sx, 0.035, sz, Math.PI / 2);
  p.box(m.plasticLight, 0.62, 0.56, 0.58, 0, 0.35, 0);
  for (const dy of [0.2, 0.4, 0.56]) {
    p.box(m.plasticMid, 0.58, 0.015, 0.01, 0, dy, 0.293);
    p.box(m.steelDark, 0.18, 0.02, 0.02, 0, dy - 0.05, 0.298);
  }
  p.box(m.whiteMatte, 0.68, 0.28, 0.64, 0, 0.77, 0);
  p.box(m.plasticDark, 0.5, 0.04, 0.45, 0, 0.93, -0.04);
  // control panel on front
  p.box(m.plasticDark, 0.26, 0.04, 0.16, 0.18, 0.93, 0.3, 0.4);
  p.box(m.screenGlow, 0.15, 0.01, 0.09, 0.18, 0.95, 0.31, 0.4);
  // output tray with paper stack
  p.box(m.plasticMid, 0.42, 0.025, 0.22, 0, 0.64, 0.36);
  p.box(m.paper, 0.36, 0.025, 0.24, 0, 0.665, 0.35);
  placeCollider(env, x, y, z, rotY, 0.72, 0.74, 1.16, "Printer / Scanner");
  aoUnder(env, x, y, z, rotY, 1.05, 1.05);
}

export function waterCooler(env: PropEnv, x: number, y: number, z: number, rotY: number, group = "GF"): void {
  const m = env.mats.mats;
  const p = new Placer(env, x, y, z, rotY, group);
  p.box(m.steel, 0.42, 1.0, 0.42, 0, 0.5, 0);
  p.box(m.plasticDark, 0.34, 0.22, 0.03, 0, 0.74, 0.215);
  p.box(m.steelDark, 0.3, 0.02, 0.16, 0, 0.63, 0.26);
  p.cyl(m.redPaint, 0.015, 0.015, 0.07, -0.07, 0.88, 0.23, Math.PI / 2);
  p.cyl(m.sbiBlue, 0.015, 0.015, 0.07, 0.07, 0.88, 0.23, Math.PI / 2);
  // water jar on top
  const jarMat = env.mats.mats.glassDark;
  p.cyl(jarMat, 0.145, 0.15, 0.42, 0, 1.25, 0, 0, 0, 0, 18);
  p.cyl(jarMat, 0.06, 0.11, 0.12, 0, 1.5, 0);
  // paper cups on side column
  p.box(m.sbiBlue, 0.14, 1.2, 0.16, 0.27, 0.6, -0.06);
  p.cyl(m.paper, 0.04, 0.032, 0.28, 0.27, 1.14, 0.02, 0, 0, 0, 10);
  placeCollider(env, x, y, z, rotY, 0.72, 0.46, 1.6, "Water Station");
  aoUnder(env, x, y, z, rotY, 1.0, 0.85);
}

export function brochureRack(env: PropEnv, x: number, y: number, z: number, rotY: number, group = "GF"): void {
  const m = env.mats.mats;
  const p = new Placer(env, x, y, z, rotY, group);
  p.box(m.woodDark, 0.64, 0.04, 0.38, 0, 0.02, 0);
  p.box(m.wood, 0.62, 1.5, 0.04, 0, 0.79, -0.15);
  p.box(m.wood, 0.62, 0.5, 0.03, 0, 0.28, 0.1);
  const cols = [m.sbiBlue, m.sbiGold, m.greenPaint, m.redPaint];
  for (let t = 0; t < 3; t++) {
    const ty = 0.62 + t * 0.34;
    p.box(m.woodLight, 0.58, 0.03, 0.24, 0, ty, -0.03, -0.35);
    p.box(m.wood, 0.58, 0.12, 0.025, 0, ty + 0.03, 0.085, -0.35);
    for (let k = 0; k < 3; k++)
      p.box(cols[(t + k) % 4], 0.16, 0.2, 0.015, -0.19 + k * 0.19, ty + 0.09, -0.02, -0.35);
  }
  placeCollider(env, x, y, z, rotY, 0.66, 0.42, 1.55, "Brochure Stand");
  aoUnder(env, x, y, z, rotY, 0.95, 0.75);
}

/** A long leaf that rises and bends over, drawn from both sides. Grows along +y and leans to +z. */
function leaf(len: number, wide: number, bend: number): THREE.BufferGeometry {
  const N = 6;
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  let y = 0, z = 0;
  for (let i = 0; i <= N; i++) {
    const k = i / N;
    const a = 0.12 + bend * k * k;
    if (i) {
      y += (Math.cos(a) * len) / N;
      z += (Math.sin(a) * len) / N;
    }
    const half = wide * Math.sin(Math.PI * Math.min(1, 0.14 + k * 0.86)) ** 0.8 * (i === N ? 0 : 1);
    // The middle lies a little lower, so light catches one half of the leaf
    pos.push(-half, y + half * 0.25, z, 0, y, z + 0.004, half, y + half * 0.25, z);
    uv.push(0, k, 0.5, k, 1, k);
  }
  for (let i = 0; i < N; i++)
    for (const s of [0, 1]) {
      const p = i * 3 + s, q = p + 3;
      idx.push(p, p + 1, q, p + 1, q + 1, q);
    }
  const n = pos.length / 3;
  for (let i = 0, e = idx.length; i < e; i += 3) idx.push(idx[i] + n, idx[i + 2] + n, idx[i + 1] + n);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute([...pos, ...pos], 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute([...uv, ...uv], 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function planter(env: PropEnv, x: number, y: number, z: number, group = "GF", scale = 1): void {
  const m = env.mats.mats;
  const p = new Placer(env, x, y, z, 0, group);
  p.cyl(m.whiteMatte, 0.27 * scale, 0.2 * scale, 0.54 * scale, 0, 0.27 * scale, 0, 0, 0, 0, 18);
  p.cyl(m.soil, 0.25 * scale, 0.25 * scale, 0.03, 0, 0.52 * scale, 0, 0, 0, 0, 14);
  for (let i = 0; i < 15; i++) {
    const a = i * 2.4;
    const ring = i / 15;
    p.part(leaf((0.62 + (1 - ring) * 0.5) * scale, 0.05 * scale, 0.5 + ring * 1.5), i % 3 ? m.leafDark : m.leafLight, Math.sin(a) * 0.07 * scale, 0.5 * scale, Math.cos(a) * 0.07 * scale, 0, a, 0);
  }
  placeCollider(env, x, y, z, 0, 0.56 * scale, 0.56 * scale, 1.35 * scale, "potted plant");
  aoUnder(env, x, y, z, 0, 1.1 * scale, 1.1 * scale);
}

export function fireExtinguisher(env: PropEnv, x: number, y: number, z: number, rotY: number, group = "GF"): void {
  const m = env.mats.mats;
  const p = new Placer(env, x, y, z, rotY, group);
  // rubber base ring directly on floor + red cylinder body
  p.cyl(m.plasticDark, 0.095, 0.1, 0.02, 0, 0.01, 0);
  p.cyl(m.redPaint, 0.08, 0.082, 0.5, 0, 0.27, 0, 0, 0, 0, 16);
  p.cyl(m.redPaint, 0.04, 0.08, 0.06, 0, 0.55, 0);
  p.cyl(m.chrome, 0.022, 0.022, 0.06, 0, 0.61, 0);
  // squeeze handles
  p.box(m.steelDark, 0.14, 0.02, 0.03, 0.02, 0.65, 0);
  p.box(m.steelDark, 0.13, 0.018, 0.025, 0.02, 0.62, 0.02, 0, 0, 0.12);
  // hose tube curve
  const curve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(0.04, 0.61, 0),
    new THREE.Vector3(0.2, 0.55, 0.04),
    new THREE.Vector3(0.15, 0.35, 0.07)
  );
  p.part(new THREE.TubeGeometry(curve, 8, 0.012, 6, false), m.plasticDark, 0, 0, 0);
  p.cyl(m.plasticDark, 0.024, 0.015, 0.08, 0.15, 0.33, 0.075);
  // label band
  p.cyl(m.paper, 0.083, 0.083, 0.16, 0, 0.3, 0, 0, 0, 0, 16);
  placeCollider(env, x, y, z, rotY, 0.3, 0.28, 0.72, "Fire Extinguisher");
  aoUnder(env, x, y, z, rotY, 0.55, 0.5);
}

export function ceilingCCTV(env: PropEnv, x: number, ceilingY: number, z: number, group = "GF"): void {
  const m = env.mats.mats;
  const p = new Placer(env, x, ceilingY, z, 0, group);
  p.cyl(m.whiteMatte, 0.12, 0.12, 0.04, 0, -0.02, 0);
  p.cyl(m.whiteMatte, 0.07, 0.115, 0.09, 0, -0.085, 0);
  const domeGeo = new THREE.SphereGeometry(0.095, 16, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
  p.part(domeGeo, m.glassDark, 0, -0.13, 0);
  p.cyl(m.redGlow, 0.012, 0.012, 0.01, 0.04, -0.12, 0.06);
}

export function wallSign(
  env: PropEnv,
  w: number,
  h: number,
  mat: M,
  x: number,
  y: number,
  z: number,
  rotY: number,
  group = "GF",
  backingMat?: M
): void {
  // sign plane flush on wall (local +Z faces room)
  const p = new Placer(env, x, y, z, rotY, group);
  p.box(backingMat ?? env.mats.mats.sbiBlueDark, w + 0.04, h + 0.04, 0.04, 0, 0, -0.022);
  p.screen(mat, w, h, 0, 0, 0.001);
}

export function hangingSign(
  env: PropEnv,
  w: number,
  h: number,
  mat: M,
  x: number,
  y: number,
  z: number,
  rotY: number,
  ceilingY: number,
  group = "GF"
): void {
  const m = env.mats.mats;
  const p = new Placer(env, x, y, z, rotY, group);
  p.box(m.sbiBlueDark, w + 0.05, h + 0.05, 0.08, 0, 0, 0);
  p.screen(mat, w, h, 0, 0, 0.043);
  p.screen(mat, w, h, 0, 0, -0.043, 0, Math.PI);
  const rodH = Math.max(0.05, ceilingY - (y + h / 2));
  for (const rx of [-w * 0.36, w * 0.36]) {
    p.cyl(m.chrome, 0.014, 0.014, rodH, rx, h / 2 + rodH / 2, 0, 0, 0, 0, 8);
  }
}

export function exitSign(env: PropEnv, x: number, y: number, z: number, rotY: number, ceilingY?: number, group = "GF"): void {
  const m = env.mats.mats;
  const p = new Placer(env, x, y, z, rotY, group);
  const mat = exitSignMat();
  p.box(m.steelDark, 0.62, 0.25, 0.06, 0, 0, 0);
  p.screen(mat, 0.58, 0.22, 0, 0, 0.032);
  p.screen(mat, 0.58, 0.22, 0, 0, -0.032, 0, Math.PI);
  if (ceilingY !== undefined && ceilingY > y + 0.12) {
    const stem = ceilingY - (y + 0.12);
    p.box(m.steelDark, 0.03, stem, 0.03, 0, 0.12 + stem / 2, 0);
  }
}

export function grabBars(env: PropEnv, x: number, y: number, z: number, rotY: number, group = "GF"): void {
  const m = env.mats.mats;
  const p = new Placer(env, x, y, z, rotY, group);
  // L-shaped grab bar: parallel wall rod (along local X) at y offset and vertical riser, connected to wall via flanges
  p.cyl(m.chrome, 0.02, 0.02, 0.72, 0, 0.85, 0.08, 0, 0, Math.PI / 2);
  p.cyl(m.chrome, 0.02, 0.02, 0.5, 0.36, 1.08, 0.08, 0, 0, 0);
  for (const bx of [-0.33, 0.36]) {
    p.box(m.chrome, 0.04, 0.04, 0.08, bx, bx === 0.36 ? 1.3 : 0.85, 0.04);
  }
}

/** A sign on a wall at (wx, wz) whose front looks along (nx, nz). */
export function flushSignOn(env: PropEnv, w: number, h: number, mat: M, wx: number, wy: number, wz: number, nx: number, nz: number, group: string, backingMat?: M): void {
  const l = Math.hypot(nx, nz) || 1;
  wallSign(env, w, h, mat, wx + (nx / l) * 0.044, wy, wz + (nz / l) * 0.044, Math.atan2(nx / l, nz / l), group, backingMat);
}
