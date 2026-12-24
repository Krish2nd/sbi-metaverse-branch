import * as THREE from "three";
import { buildGreenery } from "./greenery";
import { GeometryBatcher, subtractRects, type Rect } from "./geometry";
import { addSeat, Placer, placeCollider } from "./props";
import { drop } from "./horizon";
import { StreetModels, type CarModel, type CarSpot, type TreeSpot } from "./street";
import { makeCanvas, toTex, drawSbiLogo, type MaterialLib } from "./materials";
import type { Collider, Seat } from "./types";

/** Half the length and half the width of a car. */
const CAR_HALF = 2.35;
const CAR_SIDE = 0.94;

export const GY = -0.45; // Exterior street / plaza level (interior GF finish is Y = 0)

export interface CitySystem {
  group: THREE.Group;
  /** Everything solid outdoors that stays where it is. */
  colliders: Collider[];
  /** Benches along the pavement. */
  seats: Seat[];
  /** The moving cars. Their boxes travel with them. */
  traffic: Collider[];
  /** `people` are the bodies drivers stop for, the visitor first. */
  update: (dt: number, t: number, people: THREE.Vector3[]) => void;
  hooks: { horn?: () => void };
  pedestrianGo: () => boolean;
  signalPhase: () => "VEH_GREEN" | "VEH_AMBER" | "PED_WALK";
  nightState: (day: boolean) => void;
  /** Realistic cars and trees. Simple built-in shapes stand in when they cannot be loaded. */
  loadModels: (more: TreeSpot[]) => Promise<boolean>;
  setLeafShadows: (on: boolean) => void;
  setSkyLight(env: THREE.Texture | null, sky: number): void;
  /** Share of the grass tufts to draw, 0 to 1. */
  setTufts: (share: number) => void;
  dispose: () => void;
}

