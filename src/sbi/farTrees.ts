import * as THREE from "three";
import { LEAN } from "./lean";

/**
 * Trees too far away to walk up to. Each one is a single card that shows photographs of a
 * full 3D tree, taken from eight sides and three heights (`tools/bake-trees.cjs`), so it
 * keeps its real outline from the street, from a window and from the air.
 */

export const SIDES = 8;
/** Camera heights of the photographs, in degrees above level. */
export const HEIGHTS = [6, 36, 70] as const;
/** The trees in the picture, in order: total height, and half the side of the square each photograph covers. */
export const KINDS = [
  { name: "ash101", height: 6.8, half: 3.7 },
  { name: "ash2201", height: 6.8, half: 3.7 },
  { name: "oak415", height: 6.8, half: 3.7 },
  { name: "palm", height: 9.8, half: 5.5 },
] as const;
export const PALM = 3;

export interface FarTree {
  x: number;
  y: number;
  z: number;
  /** Size, where 1 is the photographed tree. */
  s: number;
  kind: number;
}

export class FarTrees {
  readonly group = new THREE.Group();
  private readonly own: { dispose: () => void }[] = [];
  private ready = false;

  constructor(private readonly list: FarTree[], private readonly random: () => number) {
    this.group.name = "distant trees";
  }

