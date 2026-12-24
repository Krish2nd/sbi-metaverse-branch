import * as THREE from "three";
import { AvatarLibrary, type AnimState, type ArmState } from "../src/sbi/avatar";
import { CAST } from "../src/sbi/look";

/** Takes portraits of the people a visitor can be, and shows any pose for checking. */
const canvas = document.createElement("canvas");
const gl = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
gl.toneMapping = THREE.ACESFilmicToneMapping;
gl.toneMappingExposure = 1.15;
const scene = new THREE.Scene();
scene.add(new THREE.HemisphereLight(0xffffff, 0xb9b2a8, 2.4));
const key = new THREE.DirectionalLight(0xfff4e4, 2.6);
key.position.set(-1.4, 2.6, 3);
scene.add(key);

(window as never as { bake: unknown }).bake = {
  count: CAST.length,
  async shot(who: number, o: { top?: number; bottom?: number; state?: AnimState; arms?: ArmState; seconds?: number; box?: [number, number, number, number]; w?: number; h?: number; turn?: number }): Promise<string> {
    const lib = new AvatarLibrary();
    const a = lib.create({ role: "player", female: CAST[who].female, look: { who, top: o.top ?? 0, bottom: o.bottom ?? 0 } }, 3);
    scene.add(a.group);
    await lib.load();
    a.arms = o.arms ?? null;
    const marker = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.028, 0.09, 20), new THREE.MeshStandardMaterial({ color: 0x2266ff }));
    if (o.arms === "hold" || o.arms === "drink") a.group.add(marker);
    a.group.rotation.y = o.turn ?? 0;
    for (let t = 0; t < (o.seconds ?? 1.2); t += 1 / 30) a.update(o.state ?? "idle", 2 + t, 1 / 30);
    marker.position.copy(a.grip);
    const [x0, y0, x1, y1] = o.box ?? [-0.27, 1.17, 0.27, 1.83];
    gl.setSize(o.w ?? 432, o.h ?? 528, false);
    const cam = new THREE.PerspectiveCamera((2 * Math.atan((y1 - y0) / 2 / 3.2) * 180) / Math.PI, (x1 - x0) / (y1 - y0), 0.1, 20);
    cam.position.set((x0 + x1) / 2, (y0 + y1) / 2, 3.2);
    gl.render(scene, cam);
    const png = canvas.toDataURL("image/png").split(",")[1];
    a.group.remove(marker);
    lib.dispose();
    return png;
  },
};
