// Volumetric fog for the Kiln renderer.
// A half-resolution ray march through a soft sphere of height fog around the scene. At every step the fog is lit by
// the sun (tested against its own shadow depth map, which is what makes light shafts), by the sky, and by every
// emitter's point light. The result is blurred with a depth-aware filter and laid over the HDR frame before bloom:
// colour = scene × transmittance + in-scattered light.
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

const MARCH = `
#define MAX_STEPS 64
#define MAX_LAMPS 12
varying vec2 vUv;
uniform sampler2D tDepth, tShadow;
uniform mat4 uProjInv, uCamWorld, uShadowM;
uniform vec3 uCamPos, uCenter, uSunDir, uSunCol, uAmb;
uniform float uR, uSigma, uZ0, uH, uTime, uWisp;
uniform int uSteps, uLN;
uniform vec3 uLP[MAX_LAMPS]; uniform vec3 uLC[MAX_LAMPS];
float hash(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z); }
float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
void main(){
  float d = texture2D(tDepth, vUv).r;
  vec4 v = uProjInv * vec4(vUv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); v /= v.w;
  vec3 wp = (uCamWorld * v).xyz, ro = uCamPos, rd = normalize(wp - ro);
  float tSurf = d >= 1.0 ? 1e9 : length(wp - ro);
  // the fog lives in a soft sphere around the scene: march only the part of the ray inside it
  float R = uR * 2.0; vec3 oc = ro - uCenter; float b = dot(oc, rd), h = b * b - (dot(oc, oc) - R * R);
  if (h <= 0.0) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
  h = sqrt(h); float t0 = max(-b - h, 0.0), t1 = min(-b + h, tSurf);
  if (t1 <= t0) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
  float dt = (t1 - t0) / float(uSteps), t = t0 + dt * ign(gl_FragCoord.xy);
  float cosT = dot(rd, uSunDir), g = 0.55;
  // forward-scattering lobe mixed with an even one, so shafts also read when the sun is behind the camera
  float phase = mix((1.0 - g * g) / (12.566 * pow(1.0 + g * g - 2.0 * g * cosT, 1.5)), 0.0796, 0.45);
  vec3 scat = vec3(0.0); float T = 1.0;
  for (int i = 0; i < MAX_STEPS; i++) {
    if (i >= uSteps || T < 0.01) break;
    vec3 p = ro + rd * t; t += dt;
    float edge = 1.0 - smoothstep(0.55 * R, R, length(p - uCenter));
    float wisp = mix(1.0, 0.35 + 1.3 * noise(p / (uR * 0.22) + vec3(uTime * 0.05, uTime * 0.03, -uTime * 0.02)), uWisp);
    float dens = uSigma * exp(-max(p.z - uZ0, 0.0) / uH) * edge * wisp;
    if (dens < 1e-5) continue;
    vec4 sc = uShadowM * vec4(p, 1.0);
    float vis = 1.0;
    if (sc.x > 0.0 && sc.x < 1.0 && sc.y > 0.0 && sc.y < 1.0 && sc.z < 1.0) vis = step(sc.z - 0.0015, texture2D(tShadow, sc.xy).r);
    vec3 L = uSunCol * vis * phase + uAmb;
    for (int j = 0; j < MAX_LAMPS; j++) { if (j >= uLN) break; vec3 lv = uLP[j] - p; L += uLC[j] / (dot(lv, lv) + uR * uR * 0.0006) * 0.0796; }
    float a = exp(-dens * dt);
    scat += T * L * (1.0 - a);   // energy-conserving in-scattering for this step
    T *= a;
  }
  gl_FragColor = vec4(scat, T);
}`;

const BLUR = `
varying vec2 vUv; uniform sampler2D tFog, tDepth; uniform vec2 uDir; uniform float uNear, uFar, uR;
float lin(float d){ return uNear * uFar / (uFar - d * (uFar - uNear)); }
void main(){
  float z0 = lin(texture2D(tDepth, vUv).r); vec4 sum = vec4(0.0); float wsum = 0.0;
  for (int i = -3; i <= 3; i++) {
    vec2 uv = vUv + uDir * float(i);
    float w = exp(-float(i * i) / 6.0) * exp(-abs(lin(texture2D(tDepth, uv).r) - z0) / (0.06 * uR));
    sum += texture2D(tFog, uv) * w; wsum += w;
  }
  gl_FragColor = sum / wsum;
}`;

