import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { palmBark, palmGeometry } from "../src/sbi/palms";
import { HEIGHTS, KINDS, SIDES } from "../src/sbi/farTrees";

/** Photographs every tree from all sides, for `src/sbi/farTrees.ts`. */
const SIZE = 576;
const canvas = document.createElement("canvas");
const gl = new THREE.WebGLRenderer({ canvas, alpha: true, premultipliedAlpha: false, preserveDrawingBuffer: true });
gl.setSize(SIZE, SIZE, false);
gl.setClearColor(0, 0);

const flat = (map: THREE.Texture, cut: number) =>
  new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    vertexColors: true,
    uniforms: { map: { value: map }, cut: { value: cut } },
    vertexShader: "varying vec2 vUv; varying vec3 vN; varying vec3 vC; void main(){ vUv=uv; vN=normalize(mat3(modelMatrix)*normal); vC=vec3(1.0);\n#ifdef USE_COLOR\nvC=color.rgb;\n#endif\n#ifdef USE_COLOR_ALPHA\nvC=color.rgb;\n#endif\ngl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }",
    fragmentShader: "uniform sampler2D map; uniform float cut; varying vec2 vUv; varying vec3 vN; varying vec3 vC; void main(){ vec4 t=texture2D(map,vUv); if(t.a<cut) discard; gl_FragColor=vec4(t.rgb*vC*(0.8+0.28*vN.y),1.0);\n#include <colorspace_fragment>\n}",
  });

(async () => {
  const src = (await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync("trees.glb")).scene;
  src.updateMatrixWorld(true);
  const leaf = await new THREE.TextureLoader().loadAsync("palm-leaf.webp");
  leaf.colorSpace = THREE.SRGBColorSpace;
  leaf.anisotropy = 8;
  const p = palmGeometry();
  const palm = new THREE.Group();
  palm.add(new THREE.Mesh(p.wood, flat(palmBark(), 0)), new THREE.Mesh(p.crown, flat(leaf, 0.4)));
  const models = KINDS.map((k) => {
    if (k.name === "palm") return palm;
    const o = src.getObjectByName(k.name)!;
    o.traverse((c) => {
      const m = (c as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      if (m) {
        const f = flat(m.map!, m.alphaTest);
        f.vertexColors = !!(c as THREE.Mesh).geometry.getAttribute("color");
        (c as THREE.Mesh).material = f;
      }
    });
    return o;
  });
  const sizes = models.map((m) => new THREE.Box3().setFromObject(m));
  (window as never as { bake: unknown }).bake = {
    sizes: sizes.map((b) => [...b.min.toArray(), ...b.max.toArray()].map((v) => +v.toFixed(2))),
    shot(kind: number, side: number, height: number): string {
      const k = KINDS[kind];
      const scene = new THREE.Scene();
      scene.add(models[kind]);
      const cam = new THREE.OrthographicCamera(-k.half, k.half, k.half, -k.half, 0.1, 80);
      const a = (side / SIDES) * Math.PI * 2;
      const e = (HEIGHTS[height] * Math.PI) / 180;
      const mid = new THREE.Vector3(0, k.height / 2, 0);
      cam.position.set(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)).multiplyScalar(40).add(mid);
      cam.lookAt(mid);
      gl.render(scene, cam);
      return canvas.toDataURL("image/png").split(",")[1];
    },
  };
})();
