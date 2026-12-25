import * as THREE from "three";

export const SBI_BLUE = "#0a3d91";
export const SBI_DEEP = "#062a68";
export const SBI_GOLD = "#f2b632";

/** `read` keeps the canvas in ordinary memory, which makes reading its pixels back many times faster. */
export function makeCanvas(w: number, h: number, read = false): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d", { willReadFrequently: read });
  if (!ctx) throw new Error("Canvas 2D context unavailable");
  return [c, ctx];
}

export function toTex(c: HTMLCanvasElement, srgb = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

// deterministic pseudo random so builds are reproducible
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export const SBI_LOGO_BLUE = "#1558d6";

export function drawSbiLogo(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number): void {
  ctx.save();
  // Official SBI mark: solid blue disc, white ball slightly above centre, white stem
  // running down through a notch in the bottom rim (everything clipped to the disc).
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = SBI_LOGO_BLUE;
  ctx.fill();
  ctx.clip();
  const ballR = r * 0.21;
  const ballY = cy - r * 0.09;
  const stemHalf = r * 0.073;
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(cx, ballY, ballR, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(cx - stemHalf, ballY, stemHalf * 2, r * 1.1);
  ctx.restore();
}

function noiseOverlay(ctx: CanvasRenderingContext2D, w: number, h: number, amount: number, seed: number): void {
  const r = rng(seed);
  const id = ctx.getImageData(0, 0, w, h);
  const d = id.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (r() - 0.5) * amount;
    d[i] += n; // the array itself keeps values within 0 to 255
    d[i + 1] += n;
    d[i + 2] += n;
  }
  ctx.putImageData(id, 0, 0);
}

export interface MaterialLib {
  mats: Record<string, THREE.Material>;
  signCache: Map<string, THREE.MeshStandardMaterial>;
  posterCache: Map<string, THREE.MeshStandardMaterial>;
  aoMat: THREE.MeshBasicMaterial;
  dispose: () => void;
  sign: (title: string, sub?: string, opts?: { bg?: string; fg?: string; accent?: string; logo?: boolean; fs?: number }) => THREE.MeshStandardMaterial;
  poster: (title: string, sub: string, price?: string) => THREE.MeshStandardMaterial;
}

export function buildMaterials(): MaterialLib {
  const mats: Record<string, THREE.Material> = {};
  const texList: THREE.Texture[] = [];
  const track = (t: THREE.Texture) => {
    texList.push(t);
    return t;
  };
  const std = (
    name: string,
    params: THREE.MeshStandardMaterialParameters & { uvScale?: number }
  ): THREE.MeshStandardMaterial => {
    const { uvScale, ...p } = params;
    const m = new THREE.MeshStandardMaterial(p);
    m.userData.uvScale = uvScale ?? 0;
    mats[name] = m;
    return m;
  };
  const phys = (
    name: string,
    params: THREE.MeshPhysicalMaterialParameters & { uvScale?: number }
  ): THREE.MeshPhysicalMaterial => {
    const { uvScale, ...p } = params;
    const m = new THREE.MeshPhysicalMaterial(p);
    m.userData.uvScale = uvScale ?? 0;
    mats[name] = m;
    return m;
  };

  // --- Polished stone floor: slabs of 1.2 m with fine joints ---
  {
    const [c, ctx] = makeCanvas(1024, 1024, true);
    const r = rng(7);
    const colors = ["#d9cfbd", "#d2c7b4", "#ddd4c4", "#d6ccb9"];
    ctx.lineCap = ctx.lineJoin = "round";
    for (let i = 0; i < 4; i++) {
      const x0 = (i % 2) * 512, y0 = (i >> 1) * 512;
      ctx.save();
      ctx.beginPath();
      ctx.rect(x0, y0, 512, 512);
      ctx.clip();
      ctx.fillStyle = colors[i];
      ctx.fillRect(x0, y0, 512, 512);
      // Clouds in the stone, then veins that run through a whole slab
      for (let k = 0; k < 9; k++) {
        const x = x0 + r() * 512, y = y0 + r() * 512, d = 90 + r() * 130;
        const g = ctx.createRadialGradient(x, y, 0, x, y, d);
        const warm = r() > 0.5;
        g.addColorStop(0, warm ? "rgba(214,196,166,0.2)" : "rgba(255,253,248,0.28)");
        g.addColorStop(1, warm ? "rgba(214,196,166,0)" : "rgba(255,253,248,0)");
        ctx.fillStyle = g;
        ctx.fillRect(x0, y0, 512, 512);
      }
      const lean = i % 2 ? 0.7 : -0.6;
      for (let v = 0; v < 5; v++) {
        let x = x0 + r() * 700 - 90, y = y0 - 20;
        const path = new Path2D();
        path.moveTo(x, y);
        while (y < y0 + 540) {
          const nx = x + lean * 60 + (r() - 0.5) * 70, ny = y + 50 + r() * 40;
          path.quadraticCurveTo(x + (r() - 0.5) * 40, (y + ny) / 2, nx, ny);
          x = nx;
          y = ny;
        }
        const k = r();
        for (const [w, o] of [[16 + k * 18, 0.05], [5 + k * 5, 0.07], [1 + k * 1.3, 0.22]]) {
          ctx.strokeStyle = `rgba(128,104,72,${o})`;
          ctx.lineWidth = w;
          ctx.stroke(path);
        }
      }
      ctx.restore();
    }
    noiseOverlay(ctx, 1024, 1024, 5, 11);
    ctx.strokeStyle = "rgba(120,108,90,0.55)";
    ctx.lineWidth = 2;
    for (const k of [0, 512, 1024]) {
      ctx.beginPath();
      ctx.moveTo(k, 0);
      ctx.lineTo(k, 1024);
      ctx.moveTo(0, k);
      ctx.lineTo(1024, k);
      ctx.stroke();
    }
    std("floorTile", { map: track(toTex(c)), roughness: 0.15, metalness: 0.02, envMapIntensity: 0.85, uvScale: 1 / 2.4 });
  }

  // --- Exterior granite pavers ---
  {
    const [c, ctx] = makeCanvas(512, 512, true);
    const r = rng(21);
    for (let row = 0; row < 8; row++) {
      for (let col = -1; col < 5; col++) {
        const x = col * 128 + (row % 2) * 64;
        const v = 158 + r() * 28;
        ctx.fillStyle = `rgb(${v | 0},${(v - 2) | 0},${(v - 8) | 0})`;
        ctx.fillRect(x, row * 64, 126, 62);
      }
    }
    noiseOverlay(ctx, 512, 512, 26, 4);
    std("paver", { map: track(toTex(c)), roughness: 0.85, uvScale: 1 / 1.6 });
  }

  // --- Tactile yellow paving ---
  {
    const [c, ctx] = makeCanvas(256, 256, true);
    ctx.fillStyle = "#d8a728";
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = "#ecc248";
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 4; j++) {
        ctx.beginPath();
        ctx.arc(32 + i * 64, 32 + j * 64, 14, 0, Math.PI * 2);
        ctx.fill();
      }
    noiseOverlay(ctx, 256, 256, 14, 5);
    std("tactile", { map: track(toTex(c)), roughness: 0.85, uvScale: 1 / 0.6 });
  }

  // --- Marble (Carrara) ---
  {
    const [c, ctx] = makeCanvas(1024, 1024, true);
    ctx.fillStyle = "#efece5";
    ctx.fillRect(0, 0, 1024, 1024);
    const r = rng(99);
    ctx.lineCap = ctx.lineJoin = "round";
    for (let i = 0; i < 26; i++) {
      const k = r();
      let x = r() * 1024;
      let y = r() * 1024;
      const heading = 0.5 + r() * 0.5;
      const path = new Path2D();
      path.moveTo(x, y);
      for (let s = 0; s < 7; s++) {
        const len = 50 + r() * 90;
        const a = heading + (r() - 0.5) * 1.3;
        const mx = x + Math.cos(a - 0.3) * len * 0.5;
        const my = y + Math.sin(a + 0.3) * len * 0.5;
        x += Math.cos(a) * len;
        y += Math.sin(a) * len;
        path.quadraticCurveTo(mx, my, x, y);
      }
      // A wide faint halo with a fine line in it reads as a vein inside the stone
      for (const [w, o] of [[22 + k * 26, 0.018], [9 + k * 8, 0.03], [1.2 + k * 1.6, 0.13]]) {
        ctx.strokeStyle = `rgba(${118 + k * 24 | 0},${122 + k * 22 | 0},${130 + k * 18 | 0},${o})`;
        ctx.lineWidth = w;
        ctx.stroke(path);
      }
    }
    noiseOverlay(ctx, 1024, 1024, 5, 12);
    std("marble", { map: track(toTex(c)), roughness: 0.18, metalness: 0.02, envMapIntensity: 1.0, uvScale: 1 / 2.0 });
  }

  // --- Granite dark (counter tops) ---
  {
    const [c, ctx] = makeCanvas(512, 512);
    ctx.fillStyle = "#2b2e34";
    ctx.fillRect(0, 0, 512, 512);
    const r = rng(42);
    for (let i = 0; i < 6500; i++) {
      const v = 50 + r() * 140;
      ctx.fillStyle = `rgba(${v},${v},${v + 5},0.65)`;
      ctx.fillRect(r() * 512, r() * 512, 1 + r() * 3, 1 + r() * 3);
    }
    std("granite", { map: track(toTex(c)), roughness: 0.18, metalness: 0.08, uvScale: 1 / 1.2 });
  }

  // --- Wood (teak/walnut veneer) ---
  {
    const [c, ctx] = makeCanvas(512, 512);
    ctx.fillStyle = "#6e4a2e";
    ctx.fillRect(0, 0, 512, 512);
    const r = rng(77);
    for (let i = 0; i < 220; i++) {
      const y = r() * 512;
      ctx.strokeStyle = `rgba(${35 + r() * 35 | 0},${22 + r() * 20 | 0},12,${0.08 + r() * 0.22})`;
      ctx.lineWidth = 1 + r() * 3;
      ctx.beginPath();
      ctx.moveTo(0, y);
      for (let x = 0; x <= 512; x += 16) ctx.lineTo(x, y + Math.sin(x * 0.02 + i) * 3 + (r() - 0.5) * 2);
      ctx.stroke();
    }
    std("wood", { map: track(toTex(c)), roughness: 0.36, uvScale: 1 / 1.4 });
    std("woodDark", { color: 0x3f2b1d, roughness: 0.52, uvScale: 0 });
    std("woodLight", { color: 0xb68a5a, roughness: 0.58 });
  }

  // --- Blue loop-pile carpet ---
  {
    const [c, ctx] = makeCanvas(512, 512, true);
    ctx.fillStyle = "#1b3a6b";
    ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 512; i += 64)
      for (let j = 0; j < 512; j += 64) {
        ctx.fillStyle = (i / 64 + j / 64) % 2 === 0 ? "#1e427a" : "#173463";
        ctx.fillRect(i, j, 62, 62);
      }
    noiseOverlay(ctx, 512, 512, 22, 32);
    std("carpet", { map: track(toTex(c)), roughness: 0.98, uvScale: 1 / 2.4 });
  }

  // --- Acoustic ceiling tile ---
  {
    const [c, ctx] = makeCanvas(512, 512, true);
    ctx.fillStyle = "#f2f1ee";
    ctx.fillRect(0, 0, 512, 512);
    noiseOverlay(ctx, 512, 512, 12, 61);
    ctx.strokeStyle = "#cfcbc2";
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, 508, 508);
    std("ceiling", { map: track(toTex(c)), roughness: 0.94, uvScale: 1 / 1.2 });
  }

  // --- Concrete (precast architectural) ---
  {
    const [c, ctx] = makeCanvas(512, 512, true);
    ctx.fillStyle = "#d3cfc7";
    ctx.fillRect(0, 0, 512, 512);
    noiseOverlay(ctx, 512, 512, 18, 91);
    std("concrete", { map: track(toTex(c)), roughness: 0.88, uvScale: 1 / 2.2 });
    std("concreteDark", { color: 0xa5a19a, roughness: 0.9 });
  }

  // --- Wall plaster ---
  {
    const [c, ctx] = makeCanvas(256, 256, true);
    ctx.fillStyle = "#efece6";
    ctx.fillRect(0, 0, 256, 256);
    noiseOverlay(ctx, 256, 256, 7, 14);
    std("wall", { map: track(toTex(c)), roughness: 0.92, uvScale: 1 / 2.5 });
    std("wallWarm", { color: 0xf4efe4, roughness: 0.9 });
  }

  // --- Brushed steel ---
  {
    const [c, ctx] = makeCanvas(256, 256);
    ctx.fillStyle = "#bcc2c9";
    ctx.fillRect(0, 0, 256, 256);
    const r = rng(123);
    for (let i = 0; i < 900; i++) {
      const y = r() * 256;
      ctx.fillStyle = r() > 0.5 ? "rgba(255,255,255,0.12)" : "rgba(50,55,60,0.1)";
      ctx.fillRect(0, y, 256, 1);
    }
    std("steel", { map: track(toTex(c)), metalness: 0.9, roughness: 0.28, uvScale: 1 / 0.8, envMapIntensity: 1.3 });
    std("chrome", { color: 0xe4e8ec, metalness: 0.96, roughness: 0.12, envMapIntensity: 1.5 });
    std("steelDark", { color: 0x333840, metalness: 0.75, roughness: 0.38 });
  }

  // --- Architecture & accent materials ---
  std("sbiBlue", { color: 0x0a3d91, roughness: 0.35, metalness: 0.15 });
  std("sbiBlueDark", { color: 0x062a68, roughness: 0.4, metalness: 0.2 });
  std("sbiGold", { color: 0xf2b632, roughness: 0.3, metalness: 0.65 });
  std("whiteMatte", { color: 0xf7f6f2, roughness: 0.6 });
  std("plasticDark", { color: 0x1f2329, roughness: 0.45 });
  std("plasticMid", { color: 0x5d646e, roughness: 0.5 });
  std("plasticLight", { color: 0xd9dde3, roughness: 0.55 });
  std("sofaBlue", { color: 0x24477e, roughness: 0.92 });
  std("sofaGrey", { color: 0x6d7684, roughness: 0.92 });
  std("leatherBlack", { color: 0x22252b, roughness: 0.42 });
  std("leatherTan", { color: 0x7a4f2b, roughness: 0.5 });
  std("redPaint", { color: 0xc81e1e, roughness: 0.32, metalness: 0.3 });
  std("greenPaint", { color: 0x1f6e3a, roughness: 0.7 });
  std("leafDark", { color: 0x2c6b34, roughness: 0.55 });
  std("leafLight", { color: 0x4f8f45, roughness: 0.55 });
  std("rug", { color: 0x8b8172, roughness: 1 });
  std("trunk", { color: 0x5b4632, roughness: 1 });
  std("soil", { color: 0x3b2d20, roughness: 1 });
  std("yellowPaint", { color: 0xe6b419, roughness: 0.5 });
  std("curb", { color: 0xb9b6ae, roughness: 0.9 });
  std("paper", { color: 0xfbfbf8, roughness: 0.85 });
  std("screenGlow", { color: 0x12345c, emissive: 0x1f5fc4, emissiveIntensity: 0.65, roughness: 0.15 });

  // --- Grass & Asphalt ---
  {
    const [c, ctx] = makeCanvas(512, 512);
    ctx.fillStyle = "#4a6a34";
    ctx.fillRect(0, 0, 512, 512);
    const r = rng(55);
    for (let i = 0; i < 9000; i++) {
      ctx.fillStyle = `rgba(${48 + r() * 46 | 0},${78 + r() * 50 | 0},${30 + r() * 26 | 0},0.6)`;
      ctx.fillRect(r() * 512, r() * 512, 2, 3);
    }
    std("grass", { map: track(toTex(c)), roughness: 1, uvScale: 1 / 4 });
  }
  {
    const [c, ctx] = makeCanvas(512, 512, true);
    ctx.fillStyle = "#37393d";
    ctx.fillRect(0, 0, 512, 512);
    noiseOverlay(ctx, 512, 512, 34, 71);
    std("asphalt", { map: track(toTex(c)), roughness: 0.94, uvScale: 1 / 4 });
  }

  // --- Glass (architectural low-iron tinted, reflective, transparent) ---
  phys("glass", {
    color: 0xd4ebff,
    transparent: true,
    opacity: 0.22,
    roughness: 0.04,
    metalness: 0.05,
    clearcoat: 1,
    clearcoatRoughness: 0.04,
    envMapIntensity: 2.2,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  phys("glassDark", {
    color: 0x9dc5e8,
    transparent: true,
    opacity: 0.42,
    roughness: 0.06,
    metalness: 0.15,
    envMapIntensity: 2.0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  phys("cabGlass", {
    color: 0xcfe8ff,
    transparent: true,
    opacity: 0.3,
    roughness: 0.04,
    metalness: 0.05,
    envMapIntensity: 2.0,
    depthWrite: false,
  });
  std("mirror", { color: 0xeef4fa, metalness: 1.0, roughness: 0.03, envMapIntensity: 2.4 });

  // Emissive materials
  std("lightPanel", { color: 0xffffff, emissive: 0xffe4b8, emissiveIntensity: 1.9, roughness: 0.4 });
  std("exitSign", { color: 0x0aa34a, emissive: 0x0bbf55, emissiveIntensity: 1.1, roughness: 0.5 });
  std("blueGlow", { color: 0x0a3d91, emissive: 0x2a70e8, emissiveIntensity: 0.8, roughness: 0.4 });
  std("goldGlow", { color: 0xf2b632, emissive: 0xffc44d, emissiveIntensity: 0.8, roughness: 0.4 });
  std("redGlow", { color: 0xff2222, emissive: 0xff1a1a, emissiveIntensity: 1.5 });
  std("greenGlow", { color: 0x22ff66, emissive: 0x1eff55, emissiveIntensity: 1.3 });

  // --- Urban building facade textures (with emissive windows map for night) ---
  const facadePalette = ["#c8c2b8", "#9fa8b4", "#d9d2c4", "#b7aca0", "#8f9aa8", "#d5cbb8"];
  facadePalette.forEach((col, idx) => {
    const [c, ctx] = makeCanvas(512, 512);
    const [ec, ectx] = makeCanvas(512, 512);
    ctx.fillStyle = col;
    ctx.fillRect(0, 0, 512, 512);
    ectx.fillStyle = "#000000";
    ectx.fillRect(0, 0, 512, 512);
    const r = rng(200 + idx);
    // 4 floors x 6 windows per repeat
    for (let f = 0; f < 4; f++) {
      ctx.fillStyle = "rgba(255,255,255,0.28)";
      ctx.fillRect(0, f * 128, 512, 10);
      for (let w = 0; w < 6; w++) {
        const x = w * 85 + 14;
        const y = f * 128 + 24;
        const shade = 40 + r() * 45;
        ctx.fillStyle = `rgb(${shade | 0},${(shade + 14) | 0},${(shade + 28) | 0})`;
        ctx.fillRect(x, y, 58, 78);
        ctx.fillStyle = "rgba(255,255,255,0.16)";
        ctx.fillRect(x, y, 22, 78);
        ctx.strokeStyle = "#686d75";
        ctx.lineWidth = 3;
        ctx.strokeRect(x, y, 58, 78);
        if (r() > 0.45) {
          ectx.fillStyle = r() > 0.3 ? "#ffd895" : "#cfe5ff";
          ectx.fillRect(x + 2, y + 2, 54, 74);
        }
      }
    }
    const mt = std(`facade${idx}`, {
      map: track(toTex(c)),
      emissiveMap: track(toTex(ec)),
      emissive: 0xffdca0,
      emissiveIntensity: 0,
      roughness: 0.8,
      uvScale: 1 / 12,
    });
    void mt;
  });

  // Contact AO blob texture (radial soft shadow on floor)
  const aoMat = new THREE.MeshBasicMaterial({
    map: track(
      toTex((() => {
        const [c, ctx] = makeCanvas(256, 256);
        const g = ctx.createRadialGradient(128, 128, 12, 128, 128, 128);
        g.addColorStop(0, "rgba(12,16,26,0.42)");
        g.addColorStop(0.55, "rgba(12,16,26,0.22)");
        g.addColorStop(1, "rgba(12,16,26,0)");
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, 256, 256);
        return c;
      })())
    ),
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  // Floor decals are seen at a grazing angle: anisotropy keeps their soft
  // edges from breaking into pixels (the "glitchy black patch" under cars).
  if (aoMat.map) aoMat.map.anisotropy = 8;

  const signCache = new Map<string, THREE.MeshStandardMaterial>();
  const posterCache = new Map<string, THREE.MeshStandardMaterial>();

  function sign(
    title: string,
    sub?: string,
    opts: { bg?: string; fg?: string; accent?: string; logo?: boolean; fs?: number } = {}
  ): THREE.MeshStandardMaterial {
    const key = `${title}|${sub ?? ""}|${opts.bg ?? ""}|${opts.fg ?? ""}|${opts.accent ?? ""}|${opts.logo ? 1 : 0}|${opts.fs ?? 1}`;
    const existing = signCache.get(key);
    if (existing) return existing;
    const bg = opts.bg ?? SBI_BLUE;
    const fg = opts.fg ?? "#ffffff";
    const accent = opts.accent ?? SBI_GOLD;
    const [c, ctx] = makeCanvas(1024, 256);
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, bg);
    g.addColorStop(1, bg);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 1024, 256);
    ctx.fillStyle = "rgba(255,255,255,0.06)";
    ctx.fillRect(0, 0, 1024, 12);
    ctx.fillStyle = accent;
    ctx.fillRect(0, 236, 1024, 20);
    let tx = 512;
    if (opts.logo !== false) {
      drawSbiLogo(ctx, 120, 122, 82);
      tx = 580;
    }
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = fg;
    ctx.font = `bold ${Math.round(86 * (opts.fs ?? 1))}px Arial, Helvetica, sans-serif`;
    ctx.fillText(title, tx, sub ? 102 : 126, opts.logo === false ? 960 : 780);
    if (sub) {
      ctx.fillStyle = accent;
      ctx.font = "bold 38px Arial, sans-serif";
      ctx.fillText(sub, tx, 182, opts.logo === false ? 960 : 780);
    }
    const tex = track(toTex(c));
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    const m = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.42, metalness: 0.05, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.22 });
    signCache.set(key, m);
    return m;
  }

  function poster(title: string, sub: string, price?: string): THREE.MeshStandardMaterial {
    const key = `${title}|${sub}|${price ?? ""}`;
    const ex = posterCache.get(key);
    if (ex) return ex;
    const [c, ctx] = makeCanvas(512, 768);
    const g = ctx.createLinearGradient(0, 0, 0, 768);
    g.addColorStop(0, "#1360d4");
    g.addColorStop(1, "#062a68");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 768);
    drawSbiLogo(ctx, 256, 130, 76);
    ctx.textAlign = "center";
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 56px Arial";
    const words = title.split(" ");
    let line = "";
    let y = 310;
    for (const w of words) {
      if (ctx.measureText(line + w).width > 430 && line) {
        ctx.fillText(line, 256, y);
        y += 64;
        line = w + " ";
      } else line += w + " ";
    }
    ctx.fillText(line, 256, y);
    ctx.fillStyle = "#f2b632";
    ctx.font = "bold 42px Arial";
    ctx.fillText(price ?? "", 256, y + 105, 450);
    ctx.fillStyle = "#d8e8ff";
    ctx.font = "32px Arial";
    ctx.fillText(sub, 256, y + 175, 450);
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.font = "bold 28px Arial";
    ctx.fillText("The Banker to Every Indian", 256, 718);
    const tex = track(toTex(c));
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    const m = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.15 });
    posterCache.set(key, m);
    return m;
  }

  return {
    mats,
    signCache,
    posterCache,
    aoMat,
    sign,
    poster,
    dispose: () => {
      for (const m of Object.values(mats)) m.dispose();
      for (const m of signCache.values()) m.dispose();
      for (const m of posterCache.values()) m.dispose();
      for (const t of texList) t.dispose();
      aoMat.dispose();
    },
  };
}