const COMPOSITE = `
varying vec2 vUv; uniform sampler2D tScene, tFog;
void main(){ vec4 s = texture2D(tScene, vUv), f = texture2D(tFog, vUv); gl_FragColor = vec4(s.rgb * f.a + f.rgb, s.a); }`;

export class FogPass extends Pass {
  // refs: { key, hemi, group, ground, outline, lamps } from the stage
  constructor(scene, camera, refs) {
    super();
    this.scene = scene; this.camera = camera; this.refs = refs; this.enabled = false; this.needsSwap = true;
    this.steps = 40; this.shadowDirty = true; this.animate = true;
    this.cfg = { density: 0, center: new THREE.Vector3(), r: 1, z0: 0, height: 1 };
    const half = () => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
    this.depthRT = new THREE.WebGLRenderTarget(1, 1, { depthTexture: new THREE.DepthTexture(1, 1) });
    this.shadowRT = new THREE.WebGLRenderTarget(1024, 1024, { depthTexture: new THREE.DepthTexture(1024, 1024) });
    this.fogRT = half(); this.blurRT = half();
    this.depthMat = new THREE.MeshBasicMaterial({ colorWrite: false });
    this.shadowM = new THREE.Matrix4();
    const lamps = n => Array.from({ length: 12 }, () => new THREE.Vector3());
    this.march = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: MARCH, depthTest: false, depthWrite: false, uniforms: {
      tDepth: { value: this.depthRT.depthTexture }, tShadow: { value: this.shadowRT.depthTexture },
      uProjInv: { value: new THREE.Matrix4() }, uCamWorld: { value: new THREE.Matrix4() }, uShadowM: { value: this.shadowM },
      uCamPos: { value: new THREE.Vector3() }, uCenter: { value: new THREE.Vector3() }, uSunDir: { value: new THREE.Vector3() },
      uSunCol: { value: new THREE.Vector3() }, uAmb: { value: new THREE.Vector3() },
      uR: { value: 1 }, uSigma: { value: 0 }, uZ0: { value: 0 }, uH: { value: 1 }, uTime: { value: 0 }, uWisp: { value: 1 },
      uSteps: { value: 40 }, uLN: { value: 0 }, uLP: { value: lamps() }, uLC: { value: lamps() } } });
    this.blur = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: BLUR, depthTest: false, depthWrite: false, uniforms: {
      tFog: { value: null }, tDepth: { value: this.depthRT.depthTexture }, uDir: { value: new THREE.Vector2() }, uNear: { value: 0.1 }, uFar: { value: 100 }, uR: { value: 1 } } });
    this.comp = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: COMPOSITE, depthTest: false, depthWrite: false, uniforms: { tScene: { value: null }, tFog: { value: null } } });
    this.quad = new FullScreenQuad(this.march);
    this.t0 = performance.now();
  }
  // density 0…1 is scale-free: about how much of the far side of the scene the fog hides
  configure({ density, center, r, z0, height }) {
    this.cfg = { density: Math.max(0, density || 0), center: center.clone(), r, z0, height };
    this.enabled = this.cfg.density > 0; this.shadowDirty = true;
  }
  setSize(w, h) {
    const hw = Math.max(1, Math.round(w / 2)), hh = Math.max(1, Math.round(h / 2));
    this.depthRT.setSize(hw, hh); this.fogRT.setSize(hw, hh); this.blurRT.setSize(hw, hh);
  }
  // draw the scene's depth only, with some objects hidden, into a target
  depthOnly(renderer, target, camera, keep) {
    const { group, ground, outline } = this.refs, scene = this.scene;
    const saved = group.children.map(o => o.visible), bg = scene.background, auto = renderer.shadowMap.autoUpdate, og = ground.visible, oo = outline.visible;
    group.children.forEach(o => { o.visible = keep(o); });
    outline.visible = false; scene.background = null; scene.overrideMaterial = this.depthMat; renderer.shadowMap.autoUpdate = false;
    return () => { group.children.forEach((o, i) => { o.visible = saved[i]; }); ground.visible = og; outline.visible = oo; scene.background = bg; scene.overrideMaterial = null; renderer.shadowMap.autoUpdate = auto; };
  }
  render(renderer, writeBuffer, readBuffer) {
    const { key, hemi, ground, lamps } = this.refs, cam = this.camera, c = this.cfg, u = this.march.uniforms;
    const prevRT = renderer.getRenderTarget(), prevAuto = renderer.autoClear; renderer.autoClear = true;
    // 1. the sun's own depth map for the fog, redrawn only when the scene or the light moved
    if (this.shadowDirty) {
      this.shadowDirty = false;
      key.updateMatrixWorld(); key.target.updateMatrixWorld(); key.shadow.updateMatrices(key);
      const sc = key.shadow.camera;
      this.shadowM.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(sc.projectionMatrix).multiply(sc.matrixWorldInverse);
      const gv = ground.visible; ground.visible = false;
      const restore = this.depthOnly(renderer, this.shadowRT, sc, o => o.castShadow);
      renderer.setRenderTarget(this.shadowRT); renderer.clear(); renderer.render(this.scene, sc); restore(); ground.visible = gv;
    }
    // 2. depth from the camera, without glass and decals, so fog shows through windows
    const restore = this.depthOnly(renderer, this.depthRT, cam, o => !o.material.transparent);
    renderer.setRenderTarget(this.depthRT); renderer.clear(); renderer.render(this.scene, cam); restore();
    // 3. march
    u.uProjInv.value.copy(cam.projectionMatrixInverse); u.uCamWorld.value.copy(cam.matrixWorld); u.uCamPos.value.setFromMatrixPosition(cam.matrixWorld);
    u.uCenter.value.copy(c.center); u.uR.value = c.r; u.uSigma.value = c.density * 1.1 / c.r; u.uZ0.value = c.z0; u.uH.value = Math.max(c.height * 0.9, c.r * 0.25);
    u.uSunDir.value.copy(key.position).sub(key.target.position).normalize();
    u.uSunCol.value.set(key.color.r, key.color.g, key.color.b).multiplyScalar(key.intensity);
    u.uAmb.value.set(hemi.color.r, hemi.color.g, hemi.color.b).multiplyScalar(hemi.intensity * 0.09);
    u.uTime.value = this.animate ? (performance.now() - this.t0) / 1000 : 0; u.uSteps.value = this.steps;
    const L = lamps.children; u.uLN.value = Math.min(L.length, 12);
    for (let i = 0; i < u.uLN.value; i++) { u.uLP.value[i].copy(L[i].position); u.uLC.value[i].set(L[i].color.r, L[i].color.g, L[i].color.b).multiplyScalar(L[i].intensity); }
    this.quad.material = this.march; renderer.setRenderTarget(this.fogRT); this.quad.render(renderer);
    // 4. depth-aware blur, two directions
    const b = this.blur.uniforms; b.uNear.value = cam.near; b.uFar.value = cam.far; b.uR.value = c.r; this.quad.material = this.blur;
    b.tFog.value = this.fogRT.texture; b.uDir.value.set(1 / this.fogRT.width, 0); renderer.setRenderTarget(this.blurRT); this.quad.render(renderer);
    b.tFog.value = this.blurRT.texture; b.uDir.value.set(0, 1 / this.fogRT.height); renderer.setRenderTarget(this.fogRT); this.quad.render(renderer);
    // 5. lay it over the frame
    this.comp.uniforms.tScene.value = readBuffer.texture; this.comp.uniforms.tFog.value = this.fogRT.texture; this.quad.material = this.comp;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer); this.quad.render(renderer);
    renderer.setRenderTarget(prevRT); renderer.autoClear = prevAuto;
  }
  dispose() { for (const t of [this.depthRT, this.shadowRT, this.fogRT, this.blurRT]) t.dispose(); for (const m of [this.march, this.blur, this.comp, this.depthMat]) m.dispose(); this.quad.dispose(); }
}
