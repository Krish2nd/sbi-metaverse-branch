import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { LEAN, shrink, crispTextures } from "./lean";
import { drop, shoreX } from "./horizon";
import { GY } from "./roads";

/** The height of the sea surface: the shore level, dropped and following the curve. */
export const seaY = (x: number, z: number): number => GY - 3.4 - drop(x, z);

export interface BoatSpec {
  name: string;
  file: string;
  /** True length and beam in metres. */
  length: number;
  beam: number;
  /** Top speed in m/s. */
  top: number;
  /** Yaw added to the model so its bow faces +z. */
  spin: number;
  /** Extra vertical squash so the model's proportions match a real hull. */
  squashY: number;
  /** Waterline height above the keel, as a share of the model's height. */
  draft: number;
  /** Helm place, as shares of (beam, height from keel, length); aft is negative z. */
  helm: [number, number, number];
  /** How far the seated skipper sinks below the helm point, onto the bench. */
  seatDrop?: number;
  blurb: [string, string, string];
}

export const BOAT_SPECS: BoatSpec[] = [
  {
    name: "Cruiser Motor Yacht", file: "cruiser-motor-yacht.glb", length: 12.8, beam: 3, top: 13,
    spin: Math.PI, squashY: 1, draft: 0.31, helm: [0, 0.95, -0.28], seatDrop: 0.3,
    blurb: ["A proper cruiser with a textured hull and cabin. Anchor's up — the bay is yours.", "एक असली क्रूजर जिसकी पतवार और केबिन की बनावट है। लंगर उठा — खाड़ी आपकी है।", "खरा क्रूझर ज्याच्या हल आणि केबिनची पोत आहे. नांगर वर — खाडी तुमची आहे."],
  },
  {
    name: "Catamaran Sailboat", file: "catamaran-sailboat.glb", length: 13, beam: 6.2, top: 11,
    spin: 0, squashY: 1, draft: 0.3, helm: [0, 0.36, -0.3], seatDrop: 0.3,
    blurb: ["Twin hulls and a tall rig: quiet, wide and fast.", "जुड़वां पतवार और ऊँचा मस्तूल: शांत, चौड़ी और तेज़।", "जुळी पतवारे आणि उंच मस्तूल: शांत, रुंद आणि वेगवान."],
  },
];

/** A boat at anchor or under way. The group's origin rides at the waterline, bow +z. */
export class Boat {
  readonly group = new THREE.Group();
  readonly home: { x: number; z: number; yaw: number };
  x = 0;
  z = 0;
  yaw = 0;
  speed = 0;
  readonly helmLocal = new THREE.Vector3(0, 1, 0);
  loaded = false;

  constructor(
    readonly spec: BoatSpec,
    x: number,
    z: number,
    yaw: number
  ) {
    this.home = { x, z, yaw };
    this.reset();
  }

  get name(): string {
    return this.spec.name;
  }
  get len(): number {
    return this.spec.length;
  }
  get beam(): number {
    return this.spec.beam;
  }

  /** Back at its mooring, still water bobbing. */
  reset(): void {
    this.x = this.home.x;
    this.z = this.home.z;
    this.yaw = this.home.yaw;
    this.speed = 0;
    this.group.position.set(this.x, seaY(this.x, this.z), this.z);
    this.group.rotation.set(0, this.yaw, 0);
  }

  /** Gentle bobbing while at anchor. The sailing update overrides this when under way. */
  pin(t: number): void {
    this.group.position.set(
      this.x,
      seaY(this.x, this.z) + Math.sin(t * 0.8 + this.x * 0.05 + this.z * 0.06) * 0.06,
      this.z
    );
    this.group.rotation.set(
      Math.sin(t * 0.6 + this.z * 0.05) * 0.006,
      this.yaw,
      Math.sin(t * 0.5 + this.x * 0.045) * 0.009,
      "YXZ"
    );
  }

  /** Where the skipper stands, in world space. */
  helm(out: THREE.Vector3): THREE.Vector3 {
    return out.copy(this.helmLocal).applyAxisAngle(THREE.Object3D.DEFAULT_UP, this.yaw).add(this.group.position);
  }
}

let loader: GLTFLoader | null = null;
function boatLoader(): GLTFLoader {
  if (!loader) {
    loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const draco = new DRACOLoader();
    draco.setDecoderPath(new URL("./draco/", document.baseURI).href);
    loader.setDRACOLoader(draco);
  }
  return loader;
}

