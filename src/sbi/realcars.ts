import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { LEAN, shrink, crispTextures } from "./lean";

/**
 * The real supercars of the luxury collection: Draco-compressed models authored in
 * centimetres (a 0.01 root scale) with their fronts already towards +z. Each is
 * scaled — multiplicatively, never reset — until it is its true length in metres,
 * centred on its wheels' midpoint and sitting on y=0.
 */

export interface RealCar {
  group: THREE.Group;
  /** Recolours the model's paint material(s). */
  repaint: (hex: number) => void;
  /** Puts the paint back as the model was authored. */
  resetPaint: () => void;
}

export async function loadRealCar(file: string, targetLength: number, paintTest: string): Promise<RealCar> {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const draco = new DRACOLoader();
  draco.setDecoderPath(new URL("./draco/", document.baseURI).href);
  loader.setDRACOLoader(draco);
  const gltf = await loader.loadAsync(new URL(`./models/luxury/${file}`, document.baseURI).href);
  const scene = gltf.scene;
  if (LEAN) await shrink(scene, 1024);
  crispTextures(scene);

  const box = new THREE.Box3().setFromObject(scene);
  const size = box.getSize(new THREE.Vector3());
  const horiz = Math.max(size.x, size.z);
  if (horiz > 0) scene.scale.multiplyScalar(targetLength / horiz);
  scene.updateMatrixWorld(true);
  const box2 = new THREE.Box3().setFromObject(scene);
  const centre = box2.getCenter(new THREE.Vector3());
  scene.position.set(-centre.x, -box2.min.y, -centre.z);

  const paints: { mat: THREE.MeshStandardMaterial; orig: number }[] = [];
  const test = new RegExp(paintTest);
  const seen = new Set<THREE.Material>();
  scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      if (!m || seen.has(m)) continue;
      seen.add(m);
      const std = m as THREE.MeshStandardMaterial;
      // Glass: transmission forces an extra full-scene render pass every
      // frame it is on screen (and its own shader compiles) — ruinous on
      // phone GPUs. Plain transparency reads as glass at a fraction of
      // the cost. Done before first render, so no needsUpdate churn.
      const phys = m as THREE.MeshPhysicalMaterial;
      if (phys.isMeshPhysicalMaterial && phys.transmission > 0) {
        phys.transmission = 0;
        phys.transparent = true;
        phys.opacity = 0.35;
      }
      if (test.test(std.name ?? "") && std.color) paints.push({ mat: std, orig: std.color.getHex() });
    }
  });

  const group = new THREE.Group();
  group.add(scene);
  return {
    group,
    repaint: (hex: number) => {
      for (const p of paints) p.mat.color.setHex(hex);
    },
    resetPaint: () => {
      for (const p of paints) p.mat.color.setHex(p.orig);
    },
  };
}
