import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';

const WATER_VERTEX = /* glsl */ `
uniform mat4 textureMatrix;
varying vec4 vUv;
varying vec3 vWorldPos;

void main() {
  vUv = textureMatrix * vec4(position, 1.0);
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const WATER_FRAGMENT = /* glsl */ `
precision highp float;

uniform vec3 color;
uniform sampler2D tDiffuse;
uniform float uTime;
uniform vec3 uDeep;
uniform vec3 uNear;
uniform vec3 uHaze;
uniform vec3 uSun;
uniform vec3 uWarm;
uniform vec3 uTint;
uniform float uFogDensity;
uniform float uRain;       // 天气：雨强，雨点打在水面上
uniform float uWind;       // 天气：实际风强，风大时波纹更碎、倒影更晃
uniform float uBankNear;   // 近岸石驳岸的水线 x（世界坐标）
uniform float uBankFar;    // 对岸驳岸的水线 x

varying vec4 vUv;
varying vec3 vWorldPos;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
             mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x), u.y);
}

float fbm3(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 m = mat2(0.8, -0.6, 0.6, 0.8);
  for (int i = 0; i < 3; i++) {
    v += a * vnoise(p);
    p = m * p * 2.03 + vec2(5.2, 1.3);
    a *= 0.5;
  }
  return v;
}

float waveBand(vec2 p, vec2 dir, float freq, float speed, float t, float phase) {
  return sin(dot(p, dir) * freq - t * speed + phase) * 0.5 + 0.5;
}

// One layer of raindrop impact rings: each grid cell gets a drop that sends a ring
// expanding outwards, then fades. Returns (slope in x, slope in z, ring highlight).
vec3 rainRings(vec2 p, float t, float scale, float seed) {
  vec2 q = p * scale + seed * 11.71;
  vec2 id = floor(q);
  vec2 f = fract(q) - 0.5;
  float rnd = hash21(id + seed * 3.17);
  float rnd2 = hash21(id * 1.31 + 7.3 + seed);
  vec2 off = (vec2(rnd, rnd2) - 0.5) * 0.42;
  vec2 d = f - off;
  float l = length(d);
  float phase = fract(t * (0.58 + rnd2 * 0.38) + rnd * 9.0);
  float radius = phase * 0.43;
  float ring = 1.0 - smoothstep(0.0, 0.05, abs(l - radius));
  ring *= (1.0 - phase) * (1.0 - phase);
  ring *= step(0.34, rnd2);
  // break the circle into wind-torn arcs so it reads as a ripple, not a bubble
  ring *= 0.5 + 0.5 * sin(d.x * 41.0 + d.y * 37.0 + rnd * 23.0);
  vec2 dir = d / max(l, 0.0001);
  return vec3(dir * ring, ring);
}