export function buildCity(mats: MaterialLib): CitySystem {
  const group = new THREE.Group();
  const b = new GeometryBatcher(mats.aoMat);
  const m = mats.mats;
  const G = "EXT";
  /** Cars join and leave the road this far out, where they are too small to notice. */
  const LOOP = 380;
  const FALLBACK_CAR = "EXT-CAR";
  const FALLBACK_TREE = "EXT-TREE";
  const flags: THREE.Mesh[] = [];
  const lampBulbs: THREE.MeshStandardMaterial[] = [];
  const extraMats: THREE.Material[] = [];
  const shopGlow: THREE.MeshStandardMaterial[] = [];

  const typeM = (x: unknown): THREE.Material => x as THREE.Material;
  const M = typeM;

  const emitRect = (r: Rect, mat: THREE.Material): void => {
    const w = r.x1 - r.x0;
    const d = r.z1 - r.z0;
    if (w <= 0.01 || d <= 0.01) return;
    b.box(mat, w, 0.12, d, (r.x0 + r.x1) / 2, GY - 0.06, (r.z0 + r.z1) / 2, { group: G, shadow: false });
  };

  // The ground under and beyond the campus, the sea and the skyline belong to Horizon.

  // Ring road network (disjoint rectangles at GY)
  const roads: Rect[] = [
    { x0: -64, z0: 26, x1: 64, z1: 40 },
    { x0: -64, z0: -36, x1: 64, z1: -24 },
    { x0: -50, z0: -24, x1: -38, z1: 26 },
    { x0: 38, z0: -24, x1: 50, z1: 26 },
  ];
  for (const r of roads) emitRect(r, m.asphalt);

  // Far-side footpaths (outside ring roads, disjoint)
  const farWalks: Rect[] = [
    { x0: -64, z0: 40, x1: 64, z1: 44 },
    { x0: -64, z0: -40, x1: 64, z1: -36 },
    { x0: -54, z0: -24, x1: -50, z1: 26 },
    { x0: 50, z0: -24, x1: 54, z1: 26 },
  ];
  for (const r of farWalks) emitRect(r, m.paver);

  // Campus interior paved plaza / parking / garden zones inside ring roads (X -38..38, Z -24..26)
  const campusRect: Rect = { x0: -38, z0: -24, x1: 38, z1: 26 };
  const bldgFoot: Rect = { x0: -20.2, z0: -14.2, x1: 20.2, z1: 12.2 }; // outer walls outer footprint
  const parkingRect: Rect = { x0: -35, z0: -10, x1: -24, z1: 10 };
  const gardens: Rect[] = [
    { x0: -34, z0: -21, x1: -23, z1: -12 }, // NW lawn
    { x0: 23.5, z0: -20, x1: 34, z1: 15 }, // East garden avenue
    { x0: 8, z0: 15.6, x1: 20.5, z1: 22.4 }, // SE front lawn
    { x0: -19, z0: 15.8, x1: -5.5, z1: 22.4 }, // SW front lawn
  ];
  // Porter parking apron exists outside porch/steps/ramp zones; verify parking doesn't touch West emergency exit path:
  // West emergency exit at Z=-5.7 on X=-20 opens to walkway X in [-24,-20.2] (3.8m wide clear!). Parking x1 = -24 (clear!).
  const plazaRects = subtractRects(campusRect, [bldgFoot, parkingRect, ...gardens]);
  for (const r of plazaRects) emitRect(r, m.paver);

  // Raised garden curbs & grass beds inside garden cutouts
  for (const gr of gardens) {
    const w = gr.x1 - gr.x0;
    const d = gr.z1 - gr.z0;
    const cx = (gr.x0 + gr.x1) / 2;
    const cz = (gr.z0 + gr.z1) / 2;
    b.box(m.grass, w, 0.1, d, cx, GY + 0.03, cz, { group: G, shadow: false }); // grass top at GY+0.08
    b.box(m.curb, w + 0.24, 0.16, 0.14, cx, GY + 0.08, gr.z0, { group: G });
    b.box(m.curb, w + 0.24, 0.16, 0.14, cx, GY + 0.08, gr.z1, { group: G });
    b.box(m.curb, 0.14, 0.16, d, gr.x0, GY + 0.08, cz, { group: G });
    b.box(m.curb, 0.14, 0.16, d, gr.x1, GY + 0.08, cz, { group: G });
  }

  // Crosswalk zebra markings on South Road at X = 0
  const paint = M(new THREE.MeshBasicMaterial({ color: 0xf2f2ec }));
  const yellowLine = M(new THREE.MeshBasicMaterial({ color: 0xe6bd28 }));
  extraMats.push(paint, yellowLine);
  for (let x = -1.8; x <= 1.81; x += 0.6) {
    b.box(paint, 0.34, 0.012, 12.0, x, GY + 0.008, 33, { group: G, shadow: false });
  }
  // Dashed centre lines
  for (let x = -62; x <= 62; x += 6) {
    if (Math.abs(x) < 6) continue;
    b.box(yellowLine, 2.8, 0.012, 0.16, x, GY + 0.008, 33, { group: G, shadow: false });
    b.box(paint, 2.8, 0.012, 0.14, x, GY + 0.008, -30, { group: G, shadow: false });
  }
  // Stop lines
  b.box(paint, 0.35, 0.012, 6.2, -4.4, GY + 0.008, 29.4, { group: G, shadow: false });
  b.box(paint, 0.35, 0.012, 6.2, 4.4, GY + 0.008, 36.6, { group: G, shadow: false });

  // Parking bays & wheel stops
  for (let z = -10; z <= 10.01; z += 2.5) {
    for (const bx of [-32.5, -26.4]) {
      b.box(paint, 4.9, 0.012, 0.1, bx, GY + 0.008, z, { group: G, shadow: false });
    }
  }
  for (const wz of [-8.75, -6.25, -1.25, 1.25, 6.25]) {
    b.box(m.curb, 0.22, 0.1, 1.3, -34.4, GY + 0.05, wz, { group: G });
  }

  // Parked detailed cars (in parking stalls, rotated so length lies along X!)
  const carBodyMats = new Map<number, THREE.MeshStandardMaterial>();
  const getCarMat = (hex: number) => {
    let cm = carBodyMats.get(hex);
    if (!cm) {
      cm = new THREE.MeshStandardMaterial({ color: hex, roughness: 0.26, metalness: 0.55, envMapIntensity: 1.4 });
      carBodyMats.set(hex, cm);
    }
    return cm;
  };

  const emitCarLocal = (
    out: (geo: THREE.BufferGeometry, mat: THREE.Material, lx: number, ly: number, lz: number, rx?: number, ry?: number, rz?: number) => void,
    hex: number,
    suv: boolean
  ) => {
    const body = getCarMat(hex);
    const glass = m.glassDark;
    const dark = m.plasticDark;
    const chrome = m.chrome;
    const L = suv ? 4.65 : 4.42;
    const W = suv ? 1.88 : 1.8;
    const hoodY = suv ? 1.0 : 0.9;
    out(new THREE.BoxGeometry(W, 0.6, L), body, 0, 0.55, 0);
    out(new THREE.BoxGeometry(W - 0.08, 0.14, 1.35), body, 0, hoodY - 0.14, 1.45, -0.06);
    out(new THREE.BoxGeometry(W - 0.1, 0.12, 1.0), body, 0, hoodY - 0.15, -1.65, 0.06);
    const cabH = suv ? 0.66 : 0.56;
    out(new THREE.BoxGeometry(W - 0.14, cabH, 2.25), glass, 0, hoodY + cabH * 0.42, -0.22);
    out(new THREE.BoxGeometry(W - 0.26, 0.08, suv ? 2.15 : 1.8), body, 0, hoodY + cabH * 0.85, -0.3);
    out(new THREE.BoxGeometry(W + 0.02, 0.22, 0.14), dark, 0, 0.38, L / 2 - 0.01);
    out(new THREE.BoxGeometry(W + 0.02, 0.22, 0.14), dark, 0, 0.38, -L / 2 + 0.01);
    out(new THREE.BoxGeometry(0.78, 0.2, 0.04), chrome, 0, 0.7, L / 2 + 0.01);
    for (const sx of [-0.65, 0.65]) {
      out(new THREE.BoxGeometry(0.32, 0.15, 0.05), m.whiteMatte, sx, 0.8, L / 2 - 0.01);
      out(new THREE.BoxGeometry(0.28, 0.15, 0.05), m.redPaint, sx, 0.85, -L / 2 + 0.01);
      out(new THREE.BoxGeometry(0.18, 0.1, 0.13), body, sx > 0 ? 0.96 : -0.96, hoodY + 0.05, 0.65);
    }
    out(new THREE.BoxGeometry(0.46, 0.1, 0.02), m.paper, 0, 0.52, L / 2 + 0.05);
    out(new THREE.BoxGeometry(0.46, 0.1, 0.02), m.paper, 0, 0.56, -L / 2 - 0.05);
    const wr = suv ? 0.36 : 0.32;
    for (const wx of [-W / 2 + 0.06, W / 2 - 0.06])
      for (const wz of [1.35, -1.35]) {
        out(new THREE.CylinderGeometry(wr, wr, 0.24, 16), dark, wx, wr, wz, 0, 0, Math.PI / 2);
        out(new THREE.CylinderGeometry(wr * 0.56, wr * 0.56, 0.25, 10), chrome, wx, wr, wz, 0, 0, Math.PI / 2);
      }
  };

  const parkedModels: [CarModel, number][] = [
    ["hatch", 0xa81f24],
    ["van", 0xd9dee3],
    ["sedan", 0x24406e],
    ["wagon", 0x6f7f78],
    ["compact", 0xe0a52a],
    ["suv", 0xffffff],
  ];
  const parked: [number, number, number, number, boolean][] = [
    [-32.5, -8.7, Math.PI / 2, 0xb92b2b, false],
    [-32.5, -3.7, Math.PI / 2, 0xd8dde3, true],
    [-32.5, 3.8, Math.PI / 2, 0x253a5a, false],
    [-26.4, -6.2, -Math.PI / 2, 0x2f6b4f, false],
    [-26.4, 1.3, -Math.PI / 2, 0xe2aa23, true],
    [-26.4, 6.3, -Math.PI / 2, 0x2b2e34, false],
  ];
  for (const [px, pz, rot, hex, suv] of parked) {
    const base = new THREE.Matrix4().makeRotationY(rot).setPosition(px, GY, pz);
    const local = new THREE.Matrix4();
    const wp = new THREE.Matrix4();
    const v = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const eu = new THREE.Euler();
    const one = new THREE.Vector3(1, 1, 1);
    emitCarLocal(
      (geo, mat, lx, ly, lz, rx = 0, ry = 0, rz = 0) => {
        eu.set(rx, ry, rz);
        q.setFromEuler(eu);
        v.set(lx, ly, lz);
        local.compose(v, q, one);
        wp.multiplyMatrices(base, local);
        b.place(geo, mat, wp, FALLBACK_CAR, true, false);
        geo.dispose();
      },
      hex,
      suv
    );
    b.solid(px, GY, pz, 4.65, 1.5, 1.9, "parked car");
    b.ao(px, GY, pz, 5.4, 2.6);
  }
  // Parking blue sign
  b.cyl(m.steelDark, 0.05, 0.05, 2.6, -23.4, GY + 1.3, -10.6, { group: G, solid: true });
  b.solid(-23.4, GY + 1.2, -10.6, 0.1, 2.2, 1, "parking sign");
  const pSign = mats.sign("P", "VISITOR PARKING", { logo: false, fs: 0.9 });
  const pPlacer = new Placer({ b, mats }, -23.4, GY + 2.9, -10.6, Math.PI / 2, G);
  pPlacer.box(m.sbiBlue, 0.94, 0.94, 0.06, 0, 0, 0);
  pPlacer.screen(pSign, 0.86, 0.86, 0, 0, 0.035);

  // Trees (merged foliage, grounded in gardens / planter strips at GY)
  const tree = (tx: number, tz: number, s = 1) => {
    b.cyl(m.trunk, 0.17 * s, 0.25 * s, 2.7 * s, tx, GY + 1.35 * s, tz, { group: FALLBACK_TREE, solid: false });
    b.solid(tx, GY, tz, 0.44 * s, 2.6 * s, 0.44 * s, "tree");
    const offs: [number, number, number, number][] = [
      [0, 3.2, 0, 1.5],
      [-0.8, 2.6, 0.4, 1.05],
      [0.85, 2.75, -0.3, 1.1],
      [0.1, 4.0, 0.25, 1.05],
    ];
    for (const [ox, oy, oz, r] of offs) {
      const sg = new THREE.IcosahedronGeometry(r * s, 1);
      sg.scale(1, 0.86, 1);
      sg.translate(tx + ox * s, GY + oy * s, tz + oz * s);
      b.place(sg, m.greenPaint, new THREE.Matrix4(), FALLBACK_TREE, true);
      sg.dispose();
    }
    b.ao(tx, GY, tz, 3.8 * s, 3.8 * s);
  };
  const treeSpots: [number, number, number][] = [
    [-31, -18.5, 1.15], [-26, -16, 1.25],
    [26, -17.5, 1.2], [31.5, -14, 1.35], [26, -8, 1.15], [31.8, -4, 1.3], [26, 4, 1.2], [31.5, 10, 1.3], [26.5, 13.5, 1.05],
    [11, 19.2, 1.15], [18, 19, 1.2], [-17, 19.5, 1.2], [-8.2, 19.5, 1.1],
    [-36.5, -17, 1.0], [36.3, 6, 1.05], [-14, -22, 1.05], [14, -22, 1.15],
  ];
  for (const [tx, tz, s] of treeSpots) tree(tx, tz, s);

  // Hedges along garden borders, and grass on the lawns
  const greenery = buildGreenery(b, mats, GY, gardens, treeSpots);
  group.add(greenery.group);

  // Garden benches on plaza (grounded GY, away from walking lanes)
  const seats: Seat[] = [];
  const bench = (bx: number, bz: number, rotY: number) => {
    const p = new Placer({ b, mats }, bx, GY, bz, rotY, G);
    for (let i = 0; i < 4; i++) p.box(m.woodLight, 1.6, 0.035, 0.1, 0, 0.45, -0.18 + i * 0.12);
    for (let i = 0; i < 3; i++) p.box(m.woodLight, 1.6, 0.09, 0.035, 0, 0.58 + i * 0.12, -0.26);
    for (const sx of [-0.68, 0.68]) {
      p.box(m.plasticDark, 0.05, 0.45, 0.05, sx, 0.225, -0.2);
      p.box(m.plasticDark, 0.05, 0.45, 0.05, sx, 0.225, 0.2);
      p.box(m.plasticDark, 0.05, 0.45, 0.05, sx, 0.62, -0.25);
      p.box(m.plasticDark, 0.06, 0.04, 0.52, sx, 0.64, -0.03);
    }
    placeCollider({ b, mats }, bx, GY, bz, rotY, 1.66, 0.6, 0.95, "bench");
    for (const sx of [-0.4, 0.4]) addSeat({ b, mats, seats }, bx, GY, bz, rotY, sx, 0.02);
    aoPlacer(bx, bz);
  };
  const aoPlacer = (bx: number, bz: number) => b.ao(bx, GY, bz, 2.1, 1.1);
  bench(-26, 13.2, Math.PI);
  bench(-14, 23.8, 0);
  bench(14, 23.8, 0);
  bench(22.2, -4, -Math.PI / 2);

  // Flagpoles on landscaped pedestals in SW front lawn (base on lawn)
  const flagMatList: THREE.MeshStandardMaterial[] = [];
  ([
    [-15.5, "india"],
    [-12.8, "sbi"],
  ] as const).forEach(([fx, kind]) => {
    b.box(m.concrete, 0.9, 0.45, 0.9, fx, GY + 0.22, 18.9, { group: G, solid: true, label: "flagpole" });
    b.solid(fx, GY + 0.45, 18.9, 0.2, 7, 0.2, "flagpole");
    b.cyl(m.steel, 0.045, 0.08, 8.2, fx, GY + 0.45 + 4.1, 18.9, { group: G });
    const [fc, fctx] = makeCanvas(300, 200);
    if (kind === "india") {
      fctx.fillStyle = "#ff9933"; fctx.fillRect(0, 0, 300, 67);
      fctx.fillStyle = "#ffffff"; fctx.fillRect(0, 67, 300, 66);
      fctx.fillStyle = "#138808"; fctx.fillRect(0, 133, 300, 67);
      fctx.strokeStyle = "#000080"; fctx.lineWidth = 4;
      fctx.beginPath(); fctx.arc(150, 100, 22, 0, Math.PI * 2); fctx.stroke();
      for (let i = 0; i < 24; i++) {
        const a = (i * Math.PI) / 12;
        fctx.beginPath(); fctx.moveTo(150, 100); fctx.lineTo(150 + Math.cos(a) * 22, 100 + Math.sin(a) * 22); fctx.stroke();
      }
    } else {
      fctx.fillStyle = "#0a3d91"; fctx.fillRect(0, 0, 300, 200);
      drawSbiLogo(fctx, 150, 86, 56);
      fctx.fillStyle = "#f2b632"; fctx.font = "bold 34px Arial"; fctx.textAlign = "center";
      fctx.fillText("SBI", 150, 178);
    }
    const ft = toTex(fc);
    ft.wrapS = ft.wrapT = THREE.ClampToEdgeWrapping;
    const fm = new THREE.MeshStandardMaterial({ map: ft, side: THREE.DoubleSide, roughness: 0.8 });
    flagMatList.push(fm);
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 1.26), fm);
    fl.position.set(fx + 0.98, GY + 7.9, 18.9);
    fl.castShadow = true;
    group.add(fl);
    flags.push(fl);
  });

  // Monument signage pylon near main approach on West side of forecourt
  b.box(m.concrete, 4.8, 0.35, 0.95, -9.2, GY + 0.175, 23.4, { group: G, solid: true });
  b.box(m.sbiBlueDark, 4.6, 3.0, 0.6, -9.2, GY + 1.85, 23.4, { group: G, solid: true });
  const pylonMat = mats.sign("STATE BANK OF INDIA", "Flagship Branch  •  24×7 ATM • Lockers • Loans", { logo: true, fs: 0.58 });
  new Placer({ b, mats }, -9.2, GY + 2.3, 23.4, 0, G).screen(pylonMat, 4.2, 1.15, 0, 0, 0.305);
  new Placer({ b, mats }, -9.2, GY + 2.3, 23.4, Math.PI, G).screen(pylonMat, 4.2, 1.15, 0, 0, 0.305);

  // Streetlights (grounded on sidewalks at GY)
  const lampBulb = new THREE.MeshStandardMaterial({ color: 0xf6f6f2, emissive: 0xffe6b0, emissiveIntensity: 0 });
  lampBulbs.push(lampBulb);
  const lamps: [number, number, number][] = [
    [-20, 25.1, 0], [-8, 25.1, 0], [8, 25.1, 0], [22, 25.1, 0], [34, 25.1, 0], [-32, 25.1, 0],
    [-32, 40.9, Math.PI], [-16, 40.9, Math.PI], [0, 40.9, Math.PI], [16, 40.9, Math.PI], [32, 40.9, Math.PI],
    [-37.2, -8, Math.PI / 2], [-37.2, 12, Math.PI / 2], [37.2, -10, -Math.PI / 2], [37.2, 12, -Math.PI / 2],
    [-10, -23.2, Math.PI], [10, -23.2, Math.PI],
  ];
  for (const [lx, lz, r] of lamps) {
    const base = new THREE.Matrix4().makeRotationY(r).setPosition(lx, GY, lz);
    const loc = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => {
      geo.translate(x, y, z);
      b.place(geo, mat, base, G, false);
      geo.dispose();
    };
    loc(new THREE.CylinderGeometry(0.06, 0.11, 5.8, 10), m.steelDark, 0, 2.9, 0);
    loc(new THREE.BoxGeometry(0.08, 0.08, 1.7), m.steelDark, 0, 5.8, 0.75);
    loc(new THREE.BoxGeometry(0.34, 0.12, 0.6), m.steelDark, 0, 5.76, 1.4);
    b.solid(lx, GY, lz, 0.22, 5.6, 0.22, "lamp post");
    const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.04, 0.52), lampBulb);
    bulb.position.set(lx + Math.sin(r) * 1.4, GY + 5.68, lz + Math.cos(r) * 1.4);
    group.add(bulb);
  }

  // Pools of lamplight on the ground: one draw call, and no real lights to pay for
  const poolMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    uniforms: { uOn: { value: 0 } },
    vertexShader: "varying vec2 vU; void main(){ vU = uv*2.0-1.0; gl_Position = projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.0); }",
    fragmentShader: "varying vec2 vU; uniform float uOn; void main(){ float d = max(0.0,1.0-length(vU)); gl_FragColor = vec4(vec3(1.0,0.76,0.42)*d*d*uOn,1.0); }",
  });
  const poolGeo = new THREE.PlaneGeometry(13, 13).rotateX(-Math.PI / 2);
  const pools = new THREE.InstancedMesh(poolGeo, poolMat, lamps.length);
  lamps.forEach(([lx, lz, r], i) => pools.setMatrixAt(i, new THREE.Matrix4().setPosition(lx + Math.sin(r) * 1.4, GY + 0.025, lz + Math.cos(r) * 1.4)));
  pools.name = "lamp pools";
  pools.frustumCulled = false;
  pools.visible = false;
  extraMats.push(poolMat);
  group.add(pools);

  // Traffic signals at crosswalk corners
  const sigBody = new THREE.MeshStandardMaterial({ color: 0x1b1e24, roughness: 0.5 });
  const onRed = new THREE.MeshBasicMaterial({ color: 0xff2a2a });
  const onAmber = new THREE.MeshBasicMaterial({ color: 0xffc31a });
  const onGreen = new THREE.MeshBasicMaterial({ color: 0x2dff70 });
  const offRed = new THREE.MeshStandardMaterial({ color: 0x381212, roughness: 0.6 });
  const offAmber = new THREE.MeshStandardMaterial({ color: 0x3a2d0e, roughness: 0.6 });
  const offGreen = new THREE.MeshStandardMaterial({ color: 0x10331b, roughness: 0.6 });
  extraMats.push(sigBody, onRed, onAmber, onGreen, offRed, offAmber, offGreen);

  interface SSet { r: THREE.Mesh; a: THREE.Mesh; g: THREE.Mesh; pg: THREE.Mesh; pr: THREE.Mesh }
  const sList: SSet[] = [];
  const sPos: [number, number, number][] = [
    [-3.2, 25.3, Math.PI],
    [3.2, 25.3, Math.PI],
    [-3.2, 40.7, 0],
    [3.2, 40.7, 0],
  ];
  for (const [sx, sz, rot] of sPos) {
    const sg = new THREE.Group();
    sg.position.set(sx, GY, sz);
    sg.rotation.y = rot;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.095, 4.5, 10), m.steelDark);
    pole.position.y = 2.25;
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.44, 1.18, 0.26), sigBody);
    head.position.set(0, 4.35, -0.16);
    sg.add(pole, head);
    const mk = (y: number, x: number, z: number) => {
      const l = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.05, 12), offRed);
      l.rotation.x = Math.PI / 2;
      l.position.set(x, y, z);
      sg.add(l);
      return l;
    };
    const r = mk(4.73, 0, -0.3);
    const a = mk(4.35, 0, -0.3);
    const g = mk(3.97, 0, -0.3);
    const pBox = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.7, 0.22), sigBody);
    pBox.position.set(0.42, 2.5, -0.1);
    sg.add(pBox);
    const pr = mk(2.65, 0.42, -0.22);
    const pg = mk(2.3, 0.42, -0.22);
    group.add(sg);
    b.solid(sx, GY, sz, 0.22, 4.5, 0.22, "traffic signal");
    sList.push({ r, a, g, pg, pr });
  }

  // Commercial buildings surrounding the neighbourhood
  const blds: [number, number, number, number, number, number][] = [
    [-44, -55, 20, 18, 34, 0], [-19, -56, 22, 20, 46, 1], [8, -55, 22, 18, 28, 2], [35, -56, 20, 20, 40, 3],
    [-42, 59, 22, 22, 32, 2], [-14, 61, 24, 22, 48, 4], [14, 59, 22, 20, 36, 5], [42, 61, 20, 22, 44, 1],
    [72, -8, 20, 20, 42, 4], [72, 12, 20, 14, 30, 5],
  ];
  for (const [cx, cz, w, d, h, fi] of blds) {
    b.box(m[`facade${fi % 6}`], w, h + 0.4, d, cx, GY + h / 2, cz, { group: G, shadow: true });
    // The walls, with the piers and the shopfront that stand out towards the campus
    const out = Math.abs(cx) > 60 ? 0.4 : 1.0;
    b.solid(cx - (Math.abs(cx) > 60 ? out / 2 : 0), GY, cz - (Math.abs(cx) > 60 ? 0 : (Math.sign(cz) * out) / 2), w + (Math.abs(cx) > 60 ? out : 0.1), h, d + (Math.abs(cx) > 60 ? 0.1 : out), "building");
    b.box(m.concrete, w + 0.5, 0.6, d + 0.5, cx, GY + h + 0.5, cz, { group: G });
    b.box(m.concrete, w * 0.26, 3.0, d * 0.26, cx - w * 0.2, GY + h + 2.3, cz - d * 0.15, { group: G });
    b.cyl(m.plasticLight, 1.1, 1.1, 2.1, cx + w * 0.22, GY + h + 1.85, cz + d * 0.2, { group: G });
    // Depth on the faces towards the campus: floor bands, corner piers, balconies and a parapet
    const faceX = Math.abs(cx) > 60;
    const s = faceX ? -Math.sign(cx) : -Math.sign(cz);
    const wide = faceX ? d : w;
    const at = (along: number, y: number, out: number, len: number, high: number, deep: number, mat: THREE.Material) =>
      faceX
        ? b.box(mat, deep, high, len, cx + s * (w / 2 + out), GY + y, cz + along, { group: G })
        : b.box(mat, len, high, deep, cx + along, GY + y, cz + s * (d / 2 + out), { group: G });
    for (const e of [-1, 1]) at(e * (wide / 2 - 0.6), h / 2, 0.12, 1.2, h, 0.5, m.concrete);
    for (let y = 6; y < h - 1; y += 3) at(0, y, 0.1, wide - 2.4, 0.22, 0.42, m.concrete);
    if (fi % 2 === 0) {
      for (let y = 9; y < h - 3; y += 3) {
        for (const e of [-0.27, 0.27]) {
          at(e * wide, y, 0.62, 3.4, 0.14, 1.3, m.concrete);
          at(e * wide, y + 0.55, 1.22, 3.4, 0.95, 0.06, m.glassDark);
        }
      }
    } else {
      for (let k = -2; k <= 2; k++) at((k * (wide - 4)) / 5, h / 2 + 2.5, 0.16, 0.35, h - 5, 0.55, m.concrete);
    }
  }
  // Ground-floor shopfronts & glowing retail fascia signs
  const shops: [string, string][] = [
    ["24H PHARMACY", "#15803d"], ["CITY CAFE", "#9a3412"], ["BOOK STORE", "#1d4ed8"], ["FRESH MART", "#0f766e"],
    ["MOBILES", "#4338ca"], ["FOOD COURT", "#b91c1c"], ["FASHION HUB", "#6d28d9"], ["SWEETS & BAKERY", "#a16207"],
  ];
  // Lit shop interiors behind the glass: shelves of goods with ceiling lights
  const shopWindow = [0, 1].map((k) => {
    const [c, cx2] = makeCanvas(1024, 256);
    const g = cx2.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, "#fff3d8");
    g.addColorStop(0.16, "#cdbb9c");
    g.addColorStop(1, "#5b5247");
    cx2.fillStyle = g;
    cx2.fillRect(0, 0, 1024, 256);
    let n = 17 + k * 40;
    const rnd = () => ((n = (n * 16807) % 2147483647) - 1) / 2147483646;
    for (let row = 0; row < 3; row++) {
      const y = 92 + row * 54;
      for (let x = 14; x < 1010; ) {
        const gw = 5 + rnd() * 9;
        const gh = 12 + rnd() * 24;
        cx2.fillStyle = `hsl(${rnd() * 360} ${14 + rnd() * 26}% ${26 + rnd() * 34}%)`;
        if (rnd() > 0.12) cx2.fillRect(x, y - gh, gw, gh);
        x += gw + 3;
      }
      cx2.fillStyle = "#3d352b";
      cx2.fillRect(0, y, 1024, 6);
    }
    // Glass darkens towards the street
    const shade = cx2.createLinearGradient(0, 0, 0, 256);
    shade.addColorStop(0, "rgba(16,26,36,0.18)");
    shade.addColorStop(1, "rgba(16,26,36,0.62)");
    cx2.fillStyle = shade;
    cx2.fillRect(0, 0, 1024, 256);
    cx2.fillStyle = "#23262b";
    for (let x = 0; x <= 1024; x += 256) cx2.fillRect(x - 5, 0, 10, 256);
    cx2.fillStyle = "rgba(190,215,235,0.16)";
    cx2.beginPath();
    cx2.moveTo(120, 0); cx2.lineTo(330, 0); cx2.lineTo(200, 256); cx2.lineTo(-10, 256);
    cx2.moveTo(700, 0); cx2.lineTo(780, 0); cx2.lineTo(650, 256); cx2.lineTo(570, 256);
    cx2.fill();
    const map = toTex(c);
    map.wrapS = map.wrapT = THREE.ClampToEdgeWrapping;
    const mat = new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 0.3, roughness: 0.16, metalness: 0.1, envMapIntensity: 0.9 });
    extraMats.push(mat);
    shopGlow.push(mat);
    return mat;
  });
  shops.forEach(([name, col], i) => {
    const spec = blds[i % blds.length];
    if (Math.abs(spec[0]) > 60) return;
    const [cx, cz, w, d] = [spec[0], spec[1], spec[2], spec[3]];
    const frontZ = cz < 0 ? cz + d / 2 + 0.4 : cz - d / 2 - 0.4;
    const rot = cz < 0 ? 0 : Math.PI;
    const p = new Placer({ b, mats }, cx, GY, frontZ, rot, G);
    p.box(m.plasticDark, w * 0.88, 4.1, 0.5, 0, 2.05, 0.25);
    p.screen(shopWindow[i % 2], w * 0.84, 3.2, 0, 1.65, 0.53);
    const sm = mats.sign(name, undefined, { bg: col, logo: false, fs: 0.85 });
    p.box(m.plasticDark, w * 0.78, 1.0, 0.1, 0, 4.5, 0.5);
    p.screen(sm, w * 0.75, 0.9, 0, 4.5, 0.56);
  });

  // The simple shapes stay hidden unless the realistic models fail to load.
  const fallbackCars: THREE.Object3D[] = [];
  const fallbackTrees: THREE.Object3D[] = [];
  for (const mesh of b.finalize(group)) {
    if (mesh.userData.batch === FALLBACK_CAR) fallbackCars.push(mesh);
    else if (mesh.userData.batch === FALLBACK_TREE) fallbackTrees.push(mesh);
  }

  // Moving cars on South Main Road (left-hand traffic)
  const moving: { group: THREE.Group; dir: number; x: number; speed: number; body: Collider; held: number }[] = [];
  const placeBody = (c: (typeof moving)[number]): void => {
    const z = c.group.position.z;
    c.body.min.set(c.x - CAR_HALF, GY - 0.2, z - CAR_SIDE);
    c.body.max.set(c.x + CAR_HALF, GY + 1.45, z + CAR_SIDE);
  };
  const movingSpecs: [number, number, number, number, boolean][] = [
    [-42, 1, 29.5, 0xd63b2f, false],
    [18, 1, 29.5, 0xf1f3f5, true],
    [44, -1, 36.5, 0x2d5ea8, false],
    [-16, -1, 36.5, 0xeab308, false],
    [-170, 1, 29.5, 0xd8dadd, false],
    [210, -1, 36.5, 0x7a1f1f, false],
    [150, 1, 29.5, 0x8a8f94, false],
    [-230, -1, 36.5, 0x1f4d3a, true],
  ];
  const movingModels: [CarModel, number][] = [
    ["sedan", 0xd8dadd],
    ["suv", 0xffffff],
    ["hatch", 0x2a5fa3],
    ["compact", 0xc9382f],
    ["wagon", 0x54606b],
    ["sedan", 0x7a1f1f],
    ["van", 0xe4e6e8],
    ["hatch", 0x2f5f4c],
  ];
  movingSpecs.forEach(([x0, dir, laneZ, col, suv]) => {
    const parts = new Map<THREE.Material, THREE.BufferGeometry[]>();
    emitCarLocal(
      (geo, mat, lx, ly, lz, rx = 0, ry = 0, rz = 0) => {
        geo.rotateZ(rz || 0);
        geo.rotateX(rx || 0);
        geo.rotateY(ry || 0);
        geo.translate(lx, ly, lz);
        let arr = parts.get(mat);
        if (!arr) {
          arr = [];
          parts.set(mat, arr);
        }
        arr.push(geo.index ? geo.toNonIndexed() : geo);
      },
      col,
      suv
    );
    const cg = new THREE.Group();
    for (const [mat, geos] of parts) {
      let total = 0;
      for (const g of geos) total += g.getAttribute("position").count;
      const pos = new Float32Array(total * 3);
      const norm = new Float32Array(total * 3);
      const uv = new Float32Array(total * 2);
      let o = 0;
      for (const g of geos) {
        const p = g.getAttribute("position");
        const n = g.getAttribute("normal");
        const u = g.getAttribute("uv");
        for (let k = 0; k < p.count; k++) {
          pos[(o + k) * 3] = p.getX(k);
          pos[(o + k) * 3 + 1] = p.getY(k);
          pos[(o + k) * 3 + 2] = p.getZ(k);
          norm[(o + k) * 3] = n ? n.getX(k) : 0;
          norm[(o + k) * 3 + 1] = n ? n.getY(k) : 1;
          norm[(o + k) * 3 + 2] = n ? n.getZ(k) : 0;
          uv[(o + k) * 2] = u ? u.getX(k) : 0;
          uv[(o + k) * 2 + 1] = u ? u.getY(k) : 0;
        }
        o += p.count;
        g.dispose();
      }
      const merged = new THREE.BufferGeometry();
      merged.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      merged.setAttribute("normal", new THREE.BufferAttribute(norm, 3));
      merged.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
      const mesh = new THREE.Mesh(merged, mat);
      mesh.castShadow = true;
      fallbackCars.push(mesh);
      cg.add(mesh);
    }
    cg.rotation.y = dir === 1 ? Math.PI / 2 : -Math.PI / 2;
    cg.position.set(x0, GY, laneZ);
    group.add(cg);
    const body: Collider = { min: new THREE.Vector3(), max: new THREE.Vector3(), enabled: true, label: "moving car" };
    cg.userData.moving = true;
    moving.push({ group: cg, dir, x: x0, speed: 8, body, held: 0 });
    placeBody(moving[moving.length - 1]);
  });

  const street = new StreetModels();
  group.add(street.group);
  for (const o of [...fallbackCars, ...fallbackTrees]) o.visible = false;
  const loaded = { cars: false, trees: false };
  let loadingModels: Promise<boolean> | null = null;
  const loadModels = (more: TreeSpot[]): Promise<boolean> => {
    if (loadingModels) return loadingModels;
    const attempt = async (what: "cars" | "trees", simple: THREE.Object3D[], run: () => Promise<void>) => {
      if (loaded[what]) return;
      try {
        await run();
        loaded[what] = true;
      } catch (error) {
        console.warn(`Street models unavailable: ${what}`, error);
      }
      for (const o of simple) o.visible = !loaded[what];
    };
    const cars: CarSpot[] = [
      ...parked.map(([x, z, rotY], i) => ({ model: parkedModels[i][0], tint: parkedModels[i][1], x, z, rotY })),
      ...moving.map((c, i) => ({ model: movingModels[i][0], tint: movingModels[i][1], parent: c.group })),
    ];
    loadingModels = Promise.all([
      attempt("cars", fallbackCars, () => street.loadCars(cars, GY)),
      attempt("trees", fallbackTrees, () => street.loadTrees([...treeSpots.map(([x, z, s]) => ({ x, z, s: s * 0.92 })), ...more], GY)),
    ]).then(() => {
      loadingModels = null;
      return loaded.cars && loaded.trees;
    });
    return loadingModels;
  };

  const hooks: { horn?: () => void } = {};
  let cycleTime = 13; // start with pedestrian crossing active so visitors see it
  let pedGo = true;
  let vehGo = false;
  let phase: "VEH_GREEN" | "VEH_AMBER" | "PED_WALK" = "PED_WALK";

  return {
    group,
    setTufts: greenery.setTufts,
    colliders: b.colliders,
    seats,
    traffic: moving.map((c) => c.body),
    update: (dt: number, t: number, people: THREE.Vector3[]) => {
      greenery.update(t);
      cycleTime = (cycleTime + dt) % 28;
      pedGo = cycleTime >= 12.5 && cycleTime < 18.5;
      vehGo = cycleTime < 9;
      phase = cycleTime < 9 ? "VEH_GREEN" : cycleTime < 12 ? "VEH_AMBER" : "PED_WALK";
      for (const s of sList) {
        s.r.material = phase === "PED_WALK" ? onRed : offRed;
        s.a.material = phase === "VEH_AMBER" ? onAmber : offAmber;
        s.g.material = phase === "VEH_GREEN" ? onGreen : offGreen;
        s.pg.material = pedGo ? onGreen : offGreen;
        s.pr.material = pedGo ? offRed : onRed;
      }
      moving.forEach((c, idx) => {
        // Town speed past the bank, faster on the open road and the bridge
        const maxSpeed = (Math.abs(c.x) > 90 ? 15 : 8.5) + (idx % 4) * 0.5;
        const stopX = c.dir === 1 ? -4.8 : 4.8;
        const dLine = (stopX - c.x) * c.dir;
        let target = maxSpeed;
        if (!vehGo && dLine > 0 && dLine < 26) target = dLine < 0.9 ? 0 : Math.min(maxSpeed, dLine * 0.9);
        for (let j = 0; j < moving.length; j++) {
          if (j === idx || moving[j].dir !== c.dir) continue;
          const gap = (moving[j].x - c.x) * c.dir;
          if (gap > 0 && gap < 11) target = Math.min(target, Math.max(0, (gap - 6.6) * 2.4));
        }
        // Drivers brake for anyone in their lane, and never roll into them.
        let clear = Infinity;
        for (let k = 0; k < people.length; k++) {
          const p = people[k];
          if (p.y > GY + 1.2 || Math.abs(p.z - c.group.position.z) > CAR_SIDE + 0.36) continue;
          const ahead = (p.x - c.x) * c.dir;
          if (ahead < CAR_HALF - 0.1) continue; // beside or behind the car
          const gap = Math.max(0, ahead - CAR_HALF - 0.35);
          if (gap < clear) clear = gap;
          if (k === 0 && gap < 1.6 && (c.held += dt) > 2.5) {
            c.held = -7;
            hooks.horn?.();
          }
        }
        if (clear < 14) target = Math.min(target, clear < 0.9 ? 0 : (clear - 0.7) * 1.1);
        else c.held = Math.min(0, c.held);
        c.speed += (target - c.speed) * Math.min(1, dt * (clear < 14 ? 7 : 4));
        if (c.speed * dt > clear - 0.1) c.speed = 0;
        c.x += c.dir * c.speed * dt;
        street.roll(c.group, c.speed * dt);
        if (c.x > LOOP) c.x = -LOOP;
        if (c.x < -LOOP) c.x = LOOP;
        c.group.position.set(c.x, GY - drop(c.x, c.group.position.z), c.group.position.z);
        placeBody(c);
      });
      street.update(t);
      for (let i = 0; i < flags.length; i++) {
        flags[i].rotation.y = Math.sin(t * 2.1 + i * 1.3) * 0.2;
      }
    },
    hooks,
    pedestrianGo: () => pedGo,
    signalPhase: () => phase,
    loadModels,
    setLeafShadows: (on: boolean) => street.setLeafShadows(on),
    dispose: () => {
      street.dispose();
      greenery.dispose();
    },
    setSkyLight: (env: THREE.Texture | null, sky: number) => street.setSkyLight(env, sky),
    nightState: (day: boolean) => {
      street.setDay(day);
      for (const g of shopGlow) g.emissiveIntensity = day ? 0.3 : 1.15;
      pools.visible = !day;
      poolMat.uniforms.uOn.value = 0.42;
      for (const lm of lampBulbs) lm.emissiveIntensity = day ? 0 : 2.2;
      for (let i = 0; i < 6; i++) {
        const fm = m[`facade${i}`] as THREE.MeshStandardMaterial;
        if (fm && fm.emissiveMap) fm.emissiveIntensity = day ? 0.02 : 1.05;
      }
    },
  };
}
