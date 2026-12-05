// zoom-safe: picking uses the pointer against the canvas's own screen rect. (See lib/zoom.ts.)
// From the Kiln modeler (its site-source/render.js), with the file exporters taken out and frames drawn only when
// something changed. Kept as it is otherwise, so a newer one can be dropped in.
// Kiln render pipeline.
// Linear HDR scene → MSAA render target → GTAO (ambient occlusion) → volumetric fog (fog.js) → bloom (emissives only) → PBR Neutral tone mapping.
// Light comes from four rigs (studio, day, dusk, overcast): an environment map baked from a Z-up sky with an HDR sun,
// a shadow-casting key aligned with that sun, and a cool sky fill. Materials are physical; each family gets a
// procedural, tileable detail texture mapped triplanar (CSG meshes have no UVs) that varies albedo, roughness and relief.
// Emissive parts glow through bloom and also light the room with real point lights.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { FogPass } from './fog.js';

// ───────── lighting rigs ─────────
// sun: elevation and azimuth in degrees (azimuth 0 = +x, 90 = +y); colours are linear-ish and HDR where it matters
const RIGS = {
  studio: { env: 'room', envI: 0.75, elev: 48, az: -55, sun: 0xffd3a6, sunI: 2.7, fill: 0x9fb9ff, fillI: 0.85, hemi: [0xcfdcff, 0x6e5c49, 0.5], exposure: 1.05, bloom: 0.25,
    bg: { light: ['#e9edf1', '#e2dfda', '#cfc6ba'], dark: ['#1f2631', '#15181d', '#100e0c'] } },
  day: { env: 'sky', envI: 1.0, elev: 40, az: -50, sun: 0xfff0dc, sunI: 3.4, fill: 0xb7cdf5, fillI: 0.4, hemi: [0xbcd6ff, 0x8a7a64, 0.55], exposure: 0.95, bloom: 0.2,
    sky: { zenith: [0.20, 0.42, 0.80], horizon: [0.86, 0.90, 0.95], ground: [0.42, 0.38, 0.33], sun: [60, 55, 48] },
    bg: { light: ['#a9c6e6', '#e6edf2', '#d9d1c4'], dark: ['#a9c6e6', '#e6edf2', '#d9d1c4'] } },
  dusk: { env: 'sky', envI: 0.7, elev: 12, az: -30, sun: 0xff9a52, sunI: 1.6, fill: 0x7d8fd6, fillI: 0.8, hemi: [0x5866a8, 0x3a2a22, 0.45], exposure: 1.0, bloom: 0.38,
    sky: { zenith: [0.07, 0.10, 0.26], horizon: [1.0, 0.55, 0.30], ground: [0.12, 0.09, 0.08], sun: [40, 18, 6] },
    bg: { light: ['#26304d', '#c98a6d', '#2c2523'], dark: ['#1b2238', '#a8705a', '#1d1817'] } },
  overcast: { env: 'sky', envI: 1.15, elev: 60, az: -70, sun: 0xe9eef2, sunI: 0.9, fill: 0xc9d3dc, fillI: 0.5, hemi: [0xd8dee5, 0x6b665e, 0.8], exposure: 1.0, bloom: 0.15,
    sky: { zenith: [0.62, 0.65, 0.69], horizon: [0.80, 0.81, 0.81], ground: [0.34, 0.33, 0.31], sun: [3, 3, 3] },
    bg: { light: ['#b9c0c7', '#d7d8d6', '#a9a49c'], dark: ['#8e959c', '#b5b6b3', '#7f7a73'] } },
};

