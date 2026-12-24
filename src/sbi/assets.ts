import * as THREE from "three";
import { groundAt } from "./roads";
import { GLTFLoader, type GLTF } from "three/addons/loaders/GLTFLoader.js";
import { TransformControls } from "three/addons/controls/TransformControls.js";
import type { Vehicle } from "./drive";
import type { Collider } from "./types";
import type { World } from "./world";

export interface PlacedAsset {
  id: string;
  name: string;
  bytes: number;
  root: THREE.Group;
  mixer: THREE.AnimationMixer | null;
  actions: THREE.AnimationAction[];
  active: number;
  collider: Collider | null;
  collisions: boolean;
  /** Set once it has been driven. */
  vehicle?: Vehicle;
  triangles: number;
  textureBytes: number;
}

export interface AssetSummary {
  id: string;
  name: string;
  bytes: number;
  triangles: number;
  animations: string[];
  active: number;
  collisions: boolean;
  driven: boolean;
}

/** Formats Three.js accepts for a locally chosen model file. */
export const ACCEPTED_EXTENSIONS = ".glb,.gltf,.fbx,.obj";
export const PREFERRED_EXTENSIONS = ".glb,.gltf";
const MAX_FILE_BYTES = 80 * 1024 * 1024;
const MAX_TEXTURE_EDGE = 2048;

/**
 * Loads model files picked from the visitor's own device and places them in the
 * branch. Everything stays on the machine: files are read with FileReader and
 * handed to the loader as ArrayBuffer or a blob URL, so no upload or external
 * request happens.
 */
export class AssetManager {
  readonly root = new THREE.Group();
  readonly gizmo: TransformControls;
  assets: PlacedAsset[] = [];
  selected: string | null = null;
  private loader = new GLTFLoader();
  private objectUrls = new Map<string, string>();
  private onNotice: (m: string) => void;
  private onSelect: () => void;

  readonly gizmoHelper: THREE.Object3D;

  constructor(
    private camera: THREE.PerspectiveCamera,
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    private world: World,
    cb: { onNotice: (m: string) => void; onSelect: () => void }
  ) {
    this.onNotice = cb.onNotice;
    this.onSelect = cb.onSelect;
    this.gizmo = new TransformControls(camera, renderer.domElement);
    this.gizmo.setSize(0.8);
    this.gizmo.enabled = false;
    // three r170+: the controls are a Controls instance, not an Object3D, so
    // the visual helper is what joins the scene graph.
    this.gizmoHelper = this.gizmo.getHelper();
    this.gizmoHelper.visible = false;
    scene.add(this.gizmoHelper);
    this.gizmo.addEventListener("dragging-changed", (e) => {
      // Orbit/free look must not fight the handle while it is being dragged.
      cb.onSelect();
      void (e as unknown as { value: boolean }).value;
    });
    this.gizmo.addEventListener("objectChange", () => {
      const asset = this.current;
      if (asset) this.syncCollider(asset);
      cb.onSelect();
    });
    this.root.name = "visitorAssets";
    scene.add(this.root);
  }

  get current(): PlacedAsset | null {
    return this.assets.find((a) => a.id === this.selected) ?? null;
  }

  get summary(): AssetSummary[] {
    return this.assets.map((a) => ({
      id: a.id,
      name: a.name,
      bytes: a.bytes,
      triangles: a.triangles,
      animations: a.actions.map((x) => x.getClip().name),
      active: a.active,
      collisions: a.collisions,
      driven: !!a.vehicle,
    }));
  }

  /** Reads a file the visitor chose and places it in front of the camera. */
  async addFile(file: File): Promise<PlacedAsset | null> {
    const lower = file.name.toLowerCase();
    const supported = [".glb", ".gltf", ".fbx", ".obj"];
    const ext = supported.find((e) => lower.endsWith(e));
    if (!ext) {
      this.onNotice(`“${file.name}” is not a model file. Use ${supported.join(", ")}.`);
      return null;
    }
    if (file.size > MAX_FILE_BYTES) {
      this.onNotice(`“${file.name}” is ${(file.size / 1048576).toFixed(1)} MB — keep files under 80 MB.`);
      return null;
    }
    if (ext !== ".glb" && ext !== ".gltf") {
      this.onNotice(`${ext.toUpperCase()} needs a conversion to glTF first — see the notes in the help panel.`);
      return null;
    }
    try {
      const gltf = await this.readGltf(file, ext);
      return this.place(gltf, file.name, file.size);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.onNotice(
        lower.endsWith(".gltf") && /fetch|404|network/i.test(msg)
          ? "A .gltf file references external buffers or textures. Export as a single .glb so everything travels in one file."
          : `Could not read “${file.name}”: ${msg}`
      );
      return null;
    }
  }

