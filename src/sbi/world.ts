import { Horizon, type HorizonLook, type SkyTime } from "./horizon";
import { HelpScreen } from "./helpscreen";
import * as THREE from "three";
import { GeometryBatcher, subtractRects, type Rect } from "./geometry";
import { buildMaterials, drawSbiLogo, makeCanvas, toTex, type MaterialLib } from "./materials";
import { SpatialHash, overlapsAt } from "./physics";
import { buildFacade, type Facade } from "./facade";
import { buildCity, GY, type CitySystem } from "./city";
import { ElevatorBank } from "./elevators";
import { NavSystem } from "./nav";
import { DESK } from "./manners";
import {
  Placer,
  brochureRack,
  ceilingCCTV,
  chequeBox,
  coffeeTable,
  execDesk,
  cabinetCredenza,
  atmMachine,
  cdmMachine,
  passbookKiosk,
  selfKiosk,
  tokenMachine,
  printerMFP,
  waterCooler,
  planter,
  fireExtinguisher,
  wallSign,
  hangingSign,
  exitSign,
  grabBars,
  taskChair,
  visitorChair,
  bench3Seat,
  sofa,
  workstation,
  placeCollider,
  SOUTH,
  NORTH,
  EAST,
  WEST,
} from "./props";
import { buildEntrance } from "./entrance";
import { buildUpstairs, SEA_WINDOW, type Place } from "./upstairs";
import type { Obstacle } from "./traffic";
import type { Job } from "../bank/staff";
import type { BranchEvents, Collider, Door, Hotspot, Seat, TourStop } from "./types";

export const GF_Y = 0;
export const FF_Y = 5.1;
export const BASE_GROUND = GY;
/** Middle of the writing desk in the hall. */
const WRITING = [2.6, -3.6] as const;
const BX0 = -19.8,
  BX1 = 19.8,
  BZ0 = -13.8,
  BZ1 = 11.8;

export interface StaffPost {
  x: number;
  y: number;
  z: number;
  rotY: number;
  state: "sit" | "type" | "idle" | "stand";
  style: "guide" | "suit" | "formal" | "security" | "manager";
  female?: boolean;
  waveOnApproach?: boolean;
  /** Their work, for the questions they answer. */
  job?: Job;
}

/** Something the visitor can take or use. */
export type Thing = "water" | "coffee" | "leaflets" | "forms";

export interface World {
  root: THREE.Group;
  mats: MaterialLib;
  sun: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  colliders: Collider[];
  spatial: SpatialHash;
  doors: Door[];
  interactables: THREE.Object3D[];
  hotspots: Hotspot[];
  /** Every chair, sofa and bench. */
  seats: Seat[];
  tourStops: TourStop[];
  elevators: ElevatorBank;
  city: CitySystem;
  helpScreen: HelpScreen;
  nav: NavSystem;
  staffPosts: StaffPost[];
  loungeSeats: { x: number; z: number; rotY: number }[];
  /** People who only sit there. */
  sitters: Place[];
  baseGround: number;
  serving: number;
  lastToken: number;
  myToken: number | null;
  horizon: Horizon;
  facade: Facade;
  /** Sets the sky, sun and lamps. Returns the haze the scene fog should use. */
  setSky: (time: SkyTime, rain: boolean) => HorizonLook;
  isDay: () => boolean;
  setInteriorLightsFull: (full: boolean) => void;
  issueToken: () => number;
  /** A token for another customer. */
  takeTicket: () => number;
  restore: (s: { serving: number; token: number | null; access: string[] }) => void;
  /** The areas the visitor may enter. */
  access: string[];
  /** Calls the visitor's token at once. */
  callToken: () => void;
  grant: (area: string) => void;
  hasAccess: (area: string) => boolean;
  canOpen: (d: Door) => boolean;
  tryDoor: (d: Door) => boolean;
  /** `others` are cars that nobody in the city drives: the visitor's, and models they added. */
  update: (dt: number, t: number, triggers: THREE.Vector3[], others?: Obstacle[]) => void;
}

interface Gap {
  at: number;
  w: number;
  h: number;
}

interface DoorSpec {
  id: string;
  label: string;
  type: "slide" | "hinge" | "vault";
  wallAxis: "x" | "z";
  fixed: number;
  at: number;
  y: number;
  w: number;
  h: number;
  mat: THREE.Material;
  double?: boolean;
  locked?: boolean;
  requiredAccess?: string;
  auto?: boolean;
  swing?: number;
}

interface TickCanvas {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  tex: THREE.CanvasTexture;
}

