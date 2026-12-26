import * as THREE from "three";

/**
 * Finishing touches for computers that are fast enough: soft shading where surfaces meet, a
 * glow around lamps and lit signs, and a little darkening towards the corners. The scene is
 * drawn once, exactly as it would be on screen, and everything here works from that picture
 * and its depth, so no object is drawn a second time.
 */

const VERTEX = "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }";

const SHADE = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform highp sampler2D tDepth;
uniform mat4 uProj;
uniform mat4 uInv;
uniform vec2 uTexel;
vec2 snap(vec2 uv){ return (floor(uv/uTexel)+0.5)*uTexel; }
vec3 at(vec2 uv){ vec4 p = uInv*vec4(vec3(uv, texture2D(tDepth, uv).x)*2.0-1.0, 1.0); return p.xyz/p.w; }
void main(){
  vec2 here = snap(vUv);
  vec3 p = at(here);
  float dist = -p.z;
  if(dist > 48.0){ gl_FragColor = vec4(1.0); return; }
  // The nearer neighbour on each side gives a clean normal along edges
  vec3 r = at(here+vec2(uTexel.x,0.0))-p, l = p-at(here-vec2(uTexel.x,0.0));
  vec3 u = at(here+vec2(0.0,uTexel.y))-p, d = p-at(here-vec2(0.0,uTexel.y));
  vec3 n = normalize(cross(abs(r.z)<abs(l.z)?r:l, abs(u.z)<abs(d.z)?u:d));
  // How far neighbours rise above this surface. On a flat surface that is exactly nothing,
  // however shallow the view, so floors and ceilings stay clean.
  float reach = 0.8;
  vec2 span = min(vec2(uProj[0][0], uProj[1][1])*0.5*reach/dist, vec2(0.16));
  float turn = 6.2832*fract(52.9829*fract(dot(floor(gl_FragCoord.xy), vec2(0.06711,0.00584))));
  float sum = 0.0;
  for(int i=0;i<14;i++){
    float k = (float(i)+0.6)/14.0;
    float a = turn+float(i)*2.39996;
    vec2 s = snap(here+vec2(cos(a),sin(a))*span*k);
    if(s.x<0.0||s.x>1.0||s.y<0.0||s.y>1.0) continue;
    vec3 v = at(s)-p;
    float vv = dot(v,v);
    float rise = dot(v,n)-(0.012+dist*0.0022);
    sum += max(rise,0.0)/(vv+0.03)*smoothstep(reach*reach, 0.0, vv);
  }
  float shade = clamp(1.0-sum*0.115, 0.25, 1.0);
  gl_FragColor = vec4(mix(shade, 1.0, smoothstep(26.0, 48.0, dist)));
}`;

const BRIGHT = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tMap;
uniform float uFrom;
void main(){
  vec3 c = texture2D(tMap, vUv).rgb;
  float v = max(c.r, max(c.g, c.b));
  gl_FragColor = vec4(c*smoothstep(uFrom, 1.0, v), 1.0);
}`;

const BLUR = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tMap;
uniform vec2 uStep;
void main(){
  vec3 c = texture2D(tMap, vUv).rgb*0.1964;
  c += (texture2D(tMap, vUv+uStep*1.411).rgb+texture2D(tMap, vUv-uStep*1.411).rgb)*0.2969;
  c += (texture2D(tMap, vUv+uStep*3.294).rgb+texture2D(tMap, vUv-uStep*3.294).rgb)*0.0945;
  c += (texture2D(tMap, vUv+uStep*5.176).rgb+texture2D(tMap, vUv-uStep*5.176).rgb)*0.0104;
  gl_FragColor = vec4(c, 1.0);
}`;

const FINAL = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D tMap;
uniform sampler2D tShade;
uniform sampler2D tNear;
uniform sampler2D tFar;
uniform highp sampler2D tDepth;
uniform vec2 uTexel;
uniform float uGlow;
uniform vec2 uClip;
float deep(vec2 uv){ float z = texture2D(tDepth, uv).x*2.0-1.0; return 2.0*uClip.x*uClip.y/(uClip.y+uClip.x-z*(uClip.y-uClip.x)); }
void main(){
  vec3 c = texture2D(tMap, vUv).rgb;
  float here = deep(vUv), sum = 0.0, all = 0.0;
  for(int i=0;i<16;i++){
    vec2 o = (vec2(mod(float(i),4.0), floor(float(i)/4.0))-1.5)*uTexel;
    float w = 1.0/(0.02+abs(deep(vUv+o)-here)/(0.05*here+0.02));
    sum += texture2D(tShade, vUv+o).r*w; all += w;
  }
  float shade = sum/all;
  // Very bright places are light sources or in full sun, and keep their brightness.
  shade = mix(shade, 1.0, 0.55*smoothstep(0.75, 1.0, dot(c, vec3(0.299,0.587,0.114))));
  c *= mix(vec3(1.0), vec3(shade, shade*0.995+0.005, shade*0.985+0.015), 0.85);
  vec3 glow = (texture2D(tNear, vUv).rgb*0.55+texture2D(tFar, vUv).rgb*0.75)*uGlow;
  c = 1.0-(1.0-c)*(1.0-min(glow, 1.0));
  vec2 m = vUv-0.5;
  c *= 1.0-0.2*smoothstep(0.18, 0.62, dot(m,m)*1.25);
  c += (fract(52.9829*fract(dot(gl_FragCoord.xy, vec2(0.06711,0.00584))))-0.5)/255.0;
  gl_FragColor = vec4(c, 1.0);
}`;