function skyScene(s, sunDir) {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { zen: { value: new THREE.Vector3(...s.zenith) }, hor: { value: new THREE.Vector3(...s.horizon) }, gnd: { value: new THREE.Vector3(...s.ground) },
      sunC: { value: new THREE.Vector3(...s.sun) }, sunD: { value: sunDir.clone() } },
    vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 vD; uniform vec3 zen, hor, gnd, sunC, sunD;
      void main(){ vec3 d = normalize(vD); float z = d.z;   // Kiln is Z-up
        vec3 c = z > 0.0 ? mix(hor, zen, pow(z, 0.55)) : mix(hor, gnd, pow(min(-z * 3.0, 1.0), 0.7));
        float s = max(dot(d, normalize(sunD)), 0.0);
        c += sunC * pow(s, 900.0) + sunC * 0.012 * pow(s, 12.0);
        gl_FragColor = vec4(c, 1.0); }`,
  });
  const sc = new THREE.Scene(); sc.add(new THREE.Mesh(new THREE.SphereGeometry(50, 64, 32), mat)); return sc;
}

// ───────── procedural detail textures (R albedo, G roughness, B height), tileable ─────────
function makeDetail(kind, N = 256) {
  const hash = (x, y, s) => { let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const noise = (x, y, P, s) => { // periodic value noise
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const g = (a, b) => hash(((a % P) + P) % P, ((b % P) + P) % P, s);
    return (g(xi, yi) * (1 - u) + g(xi + 1, yi) * u) * (1 - v) + (g(xi, yi + 1) * (1 - u) + g(xi + 1, yi + 1) * u) * v;
  };
  const fbm = (x, y, P, s, oct = 5) => { let a = 0, w = 0.5, t = 0; for (let o = 0; o < oct; o++) { a += w * noise(x * 2 ** o, y * 2 ** o, P * 2 ** o, s + o); t += w; w *= 0.5; } return a / t; };
  const data = new Uint8Array(N * N * 4);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const u = i / N, v = j / N; let A = 0.5, R = 0.5, H = 0.5;
    if (kind === 'wood') { // fibres run along u; growth rings bent by a broad figure
      const fib = fbm(u * 3, v * 90, 3, 9, 3), fig = fbm(u, v * 5, 1, 7, 4);
      const ring = 0.5 + 0.5 * Math.sin((v * 9 + fig * 2.5) * 2 * Math.PI);
      A = 0.5 + 0.36 * (ring - 0.5) + 0.35 * (fib - 0.5) + 0.3 * (fig - 0.5);
      H = 0.5 + 0.3 * (fib - 0.5) + 0.15 * (ring - 0.5); R = 0.5 - 0.15 * (ring - 0.5) + 0.2 * (fib - 0.5);
    } else if (kind === 'concrete') {
      const f = fbm(u * 6, v * 6, 6, 11), pore = noise(u * 90, v * 90, 90, 12) > 0.86 ? 1 : 0;
      A = 0.5 + (f - 0.5) * 0.9 - pore * 0.35; R = 0.5 + (f - 0.5) * 0.6 + pore * 0.3; H = f - pore * 0.6;
    } else if (kind === 'stone') {
      const f = fbm(u * 4, v * 4, 4, 21), g = fbm(u * 24, v * 24, 24, 22, 3);
      A = 0.5 + (f - 0.5) * 1.1 + (g - 0.5) * 0.4; R = 0.5 + (g - 0.5) * 0.8; H = 0.4 * f + 0.6 * g;
    } else if (kind === 'fabric') { // plain weave
      const wx = Math.sin(u * N * Math.PI / 2), wy = Math.sin(v * N * Math.PI / 2), f = fbm(u * 16, v * 16, 16, 31, 3);
      H = 0.5 + 0.25 * (wx * (wy > 0 ? 1 : -1)); A = 0.5 + (f - 0.5) * 0.5 + (H - 0.5) * 0.3; R = 0.5 + (f - 0.5) * 0.3;
    } else if (kind === 'metal') { // brushed: streaks along u
      const f = fbm(u * 1, v * 96, 1, 41, 4); A = 0.5 + (f - 0.5) * 0.4; R = 0.5 + (f - 0.5) * 1.0; H = f;
    } else if (kind === 'plaster') {
      const f = fbm(u * 5, v * 5, 5, 51), g = fbm(u * 40, v * 40, 40, 52, 3);
      A = 0.5 + (f - 0.5) * 0.6; R = 0.5 + (g - 0.5) * 0.5; H = 0.6 * f + 0.4 * g;
    } else if (kind === 'stain') { // concrete with water streaks and grime, for ruins
      const f = fbm(u * 5, v * 5, 5, 61), streak = fbm(u * 28, v * 1.5, 28, 62, 3), grime = fbm(u * 3, v * 3, 3, 63, 3);
      A = 0.5 + (f - 0.5) * 0.7 - Math.max(0, streak - 0.55) * 1.6 - Math.max(0, grime - 0.6) * 1.2; R = 0.5 + (f - 0.5) * 0.5; H = f;
    } else { const f = fbm(u * 8, v * 8, 8, 71, 3); A = 0.5 + (f - 0.5) * 0.3; R = 0.5 + (f - 0.5) * 0.3; H = f; }
    const k = (j * N + i) * 4, c = x => Math.max(0, Math.min(255, Math.round(x * 255)));
    data[k] = c(A); data[k + 1] = c(R); data[k + 2] = c(H); data[k + 3] = 255;
  }
  const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; t.colorSpace = THREE.NoColorSpace;
  return t;
}

// material families: detail kind, metres per tile, and how strongly the detail moves albedo, roughness and relief
const FAMILY = {
  wood: ['wood', 1.2, 0.24, 0.15, 0.8], ebony: ['wood', 1.6, 0.05, 0.12, 0.4], concrete: ['concrete', 1.6, 0.16, 0.18, 1.0],
  stone: ['stone', 1.1, 0.22, 0.2, 1.6], plaster: ['plaster', 2.2, 0.07, 0.1, 0.5], ruin: ['stain', 3.0, 0.45, 0.2, 1.4],
  rubber: ['fabric', 0.08, 0.14, 0.08, 0.6], fabric: ['fabric', 0.08, 0.14, 0.08, 0.6], leather: ['plaster', 0.35, 0.12, 0.25, 0.8],
  steel: ['metal', 0.5, 0.05, 0.35, 0.15], aluminium: ['metal', 0.5, 0.05, 0.35, 0.15], brass: ['metal', 0.5, 0.06, 0.3, 0.15],
  black: ['metal', 0.6, 0.06, 0.25, 0.1], ceramic: ['plaster', 1.0, 0.025, 0.05, 0.08], ivory: ['plaster', 0.6, 0.04, 0.08, 0.2],
  plastic: ['plaster', 0.9, 0.03, 0.08, 0.1], tile: ['concrete', 0.4, 0.06, 0.1, 0.2], rust: ['stone', 0.6, 0.5, 0.3, 1.6],
};

const TRI_VERT_DECL = 'varying vec3 vKWP; varying vec3 vKWN;\n';
const TRI_FRAG_DECL = `varying vec3 vKWP; varying vec3 vKWN; uniform sampler2D uKDetail; uniform vec4 uKAmt; // scale, albedo, rough, bump
vec4 kTri(){ vec3 n = abs(normalize(vKWN)); n = pow(n, vec3(4.0)); n /= (n.x + n.y + n.z);
  vec3 p = vKWP / uKAmt.x;
  return texture2D(uKDetail, p.yz) * n.x + texture2D(uKDetail, p.xz + 0.37) * n.y + texture2D(uKDetail, p.xy + 0.71) * n.z; }
vec3 kPerturb(vec3 sp, vec3 sn, vec2 dH, float fd){ vec3 sx = dFdx(sp), sy = dFdy(sp); vec3 r1 = cross(sy, sn), r2 = cross(sn, sx);
  float det = dot(sx, r1) * fd; vec3 g = sign(det) * (dH.x * r1 + dH.y * r2); return normalize(abs(det) * sn - g); }
`;
function addDetail(mat, family, textures) {
  const f = FAMILY[family]; if (!f) return mat;
  const tex = textures[f[0]] ??= makeDetail(f[0]);
  mat.onBeforeCompile = sh => {
    sh.uniforms.uKDetail = { value: tex }; sh.uniforms.uKAmt = { value: new THREE.Vector4(f[1], f[2], f[3], f[4]) };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + TRI_VERT_DECL)
      .replace('#include <project_vertex>', '#include <project_vertex>\n vKWP = (modelMatrix * vec4(transformed, 1.0)).xyz; vKWN = normalize(mat3(modelMatrix) * objectNormal);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + TRI_FRAG_DECL)
      .replace('#include <color_fragment>', '#include <color_fragment>\n vec4 kd = kTri(); diffuseColor.rgb *= clamp(1.0 + (kd.r - 0.5) * 2.0 * uKAmt.y, 0.0, 2.0);')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = clamp(roughnessFactor + (kd.g - 0.5) * 2.0 * uKAmt.z, 0.03, 1.0);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n normal = kPerturb(-vViewPosition, normal, vec2(dFdx(kd.b), dFdy(kd.b)) * uKAmt.w * 0.03, faceDirection);');
  };
  mat.customProgramCacheKey = () => 'kiln-' + f[0];
  return mat;
}

// ───────── the stage ─────────
export function createStage(cv, { dark }) {
  const renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  let pixelRatio = Math.min(devicePixelRatio, 2);
  renderer.setPixelRatio(pixelRatio);
  renderer.toneMapping = THREE.NeutralToneMapping; // Khronos PBR Neutral: keeps base colours true, unlike AgX/ACES hue shifts
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; // PCFSoft was removed in this three.js; PCF with a blur radius is its replacement
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const roomEnv = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  const camera = new THREE.PerspectiveCamera(30, 1, 0.01, 500); camera.up.set(0, 0, 1);

  const key = new THREE.DirectionalLight(0xffffff, 2.5); key.castShadow = true; key.shadow.radius = 6;
  const fill = new THREE.DirectionalLight(0xffffff, 0.5);
  const hemi = new THREE.HemisphereLight(0xffffff, 0x888888, 0.5); hemi.position.set(0, 0, 1);
  scene.add(key, key.target, fill, fill.target, hemi);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShadowMaterial({ opacity: 0.26 })); ground.receiveShadow = true; scene.add(ground);
  const group = new THREE.Group(); scene.add(group);
  const lamps = new THREE.Group(); scene.add(lamps);
  const outline = new THREE.Group(); scene.add(outline);
  const outlineMat = new THREE.LineBasicMaterial({ color: 0xff5a1f, transparent: true, opacity: 0.95, depthTest: true });
  const decalTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
    const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    r.addColorStop(0, 'rgba(0,0,0,0.62)'); r.addColorStop(0.45, 'rgba(0,0,0,0.34)'); r.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = r; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c);
  })();
  const decalGeo = new THREE.PlaneGeometry(1, 1);
  const textures = {};

  // post-processing chain
  const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  const gtao = new GTAOPass(scene, camera, 1, 1);
  gtao.blendIntensity = 1.0;
  composer.addPass(gtao);
  // volumetric fog sits in HDR, after occlusion and before bloom, so lit fog around lamps can bloom
  const fog = new FogPass(scene, camera, { key, hemi, group, ground, outline, lamps });
  fog.animate = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  composer.addPass(fog);
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.3, 0.45, 2.2); // threshold above lit white: only emitters bloom
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  let rig = null, rigName = '', sceneR = 1, sceneC = new THREE.Vector3(), frame = { left: 0, right: 0, top: 0, bottom: 0 };
  let fresh = 4, drifting = false; // (Questhand) frames still to draw; fog that moves on its own
  const envCache = {};
  function bgTexture(stops) {
    const c = document.createElement('canvas'); c.width = 16; c.height = 512; const g = c.getContext('2d');
    const grad = g.createLinearGradient(0, 0, 0, 512); grad.addColorStop(0, stops[0]); grad.addColorStop(0.55, stops[1]); grad.addColorStop(1, stops[2]);
    g.fillStyle = grad; g.fillRect(0, 0, 16, 512);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }
  function sunDir(r) {
    const e = r.elev * Math.PI / 180, a = r.az * Math.PI / 180;
    return new THREE.Vector3(Math.cos(e) * Math.cos(a), Math.cos(e) * Math.sin(a), Math.sin(e));
  }
  function setRig(name) {
    name = RIGS[name] ? name : 'studio';
    const themeKey = dark() ? 'dark' : 'light';
    if (name === rigName && rig?._theme === themeKey) return;
    rigName = name; rig = RIGS[name]; rig._theme = themeKey; fresh = 4;
    if (rig.env === 'room') scene.environment = roomEnv;
    else scene.environment = envCache[name] ??= pmrem.fromScene(skyScene(rig.sky, sunDir(rig)), 0).texture;
    scene.environmentIntensity = rig.envI;
    scene.background?.dispose?.(); scene.background = bgTexture(rig.bg[themeKey]);
    key.color.set(rig.sun); key.intensity = rig.sunI;
    fill.color.set(rig.fill); fill.intensity = rig.fillI;
    hemi.color.set(rig.hemi[0]); hemi.groundColor.set(rig.hemi[1]); hemi.intensity = rig.hemi[2];
    renderer.toneMappingExposure = rig.exposure; bloom.strength = rig.bloom;
    placeLights();
  }
  function placeLights() {
    if (!rig) return;
    const r = sceneR, c = sceneC, d = sunDir(rig);
    key.position.copy(c).addScaledVector(d, r * 4); key.target.position.copy(c);
    const big = r > 4;
    key.shadow.mapSize.set(big ? 4096 : 2048, big ? 4096 : 2048); key.shadow.map?.dispose(); key.shadow.map = null;
    const ext = r * (1.4 + 0.5 / Math.tan(rig.elev * Math.PI / 180)); // low sun casts long shadows
    Object.assign(key.shadow.camera, { left: -ext, right: ext, top: ext, bottom: -ext, near: r * 0.5, far: r * 10 });
    key.shadow.camera.updateProjectionMatrix(); key.shadow.bias = -0.0002; key.shadow.normalBias = r * 0.0015;
    fill.position.copy(c).add(new THREE.Vector3(-d.x, -d.y, 0.6).normalize().multiplyScalar(r * 4)); fill.target.position.copy(c);
    gtao.updateGtaoMaterial({ radius: THREE.MathUtils.clamp(r * 0.07, 0.04, 1.4), distanceExponent: 1.4, thickness: THREE.MathUtils.clamp(r * 0.1, 0.05, 2), scale: 1.0, samples: 16 });
    fog.shadowDirty = true;
    gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 16 });
  }

  function material(m, size) {
    const c = new THREE.Color().setRGB(...m.color, THREE.SRGBColorSpace);
    if (m.name === 'ghost') return new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.15, metalness: 0, transparent: true, opacity: 0.2, depthWrite: false, clearcoat: 1, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2 });
    if (m.glass) {
      const t = Math.max(0.02, Math.min(size.x, size.y, size.z));
      return new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: Math.max(m.rough, 0.02), transmission: 1, thickness: t, attenuationColor: c, attenuationDistance: Math.max(t * 2.5, 0.05), ior: m.name === 'water' ? 1.33 : 1.5, specularIntensity: 1, transparent: true, depthWrite: false, envMapIntensity: 1.2 });
    }
    const mat = new THREE.MeshPhysicalMaterial({ color: c, metalness: m.metal, roughness: m.rough,
      clearcoat: m.name === 'ceramic' ? 0.6 : 0, clearcoatRoughness: 0.15,
      sheen: m.name === 'fabric' || m.name === 'rubber' ? 0.6 : 0, sheenRoughness: 0.8, sheenColor: c.clone().lerp(new THREE.Color(1, 1, 1), 0.3) });
    if (m.emit > 0) { mat.emissive = c.clone(); mat.emissiveIntensity = m.emit; }
    return addDetail(mat, m.name, textures);
  }

  // ───────── frame + quality ─────────
  const resize = () => {
    const w = cv.clientWidth, h = cv.clientHeight; if (!w || !h) return;
    renderer.setPixelRatio(pixelRatio); renderer.setSize(w, h, false);
    composer.setPixelRatio(pixelRatio); composer.setSize(w, h);
    camera.aspect = w / h; applyOffset(); camera.updateProjectionMatrix(); fresh = 4;
  };
  const applyOffset = () => {
    const w = cv.clientWidth, h = cv.clientHeight; if (!w || !h) return;
    camera.setViewOffset(w, h, (frame.right - frame.left) / 2, (frame.bottom - frame.top) / 2, w, h);
  };
  const ro = new ResizeObserver(resize); ro.observe(cv);
  // adaptive quality: if frames stay slow, drop AO, then resolution, then bloom
  let slow = 0, tier = 0, last = performance.now();
  let quality = 'auto';
  function adapt() {
    if (quality !== 'auto') return;
    const t = performance.now(), dt = t - last; last = t;
    slow = dt > 48 ? slow + 1 : Math.max(0, slow - 2);
    if (slow > 90 && tier < 3) {
      tier++; slow = 0;
      if (tier === 1) { gtao.enabled = false; fog.steps = 20; }
      if (tier === 2) { pixelRatio = 1; resize(); }
      if (tier === 3) bloom.enabled = false;
    }
  }
  // auto adapts to the device; high and low are fixed by the person
  function setQuality(q) {
    quality = q === 'high' || q === 'low' ? q : 'auto'; tier = 0; slow = 0;
    pixelRatio = quality === 'low' ? 1 : Math.min(devicePixelRatio, 2);
    gtao.enabled = quality !== 'low'; bloom.enabled = true; fog.steps = quality === 'low' ? 16 : quality === 'high' ? 56 : 40;
    resize();
  }
  // (Questhand: a frame is drawn only when something moved, or while fog drifts; a model left alone costs nothing.)
  let onTick = null;
  renderer.setAnimationLoop(() => { if (onTick?.() !== false) fresh = 4; if (fresh <= 0 && !drifting) { last = performance.now(); return; } fresh--; adapt(); composer.render(); });
  const mq = matchMedia('(prefers-color-scheme: dark)'); const onTheme = () => { const n = rigName; rigName = ''; setRig(n); };
  mq.addEventListener('change', onTheme);

  return {
    camera, setTick(f) { onTick = f; },
    setFrame(f) { frame = f; applyOffset(); camera.updateProjectionMatrix(); },
    // parts: from the worker; view: { light, cut }; returns the scene bounds for framing
    show(parts, view) {
      for (const o of [...group.children]) { if (o.geometry !== decalGeo) o.geometry.dispose(); o.material.dispose(); group.remove(o); }
      for (const l of [...lamps.children]) { l.dispose?.(); lamps.remove(l); }
      for (const o of [...outline.children]) { o.geometry.dispose(); outline.remove(o); }
      const box = new THREE.Box3(), solids = [], glows = [];
      for (const p of parts) {
        if (!p.indices.length) continue;
        let g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(p.positions, 3)); g.setIndex(new THREE.BufferAttribute(p.indices, 1));
        g = toCreasedNormals(g, Math.PI / 6); g.computeBoundingBox();
        const size = g.boundingBox.getSize(new THREE.Vector3());
        const mesh = new THREE.Mesh(g, material(p.mat, size)); mesh.userData.part = p.name;
        const clear = p.mat.glass || p.mat.name === 'ghost';
        mesh.castShadow = !clear; mesh.receiveShadow = !clear; mesh.renderOrder = clear ? 1 : 0;
        group.add(mesh); box.union(g.boundingBox);
        if (!clear) solids.push(g.boundingBox);
        for (const gl of p.glows ?? []) glows.push({ c: gl.c, s: gl.s, mat: p.mat });
      }
      if (box.isEmpty()) return null;
      sceneC = box.getCenter(new THREE.Vector3()); sceneR = box.getSize(new THREE.Vector3()).length() / 2;
      ground.position.set(sceneC.x, sceneC.y, box.min.z - sceneR * 0.0005); ground.scale.setScalar(sceneR * 14);
      for (const b of solids) {
        if (b.min.z - box.min.z > sceneR * 0.02) continue;
        const d = new THREE.Mesh(decalGeo, new THREE.MeshBasicMaterial({ map: decalTex, transparent: true, depthWrite: false, opacity: 0.85 }));
        d.position.set((b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, box.min.z + sceneR * 0.0015);
        d.scale.set((b.max.x - b.min.x) * 1.2, (b.max.y - b.min.y) * 1.2, 1); d.renderOrder = -1; group.add(d);
      }
      // each glowing part also lights its surroundings (largest first, eight at most)
      glows.sort((a, b) => Math.hypot(...b.s) - Math.hypot(...a.s));
      for (const gl of glows.slice(0, 12)) {
        const col = new THREE.Color().setRGB(...gl.mat.color, THREE.SRGBColorSpace), size = THREE.MathUtils.clamp(Math.hypot(...gl.s), 0.15, 1.5);
        const pl = new THREE.PointLight(col, gl.mat.emit * 4 * size * size, 0, 2);
        pl.position.set(gl.c[0], gl.c[1], gl.c[2] - gl.s[2] * 0.6); lamps.add(pl);
      }
      setRig(view?.light ?? 'studio'); placeLights();
      fog.configure({ density: view?.fog, center: sceneC, r: sceneR, z0: box.min.z, height: box.max.z - box.min.z });
      drifting = fog.animate && view?.fog > 0; fresh = 4;
      return { c: sceneC.clone(), r: sceneR, box };
    },
    setQuality,
    // centre and radius of one part (or null), for focusing the camera on it
    bounds(name) {
      const b = new THREE.Box3();
      for (const m of group.children) if (m.userData.part === name) b.union(m.geometry.boundingBox);
      return b.isEmpty() ? null : { c: b.getCenter(new THREE.Vector3()), r: Math.max(b.getSize(new THREE.Vector3()).length() / 2, sceneR * 0.02) };
    },
    scene() { return { c: sceneC.clone(), r: sceneR }; },
    // the current frame as a JPEG blob, longest side at most max pixels
    async snapshot(max = 1024) {
      composer.render();
      const k = Math.min(1, max / Math.max(cv.width, cv.height)), c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(cv.width * k)); c.height = Math.max(1, Math.round(cv.height * k));
      c.getContext('2d').drawImage(cv, 0, 0, c.width, c.height);
      return new Promise(res => c.toBlob(res, 'image/jpeg', 0.86));
    },
    // tap a part: returns its name, or null for empty space
    pick(clientX, clientY) {
      const rect = cv.getBoundingClientRect();
      const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
      const ray = new THREE.Raycaster(); ray.setFromCamera(ndc, camera);
      // look through glass and ghosts: prefer the first opaque part, fall back to a clear one
      const hits = ray.intersectObjects(group.children.filter(o => o.userData.part), false);
      const solid = hits.find(h => !h.object.material.transmission && !h.object.material.transparent);
      return (solid ?? hits[0])?.object.userData.part ?? null;
    },
    highlight(name) {
      for (const o of [...outline.children]) { o.geometry.dispose(); outline.remove(o); }
      if (!name) return;
      for (const m of group.children) if (m.userData.part === name)
        outline.add(new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry, 28), outlineMat));
    },
    dispose() { ro.disconnect(); mq.removeEventListener('change', onTheme); renderer.setAnimationLoop(null); fog.dispose(); composer.dispose(); renderer.dispose(); },
  };
}
