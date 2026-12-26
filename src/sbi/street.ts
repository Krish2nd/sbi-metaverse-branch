import { LEAN, shrink } from "./lean";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { steeringWheel } from "./steering";

export type CarModel = "compact" | "hatch" | "van" | "suv" | "sedan" | "wagon";

export interface CarSpot {
  model: CarModel;
  /** Multiplies the neutral paint baked into the model. */
  tint: number;
  /** Parked cars get a fixed pose; moving cars hang off a group the city drives. */
  x?: number;
  z?: number;
  rotY?: number;
  parent?: THREE.Group;
}

export interface TreeSpot {
  x: number;
  /** Ground height, when it is not that of the grounds. Such trees stand in the city and cast no shadow. */
  y?: number;
  z: number;
  s: number;
}

interface Wheels {
  mesh: THREE.InstancedMesh;
  hubs: THREE.Vector3[];
  base: THREE.Matrix4;
  angle: number;
  steer: number;
}

/**
 * Realistic cars and trees, loaded after the branch is already walkable.
 * Every tree of one kind in one area is a single instanced draw, and moving cars
 * draw their four turning wheels as one instanced mesh.
 */
export class StreetModels {
  readonly group = new THREE.Group();
  private readonly loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  private readonly wind = { value: 0 };
  private readonly optics: THREE.MeshStandardMaterial[] = [];
  private readonly wheels = new Map<THREE.Group, Wheels>();
  private readonly foliage: THREE.InstancedMesh[] = [];
  private readonly m4 = new THREE.Matrix4();
  private readonly spin = new THREE.Matrix4();
  private readonly flip = new THREE.Matrix4().makeRotationY(Math.PI);
  private leafShadows = true;
  private day = true;
  /** Trees and cars, with the share of sky light each one keeps at night. */
  private readonly skylit = new Map<THREE.MeshStandardMaterial, number>();
  private env: THREE.Texture | null = null;
  private sky = 1;
  private disposed = false;

  private async open(file: string): Promise<THREE.Group> {
    const gltf = await this.loader.loadAsync(new URL(`./models/street/${file}`, document.baseURI).href);
    if (this.disposed) throw new Error("Scene closed while loading.");
    if (LEAN) await shrink(gltf.scene, 1024);
    gltf.scene.updateMatrixWorld(true);
    return gltf.scene;
  }

  async loadCars(spots: CarSpot[], groundY: number): Promise<void> {
    const src = await this.open("cars.glb");
    const seen = new Set<THREE.Material>();
    src.traverse((o) => {
      const mat = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      if (!mat || seen.has(mat)) return;
      seen.add(mat);
      this.light(mat, 0.3);
      if (mat.name === "optics") {
        // Lamps read their own colour at night, so headlights glow white and tail lights red.
        mat.emissiveMap = mat.map;
        mat.emissive.setHex(0xffffff);
        this.optics.push(mat);
      }
    });
    this.applyDay();

    for (const spot of spots) {
      const node = src.getObjectByName(spot.model);
      const shell = node?.getObjectByName(`${spot.model}_shell`);
      const wheel = node?.getObjectByName(`${spot.model}_wheel`) as THREE.Mesh | undefined;
      if (!shell || !wheel?.isMesh) throw new Error(`Car model is missing: ${spot.model}`);
      const car = spot.parent ?? new THREE.Group();
      if (!spot.parent) {
        car.position.set(spot.x ?? 0, groundY, spot.z ?? 0);
        car.rotation.y = spot.rotY ?? 0;
        this.group.add(car);
      }

      const body = shell.clone(true);
      body.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        const mat = mesh.material as THREE.MeshStandardMaterial;
        const paint = mat.name !== "glass" && mat.name !== "optics";
        if (paint) {
          const own = mat.clone();
          own.color.setHex(spot.tint);
          mesh.material = own;
        }
        mesh.castShadow = paint;
        mesh.receiveShadow = paint;
      });
      body.name = "shell";
      const inner = new THREE.Group();
      inner.add(body);