void main() {
  vec2 p = vWorldPos.xz;
  float t = uTime;
  float dist = length(cameraPosition - vWorldPos);
  float distK = clamp(dist / 75.0, 0.0, 1.0);
  float rainK = clamp(uRain, 0.0, 1.0);
  float windK = clamp(uWind, 0.25, 1.8);

  // --- 1) layered river surface: long down-river swells + cross chop + wind ripples ---
  float swell = waveBand(vec2(p.x * 0.16, p.y), vec2(0.26, 1.0), 0.62, 0.78, t, sin(p.x * 0.11 + t * 0.14) * 1.7);
  float swellB = waveBand(p, vec2(-0.35, 1.0), 0.95, 1.15, t, p.x * 0.37);
  float n1 = fbm3(vec2(p.x * 0.46, p.y * 0.16 + t * 0.085));
  float n2 = fbm3(vec2(p.x * 1.42 + t * 0.08, p.y * 0.66 - t * 0.22));
  float n3 = vnoise(vec2(p.x * 4.4 - t * 0.36, p.y * 2.15 + t * 0.74));
  float n4 = vnoise(vec2(p.x * 12.5 + t * 0.62, p.y * 5.9 - t * 1.12));
  float n5 = vnoise(vec2(p.x * 2.7 + p.y * 0.85 - t * 0.25, p.y * 3.5 - p.x * 0.55 + t * 0.52));

  // --- 2) rain rings: two scales of expanding rings across the river surface ---
  vec3 ringA = rainRings(p, t, 2.0, 1.0);
  vec3 ringB = rainRings(p, t, 4.1, 2.0);
  float ringFade = 1.0 - smoothstep(24.0, 52.0, dist);
  float ring = (ringA.z + ringB.z * 0.6) * ringFade * rainK;
  vec2 ringSlope = (ringA.xy + ringB.xy * 0.65) * ringFade * rainK;

  // --- 3) planar reflection, wobbled by the wave field and smeared vertically ---
  vec2 uv = vUv.xy / max(vUv.w, 0.0001);
  vec2 ripple = vec2(
    (n2 - 0.5) * 1.35 + (n3 - 0.5) * 0.68 + (n5 - 0.5) * 0.55 + (swellB - 0.5) * 0.35,
    (n1 - 0.5) * 0.95 + (n2 - 0.5) * 0.85 + (n4 - 0.5) * 0.32 + (swell - 0.5) * 0.5
  );
  ripple += ringSlope * 0.7;
  float distAtten = 1.0 / (1.0 + dist * 0.011);
  float distortAmt = 0.029 + rainK * 0.012 + (windK - 0.5) * 0.007;
  vec2 dUv = uv + ripple * distortAmt * vec2(0.58, 1.0) * distAtten;

  // crisp rippled reflection + soft vertical smear, so far-bank windows and lamps
  // stretch into long quivering columns on the water (stronger with rain & distance)
  float streak = (0.015 + 0.03 * distK) * (0.8 + rainK * 0.5) * (0.85 + 0.15 * windK);
  vec3 reflA = texture2D(tDiffuse, clamp(dUv, 0.002, 0.998)).rgb;
  vec3 reflB = texture2D(tDiffuse, clamp(dUv + vec2(0.0, streak), 0.002, 0.998)).rgb;
  vec3 reflC = texture2D(tDiffuse, clamp(dUv - vec2(0.0, streak * 0.72), 0.002, 0.998)).rgb;
  vec3 refl = reflA * 0.56 + reflB * 0.23 + reflC * 0.21;
  refl *= uTint;
  // When the mirrored view points back at the near bank's unlit silhouettes, the raw
  // reflection goes black. Lift those pixels with a soft sky/ambient fill (like a rough
  // cubemap fallback) so the river always reads as water instead of a dark hole.
  float reflLum = dot(refl, vec3(0.2126, 0.7152, 0.0722));
  vec3 skyFill = uHaze * 0.075 + uNear * 0.52 + uTint * 0.022;
  float lift = 1.0 - smoothstep(0.018, 0.13, reflLum);
  refl = mix(refl, skyFill + refl * 0.35, lift * 0.85);

  // --- 4) fresnel from the perturbed wave normal (twinkles as ripples tilt) ---
  float slopeK = 0.55 + 0.22 * windK;
  vec3 N = normalize(vec3(ripple.y * slopeK, 1.0, ripple.x * slopeK));
  vec3 viewDir = normalize(cameraPosition - vWorldPos);
  float ndv = clamp(dot(N, viewDir), 0.0, 1.0);
  float fres = 0.02 + 0.98 * pow(1.0 - ndv, 4.9);
  fres = clamp(fres * (0.94 + 0.22 * distK), 0.0, 1.0);

  // --- 5) water body: deep mid-river, lighter teal shelf along the stone bank ---
  float bankN = p.x - uBankNear;
  float bankF = uBankFar - p.x;
  float shallow = 1.0 - smoothstep(0.0, 14.0, min(max(bankN, 0.0), max(bankF, 0.0)));
  float mixN = clamp(n1 * 0.58 + n2 * 0.42 + swell * 0.12 - 0.1, 0.0, 1.0);
  vec3 body = mix(uDeep, uNear, smoothstep(0.0, 0.62, mixN));
  // sky scattering into the water volume: keeps the river a visible blue-teal even when
  // looking steeply down past the railing instead of collapsing to black
  vec3 scatterCol = body * 0.85 + uTint * 0.062 + vec3(0.008, 0.03, 0.042);
  float patches = smoothstep(0.28, 0.78, n1 * 0.55 + n2 * 0.3 + n5 * 0.15);
  body = mix(body, scatterCol, 0.36 + patches * 0.28);
  float pockets = smoothstep(0.45, 0.86, n1 * 0.55 + n2 * 0.35 + n5 * 0.1);
  body = mix(body, body * 0.62 + uTint * 0.035, pockets * 0.45);
  vec3 shelfCol = uNear * 1.18 + uTint * 0.038 + vec3(0.008, 0.034, 0.045);
  body = mix(body, shelfCol, shallow * 0.62);

  // submerged light webbing / slow caustics drifting just under the surface
  float web1 = vnoise(vec2(p.x * 2.3 + t * 0.2, p.y * 1.4 - t * 0.26));
  float web2 = vnoise(vec2(p.x * 4.1 - t * 0.14 + web1 * 1.3, p.y * 2.7 + t * 0.31));
  float webbing = pow(clamp(web1 * web2 * 2.4, 0.0, 1.0), 3.0);
  body += (uNear * 1.6 + uTint * 0.06) * webbing * (0.12 + 0.12 * shallow) * (1.0 - rainK * 0.35);

  float relax = 0.045 + 0.028 * sin(p.x * 0.6 + p.y * 0.21 + t * 0.7) * n2;
  vec3 col = mix(body, refl, clamp(fres * 0.94 + relax, 0.0, 1.0));

  // bank contact shading (stone wall casts a soft dark edge into the water)
  float bankShade = smoothstep(0.0, 2.6, max(bankN, 0.0));
  col *= mix(0.7, 1.0, bankShade);
  float farShade = 1.0 - smoothstep(0.0, 2.0, max(bankF, 0.0));
  col *= mix(1.0, 0.72, farShade);

  // --- 6) warm dusk light trails + sun / moon glints ---
  float trailNoise = vnoise(vec2(p.x * 0.42 + sin(p.y * 0.12 + t * 0.2) * 0.6, p.y * 2.6 + t * 0.32));
  float trail = smoothstep(0.62, 0.86, trailNoise) * smoothstep(10.0, 34.0, dist);
  col += uWarm * trail * 0.11 * (0.4 + 0.6 * n3) * (1.0 - rainK * 0.88);

  vec3 R = reflect(-viewDir, N);
  vec3 sunDir = normalize(uSun);
  float sd = max(dot(R, sunDir), 0.0);
  float spec = pow(sd, 120.0) * 1.5 + pow(sd, 16.0) * 0.18;
  float sparkleN = vnoise(vec2(p.x * 17.0 + t * 2.2, p.y * 10.5 - t * 1.8));
  float sparkle = step(0.84, n4) * smoothstep(0.5, 0.95, sparkleN) * pow(sd, 7.0) * 2.0;
  col += (uWarm * 0.9 + vec3(0.18, 0.12, 0.1)) * (spec + sparkle) * (1.0 - rainK * 0.8) * (0.55 + 0.45 * windK);

  // --- 7) rain on the river: short bright impacts + expanding ring highlights ---
  float rp = vnoise(vec2(p.x * 9.0 + t * 2.6, p.y * 7.5 - t * 3.4));
  float rp2 = vnoise(vec2(p.x * 22.0 - t * 4.0, p.y * 18.0 + t * 5.2));
  float dropsHit = smoothstep(0.86, 0.985, rp * 0.65 + rp2 * 0.35) * (1.0 - smoothstep(12.0, 55.0, dist));
  col += vec3(0.5, 0.56, 0.72) * dropsHit * rainK * 0.32;
  col += vec3(0.52, 0.64, 0.84) * ring * 0.3 * (0.55 + 0.45 * n3);

  // --- 8) lapping waterline: broken foam along the near retaining wall and far bank ---
  float lapA = 0.5 + 0.5 * sin(p.y * 0.55 + t * 1.05 + n1 * 2.6);
  float lapB = 0.5 + 0.5 * sin(p.y * 0.95 - t * 0.78 + n2 * 3.1 + 1.7);
  float edgeNoise = smoothstep(0.34, 0.78, n3 * 0.6 + n4 * 0.4);
  float foamNear = (1.0 - smoothstep(0.0, 1.0, bankN)) * smoothstep(0.0, 0.32, bankN);
  foamNear *= (0.32 + 0.68 * lapA) * (0.35 + 0.65 * edgeNoise) * (0.55 + 0.45 * rainK);
  float washBand = abs(bankN - 0.55 - 0.22 * sin(p.y * 0.4 + t * 0.8));
  float wash = 1.0 - smoothstep(0.35, 1.55, washBand);
  wash *= smoothstep(0.42, 0.8, n4 * 0.5 + lapB * 0.5) * 0.45;
  float foamFar = (1.0 - smoothstep(0.0, 1.3, bankF)) * smoothstep(0.0, 0.4, bankF);
  foamFar *= (0.35 + 0.65 * lapB) * (0.55 + 0.45 * rainK) * 0.55;
  vec3 foamCol = mix(uTint * 0.72, vec3(0.62, 0.72, 0.84), 0.42);
  col += foamCol * (clamp(foamNear + wash * 0.55, 0.0, 1.0) * 0.34 + foamFar * 0.3);

  // distance fog
  float f = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
  col = mix(col, uHaze, f * 0.86);

  gl_FragColor = vec4(col, 1.0);
}
`;

export const WATER_SHADER = {
  name: 'RiverWater',
  uniforms: {
    color: { value: null },
    tDiffuse: { value: null },
    textureMatrix: { value: null },
    uTime: { value: 0 },
    uDeep: { value: new THREE.Color('#161231') },
    uNear: { value: new THREE.Color('#2a3350') },
    uHaze: { value: new THREE.Color('#e98a9e') },
    uSun: { value: new THREE.Vector3(-0.3, 0.05, -1).normalize() },
    uWarm: { value: new THREE.Color('#ffb083') },
    uTint: { value: new THREE.Color('#fff0f6') },
    uFogDensity: { value: 0.0068 },
    uRain: { value: 0 },
    uWind: { value: 0.9 },
    uBankNear: { value: 9.37 },
    uBankFar: { value: 118.6 },
  },
  vertexShader: WATER_VERTEX,
  fragmentShader: WATER_FRAGMENT,
};

/**
 * Mirror-like river surface. Uses three's Reflector for the mirrored scene
 * render, then distorts it with a custom animated water shader.
 */
export function createWater({ scene, x0, x1, z0, z1, y = -0.7, fogDensity = 0.0068, quality = 0.5 }) {
  const width = x1 - x0;
  const depth = Math.abs(z1 - z0);
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  const tw = Math.round(Math.min(1536, window.innerWidth * dpr * quality));
  const th = Math.round(Math.min(1024, window.innerHeight * dpr * quality));
  const uniforms = THREE.UniformsUtils.clone(WATER_SHADER.uniforms);
  uniforms.uFogDensity.value = fogDensity;
  // 近岸水线就在石驳岸外沿（x0 + 0.27），对岸驳岸在离水面包围盒远端 13.4m 处（与 buildings.js 的 far-bank 墙对齐）
  uniforms.uBankNear.value = x0 + 0.27;
  uniforms.uBankFar.value = x1 - 13.4;

  const water = new Reflector(new THREE.PlaneGeometry(width, depth), {
    clipBias: 0.004,
    textureWidth: tw,
    textureHeight: th,
    color: 0x8a7f96,
    multisample: 0,
    shader: {
      name: 'RiverWater',
      uniforms,
      vertexShader: WATER_VERTEX,
      fragmentShader: WATER_FRAGMENT,
    },
  });
  water.rotation.x = -Math.PI / 2;
  water.position.set((x0 + x1) / 2, y, (z0 + z1) / 2);
  water.name = 'river';
  water.renderOrder = 1;
  // 河面倒影按需刷新：走动 / 转头时每两帧重绘一次；站定看风景时每 0.7 秒补一帧
  // （水面波纹、雨圈、畸变都在着色器里逐帧动画，倒影贴图短暂复用几乎看不出来）。
  // 这样站定拍照 / 验收时不再白白重绘整座城，把帧率留给主画面。
  const renderMirror = water.onBeforeRender;
  let mirrorTick = 0;
  let mirrorMs = -1e9;
  let mirrorFrame = -100;
  const mirrorPos = new THREE.Vector3(1e9, 1e9, 1e9);
  const mirrorQuat = new THREE.Quaternion();
  water.onBeforeRender = function (renderer, scn, cam) {
    mirrorTick++;
    const moved =
      cam.position.distanceToSquared(mirrorPos) > 0.0004 ||
      1 - Math.abs(cam.quaternion.dot(mirrorQuat)) > 0.000012;
    const now = performance.now();
    const due = moved ? mirrorTick - mirrorFrame >= 2 : now - mirrorMs > 700;
    if (!due) return;
    mirrorPos.copy(cam.position);
    mirrorQuat.copy(cam.quaternion);
    mirrorMs = now;
    mirrorFrame = mirrorTick;
    renderMirror.call(this, renderer, scn, cam);
  };
  scene.add(water);

  return {
    mesh: water,
    uniforms: water.material.uniforms,
    update(time) {
      water.material.uniforms.uTime.value = time;
    },
  };
}
