import * as THREE from "three";
import type { Line } from "../bank/lang";

/** How a visitor looks: which person, and the colours of their clothes. */
export interface Look {
  who: number;
  /** Colours count from 1. 0 keeps the person's own clothes. */
  top: number;
  bottom: number;
}

interface Person {
  file: string;
  female: boolean;
  /** Mean brightness of the cloth on the texture, from `tools/wear-mask.py`. */
  cloth: [top: number, bottom: number];
}

/**
 * The people to choose from. The first four keep their place, because visitors with an older
 * page know only those. The order is also that of `wear.webp` and `faces.webp`.
 */
export const CAST: readonly Person[] = [
  { file: "Female_Adult_05.mid", female: true, cloth: [0.3731, 0.0608] },
  { file: "Female_Adult_09.mid", female: true, cloth: [0.0686, 0.0071] },
  { file: "Male_Adult_02.mid", female: false, cloth: [0.2752, 0.0136] },
  { file: "Male_Adult_04.mid", female: false, cloth: [0.0153, 0.0313] },
  { file: "Business_Female_02.mid", female: true, cloth: [0.025, 0.0077] },
  { file: "Business_Female_04.mid", female: true, cloth: [0.0156, 0.0095] },
  { file: "Male_Adult_08.mid", female: false, cloth: [0.3185, 0.0188] },
  { file: "Business_Male_02.high", female: false, cloth: [0.022, 0.0156] },
  { file: "Business_Male_03.mid", female: false, cloth: [0.014, 0.0108] },
  { file: "Business_Male_05.mid", female: false, cloth: [0.0125, 0.0087] },
  { file: "Business_Male_06.mid", female: false, cloth: [0.6721, 0.0067] },
  { file: "Business_Female_01.high", female: true, cloth: [0.009, 0.0075] },
  { file: "Security_Female_01.mid", female: true, cloth: [0.0099, 0.0068] },
  { file: "Security_Male_01.mid", female: false, cloth: [0.0391, 0.0071] },
];

export interface Shade {
  hex: string;
  name: Line;
}
export const TOPS: readonly Shade[] = [
  { hex: "#eceae4", name: ["White", "सफ़ेद", "पांढरा"] },
  { hex: "#7fa9dc", name: ["Sky blue", "आसमानी", "आकाशी"] },
  { hex: "#1d4fb0", name: ["Blue", "नीला", "निळा"] },
  { hex: "#1c2440", name: ["Navy", "गहरा नीला", "गडद निळा"] },
  { hex: "#0f7a6c", name: ["Teal", "हरा नीला", "मोरपंखी"] },
  { hex: "#3f6b2c", name: ["Green", "हरा", "हिरवा"] },
  { hex: "#e0a12b", name: ["Mustard", "सरसों पीला", "मोहरी पिवळा"] },
  { hex: "#d9692a", name: ["Orange", "नारंगी", "केशरी"] },
  { hex: "#b3283a", name: ["Red", "लाल", "लाल"] },
  { hex: "#d77f9c", name: ["Pink", "गुलाबी", "गुलाबी"] },
  { hex: "#6d3f86", name: ["Purple", "बैंगनी", "जांभळा"] },
  { hex: "#33363c", name: ["Charcoal", "गहरा धूसर", "गडद राखाडी"] },
  { hex: "#6e1423", name: ["Maroon", "मैरून", "मॅरून"] },
  { hex: "#eeb18a", name: ["Peach", "आड़ू", "पीच"] },
  { hex: "#c9ced6", name: ["Silver", "चाँदी", "चांदी"] },
];
export const BOTTOMS: readonly Shade[] = [
  { hex: "#1b1d21", name: ["Black", "काला", "काळा"] },
  { hex: "#50555d", name: ["Grey", "धूसर", "राखाडी"] },
  { hex: "#1c2743", name: ["Navy", "गहरा नीला", "गडद निळा"] },
  { hex: "#3d5f8f", name: ["Denim", "डेनिम नीला", "डेनिम निळा"] },
  { hex: "#a88f67", name: ["Khaki", "खाकी", "खाकी"] },
  { hex: "#5a3c26", name: ["Brown", "भूरा", "तपकिरी"] },
  { hex: "#4d5535", name: ["Olive", "जैतूनी", "ऑलिव्ह"] },
  { hex: "#d5cfc2", name: ["Cream", "क्रीम", "क्रीम"] },
  { hex: "#5e1f2a", name: ["Burgundy", "बरगंडी", "बरगंडी"] },
  { hex: "#ece8df", name: ["White", "सफ़ेद", "पांढरा"] },
];