  async load(): Promise<void> {
    if (this.ready) return;
    const map = await new THREE.TextureLoader().loadAsync(new URL("./models/street/far-trees.webp", document.baseURI).href);
    if (this.ready) return;
    this.ready = true;
    if (LEAN) {
      const c = document.createElement("canvas");
      c.width = map.image.width * 0.75;
      c.height = map.image.height * 0.75;
      const x = c.getContext("2d")!;
      x.imageSmoothingQuality = "high";
      x.drawImage(map.image, 0, 0, c.width, c.height);
      map.image = c as unknown as HTMLImageElement;
    }
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    const mat = this.material(map);
    this.own.push(map, mat);

    // One block for each direction, so that those behind the visitor are skipped.
    const WEDGES = 6;
    const blocks = new Map<number, FarTree[]>();
    for (const t of this.list) {
      const w = t.kind * 100 + Math.floor(((Math.atan2(t.z, t.x) + Math.PI) / (Math.PI * 2)) * (WEDGES - 1e-3));
      const block = blocks.get(w);
      if (block) block.push(t);
      else blocks.set(w, [t]);
    }
    const m = new THREE.Matrix4();
    const tint = new THREE.Color();
    for (const block of blocks.values()) {
      const kind = KINDS[block[0].kind];
      const geo = new THREE.PlaneGeometry(2, 2);
      geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, kind.height / 2, 0), kind.half * 1.42);
      const mesh = new THREE.InstancedMesh(geo, mat, block.length);
      const look = new Float32Array(block.length * 4);
      block.forEach((t, i) => {
        mesh.setMatrixAt(i, m.makeScale(t.s, t.s, t.s).setPosition(t.x, t.y, t.z));
        look.set([this.random() * Math.PI * 2, t.kind * HEIGHTS.length, kind.height / 2, kind.half], i * 4);
        // Brighter than the picture: full models also get light from the sky all round.
        const g = (t.kind === PALM ? 1.3 : 3.5) + this.random() * 0.7;
        mesh.setColorAt(i, tint.setRGB(g * (1 + this.random() * 0.18), g, g * 0.95));
      });
      geo.setAttribute("aLook", new THREE.InstancedBufferAttribute(look, 4));
      mesh.name = "distant trees";
      mesh.computeBoundingSphere();
      this.group.add(mesh);
      this.own.push(geo, mesh);
    }
  }

  private material(map: THREE.Texture): THREE.MeshLambertMaterial {
    const mat = new THREE.MeshLambertMaterial({ map, alphaTest: 0.4, alphaToCoverage: true });
    const rows = KINDS.length * HEIGHTS.length;
    const [h0, h1, h2] = HEIGHTS.map((h) => THREE.MathUtils.degToRad(h).toFixed(4));
    mat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader
        .replace("#include <common>", "#include <common>\nattribute vec4 aLook;\nvarying vec2 vCard; varying vec3 vPick; varying float vRow;\nvec3 cardN; vec3 cardW;")
        .replace(
          "#include <begin_vertex>",
          `#include <begin_vertex>
  {
    float s = length(instanceMatrix[0].xyz);
    vec3 mid = (modelMatrix*instanceMatrix*vec4(0.0,aLook.z,0.0,1.0)).xyz;
    vec3 d = normalize(cameraPosition-mid);
    vec3 rt = normalize(cross(vec3(0.0,1.0,0.0), d)+vec3(1e-5,0.0,0.0));
    vec3 up = cross(d, rt);
    cardW = mid+(rt*position.x+up*position.y)*aLook.w*s;
    cardN = rt*position.x*0.9+up*position.y*0.9+d*0.75+vec3(0.0,0.5,0.0);
    vCard = uv;
    // Which side and which height of the photographs fit this view
    float side = fract((atan(d.x,d.z)-aLook.x)/6.2831853+1.0)*${SIDES}.0;
    float el = asin(clamp(d.y,-1.0,1.0));
    float high = el < ${h1} ? smoothstep(0.25,0.75,(el-${h0})/(${h1}-${h0})) : 1.0+smoothstep(0.25,0.75,(el-${h1})/(${h2}-${h1}));
    vPick = vec3(floor(side), smoothstep(0.2,0.8,fract(side)), high);
    vRow = aLook.y;
  }`
        )
        .replace("#include <normal_vertex>", "#include <normal_vertex>\nvNormal = (viewMatrix*vec4(cardN,0.0)).xyz;")
        .replace("#include <project_vertex>", "vec4 mvPosition = viewMatrix*vec4(cardW,1.0);\ngl_Position = projectionMatrix*mvPosition;");
      // The normal is computed after `begin_vertex` needs it, so the card is worked out first.
      const card = sh.vertexShader.match(/#include <begin_vertex>\n {2}\{[\s\S]*?vRow = aLook\.y;\n {2}\}/)![0];
      sh.vertexShader = sh.vertexShader.replace(card, "#include <begin_vertex>").replace("#include <beginnormal_vertex>", `${card.replace("#include <begin_vertex>", "")}\n#include <beginnormal_vertex>`);
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying vec2 vCard; varying vec3 vPick; varying float vRow;")
        .replace(
          "#include <map_fragment>",
          `{
    float a0 = mod(floor(vPick.x+0.5),${SIDES}.0), a1 = mod(a0+1.0,${SIDES}.0), h0 = min(floor(vPick.z),1.0), hk = vPick.z-h0;
    vec2 cell = vec2(1.0/${SIDES}.0, 1.0/${rows}.0), q = clamp(vCard,0.004,0.996);
    vec2 gx = dFdx(vCard)*cell, gy = dFdy(vCard)*cell;
    #define PHOTO(A,H) textureGrad(map, (vec2(A,${rows}.0-1.0-(vRow+H))+q)*cell, gx, gy)
    vec4 low = mix(PHOTO(a0,h0), PHOTO(a1,h0), vPick.y);
    vec4 top = mix(PHOTO(a0,h0+1.0), PHOTO(a1,h0+1.0), vPick.y);
    vec4 leaf = mix(low, top, hk);
    // Sunlit leaves are paler than the picture, and the light ones stand out from the shade between them.
    float grey = dot(leaf.rgb, vec3(0.3,0.59,0.11));
    leaf.rgb = mix(leaf.rgb, vec3(grey), 0.24)*mix(0.72, 1.4, smoothstep(0.03, 0.14, grey));
    diffuseColor *= leaf;
  }`
        );
    };
    return mat;
  }

  dispose(): void {
    this.ready = true;
    for (const o of this.own) o.dispose();
  }
}