/** Loads a boat's model into its group: true length, waterline at y=0, bow towards +z. */
export async function loadBoatModel(boat: Boat): Promise<void> {
  const spec = boat.spec;
  const gltf = await boatLoader().loadAsync(new URL(`./models/boats/${spec.file}`, document.baseURI).href);
  const scene = gltf.scene;
  if (LEAN) await shrink(scene, 1024);
  crispTextures(scene);
  scene.rotation.y = spec.spin;
  scene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(scene);
  const size = box.getSize(new THREE.Vector3());
  const horiz = Math.max(size.x, size.z);
  if (horiz > 0) scene.scale.multiplyScalar(spec.length / horiz);
  scene.scale.y *= spec.squashY;
  scene.updateMatrixWorld(true);
  const box2 = new THREE.Box3().setFromObject(scene);
  const size2 = box2.getSize(new THREE.Vector3());
  const centre = box2.getCenter(new THREE.Vector3());
  scene.position.set(-centre.x, -(box2.min.y + size2.y * spec.draft), -centre.z);

  scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh) mesh.castShadow = true;
  });
  boat.helmLocal.set(spec.helm[0] * spec.beam, (spec.helm[1] - spec.draft) * size2.y, spec.helm[2] * spec.length);
  boat.group.add(scene);
  boat.loaded = true;
}

/** The steering of a boat under way: an engine pace with rudder bite that grows with way on. */
export class Sail {
  boat: Boat | null = null;
  yaw = 0;
  speed = 0;
  /** Metres sailed since boarding. */
  metres = 0;

  enter(boat: Boat): void {
    this.boat = boat;
    this.yaw = boat.yaw;
    this.speed = 0;
    this.metres = 0;
  }

  leave(): void {
    if (this.boat) this.boat.speed = 0;
    this.boat = null;
    this.speed = 0;
  }

  update(dt: number, push: number, steer: number, t: number): void {
    const b = this.boat;
    if (!b || dt <= 0) return;
    const top = b.spec.top;
    if (push > 0) this.speed = Math.min(top, this.speed + push * 2.6 * (1 - (this.speed / (top * 1.15)) ** 2) * dt);
    else if (push < 0) this.speed = Math.max(-3, this.speed + push * 2.2 * dt);
    else this.speed -= Math.sign(this.speed) * Math.min(Math.abs(this.speed), (0.25 + Math.abs(this.speed) * 0.12) * dt);
    const bite = 0.22 + 0.8 * Math.min(1, Math.abs(this.speed) / top);
    // Right input must swing the bow screen-right. The camera looks along the
    // bow (+z), so screen-right is -x and a right turn decreases yaw — hence
    // the subtraction (cars compensate the same way in Drive).
    this.yaw -= steer * bite * dt * (this.speed < 0 ? -1 : 1) * 0.62;
    this.yaw = Math.atan2(Math.sin(this.yaw), Math.cos(this.yaw));
    let nx = b.x + Math.sin(this.yaw) * this.speed * dt;
    let nz = b.z + Math.cos(this.yaw) * this.speed * dt;
    // Keep off the beach and inside the world; the bridged channel stays open.
    nx = Math.min(nx, shoreX(nz) - 9);
    nx = Math.max(-2400, Math.min(400, nx));
    nz = Math.max(-2400, Math.min(2400, nz));
    // The bridge deck hangs barely two metres over the water: no hull, let
    // alone a mast, fits under it. Crossing its line used to clip straight
    // through the span (the abrupt pop); now the boat slides along the side
    // of the bridge it approached from, turning away when the helm eases.
    if (nx < -84) {
      const halfBand = 8.2 + b.spec.beam / 2;
      if (Math.abs(nz - 33) < halfBand) {
        nz = Math.abs(b.z - 33) >= halfBand ? b.z : 33 + (b.z >= 33 ? halfBand : -halfBand);
        this.speed *= 0.94;
      }
    }
    this.metres += Math.hypot(nx - b.x, nz - b.z);
    b.x = nx;
    b.z = nz;
    b.yaw = this.yaw;
    b.speed = this.speed;
    const sp = Math.min(1, Math.abs(this.speed) / top);
    b.group.position.set(b.x, seaY(b.x, b.z) + Math.sin(t * 0.9 + b.x * 0.045 + b.z * 0.06) * (0.07 + 0.1 * sp), b.z);
    b.group.rotation.set(
      Math.sin(t * 0.7 + b.z * 0.05) * (0.006 + 0.02 * sp) - sp * 0.012,
      b.yaw,
      Math.sin(t * 0.55 + b.x * 0.05) * (0.008 + 0.014 * sp) + steer * sp * 0.03,
      "YXZ"
    );
  }

  helm(out: THREE.Vector3): THREE.Vector3 {
    return this.boat!.helm(out);
  }
}