  /** Buffer-based read so the file never leaves the device. */
  private readGltf(file: File, ext: string): Promise<GLTF> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("the file could not be read"));
      reader.onload = () => {
        const data = reader.result as ArrayBuffer;
        if (ext === ".glb") {
          this.loader.parse(data, "", resolve, reject);
          return;
        }
        // .gltf is JSON: a blob URL lets the loader resolve sibling buffers that
        // were dropped alongside it, which a plain data URI cannot.
        const url = URL.createObjectURL(new Blob([data], { type: "model/gltf+json" }));
        this.objectUrls.set(file.name, url);
        this.loader.load(
          url,
          resolve,
          undefined,
          () => reject(new Error("external .bin or texture files are missing"))
        );
      };
      reader.readAsArrayBuffer(file);
    });
  }

  private place(gltf: GLTF, name: string, bytes: number): PlacedAsset | null {
    const scene = gltf.scene;
    if (!scene) {
      this.onNotice("The file has no scene to place.");
      return null;
    }
    // Report real cost to the visitor before it is committed.
    let triangles = 0;
    let textureBytes = 0;
    const textures = new Set<THREE.Texture>();
    scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || !mesh.geometry) return;
      triangles += mesh.geometry.index ? mesh.geometry.index.count / 3 : mesh.geometry.attributes.position.count / 3;
      const mat = mesh.material as THREE.MeshStandardMaterial | THREE.MeshStandardMaterial[];
      for (const m of Array.isArray(mat) ? mat : [mat]) {
        for (const value of Object.values(m) as unknown[]) {
          if (value && (value as THREE.Texture).isTexture) textures.add(value as THREE.Texture);
        }
      }
    });
    for (const t of textures) {
      const image = t.image as { width?: number; height?: number } | undefined;
      if (image?.width && image.height) textureBytes += image.width * image.height * 4;
    }

    // Normalise scale to a believable object size, keeping aspect ratios.
    const box = new THREE.Box3().setFromObject(scene);
    const size = box.getSize(new THREE.Vector3());
    const largest = Math.max(size.x, size.y, size.z) || 1;
    const target = 1.8;
    const scale = largest > target * 3 || largest < target / 8 ? target / largest : 1;
    if (scale !== 1) scene.scale.setScalar(scale);
    // Sit the model on the floor, not floating and not buried.
    const fitted = new THREE.Box3().setFromObject(scene);
    scene.position.y -= fitted.min.y;

    const root = new THREE.Group();
    root.name = `asset:${name}`;
    root.add(scene);
    // Drop the new prop just ahead of where the visitor is looking.
    const dir = new THREE.Vector3();
    this.camera.getWorldDirection(dir);
    dir.y = 0;
    if (dir.lengthSq() < 1e-4) dir.set(0, 0, -1);
    dir.normalize();
    root.position.copy(this.camera.position).addScaledVector(dir, 4);
    root.position.y = this.groundNear();
    this.root.add(root);

    const mixer = gltf.animations.length ? new THREE.AnimationMixer(scene) : null;
    const actions = mixer ? gltf.animations.map((c) => mixer.clipAction(c)) : [];
    if (actions.length) actions[0].play();

    scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = true;
      const mat = mesh.material as THREE.MeshStandardMaterial | THREE.MeshStandardMaterial[];
      for (const m of Array.isArray(mat) ? mat : [mat]) {
        // Very large textures cost GPU memory and mobile bandwidth: clamp them.
        for (const key of ["map", "normalMap", "roughnessMap", "metalnessMap", "aoMap", "emissiveMap"] as const) {
          const tex = m[key] as THREE.Texture | null;
          if (tex?.image && (tex.image as HTMLImageElement).width > MAX_TEXTURE_EDGE) {
            this.onNotice(`“${name}” has a texture larger than ${MAX_TEXTURE_EDGE}px — it may be slow on phones.`);
            return;
          }
        }
      }
    });

    const asset: PlacedAsset = {
      id: `a${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`,
      name,
      bytes,
      root,
      mixer,
      actions,
      active: 0,
      collider: null,
      collisions: false,
      triangles: Math.round(triangles),
      textureBytes,
    };
    this.assets.push(asset);
    this.select(asset.id);
    this.onNotice(
      `Placed “${name}” — ${asset.triangles.toLocaleString()} triangles, ${actions.length} animation${actions.length === 1 ? "" : "s"}. Use the panel to move, rotate or scale it.`
    );
    return asset;
  }

  private groundNear(): number {
    const p = this.camera.position;
    const inside = (Math.abs(p.x) < 20 && p.z > -14 && p.z < 12) || (Math.abs(p.x) < 7.5 && p.z >= 12 && p.z < 14.2);
    return !inside ? groundAt(p.x, p.z) : p.y > 4.9 ? 5.1 : 0;
  }

  select(id: string | null): void {
    this.selected = id;
    const asset = this.current;
    if (asset) {
      this.gizmo.attach(asset.root);
      this.gizmoHelper.visible = true;
      this.gizmo.enabled = true;
    } else {
      this.gizmo.detach();
      this.gizmoHelper.visible = false;
      this.gizmo.enabled = false;
    }
    this.onSelect();
  }

  setMode(mode: "translate" | "rotate" | "scale"): void {
    this.gizmo.setMode(mode);
  }

  get mode(): "translate" | "rotate" | "scale" {
    return this.gizmo.mode;
  }

  nudge(axis: "x" | "y" | "z", amount: number): void {
    const asset = this.current;
    if (!asset) return;
    asset.root.position[axis] += amount;
    this.syncCollider(asset);
  }

  rotate(degrees: number): void {
    const asset = this.current;
    if (!asset) return;
    asset.root.rotation.y += THREE.MathUtils.degToRad(degrees);
    this.syncCollider(asset);
  }

  setScale(scale: number): void {
    const asset = this.current;
    if (!asset) return;
    const clamped = THREE.MathUtils.clamp(scale, 0.05, 40);
    const before = asset.root.scale.x;
    if (before === clamped) return;
    // Keep the object resting where it stands while it grows or shrinks.
    const foot = new THREE.Box3().setFromObject(asset.root).min.y;
    asset.root.scale.setScalar(clamped);
    asset.root.position.y += foot - new THREE.Box3().setFromObject(asset.root).min.y;
    this.syncCollider(asset);
  }

  scaleOf(): number {
    return this.current?.root.scale.x ?? 1;
  }

  setAnimation(assetId: string, index: number): void {
    const asset = this.assets.find((a) => a.id === assetId);
    if (!asset || !asset.mixer) return;
    asset.actions.forEach((a, i) => {
      if (i === index) a.reset().play();
      else a.stop();
    });
    asset.active = index;
  }

  toggleCollisions(assetId: string): void {
    const asset = this.assets.find((a) => a.id === assetId);
    if (!asset) return;
    asset.collisions = !asset.collisions;
    if (asset.collisions) {
      this.buildCollider(asset);
      this.world.spatial.addPlaced(asset.collider!);
      this.markNav(asset, true);
    } else {
      if (asset.collider) this.world.spatial.removePlaced(asset.collider);
      this.markNav(asset, false);
    }
  }

  private buildCollider(asset: PlacedAsset): void {
    const box = new THREE.Box3().setFromObject(asset.root);
    asset.collider = {
      min: box.min.clone(),
      max: box.max.clone(),
      enabled: true,
      label: asset.name,
    };
  }

  /** Keeps the AABB in step while the prop is dragged, rotated or scaled. */
  syncCollider(asset: PlacedAsset): void {
    if (!asset.collisions || !asset.collider) return;
    const box = new THREE.Box3().setFromObject(asset.root);
    asset.collider.min.copy(box.min);
    asset.collider.max.copy(box.max);
  }

  /** Uploaded props join the nav grid so the guide and crowd path around them. */
  private markNav(asset: PlacedAsset, block: boolean): void {
    if (!block) {
      this.world.nav.rebuildGrids(this.world.colliders);
      for (const other of this.assets) {
        if (other !== asset && other.collisions && other.collider) this.world.nav.blockBox(other.collider.min.x, other.collider.min.z, other.collider.max.x, other.collider.max.z, other.collider.min.y);
      }
      return;
    }
    const c = asset.collider!;
    this.world.nav.blockBox(c.min.x, c.min.z, c.max.x, c.max.z, c.min.y);
  }

  /**
   * Makes a model a car that can be driven. Its longer side is its length, and the front is
   * +z (or +x), as most models have it. `turnRound` swaps front and back.
   */
  vehicle(id: string): Vehicle | null {
    const asset = this.assets.find((a) => a.id === id);
    if (!asset) return null;
    if (asset.vehicle) return asset.vehicle;
    const { root } = asset;
    const yaw = root.rotation.y;
    root.rotation.set(0, 0, 0);
    let box = new THREE.Box3().setFromObject(root);
    const size = box.getSize(new THREE.Vector3());
    const long = Math.max(size.x, size.z);
    if (long < 2.4 || long > 8) root.scale.multiplyScalar(4.2 / Math.max(0.01, long));
    root.updateMatrixWorld(true);
    box = new THREE.Box3().setFromObject(root);
    // The car turns around its middle, wherever the model has its origin.
    const mid = box.getCenter(new THREE.Vector3()).sub(root.position).divideScalar(root.scale.x);
    for (const child of root.children) {
      child.position.x -= mid.x;
      child.position.z -= mid.z;
    }
    box.getSize(size);
    root.position.x += mid.x * root.scale.x;
    root.position.z += mid.z * root.scale.x;
    if (!asset.collisions) this.toggleCollisions(id);
    const sideways = size.x > size.z;
    asset.vehicle = {
      name: asset.name, root, half: Math.max(size.x, size.z) / 2, side: Math.max(0.5, Math.min(size.x, size.z) / 2),
      turn: sideways ? Math.PI / 2 : 0, lift: box.min.y - root.position.y, paint: 0x7c8794, body: asset.collider!, own: false,
    };
    root.rotation.y = yaw;
    this.select(null);
    return asset.vehicle;
  }

  /** Models that have been driven, which can be got into again. */
  get vehicles(): Vehicle[] {
    return this.assets.flatMap((a) => (a.vehicle ? [a.vehicle] : []));
  }

  /** The other end is the front. */
  turnRound(id: string): void {
    const v = this.assets.find((a) => a.id === id)?.vehicle;
    if (!v) return;
    v.turn = Math.atan2(Math.sin(v.turn + Math.PI), Math.cos(v.turn + Math.PI));
  }

  remove(id: string): void {
    const index = this.assets.findIndex((a) => a.id === id);
    if (index < 0) return;
    const asset = this.assets[index];
    if (asset.collider) this.world.spatial.removePlaced(asset.collider);
    if (asset.collisions) this.markNav(asset, false);
    asset.mixer?.stopAllAction();
    asset.root.removeFromParent();
    this.assets.splice(index, 1);
    if (this.selected === id) this.select(this.assets[Math.max(0, index - 1)]?.id ?? null);
  }

  /** Clears everything: needed on unmount so GPU memory is not leaked. */
  dispose(): void {
    for (const asset of [...this.assets]) {
      asset.root.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.geometry?.dispose();
        const mat = mesh.material as THREE.Material | THREE.Material[];
        for (const m of Array.isArray(mat) ? mat : [mat]) m.dispose();
      });
      asset.mixer?.stopAllAction();
    }
    this.assets.length = 0;
    for (const url of this.objectUrls.values()) URL.revokeObjectURL(url);
    this.objectUrls.clear();
    this.gizmo.detach();
    this.gizmo.dispose();
    this.root.removeFromParent();
  }

  update(dt: number): void {
    for (const asset of this.assets) asset.mixer?.update(dt);
  }
}