/** The visitor's body before they choose one. */
export const FIRST_LOOK: Look = { who: 7, top: 0, bottom: 0 };

const within = (v: unknown, below: number): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < below;
/** Checks a look that was stored or sent by someone else. */
export function readLook(o: Record<string, unknown>, who: unknown): Look {
  return {
    who: within(who, CAST.length) ? who : 0,
    top: within(o.top, TOPS.length + 1) ? o.top : 0,
    bottom: within(o.bottom, BOTTOMS.length + 1) ? o.bottom : 0,
  };
}

/** Colours the clothes of one avatar. Folds and stripes stay, because only the shade is replaced. */
export class Wardrobe {
  private readonly uniforms: Record<"uTop" | "uBottom" | "uCloth" | "uCell" | "uWear", THREE.IUniform>;
  private readonly made: THREE.Material[] = [];

  constructor(meshes: readonly THREE.Mesh[], mask: THREE.Texture, look: Look) {
    this.uniforms = {
      uTop: { value: new THREE.Vector4() },
      uBottom: { value: new THREE.Vector4() },
      uCloth: { value: new THREE.Vector2(...CAST[look.who].cloth) },
      uCell: { value: new THREE.Vector2(look.who % 4, Math.floor(look.who / 4)) },
      uWear: { value: mask },
    };
    this.wear(look);
    const swap = (m: THREE.Material): THREE.Material => {
      if (!/_body$/.test(m.name)) return m;
      const own = m.clone();
      own.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, this.uniforms);
        sh.fragmentShader = sh.fragmentShader
          .replace("#include <common>", "#include <common>\nuniform vec4 uTop; uniform vec4 uBottom; uniform vec2 uCloth; uniform vec2 uCell; uniform sampler2D uWear;")
          .replace(
            "#include <map_fragment>",
            `#include <map_fragment>
  {
    vec2 cloth = texture2D(uWear, (uCell+clamp(fract(vMapUv),0.004,0.996))/vec2(4.0,4.0)).rg*vec2(uTop.a,uBottom.a);
    float l = dot(diffuseColor.rgb, vec3(0.2126,0.7152,0.0722));
    vec3 top = uTop.rgb*clamp(pow(l/uCloth.x,0.7),0.12,1.5), low = uBottom.rgb*clamp(pow(l/uCloth.y,0.7),0.12,1.5);
    diffuseColor.rgb = mix(mix(diffuseColor.rgb, top, cloth.r), low, cloth.g);
  }`
          );
      };
      own.customProgramCacheKey = () => "wardrobe";
      this.made.push(own);
      return own;
    };
    for (const mesh of meshes) mesh.material = Array.isArray(mesh.material) ? mesh.material.map(swap) : swap(mesh.material);
  }

  wear(look: Look): void {
    const c = new THREE.Color();
    for (const [u, shade] of [[this.uniforms.uTop, TOPS[look.top - 1]], [this.uniforms.uBottom, BOTTOMS[look.bottom - 1]]] as const) {
      const v = u.value as THREE.Vector4;
      if (shade) {
        c.set(shade.hex);
        v.set(c.r, c.g, c.b, 1);
      } else v.w = 0;
    }
  }

  dispose(): void {
    for (const m of this.made) m.dispose();
  }
}

/** Which cloth is where on each person's texture. */
export async function loadWear(url: string): Promise<THREE.Texture> {
  const t = await new THREE.TextureLoader().loadAsync(url);
  t.flipY = false;
  t.generateMipmaps = false;
  t.minFilter = THREE.LinearFilter;
  return t;
}
