import * as THREE from "three";
import { SEA_WINDOW } from "./upstairs";
import { subtractRects, type GeometryBatcher, type Rect } from "./geometry";
import type { SkyTime } from "./horizon";
import { makeCanvas, toTex, type MaterialLib } from "./materials";

/**
 * The outside of the branch: stone cladding at street level, metal panels above, framed
 * windows with sills and sun blades, a granite base, and lamps that wash the walls at night.
 * It is a thin skin in front of the structural walls, so nothing indoors changes.
 */

/** Outer faces of the structural walls. */
const X = 20.2;
const NORTH = -14.2;
const SOUTH = 12.2;
const SKIN = 0.035;
const BAND = 4.85; // underside of the blue band
const UP0 = 5.38; // metal panels start above the band
const UP1 = 10.17;
const G = "EXT";

/** One side of the building. `u` runs along the wall in world x or z. */
interface Side {
  u0: number;
  u1: number;
  at: number;
  yaw: number;
  /** Bay width and the position of a bay's middle, so panel joints meet the window frames. */
  bay: number;
  mid: number;
  doors: { u: number; w: number; h: number }[];
}

const SIDES: Record<"south" | "north" | "west" | "east", Side> = {
  south: { u0: -X, u1: X, at: SOUTH, yaw: 0, bay: 4, mid: 0, doors: [{ u: -16.5, w: 1.2, h: 2.2 }, { u: 16, w: 1.6, h: 2.5 }] },
  north: { u0: -X, u1: X, at: NORTH, yaw: Math.PI, bay: 4, mid: 0, doors: [] },
  west: { u0: NORTH, u1: SOUTH, at: -X, yaw: -Math.PI / 2, bay: 3.8, mid: -10.5, doors: [{ u: -5.7, w: 1.2, h: 2.2 }] },
  east: { u0: NORTH, u1: SOUTH, at: X, yaw: Math.PI / 2, bay: 3.8, mid: -10.5, doors: [{ u: -11.2, w: 1.2, h: 2.2 }] },
};

const rng = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
};

/** Honed stone in 1.2 x 0.6 m blocks; the tile covers 4.8 x 2.4 m. */
function stoneTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(1024, 512);
  const r = rng(71);
  const w = 256;
  const h = 128;
  ctx.fillStyle = "#6f675c";
  ctx.fillRect(0, 0, 1024, 512);
  for (let row = 0; row < 4; row++)
    for (let col = -1; col < 4; col++) {
      const x = col * w + (row % 2 ? w / 2 : 0);
      const y = row * h;
      const t = rng(row * 17 + ((col + 4) % 4) * 5 + 3)();
      const k = 176 + t * 16;
      ctx.save();
      ctx.beginPath();
      ctx.rect(x + 1.5, y + 1.5, w - 3, h - 3);
      ctx.clip();
      ctx.fillStyle = `rgb(${k | 0},${(k * 0.945) | 0},${(k * 0.86) | 0})`;
      ctx.fillRect(x, y, w, h);
      const v = rng(row * 31 + ((col + 4) % 4) * 11 + 9);
      for (let i = 0; i < 9; i++) {
        const yy = y + v() * h;
        ctx.strokeStyle = v() > 0.5 ? `rgba(120,104,82,${0.05 + v() * 0.1})` : `rgba(255,248,232,${0.05 + v() * 0.12})`;
        ctx.lineWidth = 1 + v() * 5;
        ctx.beginPath();
        ctx.moveTo(x, yy);
        ctx.bezierCurveTo(x + w * 0.3, yy + (v() - 0.5) * 26, x + w * 0.65, yy + (v() - 0.5) * 26, x + w, yy + (v() - 0.5) * 18);
        ctx.stroke();
      }
      // Light catches the top edge of a block and leaves the bottom edge.
      ctx.fillStyle = "rgba(255,250,240,0.32)";
      ctx.fillRect(x, y + 1.5, w, 2);
      ctx.fillStyle = "rgba(60,48,34,0.22)";
      ctx.fillRect(x, y + h - 4, w, 2.5);
      ctx.restore();
    }
  for (let i = 0; i < 9000; i++) {
    ctx.fillStyle = r() > 0.5 ? "rgba(255,250,238,0.10)" : "rgba(70,58,44,0.12)";
    ctx.fillRect(r() * 1024, r() * 512, 1 + r() * 2, 1 + r() * 2);
  }
  return toTex(c);
}

