import * as THREE from "three";
import type { Collider } from "./types";
import { makeCanvas, toTex } from "./materials";

export const FLOOR_HEIGHTS = [0, 5.1];
export const FLOOR_NAMES = ["G", "1"];

interface Car {
  id: number;
  name: string;
  z: number;
  y: number;
  state: "idle" | "moving" | "opening" | "open" | "closing";
  openAmount: number;
  doorTimer: number;
  targetFloor: number | null;
  queue: number[];
  floor: number;
  group: THREE.Group;
  doorL: THREE.Mesh;
  doorR: THREE.Mesh;
  colFloor: Collider;
  colBack: Collider;
  colSideL: Collider;
  colSideR: Collider;
  colCeil: Collider;
  colDoorL: Collider;
  colDoorR: Collider;
  indCtx: CanvasRenderingContext2D[];
  indTex: THREE.CanvasTexture[];
  lastLabel: string;
}

export class ElevatorBank {
  cars: Car[] = [];
  group = new THREE.Group();
  riders: THREE.Vector3[] = [];
  onDing?: () => void;

  constructor(steelMat: THREE.Material) {
    this.buildCar(0, -3.4, "Lift 1", steelMat);
    this.buildCar(1, -0.8, "Lift 2", steelMat);
  }

  private buildCar(id: number, cz: number, name: string, steelMat: THREE.Material): void {
    const g = new THREE.Group();
    // Cab floor: X in [-19.78, -17.62] (center -18.70, width 2.16), Z in cz +- 1.06 (depth 2.12)
    const floorBox = new THREE.Mesh(new THREE.BoxGeometry(2.16, 0.12, 2.12), steelMat);
    floorBox.position.set(-18.7, -0.06, cz);
    g.add(floorBox);
    const matBlue = new THREE.Mesh(
      new THREE.BoxGeometry(1.9, 0.008, 1.86),
      new THREE.MeshStandardMaterial({ color: 0x1f3d6e, roughness: 0.85 })
    );
    matBlue.position.set(-18.72, 0.004, cz);
    g.add(matBlue);

    const wallMat = steelMat;
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.5, 2.12), wallMat);
    back.position.set(-19.74, 1.25, cz); // X: -19.78..-19.70
    const sideL = new THREE.Mesh(new THREE.BoxGeometry(2.08, 2.5, 0.06), wallMat);
    sideL.position.set(-18.68, 1.25, cz - 1.05); // Z: cz-1.08 .. cz-1.02
    const sideR = sideL.clone();
    sideR.position.z = cz + 1.05;
    const ceil = new THREE.Mesh(
      new THREE.BoxGeometry(2.08, 0.06, 2.12),
      new THREE.MeshStandardMaterial({ color: 0xf3f0e8, roughness: 0.6 })
    );
    ceil.position.set(-18.68, 2.53, cz);
    g.add(back, sideL, sideR, ceil);

    const mirror = new THREE.Mesh(
      new THREE.BoxGeometry(0.015, 1.35, 1.4),
      new THREE.MeshStandardMaterial({ color: 0xdfeaf5, metalness: 0.95, roughness: 0.04 })
    );
    mirror.position.set(-19.695, 1.4, cz);
    g.add(mirror);

    // Handrails inside cab
    const railMat = new THREE.MeshStandardMaterial({ color: 0xe8ecf0, metalness: 0.95, roughness: 0.15 });
    const rb = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 1.75, 8), railMat);
    rb.rotation.x = Math.PI / 2;
    rb.position.set(-19.67, 0.9, cz);
    const rl = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 1.8, 8), railMat);
    rl.rotation.z = Math.PI / 2;
    rl.position.set(-18.68, 0.9, cz - 1.01);
    const rr = rl.clone();
    rr.position.z = cz + 1.01;
    g.add(rb, rl, rr);

    // Car operating panel on side wall
    const cop = new THREE.Mesh(
      new THREE.BoxGeometry(0.3, 0.9, 0.025),
      new THREE.MeshStandardMaterial({ color: 0x3a414b, metalness: 0.7, roughness: 0.35 })
    );
    cop.position.set(-17.92, 1.25, cz + 1.01);
    g.add(cop);
    for (let i = 0; i < 4; i++) {
      const btn = new THREE.Mesh(
        new THREE.BoxGeometry(0.05, 0.05, 0.012),
        new THREE.MeshBasicMaterial({ color: i < 2 ? 0xf2b632 : 0xdde6f2 })
      );
      btn.position.set(-18.0 + (i % 2) * 0.11, 1.44 - Math.floor(i / 2) * 0.1, cz + 1.0);
      g.add(btn);
    }

    const lightPanel = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.015, 1.1), new THREE.MeshBasicMaterial({ color: 0xfff3da }));
    lightPanel.position.set(-18.68, 2.497, cz);
    g.add(lightPanel);
    const cabLight = new THREE.PointLight(0xffe4b5, 4, 5, 1.5);
    cabLight.position.set(-18.68, 2.3, cz);
    g.add(cabLight);

    // Car header fascia above door travel plane
    const header = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.18, 2.12), wallMat);
    header.position.set(-17.66, 2.39, cz);
    g.add(header);

    // Sliding doors on track plane X = -17.5 (front wall X in [-17.6, -17.4])
    const doorMat = new THREE.MeshStandardMaterial({ color: 0xd0d6de, metalness: 0.85, roughness: 0.24 });
    const doorGeo = new THREE.BoxGeometry(0.05, 2.28, 0.6);
    const doorL = new THREE.Mesh(doorGeo, doorMat);
    const doorR = new THREE.Mesh(doorGeo, doorMat);
    doorL.position.set(-17.5, 1.14, cz - 0.3);
    doorR.position.set(-17.5, 1.14, cz + 0.3);
    doorL.castShadow = true;
    doorR.castShadow = true;
    this.group.add(doorL, doorR);

    const mkInd = (y: number) => {
      const [cv, ctx] = makeCanvas(256, 96);
      const tex = toTex(cv);
      tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.74, 0.28), new THREE.MeshBasicMaterial({ map: tex }));
      mesh.position.set(-17.395, y, cz);
      mesh.rotation.y = Math.PI / 2;
      this.group.add(mesh);
      return { ctx, tex };
    };
    const i0 = mkInd(2.62);
    const i1 = mkInd(7.72);

    const mkCol = (): Collider => ({
      min: new THREE.Vector3(),
      max: new THREE.Vector3(),
      enabled: true,
      isDoor: true,
      label: name,
    });

    this.cars.push({
      id,
      name,
      z: cz,
      y: 0,
      state: "open",
      openAmount: 1,
      doorTimer: 10,
      targetFloor: null,
      queue: [],
      floor: 0,
      group: g,
      doorL,
      doorR,
      colFloor: mkCol(),
      colBack: mkCol(),
      colSideL: mkCol(),
      colSideR: mkCol(),
      colCeil: mkCol(),
      colDoorL: mkCol(),
      colDoorR: mkCol(),
      indCtx: [i0.ctx, i1.ctx],
      indTex: [i0.tex, i1.tex],
      lastLabel: "",
    });
    this.group.add(g);
    this.updateCarTransforms(this.cars[this.cars.length - 1]);
  }

  private updateCarTransforms(c: Car): void {
    c.group.position.y = c.y;
    c.doorL.position.set(-17.5, c.y + 1.14, c.z - 0.3 - c.openAmount * 0.62);
    c.doorR.position.set(-17.5, c.y + 1.14, c.z + 0.3 + c.openAmount * 0.62);

    const setBox = (col: Collider, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => {
      col.min.set(x0, y0, z0);
      col.max.set(x1, y1, z1);
      col.enabled = true;
    };
    setBox(c.colFloor, -19.78, -17.62, c.y - 0.12, c.y, c.z - 1.05, c.z + 1.05);
    setBox(c.colBack, -19.78, -19.7, c.y, c.y + 2.5, c.z - 1.05, c.z + 1.05);
    setBox(c.colSideL, -19.78, -17.62, c.y, c.y + 2.5, c.z - 1.08, c.z - 1.02);
    setBox(c.colSideR, -19.78, -17.62, c.y, c.y + 2.5, c.z + 1.02, c.z + 1.08);
    setBox(c.colCeil, -19.78, -17.62, c.y + 2.5, c.y + 2.56, c.z - 1.05, c.z + 1.05);

    const leaf = (col: Collider, centerZ: number) => {
      const l0 = Math.max(centerZ - 0.3, c.z - 0.6);
      const l1 = Math.min(centerZ + 0.3, c.z + 0.6);
      col.min.set(-17.56, c.y, l0);
      col.max.set(-17.44, c.y + 2.3, l1);
      col.enabled = l1 - l0 > 0.03;
    };
    leaf(c.colDoorL, c.doorL.position.z);
    leaf(c.colDoorR, c.doorR.position.z);
  }

  private drawIndicators(c: Car): void {
    const fl = Math.abs(c.y - 0) < 0.12 ? "G" : Math.abs(c.y - 5.1) < 0.12 ? "1" : Math.round((c.y / 5.1) * 10) / 10;
    const arrow = c.state === "moving" ? (c.targetFloor === 1 ? "▲" : "▼") : "•";
    const label = `${arrow} ${fl}`;
    if (label !== c.lastLabel) {
      c.lastLabel = label;
      for (let i = 0; i < 2; i++) {
        const ctx = c.indCtx[i];
        ctx.fillStyle = "#071226";
        ctx.fillRect(0, 0, 256, 96);
        ctx.fillStyle = "#f2b632";
        ctx.font = "bold 52px Arial";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(label, 128, 50);
        c.indTex[i].needsUpdate = true;
      }
    }
  }

  callTo(liftId: number, floorIdx: number): void {
    const c = this.cars[Math.max(0, Math.min(this.cars.length - 1, liftId))];
    const fy = FLOOR_HEIGHTS[floorIdx];
    if (Math.abs(c.y - fy) < 0.02 && c.state !== "moving") {
      if (c.state === "idle" || c.state === "closing") c.state = "opening";
      return;
    }
    if (c.state === "idle") {
      c.targetFloor = floorIdx;
      c.state = "moving";
    } else if (!c.queue.includes(floorIdx)) {
      c.queue.push(floorIdx);
      if (c.state === "open" && c.doorTimer > 2) c.doorTimer = 1.8;
    }
  }

  selectFloor(liftId: number, floorIdx: number): void {
    const c = this.cars[Math.max(0, Math.min(this.cars.length - 1, liftId))];
    const fy = FLOOR_HEIGHTS[floorIdx];
    if (Math.abs(c.y - fy) < 0.02) {
      if (c.state !== "open" && c.state !== "opening") c.state = "opening";
      return;
    }
    c.targetFloor = floorIdx;
    if (c.state === "open" || c.state === "idle") c.state = "closing";
  }

  isReadyAt(liftId: number, floorIdx: number): boolean {
    const c = this.cars[liftId];
    return c.state === "open" && c.openAmount >= 0.92 && Math.abs(c.y - FLOOR_HEIGHTS[floorIdx]) < 0.02;
  }

  isInsideCar(liftId: number, pos: THREE.Vector3): boolean {
    const c = this.cars[liftId];
    return pos.x > -19.65 && pos.x < -17.58 && Math.abs(pos.z - c.z) < 0.9 && Math.abs(pos.y - c.y) < 0.4;
  }

  outsideSpot(liftId: number, floorIdx: number): THREE.Vector3 {
    return new THREE.Vector3(-16.3, FLOOR_HEIGHTS[floorIdx], this.cars[liftId].z);
  }

  get colliders(): Collider[] {
    const out: Collider[] = [];
    for (const c of this.cars) out.push(c.colFloor, c.colBack, c.colSideL, c.colSideR, c.colCeil, c.colDoorL, c.colDoorR);
    return out;
  }

  private riderInDoorway(c: Car): boolean {
    for (const p of this.riders) {
      if (Math.abs(p.x - -17.5) < 0.36 && Math.abs(p.z - c.z) < 0.62 && Math.abs(p.y - c.y) < 1.8) return true;
    }
    return false;
  }

  update(dt: number): void {
    for (const c of this.cars) {
      switch (c.state) {
        case "idle":
          break;
        case "opening":
          c.openAmount = Math.min(1, c.openAmount + dt * 1.5);
          if (c.openAmount >= 1) {
            c.state = "open";
            c.doorTimer = 8;
          }
          break;
        case "open":
          c.doorTimer -= dt;
          if (this.riderInDoorway(c)) c.doorTimer = Math.max(c.doorTimer, 4);
          if (c.doorTimer <= 0) c.state = "closing";
          break;
        case "closing":
          if (this.riderInDoorway(c)) {
            c.state = "opening";
            break;
          }
          c.openAmount = Math.max(0, c.openAmount - dt * 1.5);
          if (c.openAmount <= 0.001) {
            if (c.targetFloor === null) c.targetFloor = c.queue.shift() ?? null;
            if (c.targetFloor !== null && Math.abs(c.y - FLOOR_HEIGHTS[c.targetFloor]) > 0.01) {
              c.state = "moving";
            } else {
              c.floor = c.y > 2.5 ? 1 : 0;
              c.targetFloor = null;
              c.state = "opening";
            }
          }
          break;
        case "moving": {
          if (c.targetFloor === null) {
            const next = c.queue.shift() ?? null;
            c.targetFloor = next;
            if (next === null) {
              c.state = "idle";
              break;
            }
          }
          const tf = c.targetFloor as number;
          const ty = FLOOR_HEIGHTS[tf];
          const dist = ty - c.y;
          const dir = Math.sign(dist);
          const speed = Math.min(2.8, 0.9 + Math.abs(dist) * 1.9);
          let step = dir * speed * dt;
          if (Math.abs(step) >= Math.abs(dist)) step = dist;
          c.y += step;
          for (const r of this.riders) {
            if (r.x > -19.78 && r.x < -17.61 && Math.abs(r.z - c.z) < 1.0 && Math.abs(r.y - (c.y - step)) < 0.6) {
              r.y += step;
            }
          }
          if (c.y === ty) {
            c.floor = tf;
            c.targetFloor = null;
            c.state = "opening";
            this.onDing?.();
          }
          break;
        }
      }
      this.updateCarTransforms(c);
      this.drawIndicators(c);
    }
  }
}
