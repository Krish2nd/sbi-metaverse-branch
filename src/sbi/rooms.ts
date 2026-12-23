import * as THREE from "three";

/**
 * Indoor light. Sky light is cut inside the walls and the corners are shaded, so the
 * rooms have depth without shadow maps or a second render. The floor reflects a picture
 * of the hall taken once from its middle.
 */

/** The inside of the building, and the height of each storey. */
const MIN = [-20, -14] as const;
const MAX = [20, 12] as const;

const SHADE = /* glsl */ `
{
  vec3 rp = cameraPosition + inverseTransformDirection(-vViewPosition, viewMatrix);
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
}

const BOX = /* glsl */ `
vec3 roomReflect(vec3 dir) {
  vec3 p = cameraPosition + inverseTransformDirection(-vViewPosition, viewMatrix);
  if (p.y > 4.0) p.y -= 5.1;
  vec3 a = (vec3(${MAX[0].toFixed(1)}, 4.9, ${MAX[1].toFixed(1)}) - p) / dir;
  vec3 b = (vec3(${MIN[0].toFixed(1)}, 0.0, ${MIN[1].toFixed(1)}) - p) / dir;
  vec3 m = max(a, b);
  return p + dir * min(min(m.x, m.y), m.z) - vec3(0.0, 1.7, 3.2);
}
`;

export class HallReflection {
  private readonly cube = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  private readonly cam = new THREE.CubeCamera(0.1, 200, this.cube);
  private env: THREE.WebGLRenderTarget | null = null;

  constructor(private readonly floor: THREE.MeshStandardMaterial, private readonly pmrem: THREE.PMREMGenerator) {
    this.cam.position.set(0, 1.7, 3.2);
    floor.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace(
        "#include <envmap_physical_pars_fragment>",
        BOX + THREE.ShaderChunk.envmap_physical_pars_fragment.replace("envMapRotation * reflectVec", "roomReflect( reflectVec )")
      );
    };
  }

  /** Takes a new picture of the hall. Six small renders, so only when the light changes. */
  capture(renderer: THREE.WebGLRenderer, scene: THREE.Scene): void {
    this.cam.update(renderer, scene);
    const next = this.pmrem.fromCubemap(this.cube.texture);
    const first = !this.env;
    this.env?.dispose();
    this.env = next;
    this.floor.envMap = next.texture;
    if (first) this.floor.needsUpdate = true;
  }

  dispose(): void {
    this.cube.dispose();
    this.env?.dispose();
  }
}
