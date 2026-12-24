import * as THREE from "three";
import type { Player } from "./player";

/** What the visitor can carry. One thing at a time. */
export type HeldKind = "cup" | "leaflet" | "slip";
export const SIPS = 3;

/** The thing in the visitor's hand: in the avatar's hand, or in front of the eyes. */
export class Held {
  kind: HeldKind | null = null;
  sips = 0;
  /** Told when the cup is empty or is put down. */
  onChange: () => void = () => {};
  private readonly group = new THREE.Group();
  private readonly cup = new THREE.Group();
  /** The cup has coffee in it. */
  coffee = false;
  private readonly drinkColor: THREE.Color;
  private readonly water: THREE.Mesh;
  private readonly sheet: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial[]>;
  private readonly made: { dispose: () => void }[] = [];
  private drinking = 0;
  private reading = false;
  private tilt = 0;
  private close = 0;
  private level = 1;
  private readonly want = new THREE.Vector3();
  private readonly turn = new THREE.Quaternion();
  private readonly euler = new THREE.Euler();

  constructor(private readonly scene: THREE.Object3D) {
    const keep = <T extends { dispose: () => void }>(o: T): T => (this.made.push(o), o);
    // An open paper cup with a blue band
    const paper = keep(new THREE.MeshStandardMaterial({ color: 0xf4f2ec, roughness: 0.8, side: THREE.DoubleSide }));
    const blue = keep(new THREE.MeshStandardMaterial({ color: 0x1558d6, roughness: 0.6, side: THREE.DoubleSide }));
    const wall = [[0.0255, -0.045], [0.027, -0.045], [0.0355, 0.043], [0.0368, 0.045], [0.0355, 0.0465]].map(([x, y]) => new THREE.Vector2(x, y));
    this.cup.add(new THREE.Mesh(keep(new THREE.LatheGeometry(wall, 28)), paper));
    this.cup.add(new THREE.Mesh(keep(new THREE.CylinderGeometry(0.0326, 0.0296, 0.03, 28, 1, true)), blue));
    const base = new THREE.Mesh(keep(new THREE.CircleGeometry(0.0268, 24)), paper);
    base.rotation.x = -Math.PI / 2;
    base.position.y = -0.043;
    this.cup.add(base);
    this.water = new THREE.Mesh(keep(new THREE.CircleGeometry(0.033, 24)), keep(new THREE.MeshStandardMaterial({ color: 0xa9cfe6, roughness: 0.08, transparent: true, opacity: 0.8 })));
    this.drinkColor = (this.water.material as THREE.MeshStandardMaterial).color;
    this.water.rotation.x = -Math.PI / 2;
    this.cup.add(this.water);

    const front = keep(new THREE.MeshStandardMaterial({ roughness: 0.7 }));
    const back = keep(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.75 }));
    this.sheet = new THREE.Mesh(keep(new THREE.BoxGeometry(1, 1, 0.004)), [back, back, back, back, front, back]);
    this.group.add(this.cup, this.sheet);
    this.group.traverse((o) => (o.castShadow = true));
    this.group.visible = false;
    scene.add(this.group);
  }

  /** `cover` draws the printed side of a leaflet or a slip. */
  take(kind: HeldKind, cover?: (c: CanvasRenderingContext2D, w: number, h: number) => void, coffee = false): void {
    this.coffee = coffee;
    this.drinkColor.setHex(coffee ? 0x4a2a16 : 0xa9cfe6);
    this.kind = kind;
    this.sips = kind === "cup" ? SIPS : 0;
    this.level = 1;
    this.drinking = 0;
    this.cup.visible = kind === "cup";
    this.sheet.visible = kind !== "cup";
    if (kind !== "cup" && cover) {
      const [w, h] = kind === "slip" ? [512, 256] : [320, 448];
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      cover(c.getContext("2d")!, w, h);
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      const m = this.sheet.material[4];
      m.map?.dispose();
      m.map = tex;
      m.needsUpdate = true;
      this.sheet.scale.set(kind === "slip" ? 0.2 : 0.13, kind === "slip" ? 0.1 : 0.182, 1);
    }
    this.onChange();
  }

  putAway(): void {
    if (!this.kind) return;
    this.kind = null;
    this.reading = false;
    this.group.visible = false;
    this.onChange();
  }

  /** One sip. False while the last one is still going down. */
  drink(): boolean {
    if (this.kind !== "cup" || this.drinking > 0 || !this.sips) return false;
    this.drinking = 1.9;
    return true;
  }
  read(on: boolean): void {
    this.reading = on;
  }

  update(dt: number, player: Player, camera: THREE.Camera, firstPerson: boolean, hidden: boolean): void {
    if (!this.kind) {
      player.arm = null;
      return;
    }
    if (this.drinking > 0) {
      this.drinking -= dt;
      if (this.drinking < 0.75 && this.level > (this.sips - 1) / SIPS) this.level = Math.max((this.sips - 1) / SIPS, this.level - dt * 0.7);
      if (this.drinking <= 0) {
        this.sips--;
        this.level = this.sips / SIPS;
        if (!this.sips) return this.putAway();
        this.onChange();
      }
    }
    const up = this.drinking > 0.35;
    player.arm = up ? "drink" : this.reading ? "read" : "hold";
    this.close = THREE.MathUtils.damp(this.close, up ? 1 : 0, 7, dt);
    this.tilt = THREE.MathUtils.damp(this.tilt, up && this.drinking < 1.45 ? 1 : 0, 6, dt);
    const fill = -0.036 + 0.07 * this.level;
    this.water.position.y = fill;
    this.water.scale.setScalar(0.82 + 0.18 * this.level);
    this.water.visible = this.level > 0.02;

    const g = this.group;
    g.visible = !hidden && (firstPerson || (player.avatar.ready && player.avatar.group.visible));
    if (!g.visible) return;
    if (firstPerson) {
      if (g.parent !== this.scene) this.scene.add(g);
      const cup = this.kind === "cup";
      this.want.set(cup ? 0.15 : 0.17, cup ? -0.14 : -0.13, cup ? -0.4 : -0.42);
      if (this.reading) this.want.set(0.1, -0.09, -0.36);
      this.want.lerp(new THREE.Vector3(0.015, -0.085, -0.17), this.close);
      this.want.y += Math.sin(player.stepDistance * 5) * 0.003;
      camera.updateMatrixWorld();
      g.position.copy(this.want).applyMatrix4(camera.matrixWorld);
      this.euler.set(cup ? 0.12 + this.tilt * 0.75 : -0.12, cup ? 0 : -0.16, 0);
      g.quaternion.setFromRotationMatrix(camera.matrixWorld).multiply(this.turn.setFromEuler(this.euler));
      return;
    }
    if (g.parent !== player.avatar.group) player.avatar.group.add(g);
    g.position.copy(player.avatar.grip);
    if (this.kind === "cup") {
      this.euler.set(-this.tilt * 0.95, 0, 0);
      g.position.y += 0.012;
    } else {
      // Held at the lower edge and turned to the reader's face
      this.euler.set(0.6, Math.PI, 0);
      g.position.y += this.kind === "slip" ? 0.045 : 0.075;
      g.position.z += 0.015;
    }
    g.quaternion.setFromEuler(this.euler);
  }

  dispose(): void {
    this.group.removeFromParent();
    this.sheet.material[4].map?.dispose();
    for (const m of this.made) m.dispose();
  }
}