/** Rows of the upper panels, as heights that meet the window heads and sills. */
const SEA: Rect = { x0: SEA_WINDOW.z0, x1: SEA_WINDOW.z1, z0: SEA_WINDOW.y0, z1: SEA_WINDOW.y1 };
const ROWS = [UP0, 6.25, 8.15, 9.3, UP1];
/** One bay of metal panels: a window-wide column between two halves of a pier. */
function panelTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 512);
  const cols = [0, 0.225, 0.775, 1];
  const r = rng(29);
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 4; j++) {
      const x0 = cols[i] * 512;
      const x1 = cols[i + 1] * 512;
      const y0 = (1 - (ROWS[j + 1] - UP0) / (UP1 - UP0)) * 512;
      const y1 = (1 - (ROWS[j] - UP0) / (UP1 - UP0)) * 512;
      const k = 199 + r() * 13;
      const g = ctx.createLinearGradient(0, y0, 0, y1);
      g.addColorStop(0, `rgb(${(k + 5) | 0},${(k + 8) | 0},${(k + 11) | 0})`);
      g.addColorStop(1, `rgb(${(k - 6) | 0},${(k - 3) | 0},${k | 0})`);
      ctx.fillStyle = g;
      ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
      ctx.fillStyle = "rgba(255,255,255,0.55)";
      ctx.fillRect(x0 + 2, y0 + 2, x1 - x0 - 4, 1.5);
      ctx.fillStyle = "rgba(30,38,48,0.85)";
      ctx.fillRect(x0, y0 - 1.5, x1 - x0, 3);
      if (i) ctx.fillRect(x0 - 1.5, y0, 3, y1 - y0);
    }
  ctx.fillStyle = "rgba(30,38,48,0.85)";
  ctx.fillRect(0, 0, 1.5, 512);
  ctx.fillRect(510.5, 0, 1.5, 512);
  return toTex(c);
}

/** What shows behind the glass: four offices with blinds at different heights. */
function officeTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(1024, 256);
  const r = rng(83);
  for (let i = 0; i < 4; i++) {
    const x = i * 256;
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, "#8d8a80");
    g.addColorStop(0.45, "#5b5a55");
    g.addColorStop(1, "#2b2d30");
    ctx.fillStyle = g;
    ctx.fillRect(x, 0, 256, 256);
    ctx.fillStyle = "#fff3d6";
    for (let l = 0; l < 3; l++) ctx.fillRect(x + 26 + l * 78, 34 + l * 3, 50, 7);
    ctx.fillStyle = "#26292e";
    ctx.fillRect(x + 20 + r() * 40, 176, 120, 80);
    ctx.fillRect(x + 70 + r() * 60, 146, 46, 32);
    ctx.fillStyle = "#3b4a3c";
    ctx.beginPath();
    ctx.arc(x + 205, 176, 22 + r() * 10, 0, 7);
    ctx.fill();
    const drop = [70, 200, 112, 34][i];
    for (let y = 0; y < drop; y += 8) {
      ctx.fillStyle = "#d8d3c6";
      ctx.fillRect(x, y, 256, 6);
      ctx.fillStyle = "#8f8a7d";
      ctx.fillRect(x, y + 6, 256, 2);
    }
  }
  return toTex(c);
}

/** Shade under the band and near the ground, faint rain marks, and uneven tone over the whole wall. */
const WEATHER = /* glsl */ `
#include <map_fragment>
{
  vec3 wp = cameraPosition + (vec4(-vViewPosition, 0.0)*viewMatrix).xyz;
  float along = wp.x + wp.z;
  float shade = 1.0 - 0.34*exp(-max(wp.y+0.45, 0.0)*1.9);
  shade *= 1.0 - 0.42*exp(-max(4.85-wp.y, 0.0)*4.5)*step(wp.y, 4.86);
  shade *= 1.0 - 0.3*exp(-max(10.15-wp.y, 0.0)*4.0);
  float streak = sin(along*7.3)*sin(along*3.1+1.7)*sin(along*17.0+0.6);
  shade *= 1.0 - 0.05*max(streak, 0.0)*smoothstep(3.2, 0.2, wp.y > 5.0 ? 10.2-wp.y : 4.9-wp.y);
  shade *= 0.97 + 0.035*sin(along*0.61+wp.y*0.4)*sin(along*0.23-wp.y*0.9);
  diffuseColor.rgb *= shade;
}`;

