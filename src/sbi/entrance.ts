import * as THREE from "three";
import type { MaterialLib } from "./materials";
import { drawSbiLogo, makeCanvas, toTex } from "./materials";
import { flushSignOn, NORTH, Placer, placeCollider, planter, SOUTH, type PropEnv } from "./props";

const WELCOME = ["Welcome", "स्वागत है", "स्वागत आहे"];

/** The feature wall behind reception, the reception front, tall plants, and the welcome screen over the hall. */
export function buildEntrance(env: PropEnv, mats: MaterialLib, root: THREE.Object3D): (t: number, serving: number) => void {
  const m = mats.mats;
  const b = env.b;
  const G = "GF";

  // ---- Feature wall: wood ribs, a lit stone panel and the name. Its back shows through the glass front.
  {
    const x = -7.2, z = 11.55, w = 5.2, h = 3.9;
    const p = new Placer(env, x, 0, z, NORTH, G);
    p.box(m.woodDark, w, h, 0.56, 0, h / 2, -0.02);
    const ribs = Math.floor(w / 0.13);
    for (let i = 0; i <= ribs; i++) {
      const lx = -w / 2 + 0.03 + (i * (w - 0.06)) / ribs;
      if (Math.abs(lx) < 1.55) {
        p.box(m.wood, 0.07, 0.95, 0.05, lx, 0.475, 0.28);
        p.box(m.wood, 0.07, 0.78, 0.05, lx, h - 0.39, 0.28);
      } else p.box(m.wood, 0.07, h, 0.05, lx, h / 2, 0.28);
      p.box(m.wood, 0.07, h, 0.03, lx, h / 2, -0.31);
    }
    p.box(m.goldGlow, 3.16, 2.12, 0.02, 0, 2.03, 0.275);
    p.box(m.marble, 3.04, 2.0, 0.07, 0, 2.03, 0.3);
    p.box(m.sbiGold, w + 0.04, 0.05, 0.64, 0, h + 0.02, 0);
    p.box(m.goldGlow, w - 0.1, 0.03, 0.03, 0, h - 0.03, 0.32);
    p.box(m.steel, w + 0.02, 0.12, 0.6, 0, 0.06, 0.02);
    const [c, x2] = makeCanvas(1024, 640);
    x2.clearRect(0, 0, 1024, 640);
    drawSbiLogo(x2, 512, 210, 150);
    x2.textAlign = "center";
    x2.fillStyle = "#0a2f73";
    x2.font = "bold 74px Arial";
    x2.fillText("STATE BANK OF INDIA", 512, 470, 960);
    x2.fillStyle = "#8a5f12";
    x2.font = "bold 40px Arial";
    x2.fillText("The Banker to Every Indian", 512, 548);
    const tex = toTex(c);
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    p.screen(new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.4 }), 2.9, 1.81, 0, 2.03, 0.338);
    flushSignOn(env, 4.6, 1.15, mats.sign("WELCOME", "स्वागत है  •  स्वागत आहे", { logo: true, fs: 1.1 }), x, 2.2, z + 0.28, 0, 1, G);
    b.solid(x, 0, z + 0.02, w, h, 0.72, "feature wall");
  }

  // ---- Reception front, for people who stand
  {
    const p = new Placer(env, -7.2, 0, 8.72, NORTH, G);
    p.box(m.wood, 3.5, 1.02, 0.1, 0, 0.55, 0);
    for (let i = 0; i < 24; i++) p.box(m.woodDark, 0.02, 0.86, 0.012, -1.62 + i * 0.141, 0.55, 0.055);
    p.box(m.marble, 3.6, 0.05, 0.34, 0, 1.085, -0.02);
    p.box(m.goldGlow, 3.4, 0.018, 0.02, 0, 1.045, 0.06);
    p.box(m.steel, 3.5, 0.1, 0.13, 0, 0.05, 0.01);
    placeCollider(env, -7.2, 0, 8.72, NORTH, 3.6, 0.32, 1.1, "reception");
  }

  // ---- Tall plants on both sides of the way in
  for (const [x, z, s] of [[-3.55, 11.1, 1.75], [3.5, 11.2, 1.75], [-10.5, 11.25, 1.5], [5.0, 11.25, 1.35]] as const) planter(env, x, 0, z, G, s);

  // ---- Warm line of light round the opening to the floor above
  for (const z of [1.42, 7.58]) b.box(m.goldGlow, 8.2, 0.035, 0.05, 0, 4.83, z, { group: G, shadow: false });
  for (const x of [-4.08, 4.08]) b.box(m.goldGlow, 0.05, 0.035, 6.2, x, 4.83, 4.5, { group: G, shadow: false });

  // ---- Welcome screen across the hall, turned to the door
  const [canvas, c] = makeCanvas(1280, 320);
  const tex = toTex(canvas);
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  const p = new Placer(env, 0, 0, 7.75, SOUTH, G);
  p.box(m.plasticDark, 5.7, 1.5, 0.1, 0, 3.92, -0.06);
  for (const y of [3.15, 4.69]) p.box(m.sbiGold, 5.74, 0.03, 0.12, 0, y, -0.05);
  for (const x of [-2.4, 2.4]) p.cyl(m.steel, 0.02, 0.02, 0.2, x, 4.76, -0.06, 0, 0, 0, 10);
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(5.56, 1.39), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, color: 0xe8e8e8 }));
  screen.position.set(0, 3.92, 7.75);
  root.add(screen);
  flushSignOn(env, 4.4, 0.95, mats.sign("THANK YOU", "Please visit again", { logo: true, fs: 1 }), 0, 3.92, 7.6, 0, -1, G);

  let shown = "";
  return (t, serving) => {
    const now = new Date();
    const time = now.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
    const word = Math.floor(t / 6) % WELCOME.length;
    const key = `${word}|${time}|${serving}`;
    if (key === shown) return;
    shown = key;
    const g = c.createLinearGradient(0, 0, 1280, 0);
    g.addColorStop(0, "#0a3d91");
    g.addColorStop(0.62, "#0b55c4");
    g.addColorStop(1, "#06275f");
    c.fillStyle = g;
    c.fillRect(0, 0, 1280, 320);
    drawSbiLogo(c, 130, 160, 84);
    c.textAlign = "left";
    c.textBaseline = "middle";
    c.fillStyle = "#fff";
    c.font = "bold 104px Arial, 'Noto Sans Devanagari', sans-serif";
    c.fillText(WELCOME[word], 262, 126, 560);
    c.fillStyle = "#ffd36b";
    c.font = "bold 36px Arial";
    c.fillText("Take a token on your right", 266, 230, 560);
    c.fillStyle = "rgba(255,255,255,0.1)";
    c.fillRect(868, 26, 384, 268);
    c.textAlign = "center";
    c.fillStyle = "#cfe0ff";
    c.font = "bold 30px Arial";
    c.fillText(`${now.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" })}`, 1060, 66, 350);
    c.fillStyle = "#fff";
    c.font = "bold 58px Arial";
    c.fillText(time, 1060, 124, 350);
    c.fillStyle = "#cfe0ff";
    c.font = "bold 30px Arial";
    c.fillText("Now serving", 1060, 194);
    c.fillStyle = "#5dff9a";
    c.font = "bold 66px Arial";
    c.fillText(`T-${String(serving).padStart(3, "0")}`, 1060, 250);
    tex.needsUpdate = true;
  };
}