      const hubs = (wheel.userData.hubs as number[][]).map((h) => new THREE.Vector3(h[0], h[1], h[2]));
      const mesh = new THREE.InstancedMesh(wheel.geometry, wheel.material, hubs.length);
      wheel.updateMatrix();
      const set: Wheels = { mesh, hubs, base: wheel.matrix.clone(), angle: 0, steer: 0 };
      this.pose(set);
      mesh.computeBoundingSphere();
      inner.add(mesh);
      // A steering wheel inside, low on the driver's side, for hands to hold.
      const swheel = steeringWheel();
      swheel.tilt.position.set(-0.37, 1.0, Math.max(...hubs.map((h) => h.z)) - 0.62);
      inner.add(swheel.tilt);
      car.userData.steerWheel = swheel.spin;
      car.userData.wheelR = 0.19;
      car.userData.seatX = -0.36;
      // A model may be authored floating above its tyres: settle the whole
      // car so its lowest point rests on the ground it stands on.
      inner.updateMatrixWorld(true);
      const bb = new THREE.Box3().setFromObject(inner);
      if (Number.isFinite(bb.min.y)) inner.position.y = -bb.min.y;
      car.add(inner);
      if (spot.parent) {
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.wheels.set(spot.parent, set);
      }
    }
  }

  private clear: THREE.MeshStandardMaterial | null = null;
  private solidGlass: THREE.Material | null = null;
  seeInside(car: THREE.Object3D, on: boolean): void {
    car.traverse((o) => {
      const mesh = o as THREE.Mesh;
      const mat = mesh.material as THREE.MeshStandardMaterial | undefined;
      if (!mesh.isMesh || mat?.name !== "glass") return;
      this.solidGlass ??= mat;
      if (!this.clear) {
        this.clear = (this.solidGlass as THREE.MeshStandardMaterial).clone();
        this.clear.transparent = true;
        this.clear.opacity = 0.38;
        this.clear.depthWrite = false;
        this.light(this.clear, 0.3);
      }
      mesh.material = on ? this.clear : this.solidGlass;
    });
  }

  private pose(w: Wheels): void {
    for (let i = 0; i < w.hubs.length; i++) {
      const hub = w.hubs[i];
      this.m4.makeTranslation(hub.x, hub.y, hub.z);
      if (hub.z > 0 && w.steer) this.m4.multiply(this.spin.makeRotationY(w.steer));
      this.m4.multiply(this.spin.makeRotationX(w.angle));
      if (hub.x < 0) this.m4.multiply(this.flip);
      w.mesh.setMatrixAt(i, this.m4.multiply(w.base));
    }
    w.mesh.instanceMatrix.needsUpdate = true;
  }

  /** Straightens a car's wheels again (used when the world is reset). */
  resetWheels(car: THREE.Group): void {
    const w = this.wheels.get(car);
    if (!w) return;
    w.angle = 0;
    w.steer = 0;
    this.pose(w);
  }

  /** Rolls the wheels of a moving car by the distance it just covered. */
  roll(car: THREE.Group, metres: number, steer?: number): void {
    const w = this.wheels.get(car);
    if (!w || (metres === 0 && (steer === undefined || Math.abs(steer - w.steer) < 0.01))) return;
    if (steer !== undefined) w.steer += (steer - w.steer) * 0.3;
    w.angle = (w.angle + metres / w.hubs[0].y) % (Math.PI * 2);
    this.pose(w);
  }

  async loadTrees(spots: TreeSpot[], groundY: number): Promise<void> {
    const src = await this.open("trees.glb");
    const kinds = src.children[0]?.children.length && src.children.length === 1 ? src.children[0].children : src.children;
    // Neighbouring trees share a draw but different areas can still be culled.
    const area = (s: TreeSpot) => (s.y !== undefined ? `city${s.x > 0 ? 1 : 0}${s.z > 20 ? 1 : 0}` : s.x > 22 ? "east" : s.x < -22 ? "west" : s.z > 0 ? "front" : "back");
    const sets = new Map<string, TreeSpot[]>();
    spots.forEach((s, i) => {
      const key = `${i % kinds.length}|${area(s)}`;
      const list = sets.get(key);
      if (list) list.push(s);
      else sets.set(key, [s]);
    });
    const place = new THREE.Matrix4();
    const turn = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const prepared = new Set<THREE.Material>();
    for (const [key, list] of sets) {
      const kind = kinds[Number(key.split("|")[0])];
      kind.traverse((o) => {
        const part = o as THREE.Mesh;
        if (!part.isMesh) return;
        const mat = part.material as THREE.MeshStandardMaterial;
        const leaf = mat.alphaTest > 0;
        if (leaf && !prepared.has(mat)) {
          prepared.add(mat);
          this.foliageMaterial(mat, groundY);
        }
        this.light(mat, 0.08);
        const inst = new THREE.InstancedMesh(part.geometry, mat, list.length);
        list.forEach((s, i) => {
          turn.setFromAxisAngle(up, (s.x * 1.7 + s.z * 2.3) % (Math.PI * 2));
          place.compose(new THREE.Vector3(s.x, (s.y ?? groundY) - 0.03, s.z), turn, new THREE.Vector3(s.s, s.s, s.s));
          inst.setMatrixAt(i, place.multiply(part.matrixWorld));
        });
        inst.computeBoundingSphere();
        const city = list[0].y !== undefined;
        inst.castShadow = !city && (!leaf || this.leafShadows);
        inst.receiveShadow = !leaf;
        if (leaf && !city) this.foliage.push(inst);
        this.group.add(inst);
      });
    }
  }

  /** Crown-shaped normals are baked in, so back faces must not flip them; leaves also sway slightly. */
  private foliageMaterial(mat: THREE.MeshStandardMaterial, groundY: number): void {
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uWind = this.wind;
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <normal_fragment_begin>",
        THREE.ShaderChunk.normal_fragment_begin.replace(/normal \*= faceDirection;/g, "")
      );
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nuniform float uWind;")
        .replace(
          "#include <project_vertex>",
          `vec4 mvPosition = instanceMatrix * vec4( transformed, 1.0 );
          float swayH = max( 0.0, mvPosition.y - ${(groundY + 1.6).toFixed(2)} );
          mvPosition.x += sin( uWind * 1.15 + mvPosition.x * 0.4 + mvPosition.z * 0.33 ) * 0.014 * swayH;
          mvPosition.z += cos( uWind * 0.9 + mvPosition.x * 0.31 ) * 0.01 * swayH;
          mvPosition = modelViewMatrix * mvPosition;
          gl_Position = projectionMatrix * mvPosition;`
        );
    };
  }

  /** Leaf shadows are the costliest part on slow devices; the soft ground shadow stays. */
  setLeafShadows(on: boolean): void {
    this.leafShadows = on;
    for (const f of this.foliage) f.castShadow = on;
  }

  setDay(day: boolean): void {
    this.day = day;
    this.applyDay();
  }

  /** Sky light on trees and cars: 1 at noon, 0 at night. */
  setSkyLight(env: THREE.Texture | null, sky: number): void {
    this.env = env;
    this.sky = sky;
    for (const [mat, floor] of this.skylit) this.light(mat, floor);
  }

  private light(mat: THREE.MeshStandardMaterial, floor: number): void {
    this.skylit.set(mat, floor);
    // Three only honours the strength when the material holds the light map itself.
    if (this.env && mat.envMap !== this.env) {
      mat.envMap = this.env;
      mat.needsUpdate = true;
    }
    mat.envMapIntensity = floor + (1 - floor) * this.sky;
  }

  private applyDay(): void {
    for (const m of this.optics) m.emissiveIntensity = this.day ? 0 : 1.6;
  }

  update(t: number): void {
    this.wind.value = t;
  }

  dispose(): void {
    this.disposed = true;
    this.wheels.clear();
    this.skylit.clear();
    this.foliage.length = 0;
  }
}