export function buildWorld(events: BranchEvents): World {
  const mats = buildMaterials();
  const m = mats.mats;
  const root = new THREE.Group();
  const b = new GeometryBatcher(mats.aoMat);
  const seats: Seat[] = [];
  const env = { b, mats, seats };
  const colliders: Collider[] = [];
  const doors: Door[] = [];
  const hotspots: Hotspot[] = [];
  const tourStops: TourStop[] = [];
  const staffPosts: StaffPost[] = [];
  const loungeSeats: { x: number; z: number; rotY: number }[] = [];
  const interactables: THREE.Object3D[] = [];
  const access = new Set<string>();
  let day = true;

  // ---------------- Core geometry helpers ----------------
  const boxSolid = (
    mat: THREE.Material,
    x0: number,
    x1: number,
    y0: number,
    y1: number,
    z0: number,
    z1: number,
    group: string,
    label = "wall",
    shadow = true,
    solid = true
  ) => {
    const w = x1 - x0,
      h = y1 - y0,
      d = z1 - z0;
    if (w <= 0.004 || h <= 0.004 || d <= 0.004) return;
    b.box(mat, w, h, d, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, { group, shadow });
    if (solid) b.solid((x0 + x1) / 2, y0, (z0 + z1) / 2, w, h, d, label);
  };

  const wallRunX = (zC: number, xA: number, xB: number, yB: number, yT: number, t: number, gaps: Gap[], mat: THREE.Material, group: string) => {
    const s = [...gaps].sort((a, c) => a.at - c.at);
    let cur = xA;
    for (const g of s) {
      const ga = Math.max(xA, g.at - g.w / 2),
        gb = Math.min(xB, g.at + g.w / 2);
      if (ga > cur) boxSolid(mat, cur, ga, yB, yT, zC - t / 2, zC + t / 2, group, "wall");
      if (yB + g.h < yT) boxSolid(mat, ga, gb, yB + g.h, yT, zC - t / 2, zC + t / 2, group, "lintel");
      cur = Math.max(cur, gb);
    }
    if (xB > cur) boxSolid(mat, cur, xB, yB, yT, zC - t / 2, zC + t / 2, group, "wall");
  };

  const wallRunZ = (xC: number, zA: number, zB: number, yB: number, yT: number, t: number, gaps: Gap[], mat: THREE.Material, group: string) => {
    const s = [...gaps].sort((a, c) => a.at - c.at);
    let cur = zA;
    for (const g of s) {
      const ga = Math.max(zA, g.at - g.w / 2),
        gb = Math.min(zB, g.at + g.w / 2);
      if (ga > cur) boxSolid(mat, xC - t / 2, xC + t / 2, yB, yT, cur, ga, group, "wall");
      if (yB + g.h < yT) boxSolid(mat, xC - t / 2, xC + t / 2, yB + g.h, yT, ga, gb, group, "lintel");
      cur = Math.max(cur, gb);
    }
    if (zB > cur) boxSolid(mat, xC - t / 2, xC + t / 2, yB, yT, cur, zB, group, "wall");
  };

  const flushSign = (w: number, h: number, mat: THREE.Material, wx: number, wy: number, wz: number, nx: number, nz: number, group: string, backingMat?: THREE.Material) => {
    const l = Math.hypot(nx, nz) || 1;
    const ux = nx / l,
      uz = nz / l;
    wallSign(env, w, h, mat, wx + ux * 0.044, wy, wz + uz * 0.044, Math.atan2(ux, uz), group, backingMat);
  };

  const keyReader = (wx: number, wz: number, nx: number, nz: number, y: number, grp: string) => {
    const p = new Placer(env, wx + nx * 0.032, y, wz + nz * 0.032, Math.atan2(nx, nz), grp);
    p.box(m.plasticDark, 0.11, 0.17, 0.05, 0, 0, 0);
    p.box(m.greenGlow, 0.06, 0.02, 0.054, 0, 0.05, 0);
  };

  const placeSafe = (x: number, y: number, z: number, w: number, d: number, h: number, build: (nx: number, nz: number) => void) => {
    const ok = (tx: number, tz: number) => {
      for (const c of b.colliders) {
        if (c.isDoor) continue;
        if (y + h <= c.min.y + 0.05 || y >= c.max.y - 0.05) continue;
        if (tx + w / 2 > c.min.x + 0.02 && tx - w / 2 < c.max.x - 0.02 && tz + d / 2 > c.min.z + 0.02 && tz - d / 2 < c.max.z - 0.02) return false;
      }
      return true;
    };
    if (ok(x, z)) {
      build(x, z);
      return;
    }
    for (const r of [0.5, 0.9, 1.4]) {
      for (const [dx, dz] of [[r, 0], [-r, 0], [0, r], [0, -r], [r, r], [-r, -r], [r, -r], [-r, r]]) {
        if (ok(x + dx, z + dz)) {
          build(x + dx, z + dz);
          return;
        }
      }
    }
  };

  // ---------------- Doors (defined up top so used immediately after walls) ----------------
  const makeDoor = (o: DoorSpec): Door => {
    const wa = o.wallAxis;
    const cx = wa === "x" ? o.at : o.fixed;
    const cz = wa === "x" ? o.fixed : o.at;
    let apply: (t: number) => void;
    const reg: THREE.Object3D[] = [];

    if (o.type === "vault") {
      const pvg = new THREE.Group();
      pvg.position.set(cx, o.y, o.fixed + 0.235); // 5mm proud of wall front face (fixed + 0.1)
      const slab = new THREE.Mesh(new THREE.BoxGeometry(o.w - 0.04, o.h - 0.04, 0.26), o.mat);
      slab.position.y = o.h / 2;
      slab.castShadow = true;
      pvg.add(slab);
      const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.035, 10, 28), m.steelDark);
      wheel.position.set(0, o.h * 0.55, 0.16);
      pvg.add(wheel);
      for (let i = 0; i < 6; i++) {
        const sp = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.6, 0.025), m.steelDark);
        sp.position.copy(wheel.position);
        sp.rotation.z = (i * Math.PI) / 6;
        pvg.add(sp);
      }
      for (let i = 0; i < 4; i++) {
        for (const bx of [-o.w / 2 + 0.15, o.w / 2 - 0.15]) {
          const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.1, 8), m.chrome);
          bolt.rotation.x = Math.PI / 2;
          bolt.position.set(bx, 0.45 + i * 0.5, 0.15);
          pvg.add(bolt);
        }
      }
      pvg.traverse((ob) => {
        if ((ob as THREE.Mesh).isMesh) reg.push(ob);
      });
      root.add(pvg);
      b.box(m.steelDark, 4.6, 0.12, 0.2, o.at + 0.9, o.y + o.h + 0.12, o.fixed + 0.235, { group: "GF" });
      apply = (t) => {
        pvg.position.x = cx + t * 1.78;
      };
      // Tag all children via group marker
      pvg.traverse((ob) => (ob.userData.doorGroup = pvg));
      pvg.userData.doorGroup = pvg;
      (pvg as unknown as { __d: Door }).__d = null as unknown as Door;
      vaultPivots.push(pvg);
    } else if (o.type === "slide") {
      const g = new THREE.Group();
      g.position.set(cx, o.y, cz);
      root.add(g);
      slideGroups.push(g);
      const mk = (pw: number) => {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(wa === "x" ? pw : 0.06, o.h - 0.03, wa === "x" ? 0.06 : pw), o.mat);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        g.add(mesh);
        return mesh;
      };
      if (o.double) {
        const pl = mk(o.w / 2 - 0.02),
          pr = mk(o.w / 2 - 0.02);
        apply = (t) => {
          const sh = t * (o.w / 2 - 0.06);
          if (wa === "x") {
            pl.position.set(-(o.w / 4 - 0.01) - sh, o.h / 2, 0);
            pr.position.set(o.w / 4 - 0.01 + sh, o.h / 2, 0);
          } else {
            pl.position.set(0, o.h / 2, -(o.w / 4 - 0.01) - sh);
            pr.position.set(0, o.h / 2, o.w / 4 - 0.01 + sh);
          }
        };
      } else {
        const p1 = mk(o.w - 0.04);
        apply = (t) => {
          p1.position.y = o.h / 2;
          const off = t * (o.w - 0.06);
          if (wa === "x") p1.position.x = off;
          else p1.position.z = off;
        };
      }
      g.traverse((ob) => {
        if ((ob as THREE.Mesh).isMesh) reg.push(ob);
      });
    } else {
      const px = wa === "x" ? o.at - o.w / 2 : o.fixed,
        pz = wa === "x" ? o.fixed : o.at - o.w / 2;
      const pivot = new THREE.Group();
      pivot.position.set(px, o.y, pz);
      root.add(pivot);
      hingePivots.push(pivot);
      const leaf = new THREE.Mesh(new THREE.BoxGeometry(wa === "x" ? o.w - 0.03 : 0.06, o.h - 0.03, wa === "x" ? 0.06 : o.w - 0.03), o.mat);
      leaf.position.set(wa === "x" ? (o.w - 0.03) / 2 : 0, o.h / 2, wa === "x" ? 0 : (o.w - 0.03) / 2);
      leaf.castShadow = true;
      leaf.receiveShadow = true;
      pivot.add(leaf);
      const hd = new THREE.Mesh(new THREE.BoxGeometry(wa === "x" ? 0.2 : 0.03, 0.035, wa === "x" ? 0.03 : 0.2), m.chrome);
      hd.position.set(wa === "x" ? o.w - 0.2 : 0.045, 1.05, wa === "x" ? 0.045 : o.w - 0.2);
      pivot.add(hd);
      const hd2 = hd.clone();
      if (wa === "x") hd2.position.z = -0.045;
      else hd2.position.x = -0.045;
      pivot.add(hd2);
      reg.push(leaf);
      const swing = o.swing ?? 1;
      apply = (t) => {
        pivot.rotation.y = swing * t * 1.62;
      };
    }

    const colW = wa === "x" ? o.w : 0.16,
      colD = wa === "x" ? 0.16 : o.w;
    const collider: Collider = {
      min: new THREE.Vector3(cx - colW / 2, o.y, cz - colD / 2),
      max: new THREE.Vector3(cx + colW / 2, o.y + o.h, cz + colD / 2),
      enabled: true,
      isDoor: true,
      label: o.label,
    };
    colliders.push(collider);
    const d: Door = {
      id: o.id,
      label: o.label,
      type: o.type,
      center: new THREE.Vector3(cx, o.y, cz),
      w: o.w,
      h: o.h,
      axis: wa,
      collider,
      locked: o.locked ?? false,
      requiredAccess: o.requiredAccess,
      auto: o.auto ?? true,
      open: 0,
      target: 0,
      speed: o.type === "vault" ? 1.3 : 2.2,
      apply,
    };
    apply(0);
    for (const mm of reg) {
      mm.userData.door = d;
      interactables.push(mm);
    }
    doors.push(d);
    return d;
  };

  const slideGroups: THREE.Group[] = [];
  const slideMeshes: { mesh: THREE.Mesh; group: THREE.Group }[] = [];
  const hingePivots: THREE.Group[] = [];
  const hingeMeshes: { mesh: THREE.Mesh; pivot: THREE.Group }[] = [];
  const vaultPivots: THREE.Group[] = [];
  void slideGroups;
  void slideMeshes;
  void hingePivots;
  void hingeMeshes;
  void vaultPivots;

  // Simpler explicit tracking: record interactable meshes per door via doBefore counter
  // (Handled cleanly below via makeDoor returning Door and doorMeshIds map.)

  // ---------------- Lights ----------------
  const hemi = new THREE.HemisphereLight(0xd7e8ff, 0x8f8372, 1.25);
  root.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff0d8, 2.8);
  sun.position.set(42, 55, 36);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -36;
  sun.shadow.camera.right = 36;
  sun.shadow.camera.top = 36;
  sun.shadow.camera.bottom = -36;
  sun.shadow.camera.near = 5;
  sun.shadow.camera.far = 160;
  sun.shadow.bias = -0.0003;
  // The shadow camera spans 72 m, so a texel is ~7 cm at phone sizes: too small
  // a normal bias lets moving cars shimmer and tremble with acne. 0.08 keeps
  // contact shadows grounded without visible peter-panning at this scale.
  sun.shadow.normalBias = 0.08;
  root.add(sun, sun.target);

  const intLights: THREE.PointLight[] = [];
  const addInt = (x: number, y: number, z: number, intensity: number) => {
    const l = new THREE.PointLight(0xffe2b8, intensity, 25, 1.7);
    l.position.set(x, y, z);
    root.add(l);
    intLights.push(l);
  };
  const dayIntens = [38, 30, 30, 24, 24, 22, 26, 20, 50, 44, 32, 27];
  const nightIntens = [90, 58, 58, 52, 52, 38, 46, 34, 76, 64, 46, 38];
  addInt(0, 4.2, 4.5, 28);
  addInt(-11, 4.1, -1, 18);
  addInt(11, 4.1, -1, 18);
  addInt(-8, 4.1, 8.5, 16);
  addInt(8, 4.1, 8.5, 16);
  addInt(-16, 3.8, -1.5, 12);
  addInt(15, 4.0, -1, 14);
  addInt(0, 3.5, -11, 10);
  addInt(0, 8.3, -1, 24);
  addInt(10, 8.3, 2, 20);
  addInt(-9.6, 8.3, -11, 14);
  addInt(-13, 8.3, -1.5, 12);

  const nightSpots: THREE.SpotLight[] = [];
  const mkSpot = (x: number, y: number, z: number, tx: number, ty: number, tz: number) => {
    const s = new THREE.SpotLight(0xffe1ad, 0, 50, 0.78, 0.55, 1.3);
    s.position.set(x, y, z);
    s.target.position.set(tx, ty, tz);
    root.add(s, s.target);
    nightSpots.push(s);
  };
  mkSpot(-9, GY + 1.4, 22, -4, 6, 12);
  mkSpot(9, GY + 1.4, 22, 4, 6, 12);
  const porchLight = new THREE.PointLight(0xffe3b0, 0, 22, 1.4);
  porchLight.position.set(0, 4.8, 14.3);
  root.add(porchLight);

  // ---------------- Sky, sea and skyline ----------------
  const horizon = new Horizon(GY, (mats.mats.grass as THREE.MeshStandardMaterial).map);
  root.add(horizon.group);

  // ---------------- City ----------------
  const city = buildCity(mats);
  root.add(city.group);

  // ---------------- Slabs, roof & shafts ----------------
  const liftHole: Rect = { x0: -19.8, z0: -4.5, x1: -17.4, z1: 0.5 };
  const stairHole: Rect = { x0: -19.8, z0: -13.8, x1: -14.8, z1: -6.7 };
  const atriumHole: Rect = { x0: -4.0, z0: 1.5, x1: 4.0, z1: 7.5 };
  const gfHoles = [liftHole];
  for (const r of subtractRects({ x0: BX0, z0: BZ0, x1: BX1, z1: BZ1 }, gfHoles)) {
    boxSolid(m.floorTile, r.x0, r.x1, GY, 0, r.z0, r.z1, "GF", "GF floor");
  }
  boxSolid(m.concreteDark, -19.8, -17.4, GY, -0.12, -4.5, 0.5, "GF", "lift pit floor", false);

  for (const r of subtractRects({ x0: BX0, z0: BZ0, x1: BX1, z1: BZ1 }, [liftHole, stairHole, atriumHole])) {
    const w = r.x1 - r.x0,
      d = r.z1 - r.z0,
      cx = (r.x0 + r.x1) / 2,
      cz = (r.z0 + r.z1) / 2;
    b.box(m.ceiling, w, 0.21, d, cx, 4.955, cz, { group: "FF", shadow: true });
    b.box(m.floorTile, w, 0.04, d, cx, 5.08, cz, { group: "FF", shadow: false });
    b.solid(cx, 4.85, cz, w, 0.25, d, "FF slab");
  }

  const skylight: Rect = { x0: -3.2, z0: 2.3, x1: 3.2, z1: 6.7 };
  for (const r of subtractRects({ x0: -20.2, z0: -14.2, x1: 20.2, z1: 12.2 }, [skylight])) {
    b.box(m.concrete, r.x1 - r.x0, 0.35, r.z1 - r.z0, (r.x0 + r.x1) / 2, 9.175, (r.z0 + r.z1) / 2, { group: "FF", shadow: true });
    b.solid((r.x0 + r.x1) / 2, 9.0, (r.z0 + r.z1) / 2, r.x1 - r.x0, 0.35, r.z1 - r.z0, "roof slab");
  }
  b.box(m.glass, 6.4, 0.08, 4.4, 0, 9.12, 4.5, { group: "FF", shadow: false });
  for (let sx = -3.2; sx <= 3.21; sx += 1.6) b.box(m.steelDark, 0.08, 0.16, 4.4, sx, 9.15, 4.5, { group: "FF" });
  for (const sz of [2.3, 4.5, 6.7]) b.box(m.steelDark, 6.4, 0.16, 0.08, 0, 9.15, sz, { group: "FF" });

  boxSolid(m.concrete, -20.2, 20.2, 9.35, 10.35, -14.2, -13.75, "FF", "parapet");
  boxSolid(m.concrete, -20.2, 20.2, 9.35, 10.35, 11.75, 12.2, "FF", "parapet");
  boxSolid(m.concrete, -20.2, -19.75, 9.35, 10.35, -13.75, 11.75, "FF", "parapet");
  boxSolid(m.concrete, 19.75, 20.2, 9.35, 10.35, -13.75, 11.75, "FF", "parapet");
  for (const [rx, rz] of [[-12, -5], [-6, -9], [10, -4]] as [number, number][]) {
    b.box(m.steel, 2.4, 1.5, 1.6, rx, 10.1, rz, { group: "FF" });
    b.cyl(m.steelDark, 0.42, 0.42, 0.2, rx - 0.5, 10.95, rz, { group: "FF" });
    b.cyl(m.steelDark, 0.42, 0.42, 0.2, rx + 0.5, 10.95, rz, { group: "FF" });
  }

  // ---------------- Exterior walls, façade, porch, ramp ----------------
  const gfTop = 4.85;
  wallRunX(12.0, -20.2, -8.0, 0, gfTop, 0.4, [{ at: -16.5, w: 1.2, h: 2.2 }], m.wall, "GF");
  wallRunX(12.0, 8.0, 20.2, 0, gfTop, 0.4, [{ at: 16.0, w: 1.6, h: 2.5 }], m.wall, "GF");
  boxSolid(m.glass, -8.0, -2.2, 0, gfTop, 11.94, 12.06, "GF", "facade glass", false);
  boxSolid(m.glass, 2.2, 8.0, 0, gfTop, 11.94, 12.06, "GF", "facade glass", false);
  boxSolid(m.glass, -2.2, 2.2, 3.0, gfTop, 11.94, 12.06, "GF", "facade transom", false);
  for (const mx of [-8, -5.2, -2.2, 2.2, 5.2, 8]) b.box(m.steelDark, 0.12, gfTop, 0.22, mx, gfTop / 2, 12, { group: "GF" });
  b.box(m.steelDark, 16, 0.12, 0.22, 0, 3.0, 12, { group: "GF" });
  boxSolid(m.wall, -20.2, 20.2, 5.1, 8.95, 11.8, 12.2, "FF", "south FF wall");

  wallRunX(-14.0, -20.2, 20.2, 0, gfTop, 0.4, [], m.wall, "GF");
  wallRunX(-14.0, -20.2, 20.2, 5.1, 8.95, 0.4, [], m.wall, "FF");
  wallRunZ(-20.0, BZ0, BZ1, 0, gfTop, 0.4, [{ at: -5.7, w: 1.2, h: 2.2 }], m.wall, "GF");
  {
    // The premium lounge looks out to sea
    const { z0, z1, y0, y1 } = SEA_WINDOW;
    wallRunZ(-20.0, BZ0, BZ1, 5.1, 8.95, 0.4, [{ at: (z0 + z1) / 2, w: z1 - z0, h: y1 - 5.1 }], m.wall, "FF");
    boxSolid(m.wall, -20.2, -19.8, 5.1, y0, z0, z1, "FF", "window sill");
    b.box(m.marble, 0.5, 0.04, z1 - z0, -19.98, y0 + 0.02, (z0 + z1) / 2, { group: "FF" });
    boxSolid(m.glass, -20.03, -19.99, y0, y1, z0, z1, "FF", "sea window", false);
    for (let i = 0; i <= 3; i++) b.box(m.steelDark, 0.14, y1 - y0, 0.06, -20.0, (y0 + y1) / 2, z0 + ((z1 - z0) * i) / 3, { group: "FF" });
  }
  wallRunZ(20.0, BZ0, BZ1, 0, gfTop, 0.4, [{ at: -11.2, w: 1.2, h: 2.2 }], m.wall, "GF");
  wallRunZ(20.0, BZ0, BZ1, 5.1, 8.95, 0.4, [], m.wall, "FF");

  const facade = buildFacade(b, mats, GY);
  root.add(facade.group);
  const wrapBand = (y0: number, h: number, mat: THREE.Material) => {
    boxSolid(mat, -20.42, 20.42, y0, y0 + h, 12.2, 12.42, "FF", "band", false, false);
    boxSolid(mat, -20.42, 20.42, y0, y0 + h, -14.42, -14.2, "FF", "band", false, false);
    boxSolid(mat, -20.42, -20.2, y0, y0 + h, -14.2, 12.2, "FF", "band", false, false);
    boxSolid(mat, 20.2, 20.42, y0, y0 + h, -14.2, 12.2, "FF", "band", false, false);
  };
  wrapBand(4.85, 0.45, m.sbiBlue);
  wrapBand(5.3, 0.1, m.sbiGold);
  wrapBand(10.15, 0.24, m.sbiBlue);

  b.box(m.concrete, 16, 0.55, 4.2, 0, 5.675, 14.3, { group: "EXT" });
  b.box(m.sbiBlue, 16.1, 0.32, 4.25, 0, 5.24, 14.325, { group: "EXT" });
  for (const cx of [-5.8, 5.8]) {
    b.cyl(m.marble, 0.3, 0.34, 5.08, cx, 2.54, 13.35, { group: "EXT", solid: true });
    b.cyl(m.steelDark, 0.38, 0.38, 0.12, cx, 0.06, 13.35, { group: "EXT" });
  }
  for (const lx of [-4.5, 0, 4.5]) b.box(m.lightPanel, 1.3, 0.03, 0.45, lx, 5.385, 14.2, { group: "EXT", shadow: false });
  flushSign(15, 2.0, mats.sign("STATE BANK OF INDIA", "The Banker to Every Indian  •  Digital Flagship Branch", { logo: true, fs: 0.92 }), 0, 7.35, 12.33, 0, 1, "EXT");
  flushSign(6.4, 0.95, mats.sign("24 × 7 ATM", "Cash Deposit • Cheque Drop", { logo: true, fs: 0.8 }), 16, 3.6, 12.24, 0, 1, "EXT");

  boxSolid(m.marble, -7.5, 7.5, GY, 0, 12.2, 14.2, "GF", "porch");
  boxSolid(m.granite, -7.5, -2.4, GY, -0.3, 14.9, 15.25, "GF", "step");
  boxSolid(m.granite, -7.5, -2.4, GY, -0.15, 14.55, 14.9, "GF", "step");
  boxSolid(m.granite, -7.5, -2.4, GY, 0, 14.2, 14.55, "GF", "step");
  boxSolid(m.granite, 2.4, 7.5, GY, -0.3, 14.9, 15.25, "GF", "step");
  boxSolid(m.granite, 2.4, 7.5, GY, -0.15, 14.55, 14.9, "GF", "step");
  boxSolid(m.granite, 2.4, 7.5, GY, 0, 14.2, 14.55, "GF", "step");
  for (const [xa, xb] of [[-7.5, -2.4], [2.4, 7.5]]) {
    for (const [za, ty] of [[14.9, -0.3], [14.55, -0.15], [14.2, 0]] as [number, number][]) {
      b.box(m.sbiGold, xb - xa - 0.04, 0.006, 0.04, (xa + xb) / 2, ty + 0.003, za + 0.03, { group: "GF", shadow: false });
    }
  }
  {
    const zA = 14.2,
      zB = 19.6,
      run = zB - zA,
      rise = -GY,
      angle = Math.atan2(rise, run),
      len = Math.hypot(run, rise);
    const pg = new THREE.BoxGeometry(4.8, 0.12, len);
    pg.rotateX(angle);
    b.place(pg, m.granite, new THREE.Matrix4().makeTranslation(0, GY / 2 - 0.06, (zA + zB) / 2), "GF", false);
    pg.dispose();
    const N = 18;
    for (let k = 0; k < N; k++) {
      const z0 = zA + (k * run) / N,
        z1 = zA + ((k + 1) * run) / N,
        topY = -(rise * ((z0 + z1) / 2 - zA)) / run;
      b.solid(0, GY, (z0 + z1) / 2, 4.78, topY - GY, z1 - z0, "ramp surface");
    }
    for (const sideX of [-2.34, 2.34]) {
      for (let s = 0; s < 12; s++) {
        const zz0 = zA + (s * run) / 12,
          zz1 = zA + ((s + 1) * run) / 12,
          zz = (zz0 + zz1) / 2,
          gyH = -(rise * (zz - zA)) / run;
        b.box(m.chrome, 0.05, 0.045, zz1 - zz0 + 0.015, sideX, gyH + 0.92, zz, { group: "GF" });
        b.solid(sideX, gyH, zz, 0.06, 0.92, zz1 - zz0, "ramp rail");
      }
      for (let pz = zA + 0.25; pz < zB - 0.1; pz += 1.1) {
        const gyH = -(rise * (pz - zA)) / run;
        b.box(m.steel, 0.035, 0.9, 0.035, sideX, gyH + 0.45, pz, { group: "GF" });
      }
    }
    b.box(m.tactile, 4.0, 0.008, 0.45, 0, GY + 0.005, 20.0, { group: "GF", shadow: false });
  }

  // Entrance, exit doors on outer walls
  makeDoor({ id: "main_entry", label: "Main Entrance", type: "slide", wallAxis: "x", fixed: 12, at: 0, y: 0, w: 4.4, h: 3.0, mat: m.cabGlass, double: true, auto: true });
  makeDoor({ id: "atm_ext_door", label: "24×7 ATM Street Door", type: "slide", wallAxis: "x", fixed: 12, at: 16.0, y: 0, w: 1.6, h: 2.5, mat: m.cabGlass, double: true, auto: true });
  makeDoor({ id: "exit_south_w", label: "Emergency Fire Exit (South)", type: "hinge", wallAxis: "x", fixed: 12, at: -16.5, y: 0, w: 1.2, h: 2.2, mat: m.sbiBlueDark, swing: -1, auto: true });
  makeDoor({ id: "exit_west_stair", label: "Stairwell Emergency Exit", type: "hinge", wallAxis: "z", fixed: -20, at: -5.7, y: 0, w: 1.2, h: 2.2, mat: m.sbiBlueDark, swing: 1, auto: true });
  makeDoor({ id: "exit_east_staff", label: "Staff Fire Exit (East)", type: "hinge", wallAxis: "z", fixed: 20, at: -11.2, y: 0, w: 1.2, h: 2.2, mat: m.sbiBlueDark, swing: -1, auto: true });

  // ---------------- Stairwell, stairs & lift block ----------------
  wallRunZ(-14.7, BZ0, -4.7, 0, gfTop, 0.2, [{ at: -5.7, w: 1.4, h: 2.4 }], m.wall, "GF");
  wallRunZ(-14.7, BZ0, -4.7, 5.1, 8.95, 0.2, [{ at: -5.7, w: 1.4, h: 2.4 }], m.wall, "FF");
  boxSolid(m.wall, -19.8, -14.6, 0, gfTop, -4.7, -4.5, "GF", "stair south wall");
  boxSolid(m.wall, -19.8, -14.6, 5.1, 8.95, -4.7, -4.5, "FF", "stair south wall FF");
  makeDoor({ id: "stair_fire_gf", label: "Fire Staircase (Ground)", type: "slide", wallAxis: "z", fixed: -14.7, at: -5.7, y: 0, w: 1.4, h: 2.4, mat: m.sbiBlue, auto: true });
  makeDoor({ id: "stair_fire_ff", label: "Fire Staircase (First Floor)", type: "slide", wallAxis: "z", fixed: -14.7, at: -5.7, y: 5.1, w: 1.4, h: 2.4, mat: m.sbiBlue, auto: true });

  for (let i = 1; i <= 16; i++) {
    const z0 = -6.7 - i * 0.28,
      z1 = -6.7 - (i - 1) * 0.28,
      topY = i * 0.15;
    boxSolid(m.marble, -19.75, -17.35, 0, topY, z0, z1, "GF", "stair A tread");
    b.box(m.sbiGold, 2.36, 0.006, 0.04, -18.55, topY + 0.003, z1 - 0.025, { group: "GF", shadow: false });
  }
  boxSolid(m.marble, -19.8, -14.8, 0, 2.55, BZ0, -11.18, "GF", "half landing");
  for (let j = 1; j <= 16; j++) {
    const z0 = -11.18 + (j - 1) * 0.28,
      z1 = -11.18 + j * 0.28,
      topY = 2.55 + j * 0.15;
    boxSolid(m.marble, -17.25, -14.85, 0, topY, z0, z1, "GF", "stair B tread");
    b.box(m.sbiGold, 2.36, 0.006, 0.04, -16.05, topY + 0.003, z0 + 0.025, { group: "GF", shadow: false });
  }
  const railSeg = (x: number, y0: number, y1: number, z0: number, z1: number, grp: string) => {
    const dz = z1 - z0,
      dy = y1 - y0,
      len = Math.hypot(dz, dy),
      ang = Math.atan2(dy, dz);
    const p = new Placer(env, x, (y0 + y1) / 2, (z0 + z1) / 2, 0, grp);
    p.box(m.chrome, 0.05, 0.045, len, 0, 0, 0, -ang);
  };
  railSeg(-17.3, 1.0, 3.4, -6.7, -11.18, "GF");
  railSeg(-17.3, 3.55, 5.95, -11.18, -6.7, "FF");
  railSeg(-19.62, 1.0, 3.4, -6.7, -11.18, "GF");
  railSeg(-19.62, 3.55, 5.95, -11.18, -6.7, "FF");
  for (const [px, pz, py, grp] of [
    [-17.3, -6.7, 0, "GF"], [-17.3, -8.94, 1.2, "GF"], [-17.3, -11.18, 2.55, "GF"], [-17.3, -13.4, 2.55, "GF"],
    [-17.3, -11.18, 2.55, "FF"], [-17.3, -8.94, 3.75, "FF"], [-17.3, -6.7, 5.1, "FF"],
  ] as [number, number, number, string][]) {
    b.box(m.steelDark, 0.04, 0.95, 0.04, px, py + 0.475, pz, { group: grp });
  }
  flushSign(3.4, 1.3, mats.sign("FIRE STAIRCASE", "Emergency Exit • Ground Floor & First Floor", { bg: "#15803d", logo: false, fs: 0.68 }), -14.6, 2.2, -3.6, 1, 0, "GF");

  const balustrade = (axis: "x" | "z", fixed: number, a: number, len: number, y: number, group: string) => {
    const n = Math.max(2, Math.round(len / 1.2));
    for (let i = 0; i <= n; i++) {
      const t = i / n,
        px = axis === "x" ? a + len * t : fixed,
        pz = axis === "x" ? fixed : a + len * t;
      b.box(m.steelDark, 0.06, 1.04, 0.06, px, y + 0.52, pz, { group });
    }
    if (axis === "x") {
      b.box(m.chrome, len, 0.05, 0.06, a + len / 2, y + 1.06, fixed, { group });
      b.box(m.glass, len, 0.9, 0.018, a + len / 2, y + 0.5, fixed, { group, shadow: false });
      b.solid(a + len / 2, y, fixed, len, 1.1, 0.09, "balustrade");
    } else {
      b.box(m.chrome, 0.06, 0.05, len, fixed, y + 1.06, a + len / 2, { group });
      b.box(m.glass, 0.018, 0.9, len, fixed, y + 0.5, a + len / 2, { group, shadow: false });
      b.solid(fixed, y, a + len / 2, 0.09, 1.1, len, "balustrade");
    }
  };
  balustrade("x", -6.58, -19.78, 2.46, FF_Y, "FF");
  balustrade("z", -4.1, 1.52, 5.96, FF_Y, "FF");
  balustrade("z", 4.1, 1.52, 5.96, FF_Y, "FF");
  balustrade("x", 1.6, -3.96, 7.92, FF_Y, "FF");
  balustrade("x", 7.4, -3.96, 7.92, FF_Y, "FF");

  for (const [za, zb] of [[-4.5, -4.0], [-2.8, -1.4], [-0.2, 0.5]] as [number, number][]) {
    boxSolid(m.marble, -17.6, -17.4, 0, gfTop, za, zb, "GF", "lift pier");
    boxSolid(m.marble, -17.6, -17.4, 5.1, 8.95, za, zb, "FF", "lift pier FF");
  }
  for (const cz of [-3.4, -0.8]) {
    boxSolid(m.marble, -17.6, -17.4, 2.3, 5.1, cz - 0.6, cz + 0.6, "FF", "lift lintel");
    boxSolid(m.marble, -17.6, -17.4, 7.4, 8.95, cz - 0.6, cz + 0.6, "FF", "lift lintel FF");
    boxSolid(m.steel, -17.62, -17.4, -0.08, 0, cz - 0.6, cz + 0.6, "GF", "lift sill G");
    boxSolid(m.steel, -17.62, -17.4, 5.02, 5.1, cz - 0.6, cz + 0.6, "FF", "lift sill FF");
  }
  boxSolid(m.concrete, -19.8, -17.6, 0, 8.95, -2.3, -1.9, "FF", "shaft divider");
  boxSolid(m.concrete, -19.8, -17.6, -0.05, 8.95, 0.3, 0.5, "FF", "shaft south wall");

  const elevators = new ElevatorBank(m.steel);
  root.add(elevators.group);
  for (const c of elevators.colliders) colliders.push(c);
  for (const [z, y, grp] of [[-4.25, 1.15, "GF"], [0.15, 1.15, "GF"], [-4.25, 6.25, "FF"], [0.15, 6.25, "FF"]] as [number, number, string][]) {
    const p = new Placer(env, -17.395, y, z, EAST, grp);
    p.box(m.steelDark, 0.15, 0.28, 0.018, 0, 0, 0);
    p.box(m.blueGlow, 0.07, 0.07, 0.022, 0, 0.03, 0);
  }
  flushSign(3.4, 0.45, mats.sign("LIFTS • ELEVATORS", "Ground (G) & First Floor (1)", { logo: true, fs: 0.72 }), -17.4, 3.45, -1.6, 1, 0, "GF");

  // ---------------- GF North Row walls & fixtures ----------------
  wallRunX(-8.6, -14.6, -4.9, 0, gfTop, 0.2, [
    { at: -13.0, w: 1.05, h: 2.2 },
    { at: -9.7, w: 1.05, h: 2.2 },
    { at: -6.45, w: 1.25, h: 2.2 },
  ], m.wall, "GF");
  wallRunX(-8.6, -4.9, 4.9, 0, gfTop, 0.2, [{ at: 0, w: 1.6, h: 2.4 }], m.concrete, "GF");
  wallRunX(-8.6, 4.9, 16.4, 0, gfTop, 0.2, [{ at: 7.4, w: 1.2, h: 2.2 }], m.wall, "GF");
  wallRunZ(-11.3, BZ0, -8.7, 0, gfTop, 0.2, [], m.wall, "GF");
  wallRunZ(-8.1, BZ0, -8.7, 0, gfTop, 0.2, [], m.wall, "GF");
  wallRunZ(-4.7, BZ0, -8.7, 0, gfTop, 0.4, [], m.concrete, "GF");
  wallRunZ(4.7, BZ0, -8.7, 0, gfTop, 0.4, [], m.concrete, "GF");
  wallRunX(2.4, 16.4, 19.8, 0, gfTop, 0.2, [{ at: 18.1, w: 1.2, h: 2.2 }], m.wall, "GF");

  makeDoor({ id: "wc_men", label: "Men's Washroom", type: "hinge", wallAxis: "x", fixed: -8.6, at: -13.0, y: 0, w: 1.05, h: 2.2, mat: m.wood, swing: 1, auto: true });
  makeDoor({ id: "wc_women", label: "Women's Washroom", type: "hinge", wallAxis: "x", fixed: -8.6, at: -9.7, y: 0, w: 1.05, h: 2.2, mat: m.wood, swing: 1, auto: true });
  makeDoor({ id: "wc_access", label: "Accessible Washroom", type: "slide", wallAxis: "x", fixed: -8.6, at: -6.45, y: 0, w: 1.25, h: 2.2, mat: m.wood, auto: true });
  makeDoor({ id: "vault_door", label: "Strong Room / Vault", type: "vault", wallAxis: "x", fixed: -8.6, at: 0, y: 0, w: 1.6, h: 2.4, mat: m.steel, locked: true, requiredAccess: "vault", auto: true });
  makeDoor({ id: "staff_cash_door", label: "Staff Cash Office", type: "hinge", wallAxis: "x", fixed: -8.6, at: 7.4, y: 0, w: 1.2, h: 2.2, mat: m.sbiBlueDark, locked: true, requiredAccess: "staff", swing: 1, auto: true });
  makeDoor({ id: "staff_teller_gate", label: "Teller Staff Gate", type: "hinge", wallAxis: "x", fixed: 2.4, at: 18.1, y: 0, w: 1.2, h: 2.2, mat: m.sbiBlueDark, locked: true, requiredAccess: "staff", swing: -1, auto: true });
  keyReader(1.45, -8.5, 0, 1, 1.32, "GF");
  keyReader(8.5, -8.5, 0, 1, 1.32, "GF");

  flushSign(1.6, 0.42, mats.sign("MEN", undefined, { logo: false, fs: 0.85 }), -13.0, 2.62, -8.5, 0, 1, "GF");
  flushSign(1.6, 0.42, mats.sign("WOMEN", undefined, { logo: false, fs: 0.85 }), -9.7, 2.62, -8.5, 0, 1, "GF");
  flushSign(2.6, 0.44, mats.sign("ACCESSIBLE TOILET", "Divyangjan Friendly • Step-Free", { logo: false, fs: 0.65 }), -6.45, 2.66, -8.5, 0, 1, "GF");
  flushSign(3.0, 0.6, mats.sign("LOCKERS / VAULT", "Authorised Access Only • Dual-Key", { bg: "#8a1f2d", logo: true, fs: 0.72 }), 0, 3.25, -8.5, 0, 1, "GF");
  flushSign(3.2, 0.5, mats.sign("STAFF CASH OFFICE", "Authorised Personnel Only", { bg: "#8a1f2d", logo: false, fs: 0.7 }), 7.4, 3.0, -8.5, 0, 1, "GF");

  // Fixture helpers
  const placeWC = (x: number, z: number, rotY: number, group: string, floorY: number) => {
    const p = new Placer(env, x, floorY, z, rotY, group);
    p.box(m.whiteMatte, 0.42, 0.38, 0.5, 0, 0.19, -0.06);
    p.cyl(m.whiteMatte, 0.23, 0.2, 0.12, 0, 0.4, 0.04, 0, 0, 0, 16);
    p.cyl(m.glassDark, 0.15, 0.15, 0.02, 0, 0.455, 0.05);
    p.part(new THREE.TorusGeometry(0.2, 0.03, 8, 18), m.whiteMatte, 0, 0.47, 0.04, Math.PI / 2);
    p.box(m.whiteMatte, 0.42, 0.44, 0.2, 0, 0.6, -0.26);
    p.box(m.whiteMatte, 0.44, 0.03, 0.22, 0, 0.83, -0.26);
    p.cyl(m.chrome, 0.024, 0.024, 0.02, 0.1, 0.85, -0.26);
    placeCollider(env, x, floorY, z, rotY, 0.46, 0.72, 0.86, "WC");
  };
  const placeBasin = (x: number, z: number, rotY: number, group: string, floorY: number, accessible = false) => {
    const p = new Placer(env, x, floorY, z, rotY, group);
    p.cyl(m.whiteMatte, 0.28, 0.22, 0.14, 0, 0.8, 0.06, 0, 0, 0, 16);
    p.cyl(m.glassDark, 0.18, 0.18, 0.015, 0, 0.87, 0.08);
    p.cyl(m.chrome, 0.016, 0.016, 0.24, 0, 0.98, -0.08);
    p.box(m.chrome, 0.03, 0.03, 0.15, 0, 1.09, -0.02);
    if (!accessible) p.cyl(m.whiteMatte, 0.08, 0.1, 0.73, 0, 0.365, -0.02);
    else {
      p.box(m.chrome, 0.04, 0.08, 0.32, -0.2, 0.71, -0.04);
      p.box(m.chrome, 0.04, 0.08, 0.32, 0.2, 0.71, -0.04);
    }
    placeCollider(env, x, floorY, z, rotY, 0.56, 0.48, 1.0, "washbasin");
  };
  const mirrorOnWall = (wx: number, wy: number, wz: number, nx: number, nz: number, group: string) => {
    const l = Math.hypot(nx, nz) || 1;
    const ux = nx / l,
      uz = nz / l;
    const p = new Placer(env, wx + ux * 0.013, wy, wz + uz * 0.013, Math.atan2(ux, uz), group);
    p.box(m.chrome, 0.66, 0.86, 0.022, 0, 0, 0);
    p.screen(m.mirror, 0.6, 0.8, 0, 0, 0.012);
  };
  const placeUrinal = (x: number, z: number) => {
    const p = new Placer(env, x, 0, z, EAST, "GF");
    p.box(m.whiteMatte, 0.4, 0.66, 0.05, 0, 0.82, -0.12);
    p.cyl(m.whiteMatte, 0.18, 0.14, 0.4, 0, 0.68, 0.04, 0, 0, 0, 14);
    p.cyl(m.chrome, 0.018, 0.018, 0.55, 0, 0.25, -0.1);
    placeCollider(env, x, 0, z, EAST, 0.44, 0.3, 1.16, "urinal");
  };

  // GF Men's (clear X [-14.6,-11.4], Z [-13.8,-8.7])
  placeWC(-14.1, -13.42, SOUTH, "GF", 0);
  placeWC(-12.0, -13.42, SOUTH, "GF", 0);
  placeUrinal(-14.44, -10.9);
  placeUrinal(-14.44, -9.9);
  placeBasin(-11.65, -10.6, WEST, "GF", 0);
  placeBasin(-11.65, -12.0, WEST, "GF", 0);
  mirrorOnWall(-11.4, 1.62, -10.6, -1, 0, "GF");
  mirrorOnWall(-11.4, 1.62, -12.0, -1, 0, "GF");
  // GF Women's (clear X [-11.2,-8.2])
  placeWC(-10.5, -13.42, SOUTH, "GF", 0);
  placeWC(-8.6, -13.42, SOUTH, "GF", 0);
  placeBasin(-10.95, -10.5, EAST, "GF", 0);
  placeBasin(-10.95, -11.7, EAST, "GF", 0);
  mirrorOnWall(-11.2, 1.62, -10.5, 1, 0, "GF");
  mirrorOnWall(-11.2, 1.62, -11.7, 1, 0, "GF");
  // GF Accessible (clear X [-8.0,-4.9])
  placeWC(-7.62, -11.4, EAST, "GF", 0);
  grabBars(env, -7.97, 0, -12.25, EAST, "GF");
  placeBasin(-5.15, -11.4, WEST, "GF", 0, true);
  mirrorOnWall(-4.9, 1.5, -11.4, -1, 0, "GF");
  boxSolid(m.plasticLight, -7.0, -5.9, 0, 0.88, -13.77, -13.3, "GF", "baby shelf");

  // Vault lockers instanced (192 locker doors)
  {
    const doorMatrices: THREE.Matrix4[] = [];
    const handleMatrices: THREE.Matrix4[] = [];
    const pushBank = (cx: number, cz: number, rotY: number) => {
      const p = new Placer(env, cx, 0, cz, rotY, "GF");
      p.box(m.steelDark, 1.4, 2.24, 0.5, 0, 1.12, 0);
      p.box(m.steel, 1.42, 0.04, 0.52, 0, 2.26, 0);
      const base = new THREE.Matrix4().makeRotationY(rotY).setPosition(cx, 0, cz);
      for (let col = 0; col < 4; col++)
        for (let row = 0; row < 6; row++) {
          const lx = -0.51 + col * 0.34,
            ly = 0.25 + row * 0.35;
          doorMatrices.push(new THREE.Matrix4().makeTranslation(lx, ly, 0.258).premultiply(base));
          handleMatrices.push(new THREE.Matrix4().makeTranslation(lx + 0.1, ly, 0.275).premultiply(base));
        }
      placeCollider(env, cx, 0, cz, rotY, 1.42, 0.5, 2.3, "lockers");
      b.ao(cx, 0, cz, rotY === 0 ? 1.8 : 1.0, rotY === 0 ? 1.0 : 1.8);
    };
    for (const nx of [-3.62, -2.17, -0.72, 0.73, 2.18, 3.63]) pushBank(nx, -13.54, SOUTH);
    pushBank(4.23, -12.2, WEST);
    pushBank(4.23, -10.6, WEST);
    const inst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.31, 0.32, 0.024), m.steel, doorMatrices.length);
    doorMatrices.forEach((mt, i) => inst.setMatrixAt(i, mt));
    inst.instanceMatrix.needsUpdate = true;
    inst.receiveShadow = true;
    root.add(inst);
    const hg = new THREE.CylinderGeometry(0.014, 0.014, 0.03, 6);
    hg.rotateX(Math.PI / 2);
    const hInst = new THREE.InstancedMesh(hg, m.sbiGold, handleMatrices.length);
    handleMatrices.forEach((mt, i) => hInst.setMatrixAt(i, mt));
    hInst.instanceMatrix.needsUpdate = true;
    root.add(hInst);

    boxSolid(m.steel, -1.05, 1.05, 0.82, 0.86, -11.75, -10.85, "GF", "inspection table", true, false);
    for (const lx of [-0.95, 0.95])
      for (const lz of [-11.65, -10.95]) b.box(m.steelDark, 0.06, 0.82, 0.06, lx, 0.41, lz, { group: "GF" });
    b.solid(0, 0, -11.3, 2.1, 0.86, 0.9, "inspection table");
    visitorChair(env, -1.55, 0, -11.3, EAST, "GF");
    visitorChair(env, 1.55, 0, -11.3, WEST, "GF");
  }

  // Staff Cash Office interior
  for (const wx of [8.4, 10.6, 12.8, 15.0]) {
    workstation(env, wx, 0, -13.35, NORTH, "GF", 1.8);
    taskChair(env, wx, 0, -12.53, NORTH, "GF");
    staffPosts.push({ x: wx, y: 0, z: -12.53, rotY: NORTH, state: "type", style: "formal", female: staffPosts.length % 2 === 1, job: "cash" });
  }
  printerMFP(env, 5.27, 0, -11.2, EAST, "GF");
  printerMFP(env, 5.27, 0, -9.9, EAST, "GF");
  flushSign(2.2, 0.4, mats.sign("PRINT / SCAN", undefined, { logo: false, fs: 0.72 }), 4.9, 2.1, -10.5, 1, 0, "GF");
  boxSolid(m.wood, 19.0, 19.78, 0, 0.82, -10.0, -8.8, "GF", "currency sorting table");
  b.box(m.plasticDark, 0.5, 0.34, 0.42, 19.36, 1.0, -9.4, { group: "GF" });
  boxSolid(m.steelDark, 18.9, 19.78, 0, 1.25, -13.7, -12.55, "GF", "cash safe");

  // ---------------- Teller counters along East (customers stand at X~15.2) ----------------
  {
    b.box(m.wood, 1.0, 1.04, 10.8, 16.9, 0.52, -3.1, { group: "GF" });
    b.box(m.granite, 1.2, 0.06, 10.86, 16.9, 1.07, -3.1, { group: "GF" });
    for (let i = 0; i < 72; i++) b.box(m.woodDark, 0.02, 0.84, 0.05, 16.392, 0.56, -8.42 + i * 0.15, { group: "GF", shadow: false });
    b.box(m.steel, 0.05, 0.12, 10.8, 16.385, 0.06, -3.1, { group: "GF" });
    b.box(m.goldGlow, 0.02, 0.018, 10.8, 16.375, 1.015, -3.1, { group: "GF", shadow: false });
    // The tellers sit a step up, so that customers can see them work. The shelf is where they write, stamp and count.
    const STEP = 0.2;
    b.box(m.woodDark, 1.35, STEP, 10.8, 18.08, STEP / 2, -3.1, { group: "GF" });
    b.box(m.sbiGold, 0.02, 0.02, 10.8, 18.76, STEP - 0.01, -3.1, { group: "GF", shadow: false });
    b.solid(18.08, 0, -3.1, 1.35, STEP, 10.8, "teller step");
    b.box(m.woodLight, 0.34, 0.04, 10.8, 17.55, 0.74 + STEP, -3.1, { group: "GF" });
    b.solid(16.9, 0, -3.1, 1.2, 1.12, 10.8, "teller counter");
    const bayZ = [-7.3, -5.1, -2.9, -0.7, 1.3];
    const labels = [
      ["1 • WITHDRAWAL", "Cash Withdrawal"],
      ["2 • CASH DEPOSIT", "Cash Deposit"],
      ["3 • NON-CASH / DD", "Drafts • Transfers"],
      ["4 • ENQUIRY / KYC", "Statements • Services"],
      ["5 • PRIORITY", "Senior Citizens • Divyangjan"],
    ];
    for (let i = 0; i < bayZ.length; i++) {
      const z = bayZ[i];
      b.box(m.glass, 0.035, 1.42, 2.02, 16.4, 1.95, z, { group: "GF", shadow: false });
      b.box(m.chrome, 0.06, 1.55, 0.06, 16.4, 1.88, z - 1.03, { group: "GF" });
      b.box(m.steel, 0.45, 0.02, 0.45, 16.4, 1.11, z, { group: "GF" });
      const pm = new Placer(env, 16.85, 1.1, z - 0.45, EAST, "GF");
      pm.box(m.plasticDark, 0.52, 0.32, 0.03, 0, 0.36, 0);
      pm.screen(m.screenGlow, 0.46, 0.26, 0, 0.36, 0.017);
      pm.box(m.steelDark, 0.06, 0.22, 0.06, 0, 0.12, -0.04);
      pm.cyl(m.plasticDark, 0.1, 0.12, 0.02, 0, 0.01, -0.04);
      b.box(m.plasticDark, 0.36, 0.025, 0.13, 17.08, 1.11, z - 0.45, { group: "GF" });
      b.box(m.steel, 0.34, 0.24, 0.3, 16.95, 1.22, z + 0.58, { group: "GF" });
      taskChair(env, 18.05, STEP, i === 4 ? z - 0.62 : z, WEST, "GF");
      staffPosts.push({ x: 18.05, y: STEP, z: i === 4 ? z - 0.62 : z, rotY: WEST, state: "sit", style: "formal", female: i % 2 === 0, job: `teller${i + 1}` as Job });
      hangingSign(env, 1.95, 0.44, mats.sign(labels[i][0], labels[i][1], { logo: false, fs: 0.75 }), 16.2, 3.25, z, WEST, 4.85, "GF");
    }
    b.solid(16.4, 1.12, -3.05, 0.12, 1.56, 10.8, "counter glass");
    b.box(m.granite, 0.34, 0.05, 1.8, 16.1, 0.78, 1.3, { group: "GF" });
    b.box(m.wood, 0.04, 0.76, 1.8, 15.95, 0.38, 1.3, { group: "GF" });
    b.solid(16.1, 0, 1.3, 0.34, 0.81, 1.8, "lowered priority counter");
  }

  // ---------------- 24×7 ATM Lobby ----------------
  wallRunZ(12.4, 7.86, 11.8, 0, 3.2, 0.12, [{ at: 10.8, w: 1.3, h: 2.4 }], m.glass, "GF");
  wallRunX(7.8, 12.46, 19.8, 0, 3.2, 0.12, [], m.glass, "GF");
  boxSolid(m.sbiBlue, 12.34, 12.48, 3.2, 4.85, 7.8, 11.8, "GF", "ATM fascia W");
  boxSolid(m.sbiBlue, 12.48, 19.8, 3.2, 4.85, 7.74, 7.88, "GF", "ATM fascia N");
  makeDoor({ id: "atm_lobby_in", label: "ATM Lobby Internal Door", type: "slide", wallAxis: "z", fixed: 12.4, at: 10.8, y: 0, w: 1.3, h: 2.4, mat: m.cabGlass, auto: true });
  flushSign(3.2, 0.55, mats.sign("24 × 7 ATM • CDM", "Cash Deposit • Cheque Drop", { logo: true, fs: 0.72 }), 12.48, 3.75, 9.6, -1, 0, "GF");
  flushSign(4.2, 0.55, mats.sign("24 × 7 SELF BANKING", "Always Open • Street Access", { logo: true, fs: 0.75 }), 7.8, 3.75, 7.86, 0, 1, "GF");
  atmMachine(env, 19.35, 0, 9.0, WEST, "GF", "ATM 1");
  atmMachine(env, 19.35, 0, 10.8, WEST, "GF", "ATM 2");
  cdmMachine(env, 12.99, 0, 8.75, EAST, "GF");
  chequeBox(env, 13.9, 0, 11.52, NORTH, "GF");
  printerMFP(env, 14.2, 0, 7.36, NORTH, "GF");

  // Digital zone along East inner wall (Z 2.5..7.74)
  selfKiosk(env, 19.53, 0, 3.2, WEST, "GF");
  selfKiosk(env, 19.53, 0, 4.85, WEST, "GF");
  passbookKiosk(env, 19.45, 0, 6.8, WEST, "GF");
  flushSign(4.6, 0.5, mats.sign("SELF-SERVICE ZONE", "Digital Kiosks • Passbook Update", { logo: true, fs: 0.72 }), 19.8, 3.1, 4.8, -1, 0, "GF");

  // ---------------- Lobby ----------------
  for (const sx of [-0.95, 0.95]) {
    boxSolid(m.steel, sx - 0.12, sx + 0.12, 0, 2.28, 7.12, 7.68, "GF", "security post");
    b.box(m.blueGlow, 0.05, 1.4, 0.03, sx, 1.15, 7.69, { group: "GF" });
  }
  b.box(m.steel, 2.14, 0.2, 0.56, 0, 2.38, 7.4, { group: "GF" });

  workstation(env, -7.2, 0, 9.2, NORTH, "GF", 3.2);
  taskChair(env, -7.2, 0, 10.02, NORTH, "GF");
  staffPosts.push({ x: -7.2, y: 0, z: 10.02, rotY: NORTH, state: "idle", style: "formal", female: true, waveOnApproach: true, job: "reception" });
  hangingSign(env, 3.2, 0.56, mats.sign("MAY I HELP YOU", "Reception • Guidance • Enquiry", { logo: true, fs: 0.8 }), -7.2, 3.3, 9.2, SOUTH, 4.85, "GF");

  tokenMachine(env, 3.8, 0, 10.6, NORTH, "GF");
  // Eva's own guide desk, just inside the doors on the east side (see manners.DESK).
  execDesk(env, DESK.desk.x, 0, DESK.desk.z, NORTH, "GF", 2.0);
  taskChair(env, DESK.chair.x, 0, DESK.chair.z, NORTH, "GF");
  selfKiosk(env, -3.8, 0, 10.6, NORTH, "GF");
  // Digital help screen: inside the hall, turned towards visitors coming in
  const helpScreen = new HelpScreen(env, 5.4, 4.3, -0.4);
  root.add(helpScreen.mesh);
  interactables.push(helpScreen.mesh);

  for (const bx of [-10.2, -6.8]) {
    for (const bz of [-1.5, 0.8, 3.1]) {
      bench3Seat(env, bx, 0, bz, EAST, "GF");
      loungeSeats.push({ x: bx, z: bz - 0.6, rotY: EAST }, { x: bx, z: bz, rotY: EAST });
    }
  }
  sofa(env, -18.6, 0, 2.6, EAST, "GF");
  sofa(env, -18.6, 0, 5.2, EAST, "GF");
  coffeeTable(env, -17.2, 0, 3.9, "GF");
  flushSign(3.2, 0.5, mats.sign("PRIORITY LOUNGE", "Senior Citizens • Divyangjan • Expectant Mothers", { logo: true, fs: 0.68 }), -19.8, 3.15, 4.2, 1, 0, "GF");

  const noticeMat = new THREE.MeshStandardMaterial({ map: makeNoticeTexture(), roughness: 0.85 });
  // South of the water cooler, clear of the fire-stair door (z -6.4..-5.0):
  // the board used to hang right across that doorway.
  flushSign(2.0, 1.3, noticeMat, -14.6, 1.65, -10.3, 1, 0, "GF", m.woodDark);
  waterCooler(env, -14.28, 0, -7.4, EAST, "GF");
  brochureRack(env, -19.5, 0, 8.2, EAST, "GF");
  brochureRack(env, -19.5, 0, 9.2, EAST, "GF");
  brochureRack(env, 6.2, 0, 10.6, NORTH, "GF");

  // Things to take or use have a volume of their own, so they win from the place around them.
  const thing = (kind: Thing, x: number, y: number, z: number, w: number, h: number, d: number): void => {
    const proxy = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ visible: false }));
    proxy.position.set(x, y + h / 2, z);
    proxy.userData.thing = kind;
    root.add(proxy);
    interactables.push(proxy);
  };
  thing("water", -14.28, 0, -7.4, 0.66, 1.65, 0.9);
  thing("water", -16.3, 5.1, 6.32, 0.9, 1.65, 0.66);
  thing("coffee", -13.5, 5.1, 0.78, 2.9, 1.5, 0.8);
  for (const z of [8.2, 9.2]) thing("leaflets", -19.5, 0, z, 0.6, 1.65, 0.86);
  thing("leaflets", 6.2, 0, 10.6, 0.86, 1.65, 0.6);

  // Writing desk with pay-in and withdrawal slips, at a height for standing
  {
    const [x, z] = WRITING;
    b.box(m.wood, 2.1, 0.05, 0.66, x, 1.04, z, { group: "GF" });
    b.box(m.granite, 2.16, 0.02, 0.7, x, 1.075, z, { group: "GF" });
    for (const s of [-0.98, 0.98]) b.box(m.woodDark, 0.06, 1.02, 0.6, x + s, 0.51, z, { group: "GF" });
    b.box(m.sbiBlue, 1.9, 0.5, 0.03, x, 0.76, z - 0.24, { group: "GF" });
    b.box(m.wood, 2.1, 0.3, 0.03, x, 1.23, z - 0.32, { group: "GF" });
    for (const [dx, mat] of [[-0.72, m.sbiBlue], [-0.38, m.paper], [0.38, m.paper], [0.72, m.redPaint]] as const) {
      b.box(m.plasticDark, 0.28, 0.012, 0.18, x + dx, 1.09, z - 0.1, { group: "GF" });
      b.box(m.paper, 0.25, 0.03, 0.15, x + dx, 1.11, z - 0.1, { group: "GF" });
      b.box(mat, 0.25, 0.002, 0.03, x + dx, 1.127, z - 0.155, { group: "GF" });
    }
    for (const dx of [-0.55, 0.55]) {
      b.box(m.plasticDark, 0.06, 0.02, 0.06, x + dx, 1.095, z + 0.16, { group: "GF" });
      b.box(m.sbiBlue, 0.012, 0.012, 0.15, x + dx + 0.04, 1.112, z + 0.12, { group: "GF" });
    }
    hangingSign(env, 1.9, 0.42, mats.sign("FORMS & SLIPS", "Fill in, then go to the counter", { logo: false, fs: 0.75 }), x, 3.25, z, SOUTH, 4.85, "GF");
    b.solid(x, 0, z, 2.16, 1.38, 0.7, "writing desk");
    thing("forms", x, 0, z, 2.2, 1.5, 0.8);
  }

  const lobbyBoard = makeTickerCanvas(1024, 512);
  const tvBoard = makeTickerCanvas(1024, 480);
  flushSign(3.4, 1.5, new THREE.MeshBasicMaterial({ map: lobbyBoard.tex }), -3.3, 2.05, -8.5, 0, 1, "GF", m.plasticDark);
  flushSign(3.2, 1.45, new THREE.MeshBasicMaterial({ map: tvBoard.tex }), 3.4, 2.05, -8.5, 0, 1, "GF", m.plasticDark);

  // Service pods
  const podDefs: [number, number, string, string][] = [
    [8.6, -3.4, "ACCOUNT OPENING", "Savings • Current • NRI • KYC"],
    [12.6, -3.4, "LOAN DESK", "Home • Personal • Gold • MSME"],
    [8.6, 1.8, "CUSTOMER SERVICE", "Enquiry • Complaints • Forms"],
    [12.6, 1.8, "INSURANCE & INVESTMENT", "SBI Life • Mutual Funds • SIP"],
  ];
  const podJobs: Job[] = ["acc_open", "loan", "cservice", "insur"];
  for (const [i, [px, pz, title, sub]] of podDefs.entries()) {
    workstation(env, px, 0, pz, SOUTH, "GF", 1.8);
    taskChair(env, px, 0, pz - 0.82, SOUTH, "GF");
    staffPosts.push({ x: px, y: 0, z: pz - 0.82, rotY: SOUTH, state: "type", style: "formal", female: i > 1, waveOnApproach: true, job: podJobs[i] });
    visitorChair(env, px - 0.48, 0, pz + 0.82, NORTH, "GF");
    visitorChair(env, px + 0.48, 0, pz + 0.82, NORTH, "GF");
    hangingSign(env, 2.4, 0.52, mats.sign(title, sub, { logo: true, fs: title.length > 16 ? 0.6 : 0.8 }), px, 3.3, pz, SOUTH, 4.85, "GF");
  }

  b.box(m.wood, 3.2, 0.95, 0.78, 10.6, 0.475, -8.1, { group: "GF" });
  b.box(m.granite, 3.3, 0.05, 0.85, 10.6, 0.975, -8.1, { group: "GF" });
  b.solid(10.6, 0, -8.1, 3.2, 1.0, 0.78, "YONO assistance desk");
  taskChair(env, 12.85, 0, -8.1, WEST, "GF");
  staffPosts.push({ x: 12.85, y: 0, z: -8.1, rotY: WEST, state: "sit", style: "formal", female: false, waveOnApproach: true, job: "yono" });
  flushSign(4.2, 0.7, mats.sign("YONO • DIGITAL ASSISTANCE", "Open Savings Account on YONO • UPI", { logo: true, fs: 0.72 }), 10.6, 2.35, -8.5, 0, 1, "GF");
  flushSign(2.9, 1.05, mats.sign("The Banker to Every Indian", "STATE BANK OF INDIA", { logo: true, fs: 0.72 }), 14.55, 2.35, -8.5, 0, 1, "GF");
  flushSign(0.85, 1.28, mats.poster("FIXED DEPOSITS", "Bank on trust.", "7.25% p.a."), -11.35, 1.75, -8.5, 0, 1, "GF");
  flushSign(0.85, 1.28, mats.poster("HOME LOANS", "Dream home", "8.35% p.a."), -8.125, 1.75, -8.5, 0, 1, "GF");

  // Floor queue decals
  const qDecalMat = makeFloorMarkMaterial("PLEASE STAND BEHIND LINE");
  for (const [qx, qz] of [[14.6, -5.2], [14.6, -1.2]]) {
    const g = new THREE.PlaneGeometry(1.9, 0.8);
    g.rotateX(-Math.PI / 2);
    b.place(g, qDecalMat, new THREE.Matrix4().makeTranslation(qx, 0.008, qz), "GF", false, true);
    g.dispose();
  }

  // Safety, plants & CCTV (GF)
  const gfExt: [number, number, number][] = [
    [-15.2, 11.45, SOUTH],
    [-14.4, -3.2, NORTH],
    [14.8, -8.05, SOUTH],
    [12.2, 11.5, SOUTH],
    [-17.0, -4.25, SOUTH],
    [-5.6, -8.0, SOUTH],
  ];
  for (const [ex, ez, r] of gfExt) placeSafe(ex, 0, ez, 0.38, 0.36, 0.8, (nx, nz) => fireExtinguisher(env, nx, 0, nz, r, "GF"));
  for (const [px, pz] of [[-13.8, 11.1], [7.5, 11.0], [-13.9, -3.2], [14.6, -6.0], [-15.4, 6.8], [5.8, -8.0], [18.8, 5.6]] as [number, number][]) {
    placeSafe(px, 0, pz, 0.62, 0.62, 1.4, (nx, nz) => planter(env, nx, 0, nz, "GF"));
  }
  exitSign(env, -16.5, 2.75, 10.6, SOUTH, 4.85, "GF");
  exitSign(env, -19.25, 2.75, -5.7, EAST, 4.85, "GF");
  exitSign(env, 19.2, 2.75, -11.2, WEST, 4.85, "GF");
  exitSign(env, 0, 3.3, 11.86, SOUTH, 4.85, "GF");
  for (const [cx, cz, fy, grp] of [
    [-6, 5.5, 4.85, "GF"], [6, 5.5, 4.85, "GF"], [-12, -2, 4.85, "GF"], [14, -6, 4.85, "GF"], [0, 10.5, 4.85, "GF"],
    [-10, -6, 9.0, "FF"], [10, -6, 9.0, "FF"], [-8, 8.5, 9.0, "FF"], [10, 9, 9.0, "FF"],
  ] as [number, number, number, string][]) ceilingCCTV(env, cx, fy, cz, grp);

  // Ceiling troffers instanced (top face touches ceiling soffit)
  {
    const mk = (pos: [number, number][], cy: number) => {
      const inst = new THREE.InstancedMesh(new THREE.BoxGeometry(1.2, 0.028, 0.6), m.lightPanel, pos.length);
      const m4 = new THREE.Matrix4();
      pos.forEach(([x, z], i) => {
        m4.makeTranslation(x, cy, z);
        inst.setMatrixAt(i, m4);
      });
      inst.instanceMatrix.needsUpdate = true;
      root.add(inst);
    };
    const g1: [number, number][] = [],
      g2: [number, number][] = [];
    for (let x = -18; x <= 18; x += 4) {
      for (let z = -12; z <= 10; z += 3.6) {
        if (x > -4.6 && x < 4.6 && z > 1.0 && z < 8.0) continue;
        if (x < -14.6 && z < -4.4) continue;
        if (x < -17.0 && z > -4.8 && z < 1.0) continue;
        g1.push([x, z]);
      }
      for (let z = -12; z <= 10; z += 3.6) {
        if (x > -4.6 && x < 4.6 && z > 1.0 && z < 8.0) continue;
        if (x < -14.6 && z < -6.6) continue;
        if (x < -17.0 && z > -4.8 && z < 1.0) continue;
        g2.push([x, z]);
      }
    }
    mk(g1, 4.836);
    mk(g2, 8.986);

    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.9, 0.08, 10, 40), m.sbiGold);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(0, 7.4, 4.5);
    root.add(ring);
    const glowRing = new THREE.Mesh(new THREE.TorusGeometry(1.85, 0.045, 8, 40), m.lightPanel);
    glowRing.rotation.x = Math.PI / 2;
    glowRing.position.set(0, 7.32, 4.5);
    root.add(glowRing);
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      b.cyl(m.steelDark, 0.012, 0.012, 1.7, Math.cos(a) * 1.9, 8.25, 4.5 + Math.sin(a) * 1.9, { group: "FF" });
    }
  }

  // ---------------- FLOOR 1 ----------------
  wallRunX(-8.6, -14.6, 15.8, 5.1, 8.95, 0.12, [
    { at: -9.6, w: 1.6, h: 2.3 },
    { at: -2.7, w: 1.1, h: 2.3 },
    { at: 1.7, w: 1.1, h: 2.3 },
    { at: 6.1, w: 1.1, h: 2.3 },
    { at: 12.0, w: 1.2, h: 2.3 },
  ], m.glass, "FF");
  wallRunX(-8.6, 15.8, 19.8, 5.1, 8.95, 0.2, [{ at: 18.9, w: 1.1, h: 2.3 }], m.wall, "FF");
  wallRunZ(-4.9, BZ0, -8.7, 5.1, 8.95, 0.12, [], m.glass, "FF");
  wallRunZ(-0.5, BZ0, -8.7, 5.1, 8.95, 0.12, [], m.glass, "FF");
  wallRunZ(3.9, BZ0, -8.7, 5.1, 8.95, 0.12, [], m.glass, "FF");
  wallRunZ(8.3, BZ0, -8.7, 5.1, 8.95, 0.12, [], m.glass, "FF");
  wallRunZ(15.7, BZ0, -8.7, 5.1, 8.95, 0.2, [], m.wall, "FF");

  makeDoor({ id: "ff_conf_door", label: "Conference Hall", type: "slide", wallAxis: "x", fixed: -8.6, at: -9.6, y: 5.1, w: 1.6, h: 2.3, mat: m.cabGlass, auto: true });
  makeDoor({ id: "ff_rm1", label: "RM Cabin 1", type: "slide", wallAxis: "x", fixed: -8.6, at: -2.7, y: 5.1, w: 1.1, h: 2.3, mat: m.cabGlass, auto: true });
  makeDoor({ id: "ff_rm2", label: "RM Cabin 2", type: "slide", wallAxis: "x", fixed: -8.6, at: 1.7, y: 5.1, w: 1.1, h: 2.3, mat: m.cabGlass, auto: true });
  makeDoor({ id: "ff_rm3", label: "Home Loan RM Cabin", type: "slide", wallAxis: "x", fixed: -8.6, at: 6.1, y: 5.1, w: 1.1, h: 2.3, mat: m.cabGlass, auto: true });
  makeDoor({ id: "ff_mgr", label: "Branch Manager Cabin", type: "hinge", wallAxis: "x", fixed: -8.6, at: 12.0, y: 5.1, w: 1.2, h: 2.3, mat: m.sbiBlue, locked: true, requiredAccess: "manager", swing: 1, auto: true });
  makeDoor({ id: "ff_staff_door", label: "Staff Operations Office", type: "hinge", wallAxis: "x", fixed: -8.6, at: 18.9, y: 5.1, w: 1.1, h: 2.3, mat: m.sbiBlueDark, locked: true, requiredAccess: "staff", swing: 1, auto: true });
  keyReader(13.0, -8.54, 0, -1, 6.4, "FF");

  flushSign(3.0, 0.46, mats.sign("CONFERENCE HALL", "Training • Meetings", { logo: true, fs: 0.7 }), -9.6, 8.15, -8.54, 0, -1, "FF");
  flushSign(2.4, 0.4, mats.sign("RELATIONSHIP MANAGERS", undefined, { logo: false, fs: 0.68 }), 1.7, 8.15, -8.54, 0, -1, "FF");
  flushSign(2.6, 0.44, mats.sign("BRANCH MANAGER", "By Appointment", { logo: false, fs: 0.72 }), 12.0, 8.15, -8.54, 0, -1, "FF");
  flushSign(2.4, 0.42, mats.sign("STAFF OPERATIONS", undefined, { logo: false, fs: 0.68 }), 18.9, 7.85, -8.5, 0, -1, "FF");

  wallRunX(6.7, -19.8, -9.0, 5.1, 8.95, 0.2, [
    { at: -18.1, w: 1.05, h: 2.2 },
    { at: -14.5, w: 1.05, h: 2.2 },
    { at: -10.9, w: 1.25, h: 2.2 },
  ], m.wall, "FF");
  wallRunZ(-16.3, 6.8, 11.8, 5.1, 8.95, 0.2, [], m.wall, "FF");
  wallRunZ(-12.7, 6.8, 11.8, 5.1, 8.95, 0.2, [], m.wall, "FF");
  wallRunZ(-9.1, 6.8, 11.8, 5.1, 8.95, 0.2, [], m.wall, "FF");
  makeDoor({ id: "ff_wc_m", label: "Men's Washroom (1F)", type: "hinge", wallAxis: "x", fixed: 6.7, at: -18.1, y: 5.1, w: 1.05, h: 2.2, mat: m.wood, swing: -1, auto: true });
  makeDoor({ id: "ff_wc_w", label: "Women's Washroom (1F)", type: "hinge", wallAxis: "x", fixed: 6.7, at: -14.5, y: 5.1, w: 1.05, h: 2.2, mat: m.wood, swing: -1, auto: true });
  makeDoor({ id: "ff_wc_a", label: "Accessible Washroom (1F)", type: "slide", wallAxis: "x", fixed: 6.7, at: -10.9, y: 5.1, w: 1.25, h: 2.2, mat: m.wood, auto: true });

  placeWC(-19.25, 11.42, NORTH, "FF", 5.1);
  placeWC(-17.25, 11.42, NORTH, "FF", 5.1);
  placeBasin(-16.65, 8.4, WEST, "FF", 5.1);
  placeBasin(-16.65, 9.8, WEST, "FF", 5.1);
  mirrorOnWall(-16.4, 6.75, 8.4, -1, 0, "FF");
  mirrorOnWall(-16.4, 6.75, 9.8, -1, 0, "FF");
  flushSign(1.6, 0.42, mats.sign("MEN (1F)", undefined, { logo: false, fs: 0.8 }), -18.1, 7.7, 6.6, 0, -1, "FF");

  placeWC(-15.45, 11.42, NORTH, "FF", 5.1);
  placeWC(-13.55, 11.42, NORTH, "FF", 5.1);
  placeBasin(-15.95, 8.4, EAST, "FF", 5.1);
  placeBasin(-15.95, 9.8, EAST, "FF", 5.1);
  mirrorOnWall(-16.2, 6.75, 8.4, 1, 0, "FF");
  mirrorOnWall(-16.2, 6.75, 9.8, 1, 0, "FF");
  flushSign(1.6, 0.42, mats.sign("WOMEN (1F)", undefined, { logo: false, fs: 0.8 }), -14.5, 7.7, 6.6, 0, -1, "FF");

  placeWC(-12.22, 10.6, EAST, "FF", 5.1);
  grabBars(env, -12.57, 5.1, 9.8, EAST, "FF");
  placeBasin(-9.45, 10.4, WEST, "FF", 5.1, true);
  mirrorOnWall(-9.2, 6.65, 10.4, -1, 0, "FF");
  flushSign(2.4, 0.42, mats.sign("ACCESSIBLE (1F)", undefined, { logo: false, fs: 0.75 }), -10.9, 7.7, 6.6, 0, -1, "FF");

  // RM cabins
  for (const cx of [-2.7, 1.7, 6.1]) {
    execDesk(env, cx, 5.1, -12.1, SOUTH, "FF", 1.9);
    taskChair(env, cx, 5.1, -12.98, SOUTH, "FF");
    visitorChair(env, cx - 0.55, 5.1, -11.24, NORTH, "FF");
    visitorChair(env, cx + 0.55, 5.1, -11.24, NORTH, "FF");
    staffPosts.push({ x: cx, y: 5.1, z: -12.98, rotY: SOUTH, state: "sit", style: "formal", female: cx > 0 && cx < 3, waveOnApproach: true, job: cx < 0 ? "rm1" : cx < 3 ? "rm2" : "rm3" });
    placeSafe(cx + 1.35, 5.1, -13.2, 0.6, 0.6, 1.4, (nx, nz) => planter(env, nx, 5.1, nz, "FF"));
  }

  // Manager cabin
  execDesk(env, 12.0, 5.1, -12.1, SOUTH, "FF", 2.4);
  taskChair(env, 12.0, 5.1, -12.98, SOUTH, "FF", m.leatherBlack);
  visitorChair(env, 10.8, 5.1, -11.24, NORTH, "FF");
  visitorChair(env, 13.2, 5.1, -11.24, NORTH, "FF");
  staffPosts.push({ x: 12.0, y: 5.1, z: -12.98, rotY: SOUTH, state: "sit", style: "manager", female: true, waveOnApproach: true, job: "mgr" });
  cabinetCredenza(env, 15.35, 5.1, -11.8, WEST, "FF", 1.8, 1.0);
  planter(env, 9.1, 5.1, -13.2, "FF");
  flushSign(2.4, 0.9, mats.sign("BRANCH MANAGER", "State Bank of India", { logo: true, fs: 0.78 }), 12.0, 7.3, -13.8, 0, 1, "FF");

  // FF Staff Office (door X = 18.9)
  workstation(env, 17.0, 5.1, -11.6, WEST, "FF", 1.5);
  taskChair(env, 17.82, 5.1, -11.6, WEST, "FF");
  workstation(env, 17.0, 5.1, -9.8, WEST, "FF", 1.5);
  taskChair(env, 17.82, 5.1, -9.8, WEST, "FF");
  staffPosts.push({ x: 17.82, y: 5.1, z: -11.6, rotY: WEST, state: "type", style: "formal", female: true, job: "ops" });
  staffPosts.push({ x: 17.82, y: 5.1, z: -9.8, rotY: WEST, state: "type", style: "formal", female: false, job: "ops" });
  printerMFP(env, 16.7, 5.1, -13.4, SOUTH, "FF");

  // Credit & Loan processing office on FF (X 6.5..14.5)
  for (const wz of [-4.6, 3.4]) {
    for (const wx of [7.4, 10.2, 13.0]) {
      const northSide = wz < 0;
      const rot = northSide ? SOUTH : NORTH;
      workstation(env, wx, 5.1, wz, rot, "FF", 1.8);
      const chairZ = northSide ? wz - 0.82 : wz + 0.82;
      taskChair(env, wx, 5.1, chairZ, rot, "FF");
      staffPosts.push({ x: wx, y: 5.1, z: chairZ, rotY: rot, state: "type", style: "formal", female: (wx + wz) % 2 === 0, job: "credit" });
    }
  }
  hangingSign(env, 3.4, 0.52, mats.sign("CREDIT & LOAN PROCESSING", "Home Loans • MSME Credit", { logo: true, fs: 0.72 }), 10.2, 7.8, -0.4, SOUTH, 9.0, "FF");

  printerMFP(env, 19.36, 5.1, -3.4, WEST, "FF");
  printerMFP(env, 19.36, 5.1, -1.8, WEST, "FF");
  flushSign(2.6, 0.45, mats.sign("PRINT / SCAN / XEROX", undefined, { logo: false, fs: 0.72 }), 19.8, 6.9, -2.6, -1, 0, "FF");

  const sitters: Place[] = [0, 4, 8, 11].map((i) => loungeSeats[i]).filter(Boolean).map((s) => ({ ...s, y: 0 }));
  const welcome = buildEntrance(env, mats, root);
  const turnPages = buildUpstairs({ env, mats, staffPosts, sitters }, root);
  for (const [ex, ez] of [[-5.4, -8.0], [16.0, -8.0], [-5.6, 11.4], [-12.72, 6.4]] as [number, number][]) {
    placeSafe(ex, 5.1, ez, 0.36, 0.34, 0.8, (nx, nz) => fireExtinguisher(env, nx, 5.1, nz, SOUTH, "FF"));
  }
  flushSign(2.0, 1.1, mats.sign("1F GUIDE", "Lifts & Stairs  |  Cabins", { logo: true, fs: 0.68 }), -12.75, 7.1, 6.6, 0, -1, "FF");
  exitSign(env, 0, 8.2, 12.0, SOUTH, 9.0, "FF"); // sign mounted on FF ceiling

  // ---------------- Merge static geometry & build collider index ----------------
  for (const c of b.colliders) colliders.push(c);
  for (const c of city.colliders) colliders.push(c);
  for (const c of horizon.colliders) colliders.push(c);
  b.finalize(root);
  const spatial = new SpatialHash(4);
  spatial.build(colliders);
  for (const c of city.traffic) spatial.addPlaced(c);
  for (const c of city.parked) spatial.addPlaced(c.body);

  // Chairs, sofas and benches the visitor can sit on
  seats.push(...city.seats);
  const seatBox = new THREE.BoxGeometry(0.56, 0.62, 0.6);
  const unseen = new THREE.MeshBasicMaterial({ visible: false });
  const busy = [...staffPosts.map((s) => [s.x, s.y, s.z]), ...sitters.map((s) => [s.x, s.y, s.z])];
  for (const s of seats) {
    s.taken = busy.some(([x, y, z]) => Math.hypot(s.pos.x - x, s.pos.z - z) < 0.45 && Math.abs(s.pos.y - y) < 1);
    // Eva's desk chair is hers alone — never bookable by anyone, visitor
    // or otherwise, whether she is sitting there or away from the desk.
    if (Math.hypot(s.pos.x - DESK.chair.x, s.pos.z - DESK.chair.z) < 0.45 && Math.abs(s.pos.y - DESK.chair.y) < 1) {
      s.noSit = true;
      s.taken = true;
    }
    const proxy = new THREE.Mesh(seatBox, unseen);
    proxy.position.set(s.pos.x, s.pos.y + 0.56, s.pos.z);
    proxy.rotation.y = s.rotY;
    proxy.userData.seat = s;
    root.add(proxy);
    interactables.push(proxy);
  }

  // Bind door meshes to Door objects via prebuilt lookup (we pushed slide/hinge/vault refs in parallel order? Use clean explicit mapping below:)
  // Map each Door to its meshes: created in order of `doors` using stored references array `doorMeshLists`.
  void slideGroups;
  void hingePivots;
  for (const d of doors) {
    // Create an invisible interaction volume right in the doorway (also makes clicking doors reliable!)
    const boxGeo = new THREE.BoxGeometry(d.axis === "x" ? d.w : 0.5, d.h, d.axis === "x" ? 0.5 : d.w);
    const proxy = new THREE.Mesh(boxGeo, new THREE.MeshBasicMaterial({ visible: false }));
    proxy.position.set(d.center.x, d.center.y + d.h / 2, d.center.z);
    proxy.userData.door = d;
    root.add(proxy);
    interactables.push(proxy);
  }

  // ---------------- Hotspots ----------------
  const hs = (id: string, name: string, stand: [number, number, number], look: [number, number, number], title: string, body: string, action?: Hotspot["action"], area?: string): Hotspot => {
    const fy = stand[1];
    const h: Hotspot = {
      id,
      name,
      title,
      body,
      pos: new THREE.Vector3(look[0], fy, look[2]),
      stand: new THREE.Vector3(stand[0], stand[1], stand[2]),
      look: new THREE.Vector3(look[0], look[1], look[2]),
      floorY: fy,
      action,
      area,
    };
    const proxy = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 2.2, 8), new THREE.MeshBasicMaterial({ visible: false }));
    proxy.position.set(look[0], fy + 1.1, look[2]);
    proxy.userData.hotspot = h;
    root.add(proxy);
    interactables.push(proxy);
    hotspots.push(h);
    return h;
  };

  hs("facade", "Façade & Portico", [0, GY, 22.0], [0, 5, 12.2], "SBI Flagship Façade & Portico", "Grand architectural portico, backlit SBI branding, twin flags, landscaped forecourt, 24×7 ATM street entrance, accessible 1:12 ramp and granite steps.");
  hs("ramp", "Access Ramp", [-0.9, GY, 20.4], [0, 0.3, 16.5], "Wheelchair Accessible Ramp", "1:12 gradient step-free ramp with twin stainless handrails and tactile paving for smooth wheelchair and senior-citizen access.");
  hs("parking", "Parking", [-23.4, GY, 0], [-29, GY, 0], "Customer Parking Area", "Marked parking bays with wheel stops and pedestrian walkways to the entrance. Vehicles move on the ring roads with signal-controlled crossings.");
  hs("atm_ext", "24×7 ATM Street Entry", [16.0, GY, 14.5], [16, 1.5, 12], "24×7 ATM Street Entrance", "Direct street-level automatic glass entrance into the self-banking suite — available 24×7 even after branch hours.");
  hs("lobby", "Lobby", [0, 0, 9.8], [0, 1.5, 7.4], "Entrance Lobby & Security", "Automatic glass doors open into a double-height atrium lobby with metal-detector security screening and CCTV cameras.");
  hs("reception", "Reception", [-5.2, 0, 7.6], [-7.2, 1.3, 9.2], "Reception & 'May I Help You'", "Staff assist with directions, forms, passbook guidance and general enquiries.");
  hs("guide_desk", "Guide Desk", [8.8, 0, 8.2], [8.8, 1.1, 9.55], "Eva — Your Guide", "Eva sits at her own desk just inside the entrance. Open the chat or ask anything and she will come to you; she can walk you to any place in the branch.", "info");
  hs("token", "Token Machine", [3.8, 0, 9.1], [3.8, 1.4, 10.6], "Token / Queue Machine", "Press 'Get Token' to join the branch queue. Watch the 'Now Serving' boards and listen for announcements.", "token");
  hs("directory", "Directory Kiosk", [-3.8, 0, 9.1], [-3.8, 1.4, 10.6], "Branch Information Kiosk", "Branch directory and touch information — click 'Guide Me Here' on any hotspot to have the AI guide escort you there.");
  hs("help_screen", "Help Screen", [5.4 + helpScreen.normal.x * 1.7, 0, 4.3 + helpScreen.normal.z * 1.7], [5.4, 1.4, 4.3], "Digital Help Screen", "Touch a topic or type a question to see the answer on the screen. You can also take a queue token or ask for directions.", "screen");
  hs("lounge", "Waiting Lounge", [-3.5, 0, 0.8], [-8.5, 1, 0.8], "Customer Waiting Lounge", "Cushioned seating arranged with clear aisles facing the teller counters, information screen and brochures.");
  hs("priority", "Priority Lounge", [-15.2, 0, 3.9], [-18.5, 1, 3.9], "Priority Lounge", "Comfortable sofas for senior citizens, Divyangjan, expectant mothers and priority customers — right beside the lifts.");
  hs("water", "Water & Notice Board", [-12.8, 0, -8.8], [-14.3, 1.3, -8.8], "Drinking Water & Notice Board", "Free drinking water and official branch notices (FD rates, KYC reminders, holidays and timings).");
  hs("forms", "Writing Desk", [WRITING[0], 0, WRITING[1] + 1.05], [WRITING[0], 1.2, WRITING[1]], "Writing Desk", "Pay-in and withdrawal slips to fill in before you go to a counter.");
  hs("leaflets", "Leaflets", [-18.3, 0, 8.7], [-19.5, 1.2, 8.7], "Leaflet Stand", "Leaflets about savings, home loans, insurance and safe banking.");
  const bayZArr = [-7.3, -5.1, -2.9, -0.7, 1.3];
  const tellerInfo: [string, string][] = [
    ["Cash Withdrawal Counter", "Withdraw cash with a cheque, withdrawal slip or debit card — counted on note-counting machines behind laminated security glass."],
    ["Cash Deposit Counter", "Deposit cash into any SBI account with a pay-in slip and receive an instant acknowledgement."],
    ["Non-Cash & DD Counter", "Demand drafts, pay orders, NEFT/RTGS/IMPS transfers, pension and government business collections."],
    ["Teller Enquiry Counter", "Statements, balance confirmations and transaction verification."],
    ["Priority Counter (Lowered)", "Lowered 0.78m counter section for wheelchair users, senior citizens and differently-abled customers."],
  ];
  for (let i = 0; i < 5; i++) {
    hs("teller" + (i + 1), tellerInfo[i][0].split(" ")[0], [15.2, 0, bayZArr[i]], [16.4, 1.6, bayZArr[i]], tellerInfo[i][0], tellerInfo[i][1], "info");
  }
  hs("yono", "YONO Desk", [10.6, 0, -6.8], [10.6, 1.3, -8.1], "YONO Digital Assistance Desk", "Officers help open a digital savings account on YONO, set up UPI and use cardless banking services.", "kiosk");
  hs("atm1", "ATM 1", [18.0, 0, 9.0], [19.35, 1.5, 9.0], "ATM 1 (Practice Machine)", "Withdraw cash, check the balance and print a mini statement with a practice card. No real card or PIN is used.", "atm");
  hs("atm2", "ATM 2", [18.0, 0, 10.8], [19.35, 1.5, 10.8], "ATM 2 (24×7)", "Second practice ATM in the 24×7 lobby.", "atm");
  hs("cdm", "Cash Deposit Machine", [14.2, 0, 8.75], [12.99, 1.4, 8.75], "Cash Deposit Machine (CDM)", "24×7 cash deposits by card or account number with instant credit and printed receipt.", "cdm");
  hs("cheque", "Cheque Drop Box", [14.4, 0, 10.2], [13.9, 1.1, 11.52], "Cheque Deposit Box", "Drop crossed cheques payable to SBI accounts at any hour.", "kiosk");
  hs("kiosk1", "Digital Kiosk 1", [18.1, 0, 3.2], [19.53, 1.4, 3.2], "Self-Service Digital Kiosk 1", "Touchscreen self-service for balances, mini statements and service requests.", "kiosk");
  hs("kiosk2", "Digital Kiosk 2", [18.1, 0, 4.85], [19.53, 1.4, 4.85], "Self-Service Digital Kiosk 2", "Second digital banking kiosk for cheque books, cards and statements.", "kiosk");
  hs("passbook", "Passbook Kiosk", [18.1, 0, 6.8], [19.45, 1.4, 6.8], "Passbook Update Kiosk", "Insert passbook horizontally for automatic barcode scan and instant transaction printing.", "kiosk");
  hs("print", "Print / Scan (Ground)", [14.2, 0, 6.0], [14.2, 1, 7.36], "Printer / Scanner Station", "Self-service printing, scanning and photocopying for forms and KYC documents.", "info");
  hs("acc_open", "Account Opening", [8.6, 0, -0.8], [8.6, 1.3, -3.4], "Account Opening Desk", "Savings, current, Jan Dhan, senior citizen and NRI accounts — keep PAN & Aadhaar handy.", "info");
  hs("loan", "Loan Desk", [12.6, 0, -0.8], [12.6, 1.3, -3.4], "Loans Desk", "Home loans, personal loans, gold loans, education and MSME credit — eligibility and documentation guidance.", "info");
  hs("cservice", "Customer Service", [8.6, 0, 4.4], [8.6, 1.3, 1.8], "Customer Service Desk", "Enquiries, account maintenance, nominee updates and grievance redressal.", "info");
  hs("insur", "Insurance & Investment", [12.6, 0, 4.4], [12.6, 1.3, 1.8], "Insurance & Investment Advisory", "SBI Life plans, health cover, mutual fund SIPs and certified wealth advice.", "info");
  hs("vault", "Vault / Lockers", [0, 0, -6.9], [0, 1.6, -8.6], "Locker & Strong Room Vault", "Heavy armored vault door protecting safe-deposit lockers. Restricted — guided tour grants permission.", "info", "vault");
  hs("staff_cash", "Staff Cash Office", [7.4, 0, -6.8], [7.4, 1.4, -8.6], "Staff Cash Office (Staff Only)", "Cash counting, workstations and print zone. Restricted to staff; guided tour grants access.", "info", "staff");
  hs("wc_men_gf", "Men's WC (G)", [-13.0, 0, -6.8], [-13.0, 1.2, -8.6], "Men's Washroom (Ground)", "WCs, urinals and wash basins — automatic door, open during branch hours.");
  hs("wc_women_gf", "Women's WC (G)", [-9.7, 0, -6.8], [-9.7, 1.2, -8.6], "Women's Washroom (Ground)", "Spacious washroom for women customers and staff.");
  hs("wc_acc_gf", "Accessible WC (G)", [-6.45, 0, -6.8], [-6.45, 1.2, -8.6], "Accessible Washroom (Ground)", "1.25m automatic sliding door, turning circle, grab bars and knee-clearance basin.");
  hs("lifts_gf", "Lifts (Ground)", [-15.6, 0, -1.8], [-17.5, 1.5, -2.1], "Passenger Lifts (Ground)", "Two lifts linking Ground Floor (G) and First Floor (1). Click to call a lift!", "lift");
  hs("exit_gf", "Emergency Exit", [-16.5, 0, 10.2], [-16.5, 1.5, 11.8], "Emergency Fire Exit (South-West)", "Unlocked push-handle emergency door with illuminated EXIT signage leading straight to the forecourt.");

  hs("lifts_ff", "Lifts (1F)", [-15.6, 5.1, -1.8], [-17.5, 6.6, -2.1], "Passenger Lifts (1F)", "Take the lift down to Ground Floor banking hall and teller counters.", "lift");
  hs("conf", "Conference Hall", [-9.6, 5.1, -9.9], [-7.4, 6.5, -12.6], "Conference & Training Hall", "Sanjay teaches safe banking here. The class is open to everyone.", "info");
  hs("rm1", "RM 1 Cabin", [-2.7, 5.1, -6.8], [-2.7, 6.2, -10], "Relationship Manager — Wealth", "Wealth management, high-value FDs, demat, mutual funds and priority banking.");
  hs("rm2", "RM 2 Cabin", [1.7, 5.1, -6.8], [1.7, 6.2, -10], "Relationship Manager — NRI", "NRE/NRO accounts, remittances and NRI banking services.");
  hs("rm3", "Loan RM Cabin", [6.1, 5.1, -6.8], [6.1, 6.2, -10], "Home Loan Advisory Cabin", "Private mortgage and home loan discussions.");
  hs("mgr", "Manager Cabin", [12.0, 5.1, -6.9], [12.0, 6.3, -9.5], "Branch Manager Cabin (Restricted)", "Appointment-based grievance and business meetings — guided tour unlocks access.", "info", "manager");
  hs("credit", "Credit Office", [10.2, 5.1, -0.6], [10.2, 6.2, -4.6], "Credit & Loan Processing Unit (1F)", "Open-plan office processing home loans, MSME credit and appraisals.");
  hs("ff_print", "1F Print Zone", [17.5, 5.1, -2.6], [19.36, 6.1, -2.6], "Office Printer / Scanner Zone (1F)", "Multifunction printers for loan files, statements and office documentation.");
  hs("ff_staff", "Staff Office (1F)", [18.9, 5.1, -6.9], [18.9, 6.3, -9], "Staff Operations Office (Restricted)", "Back-office operations — restricted access granted on guided tours.", "info", "staff");
  hs("premium", "Premium Lounge", [-9.6, 5.1, 2.9], [-12.2, 6.2, 2.5], "Premium Lounge", "Sofas, coffee and a wide window to the sea. Ritu, the relationship manager, helps you plan what you are saving for.", "info");
  hs("coffee", "Coffee", [-13.4, 5.1, 2.2], [-13.4, 6.2, 0.95], "Coffee Machine", "Take a cup of coffee and choose a sofa by the window.");
  hs("forex", "Foreign Exchange", [8.4, 5.1, 7.3], [8.4, 6.2, 9.8], "Foreign Exchange Desk", "Travel cards, money to and from other countries, and what an exchange rate really costs.", "info");
  hs("tablets", "Practice Table", [16.6, 5.1, 6.9], [16.6, 6.1, 8.6], "Practice Table", "Tablets to try the practice bank in peace: counters, cards, WhatsApp and the fake call game.", "info");
  hs("wc_ff_a", "Accessible WC (1F)", [-10.9, 5.1, 4.9], [-10.9, 6.2, 6.7], "Accessible Washroom (1F)", "Wheelchair accessible washroom near the first-floor lifts.");
  hs("ff_wash", "Washrooms (1F)", [-15.6, 5.1, 5.85], [-15.6, 6.2, 6.9], "Washrooms (First Floor)", "Men's, women's and accessible washrooms on Floor 1.");

  // Snap stands to collision-free points & build NavSystem
  const tmpHash = new SpatialHash(4);
  tmpHash.build(colliders.filter((c) => !c.isDoor));
  const findOpen = (p: THREE.Vector3): THREE.Vector3 => {
    if (!overlapsAt(tmpHash, p.x, p.y, p.z, 0.38, 1.65, 0.25)) return p;
    for (let r = 0.4; r <= 4.5; r += 0.35) {
      for (let a = 0; a < Math.PI * 2; a += Math.PI / 8) {
        const nx = p.x + Math.cos(a) * r,
          nz = p.z + Math.sin(a) * r;
        if (!overlapsAt(tmpHash, nx, p.y, nz, 0.38, 1.65, 0.25)) {
          p.x = nx;
          p.z = nz;
          return p;
        }
      }
    }
    return p;
  };
  for (const h of hotspots) findOpen(h.stand);

  const ts = (id: string, title: string, pos: [number, number, number], look: [number, number, number], text: string, grant?: string) => {
    const p = findOpen(new THREE.Vector3(pos[0], pos[1], pos[2]));
    tourStops.push({ id, title, pos: p, look: new THREE.Vector3(look[0], look[1], look[2]), text, grant });
  };
  ts("welcome", "Welcome to SBI Flagship", [0, GY, 20.6], [0, 5, 12], "Namaste, and welcome to the branch. The ramp in the middle is gentle enough for a wheelchair, and there are steps on both sides. Let us go in.");
  ts("lobby", "Entrance Lobby & Reception", [0, 0, 9.6], [-6, 1.5, 9.2], "This is the entrance hall. You pass the security arch, the reception desk is on your left, and the token machine is close to the door.");
  ts("tokens", "Token & Queue System", [2.8, 0, 8.4], [3.8, 1.4, 10.6], "Take a token before you go to a counter. I have taken one for you, so watch the screens and listen for your number.");
  ts("lounge", "Waiting & Priority Lounges", [-4.5, 0, 1.8], [-10, 1, 1], "You can wait on these benches. Senior citizens and people who need more comfort may use the sofas beside the lifts.");
  ts("tellers", "Teller Counters", [14.0, 0, -2.9], [16.4, 1.5, -3.0], "Here are five counters. One pays out cash, two takes deposits, three is for transfers and drafts, four answers questions, and five is lower, for people who sit.");
  ts("service", "Service Desks & YONO", [10.6, 0, 0.4], [12.6, 1.4, -3.4], "These desks open accounts, explain loans, help with cards and talk about insurance. The YONO desk by the wall sets up your phone.");
  ts("atm", "24×7 ATM & CDM Lobby", [15.4, 0, 10.0], [19.35, 1.5, 9.6], "This room is open day and night. It has two cash machines, a deposit machine and a box for cheques. Try one, it uses pretend money.");
  ts("vault", "Vault & Safe Deposit Lockers", [0, 0, -9.75], [0, 1.2, -12.5], "This is the strong room, and I have permission to show it to you. The small doors on the walls are lockers. Two keys are needed to open one.", "vault");
  ts("wash", "Washrooms & Safety", [-10.4, 0, -7.3], [-13, 1.4, -8.6], "The washrooms are here, and there are more upstairs. The green signs show the way out in an emergency.");
  ts("lifts_ride", "Ride the Lift to Floor 1", [-16.3, 0, -3.4], [-17.5, 1.4, -3.4], "Now we take the lift to the first floor. Step in with me when the doors open.");
  ts("conf", "Conference Hall (1F)", [-9.6, 5.1, -7.2], [-9.6, 6.4, -11.5], "Welcome to the First Floor! This is the conference hall, where Sanjay teaches a class on safe banking. You can walk in at any time.");
  ts("premium", "Premium Lounge", [-9.4, 5.1, 3.0], [-17, 6.4, 3.0], "This is our premium lounge. Take a coffee, sit by the window and look at the sea. Ritu helps you plan for a home, a wedding or your later years.");
  ts("rm", "Relationship Manager Cabins", [1.7, 5.1, -7.2], [1.7, 6.4, -12], "Behind these glass walls sit the relationship managers. They help with savings plans, families abroad and home loans.");
  ts("mgr", "Branch Manager Cabin", [12.0, 5.1, -7.4], [12.0, 6.4, -12], "This is the branch manager's room. People usually need an appointment, but today it is open for you.", "manager");
  ts("credit", "Credit & Loan Processing", [10.2, 5.1, -0.4], [10.2, 6.4, -4.6], "This is where loan papers are checked. Behind it are the foreign exchange desk and a table with tablets, where you can try the practice bank in peace.");
  ts("atrium", "Atrium & Wrap-Up", [0, 5.1, 0.4], [0, 2.0, 5], "From here you look down into the hall, with the glass roof above. Thank you for visiting. Look around as long as you like.");

  const nav = new NavSystem(colliders);

  // ---------------- Day/Night & ambient lighting ----------------
  let fullLightsOn = true;
  const INTERIOR = 0.72;
  const OUTDOOR = ["asphalt", "paver", "grass", "hedgeLeaf", "tuft", "curb", "concrete", "facade0", "facade1", "facade2", "facade3", "facade4", "facade5", "extStone", "extPanel", "extPlinth", "extFrame", "extTrim"];
  let sky: SkyTime = "day";
  let raining = false;
  function setSky(time: SkyTime, rain: boolean): HorizonLook {
    sky = time;
    raining = rain;
    day = time !== "night";
    const look = horizon.set(time, rain);
    sun.position.copy(look.sun).multiplyScalar(78 / look.sun.length());
    sunStep = -1;
    const lamps = time !== "day" || rain;
    const [sunI, sunC, hemiI, hemiC] =
      time === "day" ? [2.7, 0xfff0d8, 0.95, 0xd7e8ff] : time === "sunset" ? [2.5, 0xff9d57, 0.62, 0xd9a9b4] : [0.42, 0x8fb3ff, 0.26, 0x5f7ec2];
    sun.intensity = rain ? sunI * 0.22 : sunI;
    sun.color.setHex(sunC);
    hemi.intensity = rain && time !== "night" ? 0.95 : hemiI;
    hemi.color.setHex(rain ? 0xb9c4cc : hemiC);
    for (const s of nightSpots) s.intensity = time === "night" ? 240 : time === "sunset" ? 120 : 0;
    porchLight.intensity = time === "night" ? 45 : lamps ? 22 : 0;
    city.nightState(!lamps);
    facade.set(time, rain);
    // Wet paving is darker and picks up reflections.
    for (const [name, dry] of [["asphalt", 0.94], ["paver", 0.85]] as const) {
      const mat = mats.mats[name] as THREE.MeshStandardMaterial;
      mat.roughness = rain ? 0.3 : dry;
      mat.color.setScalar(rain ? 0.62 : 1);
    }
    // Three ignores a material's own strength while it borrows the scene's light map, so the
    // outdoor surfaces hold the map themselves and can go dark at night.
    const env = (root.parent as THREE.Scene | null)?.environment;
    city.setSkyLight(env ?? null, time === "night" ? 0 : time === "sunset" ? 0.45 : rain ? 0.7 : 1);
    if (env)
      for (const name of OUTDOOR) {
        const mat = mats.mats[name] as THREE.MeshStandardMaterial | undefined;
        if (!mat) continue;
        if (mat.envMap !== env) {
          mat.envMap = env;
          mat.needsUpdate = true;
        }
        mat.envMapIntensity = time === "night" ? 0.13 : time === "sunset" ? 0.42 : rain ? 0.62 : 0.8;
      }
    const levels = time === "night" ? nightIntens : dayIntens;
    const step = time === "night" ? 2 : 3;
    intLights.forEach((l, i) => (l.intensity = fullLightsOn || i % step === 0 ? levels[i] * INTERIOR : 0));
    return look;
  }
  /** By day the sun goes over slowly, so its light travels across the hall. It starts where the clock says. */
  const clock = new Date();
  const hour = clock.getHours() + clock.getMinutes() / 60;
  const dayPart = hour > 8 && hour < 17 ? (hour - 8) / 9 : 0.3;
  let sunStep = -1;
  function moveSun(t: number): void {
    if (sky !== "day" || raining) return;
    const step = Math.floor(t * 2);
    if (step === sunStep) return;
    sunStep = step;
    const a = Math.cos(Math.acos(1 - 2 * dayPart) + (t / 1500) * Math.PI);
    sun.position.set(a * 50, 60 - a * a * 14, 36);
    horizon.sunAt(sun.position);
    sun.position.multiplyScalar(78 / sun.position.length());
  }
  function setInteriorLightsFull(full: boolean) {
    fullLightsOn = full;
    setSky(sky, raining);
  }

  // ---------------- Queue & interactive updates ----------------
  let serving = 11;
  let lastToken = 12;
  let myToken: number | null = null;
  let qTimer = 0;
  let boardTimer = 0;
  let tickerOffset = 0;
  const boards = [lobbyBoard, tvBoard];
  const tickerLines = [
    "FD rates up to 7.25% p.a. for senior citizens",
    "Home loans from 8.35% — quick sanction",
    "YONO SBI — bank on your phone anytime",
    "Zero balance digital savings accounts",
    "Update your KYC at the customer service desk",
    "SBI Life insurance — protect your family",
  ];

  function issueToken(): number {
    lastToken++;
    myToken = lastToken;
    events.onToken(myToken, serving);
    return myToken;
  }
  /** A token for someone else in the branch. */
  function takeTicket(): number {
    return ++lastToken;
  }
  /** Puts the queue and the permissions back as they were, without announcing them. */
  function restore(s: { serving: number; token: number | null; access: string[] }): void {
    serving = s.serving;
    myToken = s.token;
    lastToken = Math.max(lastToken, serving, s.token ?? 0);
    access.clear();
    for (const a of s.access) access.add(a);
  }
  function callToken(): void {
    if (myToken === null || serving >= myToken) return;
    serving = myToken;
    qTimer = 0;
    events.onServing(serving);
  }
  function canOpen(d: Door): boolean {
    if (d.requiredAccess) return access.has(d.requiredAccess);
    return !d.locked;
  }
  function grant(area: string) {
    if (access.has(area)) return;
    access.add(area);
    events.onAccess(area, true);
  }
  function hasAccess(area: string) {
    return access.has(area);
  }
  function tryDoor(d: Door): boolean {
    if (!canOpen(d)) {
      events.onDoor(d);
      return false;
    }
    d.auto = false;
    d.target = d.target > 0.5 ? 0 : 1;
    events.onDoor(d);
    return true;
  }

  function update(dt: number, t: number, triggers: THREE.Vector3[], others?: Obstacle[]) {
    for (const d of doors) {
      const allowed = canOpen(d);
      if (!allowed) d.target = 0;
      else if (d.auto) {
        let near = false;
        for (const p of triggers) {
          if (Math.hypot(p.x - d.center.x, p.z - d.center.z) < 3.2 && Math.abs(p.y - d.center.y) < 2.2) {
            near = true;
            break;
          }
        }
        d.target = near ? 1 : 0;
      }
      if (Math.abs(d.target - d.open) > 0.0001) {
        const diff = d.target - d.open;
        d.open += Math.sign(diff) * Math.min(Math.abs(diff), dt * d.speed);
        if (Math.abs(d.target - d.open) < 0.002) d.open = d.target;
        d.apply(d.open);
        d.collider.enabled = d.open < 0.55;
      }
    }
    qTimer += dt;
    if (qTimer > 9 && serving < lastToken) {
      serving++;
      qTimer = 0;
      events.onServing(serving);
    }
    elevators.update(dt);
    city.update(dt, t, triggers, others);
    turnPages(t);
    welcome(t, serving);
    moveSun(t);
    boardTimer += dt;
    if (boardTimer > 0.12) {
      tickerOffset += boardTimer * 110;
      boardTimer = 0;
      for (const bd of boards) drawTicker(bd, tickerLines, tickerOffset, "T-" + String(serving).padStart(3, "0"));
    }
  }

  return {
    root,
    mats,
    sun,
    hemi,
    colliders,
    spatial,
    doors,
    interactables,
    seats,
    hotspots,
    tourStops,
    elevators,
    city,
    helpScreen,
    nav,
    staffPosts,
    loungeSeats,
    sitters,
    baseGround: BASE_GROUND,
    get serving() {
      return serving;
    },
    get lastToken() {
      return lastToken;
    },
    get myToken() {
      return myToken;
    },
    horizon,
    facade,
    setSky,
    isDay: () => day,
    setInteriorLightsFull,
    issueToken,
    takeTicket,
    restore,
    get access() {
      return [...access];
    },
    callToken,
    grant,
    hasAccess,
    canOpen,
    tryDoor,
    update,
  };
}