export class Effects {
  enabled = false;
  /** 0 to 1: how strongly lamps and signs glow. */
  glow = 0.2;
  private scenePic: THREE.WebGLRenderTarget | null = null;
  private targets: THREE.WebGLRenderTarget[] = [];
  private readonly size = new THREE.Vector2();
  private readonly quad: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly shade = this.make(SHADE, { tDepth: null, uProj: new THREE.Matrix4(), uInv: new THREE.Matrix4(), uTexel: new THREE.Vector2() });
  private readonly bright = this.make(BRIGHT, { tMap: null, uFrom: 0.8 });
  private readonly blur = this.make(BLUR, { tMap: null, uStep: new THREE.Vector2() });
  private readonly final = this.make(FINAL, { tMap: null, tShade: null, tNear: null, tFar: null, tDepth: null, uTexel: new THREE.Vector2(), uGlow: 0, uClip: new THREE.Vector2() });

  constructor(private readonly renderer: THREE.WebGLRenderer) {
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.final);
    this.quad.frustumCulled = false;
  }

  private make(fragmentShader: string, values: Record<string, unknown>): THREE.ShaderMaterial {
    const uniforms = Object.fromEntries(Object.entries(values).map(([k, value]) => [k, { value }]));
    return new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false });
  }

  private resize(w: number, h: number): void {
    this.free();
    const pic = new THREE.WebGLRenderTarget(w, h, { samples: 4, type: THREE.UnsignedByteType });
    pic.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
    // Three then finishes colours as it does for the screen, so the picture matches the
    // one that slower devices see, including the parts that skip tone mapping.
    pic.texture.colorSpace = THREE.SRGBColorSpace;
    pic.texture.internalFormat = "RGBA8"; // the colours are finished already, so they are stored as they are
    (pic as THREE.WebGLRenderTarget & { isXRRenderTarget?: boolean }).isXRRenderTarget = true;
    this.scenePic = pic;
    const plain = (div: number) => new THREE.WebGLRenderTarget(Math.max(1, Math.ceil(w / div)), Math.max(1, Math.ceil(h / div)), { depthBuffer: false });
    this.targets = [plain(2), plain(4), plain(4), plain(12), plain(12)];
  }

  private pass(mat: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null): void {
    this.quad.material = mat;
    this.renderer.setRenderTarget(to);
    this.renderer.render(this.quad, this.flat);
  }
  private spread(from: THREE.WebGLRenderTarget, by: THREE.WebGLRenderTarget, to: THREE.WebGLRenderTarget): void {
    const u = this.blur.uniforms;
    u.tMap.value = from.texture;
    u.uStep.value.set(1 / by.width, 0);
    this.pass(this.blur, by);
    u.tMap.value = by.texture;
    u.uStep.value.set(0, 1 / to.height);
    this.pass(this.blur, to);
  }

  /** Draws the frame. Returns false when it is switched off and the caller should draw. */
  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera): boolean {
    if (!this.enabled) return false;
    const r = this.renderer;
    r.getDrawingBufferSize(this.size);
    if (!this.scenePic || this.scenePic.width !== this.size.x || this.scenePic.height !== this.size.y) this.resize(this.size.x, this.size.y);
    const pic = this.scenePic!;
    const [shade, near, nearB, far, farB] = this.targets;
    const shadows = r.shadowMap.autoUpdate;
    r.setRenderTarget(pic);
    r.render(scene, camera);
    const info = { calls: r.info.render.calls, triangles: r.info.render.triangles };
    r.shadowMap.autoUpdate = false;

    const s = this.shade.uniforms;
    s.tDepth.value = pic.depthTexture;
    s.uProj.value.copy(camera.projectionMatrix);
    s.uInv.value.copy(camera.projectionMatrixInverse);
    s.uTexel.value.set(1 / pic.width, 1 / pic.height);
    this.pass(this.shade, shade);

    this.bright.uniforms.tMap.value = pic.texture;
    this.bright.uniforms.uFrom.value = 0.78;
    this.pass(this.bright, near);
    this.spread(near, nearB, near);
    this.spread(near, farB, far);

    const f = this.final.uniforms;
    f.tMap.value = pic.texture;
    f.tShade.value = shade.texture;
    f.tNear.value = near.texture;
    f.tFar.value = far.texture;
    f.tDepth.value = pic.depthTexture;
    f.uTexel.value.set(1 / shade.width, 1 / shade.height);
    f.uGlow.value = this.glow;
    f.uClip.value.set(camera.near, camera.far);
    this.pass(this.final, null);
    r.shadowMap.autoUpdate = shadows;
    Object.assign(r.info.render, info);
    return true;
  }

  private free(): void {
    this.scenePic?.depthTexture?.dispose();
    this.scenePic?.dispose();
    for (const t of this.targets) t.dispose();
    this.scenePic = null;
    this.targets = [];
  }

  /** Compiles the four pass shaders against a 1px target, one per tick, so
      the first real High frame has nothing left to build. */
  async prewarm(): Promise<void> {
    const r = this.renderer;
    const rt = new THREE.WebGLRenderTarget(1, 1);
    try {
      for (const m of [this.shade, this.bright, this.blur, this.final]) {
        this.quad.material = m;
        r.setRenderTarget(rt);
        r.render(this.quad, this.flat);
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
    } finally {
      r.setRenderTarget(null);
      rt.dispose();
    }
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    // The targets stay allocated once built. Freeing them here made every
    // switch back to High rebuild the full-size MSAA chain on the tap —
    // a visible freeze. resize() rebuilds only when the size changes,
    // and dispose() still frees everything for good.
  }

  dispose(): void {
    this.free();
    this.quad.geometry.dispose();
    for (const m of [this.shade, this.bright, this.blur, this.final]) m.dispose();
  }
}
