import * as THREE from "three";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";

/** Builds a small animated, textured .glb so uploads can be exercised end to end. */
export async function makeFixture(): Promise<ArrayBuffer> {
  const pivot = new THREE.Group();
  pivot.name = "Root";
  const N = 128;
  const data = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const g = 120 + Math.floor(45 * Math.sin((x + y * 2.2) * 0.35)) + Math.floor(Math.random() * 22);
      const i = (y * N + x) * 4;
      data[i] = g;
      data[i + 1] = Math.floor(g * 0.62);
      data[i + 2] = Math.floor(g * 0.34);
      data[i + 3] = 255;
    }
  const tex = new THREE.DataTexture(data, N, N);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.68, metalness: 0.06, name: "CrateWood" })
  );
  mesh.name = "SpinningCrate";
  pivot.add(mesh);
  const clip = new THREE.AnimationClip("Spin", 1.2, [
    new THREE.QuaternionKeyframeTrack("Root.quaternion", [0, 1.2], [0, 0, 0, 1, 0, 0.7071, 0, 0.7071]),
  ]);
  return new Promise((resolve, reject) =>
    new GLTFExporter().parse(pivot, (b) => resolve(b as ArrayBuffer), reject, { binary: true, animations: [clip] })
  );
}