// ---------------- Board textures ----------------
function makeTickerCanvas(w: number, h: number): TickCanvas {
  const [canvas, ctx] = makeCanvas(w, h);
  const tex = toTex(canvas);
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  const b = { canvas, ctx, tex };
  drawTicker(b, ["Welcome to SBI"], 0, "T-011");
  return b;
}

function drawTicker(b: TickCanvas, lines: string[], offset: number, nowServing: string) {
  const { ctx, canvas } = b;
  const w = canvas.width,
    h = canvas.height;
  ctx.fillStyle = "#04152f";
  ctx.fillRect(0, 0, w, h);
  drawSbiLogo(ctx, 64, h * 0.3, 42);
  ctx.textAlign = "left";
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 36px Arial";
  ctx.fillText("STATE BANK OF INDIA", 120, h * 0.2);
  ctx.fillStyle = "#f2b632";
  ctx.font = "bold 22px Arial";
  ctx.fillText("Digital Flagship • Open 10:00–16:00", 120, h * 0.38);
  ctx.textAlign = "center";
  ctx.fillStyle = "#5dff9a";
  ctx.font = "bold 52px Arial";
  ctx.fillText("NOW SERVING  " + nowServing, w / 2, h * 0.53);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, h * 0.64, w, h * 0.36);
  ctx.clip();
  ctx.fillStyle = "#f2b632";
  ctx.font = "bold 36px Arial";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  const txt = lines.join("     ★     ") + "     ★     ";
  const tw = ctx.measureText(txt).width;
  let x = w - (offset % (tw + 200));
  while (x < w) {
    ctx.fillText(txt, x, h * 0.82);
    x += tw;
  }
  ctx.restore();
  b.tex.needsUpdate = true;
}

function makeNoticeTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(1024, 640);
  ctx.fillStyle = "#8a6b48";
  ctx.fillRect(0, 0, 1024, 640);
  ctx.fillStyle = "#f4f1ea";
  ctx.fillRect(28, 24, 968, 86);
  ctx.fillStyle = "#0a3d91";
  ctx.font = "bold 48px Arial";
  ctx.textAlign = "center";
  ctx.fillText("BRANCH NOTICE BOARD", 512, 84);
  const notes: [number, number, string, string][] = [
    [60, 150, "FD INTEREST RATES", "Up to 7.25% p.a.\nfor 444 days"],
    [380, 150, "KYC UPDATE", "Update KYC at\ncounter 4"],
    [700, 150, "YONO SBI", "Open account\nin minutes"],
    [60, 405, "LOCKER HOURS", "9:00 AM – 5:00 PM"],
    [380, 405, "HOLIDAYS", "2nd & 4th Saturday\nclosed"],
    [700, 405, "LOST CARD?", "Call 1800-11-2211"],
  ];
  for (const [x, y, hd, body] of notes) {
    ctx.fillStyle = "#fffef8";
    ctx.fillRect(x, y, 270, 195);
    ctx.strokeStyle = "#c8bfae";
    ctx.lineWidth = 3;
    ctx.strokeRect(x, y, 270, 195);
    ctx.fillStyle = "#0a3d91";
    ctx.font = "bold 25px Arial";
    ctx.fillText(hd, x + 135, y + 44);
    ctx.fillStyle = "#333";
    ctx.font = "bold 25px Arial";
    body.split("\n").forEach((ln, i) => ctx.fillText(ln, x + 135, y + 105 + i * 36));
  }
  const t = toTex(c);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

function makeFloorMarkMaterial(text: string): THREE.MeshBasicMaterial {
  const [c, ctx] = makeCanvas(512, 192);
  ctx.clearRect(0, 0, 512, 192);
  ctx.fillStyle = "rgba(10,61,145,0.85)";
  ctx.fillRect(0, 70, 512, 10);
  ctx.fillStyle = "#0a3d91";
  ctx.font = "bold 32px Arial";
  ctx.textAlign = "center";
  ctx.fillText(text, 256, 140);
  const t = toTex(c);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false });
}