export interface Facade {
  group: THREE.Group;
  set(time: SkyTime, rain: boolean): void;
  dispose(): void;
}

export function buildFacade(b: GeometryBatcher, mats: MaterialLib, groundY: number): Facade {
  const m = mats.mats;
  const group = new THREE.Group();
  const textures = [stoneTexture(), panelTexture(), officeTexture()];
  const [stoneMap, panelMap, officeMap] = textures;
  const weathered = (mat: THREE.MeshStandardMaterial) => {
    mat.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace("#include <map_fragment>", WEATHER);
    };
    return mat;
  };
  // Registered by name, so they follow the sky light and are disposed with the rest.
  const stone = (m.extStone = weathered(new THREE.MeshStandardMaterial({ map: stoneMap, roughness: 0.8 })));
  const panel = (m.extPanel = weathered(new THREE.MeshStandardMaterial({ map: panelMap, roughness: 0.44, metalness: 0.32 })));
  const plinth = (m.extPlinth = new THREE.MeshStandardMaterial({ color: 0x4a4d52, roughness: 0.42 }));
  const frame = (m.extFrame = new THREE.MeshStandardMaterial({ color: 0x23272d, roughness: 0.45, metalness: 0.6 }));
  const trim = (m.extTrim = new THREE.MeshStandardMaterial({ color: 0xa9adb1, roughness: 0.6 }));
  const sky = { uTop: { value: new THREE.Color() }, uLow: { value: new THREE.Color() } };
  const glass = (m.extGlass = new THREE.MeshStandardMaterial({ map: officeMap, emissiveMap: officeMap, emissive: 0xffd9a0, emissiveIntensity: 0, color: 0x8fa0ae, roughness: 0.08, metalness: 0 }));
  glass.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, sky);
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform vec3 uTop;\nuniform vec3 uLow;")
      .replace(
        "#include <opaque_fragment>",
        /* glsl */ `{
  vec3 eye = (vec4(-normalize(vViewPosition), 0.0)*viewMatrix).xyz;
  vec3 nn = (vec4(normal, 0.0)*viewMatrix).xyz;
  vec3 rr = reflect(eye, nn);
  float f = 0.16 + 0.84*pow(1.0-max(dot(-eye, nn), 0.0), 4.0);
  float hill = smoothstep(-0.02, 0.05, rr.y - 0.05 - 0.05*step(0.4, fract(rr.x*5.0+rr.z*3.0)));
  outgoingLight = mix(outgoingLight, mix(uLow*0.35, mix(uLow, uTop, clamp(rr.y*1.6, 0.0, 1.0)), hill), f);
}
#include <opaque_fragment>`
      );
  };

  const IDENT = new THREE.Matrix4();
  /** Position in the wall's own axes: along it, up, and out from it. */
  const onWall = (s: Side, u: number, y: number, out: number): THREE.Vector3 => {
    const n = s.yaw === 0 || s.yaw === Math.PI ? [0, Math.cos(s.yaw)] : [Math.sin(s.yaw), 0];
    return n[0] ? new THREE.Vector3(s.at + n[0] * out, y, u) : new THREE.Vector3(u, y, s.at + n[1] * out);
  };
  const box = (s: Side, mat: THREE.Material, u: number, y: number, w: number, h: number, out0: number, out1: number, shadow = true) => {
    const p = onWall(s, u, y, (out0 + out1) / 2);
    const alongX = s.yaw === 0 || s.yaw === Math.PI;
    b.box(mat, alongX ? w : out1 - out0, h, alongX ? out1 - out0 : w, p.x, p.y, p.z, { group: G, shadow });
  };
  /** A flat piece with its texture laid out by `uv`. */
  const sheet = (s: Side, mat: THREE.Material, r: Rect, out: number, uv: (u: number, y: number) => [number, number]) => {
    const w = r.x1 - r.x0;
    const h = r.z1 - r.z0;
    const g = new THREE.PlaneGeometry(w, h);
    g.rotateY(s.yaw);
    const p = onWall(s, (r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2, out);
    g.translate(p.x, p.y, p.z);
    const pos = g.getAttribute("position");
    const tex = g.getAttribute("uv") as THREE.BufferAttribute;
    const alongX = s.yaw === 0 || s.yaw === Math.PI;
    for (let i = 0; i < pos.count; i++) tex.setXY(i, ...uv(alongX ? pos.getX(i) : pos.getZ(i), pos.getY(i)));
    b.place(g, mat, IDENT, G, false, true);
    g.dispose();
  };

  let office = 0;
  const windowAt = (s: Side, u: number, y0: number, y1: number, blade: boolean) => {
    const w = 2.2;
    const h = y1 - y0;
    const y = (y0 + y1) / 2;
    const k = (office = (office * 5 + 3) % 16) % 4;
    sheet(s, glass, { x0: u - w / 2, x1: u + w / 2, z0: y0, z1: y1 }, 0.05, (a, c) => [(k + 0.02 + (0.96 * (a - u + w / 2)) / w) / 4, (c - y0) / h]);
    for (const e of [-1, 1]) {
      box(s, frame, u + e * (w / 2 + 0.03), y, 0.1, h + 0.16, 0, 0.17);
      box(s, frame, u, y + e * (h / 2 + 0.03), w + 0.06, 0.1, 0, 0.17);
    }
    box(s, frame, u, y, 0.06, h, 0.04, 0.11, false);
    box(s, frame, u, y0 + h * 0.7, w, 0.05, 0.04, 0.11, false);
    box(s, trim, u, y0 - 0.12, w + 0.36, 0.09, 0, 0.26);
    if (blade) {
      box(s, frame, u, y1 + 0.2, w + 0.5, 0.05, 0, 0.62);
      for (const e of [-1, 1]) box(s, frame, u + e * (w / 2 + 0.12), y1 + 0.12, 0.05, 0.14, 0, 0.5, false);
    }
  };

  const lamps: THREE.Matrix4[] = [];
  const lampAt = (s: Side, u: number, y = 2.75) => {
    box(s, frame, u, y, 0.16, 0.34, 0.03, 0.17, false);
    for (const e of [-1, 1]) {
      const p = onWall(s, u, y + e * 1.05, SKIN + 0.012);
      lamps.push(new THREE.Matrix4().makeRotationY(s.yaw).multiply(new THREE.Matrix4().makeScale(1.9, e * 1.85, 1)).setPosition(p));
    }
  };

  for (const [name, s] of Object.entries(SIDES)) {
    const south = name === "south";
    const wide = { x0: s.u0 - SKIN, x1: s.u1 + SKIN };
    const holes: Rect[] = s.doors.map((d) => ({ x0: d.u - d.w / 2, x1: d.u + d.w / 2, z0: 0, z1: d.h }));
    if (south) holes.push({ x0: -8.02, x1: 8.02, z0: groundY, z1: BAND });
    for (const r of subtractRects({ ...wide, z0: 0, z1: BAND + 0.02 }, holes)) sheet(s, stone, r, SKIN, (u, y) => [u / 4.8, y / 2.4]);
    for (const r of subtractRects({ ...wide, z0: UP0, z1: UP1 }, name === "west" ? [SEA] : [])) sheet(s, panel, r, SKIN, (u, y) => [(u - s.mid) / s.bay + 0.5, (y - UP0) / (UP1 - UP0)]);

    // Granite base, with a lighter cap that throws a thin shadow
    const base: Rect[] = subtractRects({ ...wide, z0: groundY, z1: 0.42 }, [
      ...s.doors.map((d) => ({ x0: d.u - d.w / 2 - 0.12, x1: d.u + d.w / 2 + 0.12, z0: -0.02, z1: 1 })),
      ...(south ? [{ x0: -8.02, x1: 8.02, z0: groundY - 1, z1: 1 }] : []),
    ]);
    for (const r of base) {
      const top = r.z1 > 0.3;
      if (top) {
        const p = onWall(s, (r.x0 + r.x1) / 2, 0, 0.07);
        const alongX = s.yaw === 0 || s.yaw === Math.PI;
        b.solid(p.x, groundY, p.z, alongX ? r.x1 - r.x0 : 0.14, 3 - groundY, alongX ? 0.14 : r.x1 - r.x0, "outer wall");
      }
      box(s, plinth, (r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2, r.x1 - r.x0 + (r.x0 < s.u0 || r.x1 > s.u1 ? 0.14 : 0), r.z1 - r.z0, 0, 0.12);
      if (top) box(s, trim, (r.x0 + r.x1) / 2, r.z1 + 0.025, r.x1 - r.x0 + (r.x0 < s.u0 || r.x1 > s.u1 ? 0.2 : 0), 0.05, 0, 0.15, false);
    }
    // Coping on the roof line
    box(s, frame, (s.u0 + s.u1) / 2, 10.42, s.u1 - s.u0 + 0.62, 0.07, -0.5, 0.31);

    for (const d of s.doors) {
      for (const e of [-1, 1]) box(s, frame, d.u + e * (d.w / 2 + 0.06), d.h / 2 + 0.05, 0.13, d.h + 0.1, 0, 0.14);
      box(s, frame, d.u, d.h + 0.08, d.w + 0.25, 0.14, 0, 0.14);
      const atm = d.w > 1.4;
      if (!atm) {
        box(s, frame, d.u, d.h + 0.36, d.w + 0.8, 0.07, 0, 0.95);
        box(s, m.lightPanel, d.u, d.h + 0.318, d.w * 0.6, 0.015, 0.25, 0.6, false);
      }
      // Two steps up from the pavement
      const half = d.w / 2 + 0.35;
      for (const [reach, top] of [[0.95, -0.15], [1.3, -0.3]] as const) {
        const p = onWall(s, d.u, 0, reach / 2);
        const alongX = s.yaw === 0 || s.yaw === Math.PI;
        const w = alongX ? half * 2 : reach;
        const dd = alongX ? reach : half * 2;
        b.box(m.granite, w, top - groundY, dd, p.x, (top + groundY) / 2, p.z, { group: G });
        b.solid(p.x, groundY, p.z, w, top - groundY, dd, "door step");
      }
    }
  }

  // ---- Windows. The big name sign has the middle of the front to itself.
  for (const u of [-16, -12, 12, 16]) windowAt(SIDES.south, u, 6.25, 8.15, true);
  for (let u = -16; u <= 16; u += 4) {
    windowAt(SIDES.north, u, 1.4, 3.4, false);
    windowAt(SIDES.north, u, 6.25, 8.15, true);
  }
  for (let i = 0; i < 6; i++)
    for (const s of i === 3 || i === 4 ? [SIDES.east] : [SIDES.west, SIDES.east]) windowAt(s, -10.5 + i * 3.8, 6.25, 8.15, true);

  // The real window of the premium lounge
  for (const e of [SEA.x0 - 0.05, SEA.x1 + 0.05]) box(SIDES.west, frame, e, (SEA.z0 + SEA.z1) / 2, 0.12, SEA.z1 - SEA.z0 + 0.24, 0, 0.2);
  for (const y of [SEA.z0 - 0.05, SEA.z1 + 0.05]) box(SIDES.west, frame, (SEA.x0 + SEA.x1) / 2, y, SEA.x1 - SEA.x0 + 0.2, 0.12, 0, y > 7 ? 0.62 : 0.24);

  // ---- Slim metal fins and wall lamps break up the long stone walls
  const fins: [Side, number[], number[]][] = [
    [SIDES.south, [-19, -14, -8.9, 8.9, 12.2], [-18.1, -9.7, 10.4]],
    [SIDES.north, [-18, -14, -10, -6, -2, 2, 6, 10, 14, 18], [-19.2, 19.2]],
    [SIDES.west, [-12.4, -8.6, -2.9, 0.9, 4.7, 8.5], [-10.5, -1, 6.6, 10.3]],
    [SIDES.east, [-12.7, -8.6, -4.8, -1, 2.8, 6.6, 10.4], [-6.7, 0.9, 8.5]],
  ];
  for (const [s, at, lit] of fins) {
    for (const u of at) box(s, frame, u, (0.47 + BAND) / 2, 0.07, BAND - 0.47, 0, 0.18);
    for (const u of lit) lampAt(s, u);
  }

  // ---- Base under the ends of the glass front, up to the porch
  for (const e of [-1, 1]) box(SIDES.south, plinth, e * 7.77, groundY / 2, 0.54, -groundY, 0, 0.12);

  // ---- Blue feature panel behind the name of the bank
  box(SIDES.south, m.sbiBlueDark, 0, 7.35, 17, 2.9, 0, 0.13);
  for (const e of [-1, 1]) {
    box(SIDES.south, trim, e * 8.54, 7.35, 0.09, 3.06, 0, 0.2);
    box(SIDES.south, trim, 0, 7.35 + e * 1.49, 17.1, 0.09, 0, 0.2);
  }

  // ---- Lit notice beside the entrance
  {
    const s = SIDES.south;
    const notice = mats.sign("Never share your PIN or OTP", "Not on a call, not in a message, not even with bank staff", { fs: 0.74 });
    box(s, frame, -11.9, 2.35, 3.1, 1.3, 0, 0.1);
    sheet(s, notice, { x0: -13.35, x1: -10.45, z0: 1.8, z1: 2.9 }, 0.105, (u, y) => [(u + 13.35) / 2.9, (y - 1.8) / 1.1]);
  }

  // ---- Rainwater pipes
  for (const [s, u] of [[SIDES.north, -19.6], [SIDES.north, 19.6], [SIDES.west, 11.4], [SIDES.east, 11.6]] as [Side, number][]) {
    const p = onWall(s, u, (groundY + 10.1) / 2, 0.29);
    b.cyl(trim, 0.05, 0.05, 10.1 - groundY, p.x, p.y, p.z, { group: G });
    for (const y of [1, 3.6, 7, 9.4]) box(s, frame, u, y, 0.16, 0.05, 0.03, 0.35, false);
  }

  // ---- Lamplight on the stone: one draw call and no real lights
  const washMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    side: THREE.DoubleSide,
    uniforms: { uOn: { value: 0 } },
    vertexShader: "varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.0); }",
    fragmentShader:
      "varying vec2 vU; uniform float uOn; void main(){ float w = 0.10+0.40*sqrt(vU.y); float a = smoothstep(w, w*0.15, abs(vU.x-0.5)); float d = pow(1.0-vU.y, 1.7)*smoothstep(0.0, 0.05, vU.y+0.03); gl_FragColor = vec4(vec3(1.0,0.74,0.42)*a*d*uOn, 1.0); }",
  });
  const washGeo = new THREE.PlaneGeometry(1, 1);
  const wash = new THREE.InstancedMesh(washGeo, washMat, lamps.length);
  lamps.forEach((k, i) => wash.setMatrixAt(i, k));
  wash.name = "wall lamps";
  wash.visible = false;
  group.add(wash);

  return {
    group,
    set(time, rain) {
      const night = time === "night";
      wash.visible = time !== "day" || rain;
      washMat.uniforms.uOn.value = night ? 0.95 : 0.5;
      glass.emissiveIntensity = night ? 1.25 : time === "sunset" ? 0.75 : rain ? 0.4 : 0.12;
      const [top, low] = night ? [0x0a1430, 0x1c2a4a] : rain ? [0x7f8b96, 0xaab3ba] : time === "sunset" ? [0x6a5f8c, 0xf0a070] : [0x4f8fd0, 0xcfe2f0];
      sky.uTop.value.setHex(top);
      sky.uLow.value.setHex(low);
      stone.roughness = rain ? 0.5 : 0.8;
      stone.color.setScalar(rain ? 0.8 : 1);
      plinth.roughness = rain ? 0.2 : 0.42;
      panel.roughness = rain ? 0.3 : 0.44;
    },
    dispose() {
      for (const t of textures) t.dispose();
      washGeo.dispose();
      washMat.dispose();
      wash.dispose();
    },
  };
}
