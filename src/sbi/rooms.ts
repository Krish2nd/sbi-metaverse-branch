import * as THREE from "three";
import day from "./light/hall-day.webp?inline";
import night from "./light/hall-night.webp?inline";
import sunset from "./light/hall-sunset.webp?inline";

/**
 * Indoor light. Sky light is cut inside the walls and the corners are shaded, so the
 * rooms have depth without shadow maps or a second render. The floor reflects a picture
 * of the hall taken from its middle, one for each time of day.
 */

/** The inside of the building, and the height of each storey. */
const MIN = [-20, -14] as const;
const MAX = [20, 12] as const;

const SHADE = /* glsl */ `
{
  vec3 rp = cameraPosition + (vec4(-vViewPosition, 0.0)*viewMatrix).xyz;
  if (rp.x > -20.02 && rp.x < 20.02 && rp.z > -14.02 && rp.z < 12.02 && rp.y > -0.2 && rp.y < 9.6) {
    vec3 rn = abs(inverseTransformDirection(normal, viewMatrix));
    float ry = rp.y > 4.95 ? rp.y - 5.1 : rp.y;
    vec3 rd = max(vec3(min(rp.x+20.0, 20.0-rp.x), min(ry, (rp.y > 4.95 ? 4.3 : 4.85)-ry), rp.z+14.0), 0.0);
    vec3 dim = 1.0 - vec3(0.34, 0.3, 0.34)*exp(-rd*vec3(1.1, 2.4, 1.1))*(1.0-smoothstep(0.3, 0.8, rn));
    float corner = dim.x*dim.y*dim.z;
    reflectedLight.indirectDiffuse *= 0.52*corner;
    reflectedLight.indirectSpecular *= 0.8*corner;
    reflectedLight.directDiffuse *= mix(1.0, corner, 0.75);
  }
}`;

let patched = false;
/** Adds the indoor shading to every lit material. Must run before any material compiles. */
export function shadeRooms(): void {
  if (patched) return;
  patched = true;
  THREE.ShaderChunk.lights_fragment_end += SHADE;
  // The spotlights that wash the front of the building stop at its walls.
  const spot = "getSpotLightInfo( spotLight, geometryPosition, directLight );";
  // Sunlight on the hall floor is far brighter than the lamps, as in a real room.
  const sun = "getDirectionalLightInfo( directionalLight, directLight );";
  THREE.ShaderChunk.lights_fragment_begin = THREE.ShaderChunk.lights_fragment_begin.replace(
    sun,
    `${sun}
    {
      vec3 ip = cameraPosition + (vec4(geometryPosition, 0.0)*viewMatrix).xyz;
      if ( abs( ip.x ) < 19.9 && ip.z > -13.9 && ip.z < 11.75 && ip.y < 8.9 ) directLight.color *= 2.4;
    }`
  );
  THREE.ShaderChunk.lights_fragment_begin = THREE.ShaderChunk.lights_fragment_begin.replace(
    spot,
    `${spot}
    {
      vec3 sp = cameraPosition + (vec4(geometryPosition, 0.0)*viewMatrix).xyz;
      if ( abs( sp.x ) < 19.9 && sp.z > -13.9 && sp.z < 11.75 && sp.y < 9.6 ) directLight.color = vec3( 0.0 );
    }`
  );
}

const BOX = /* glsl */ `
vec3 roomReflect(vec3 dir) {
  vec3 p = cameraPosition + (vec4(-vViewPosition, 0.0)*viewMatrix).xyz;
  if (p.y > 4.0) p.y -= 5.1;
  vec3 a = (vec3(${MAX[0].toFixed(1)}, 4.9, ${MAX[1].toFixed(1)}) - p) / dir;
  vec3 b = (vec3(${MIN[0].toFixed(1)}, 0.0, ${MIN[1].toFixed(1)}) - p) / dir;
  vec3 m = max(a, b);
  return p + dir * min(min(m.x, m.y), m.z) - vec3(0.0, 1.7, 3.2);
}
`;

const PICTURES = { day, sunset, night };
const SIDE = 256;
/** The pictures store light as (value / 64) ^ 0.25, so lamps stay much brighter than walls. */
const DECODE = Uint16Array.from({ length: 256 }, (_, i) => THREE.DataUtils.toHalfFloat(64 * (i / 255) ** 4));
const ONE = THREE.DataUtils.toHalfFloat(1);

/**
 * What the polished floor reflects. The pictures are baked: taking them on the device would
 * load every texture at once and compile a second version of every material.
 */
export class HallReflection {
  private env: THREE.WebGLRenderTarget | null = null;
  private wanted: keyof typeof PICTURES | null = null;
  private disposed = false;

  constructor(private readonly floor: THREE.MeshStandardMaterial, private readonly pmrem: THREE.PMREMGenerator) {
    floor.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace(
        "#include <envmap_physical_pars_fragment>",
        BOX + THREE.ShaderChunk.envmap_physical_pars_fragment.replace("envMapRotation * reflectVec", "roomReflect( reflectVec )")
      );
    };
  }

  /** Makes the reflection again, after the browser has thrown the graphics memory away. */
  renew(): void {
    const time = this.wanted;
    this.wanted = null;
    if (time) void this.show(time);
  }

  async show(time: keyof typeof PICTURES): Promise<void> {
    if (this.wanted === time) return;
    this.wanted = time;
    const img = new Image();
    img.src = PICTURES[time];
    // Without the picture the floor keeps the general room light.
    if (!(await img.decode().then(() => true, () => false)) || this.disposed || this.wanted !== time) return;
    const canvas = document.createElement("canvas");
    canvas.width = SIDE * 6;
    canvas.height = SIDE;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;
    ctx.drawImage(img, 0, 0);
    const faces = Array.from({ length: 6 }, (_, f) => {
      const px = ctx.getImageData(f * SIDE, 0, SIDE, SIDE).data;
      const light = new Uint16Array(px.length);
      for (let i = 0; i < px.length; i++) light[i] = i % 4 === 3 ? ONE : DECODE[px[i]];
      const face = new THREE.DataTexture(light, SIDE, SIDE, THREE.RGBAFormat, THREE.HalfFloatType);
      face.needsUpdate = true;
      return face;
    });
    const cube = new THREE.CubeTexture(faces as unknown as HTMLImageElement[]);
    cube.format = THREE.RGBAFormat;
    cube.type = THREE.HalfFloatType;
    cube.minFilter = cube.magFilter = THREE.LinearFilter;
    cube.generateMipmaps = false;
    cube.colorSpace = THREE.LinearSRGBColorSpace;
    cube.needsUpdate = true;
    const next = this.pmrem.fromCubemap(cube);
    cube.dispose();
    const first = !this.env;
    this.env?.dispose();
    this.env = next;
    this.floor.envMap = next.texture;
    if (first) this.floor.needsUpdate = true;
  }

  dispose(): void {
    this.disposed = true;
    this.env?.dispose();
  }
}
