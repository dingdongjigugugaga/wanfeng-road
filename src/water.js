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
uniform float uRain;   // 天气：雨强，雨点打在江面上碎光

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

void main() {
  vec2 p = vWorldPos.xz;
  float t = uTime;

  // gently flowing, wind-ruffled water
  float n1 = fbm3(vec2(p.x * 0.55, p.y * 0.2 + t * 0.12));
  float n2 = fbm3(vec2(p.x * 1.9 + t * 0.1, p.y * 0.8 - t * 0.3));
  float n3 = vnoise(vec2(p.x * 5.5 - t * 0.3, p.y * 2.1 + t * 0.8));
  float n4 = vnoise(vec2(p.x * 13.0 + t * 0.5, p.y * 5.0 - t * 1.1));

  vec2 uv = vUv.xy / max(vUv.w, 0.0001);
  float dist = length(cameraPosition - vWorldPos);
  float distortAmt = 0.032 + uRain * 0.014;
  vec2 ripple = vec2((n1 - 0.5) * 0.8 + (n3 - 0.5) * 0.55, (n2 - 0.5) * 1.5 + (n1 - 0.5) * 0.5 + (n4 - 0.5) * 0.25);
  vec2 dUv = uv + ripple * distortAmt * vec2(0.55, 1.0) / (1.0 + dist * 0.012);

  // two taps: crisp rippled reflection + soft vertical smear for shimmering lights
  vec3 refl = texture2D(tDiffuse, clamp(dUv, 0.002, 0.998)).rgb;
  vec3 reflSoft = texture2D(tDiffuse, clamp(dUv + vec2(0.0, 0.018 + n3 * 0.01), 0.002, 0.998)).rgb;
  refl = mix(refl, reflSoft, 0.38) * uTint;

  // fresnel against the calm surface
  vec3 viewDir = normalize(cameraPosition - vWorldPos);
  float ndv = clamp(viewDir.y, 0.0, 1.0);
  float fres = 0.045 + 0.955 * pow(1.0 - ndv, 4.2);

  // water body colour: inky violet near shore, lighter teal-violet further out
  vec3 body = mix(uDeep, uNear, smoothstep(-0.35, 0.45, n1 * 0.65 + n2 * 0.35 - 0.12));
  float relax = 0.055 + 0.03 * sin(p.x * 0.6 + p.y * 0.21 + t * 0.7) * n2;
  body = mix(body, body * 0.5 + uTint * 0.045, smoothstep(0.6, 0.95, n3 * 0.55 + n4 * 0.45));

  vec3 col = mix(body, refl, clamp(fres * 0.94 + relax, 0.0, 1.0));

  // long pink-gold light trails streaking toward the viewer
  float trailNoise = vnoise(vec2(p.x * 0.42 + sin(p.y * 0.12 + t * 0.2) * 0.6, p.y * 2.6 + t * 0.32));
  float trail = smoothstep(0.62, 0.86, trailNoise) * smoothstep(10.0, 34.0, dist);
  col += uWarm * trail * 0.1 * (0.4 + 0.6 * n3) * (1.0 - uRain * 0.85);

  // sun / sky glints from perturbed normal
  vec3 N = normalize(vec3((n1 - 0.5) * 0.55 + (n3 - 0.5) * 0.3, 1.0, (n2 - 0.5) * 0.7 + (n4 - 0.5) * 0.3));
  vec3 R = reflect(-viewDir, N);
  vec3 sunDir = normalize(uSun);
  float sd = max(dot(R, sunDir), 0.0);
  float spec = pow(sd, 90.0) * 1.4 + pow(sd, 14.0) * 0.16;
  float sparkle = step(0.86, n4) * pow(sd, 6.0) * 1.6;
  col += (uWarm * 0.85 + vec3(0.2, 0.12, 0.1)) * (spec + sparkle) * (1.0 - uRain * 0.8);

  // 雨点打在江面上：细密的短促碎光，随距离淡出
  float rp = vnoise(vec2(p.x * 9.0 + t * 2.6, p.y * 7.5 - t * 3.4));
  float rp2 = vnoise(vec2(p.x * 22.0 - t * 4.0, p.y * 18.0 + t * 5.2));
  float dropsHit = smoothstep(0.86, 0.985, rp * 0.65 + rp2 * 0.35) * smoothstep(55.0, 12.0, dist);
  col += vec3(0.5, 0.56, 0.72) * dropsHit * uRain * 0.42;

  // shore shadow on the left bank
  float shore = smoothstep(9.1, 11.2, vWorldPos.x);
  col *= mix(1.0, mix(0.52, 1.0, shore), 0.9);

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
  // The mirrored scene is heavily rippled and blurred by the water shader, so
  // re-rendering it every other frame is visually indistinguishable while
  // roughly halving the cost of the second full-scene pass.
  const renderMirror = water.onBeforeRender;
  let mirrorTick = 0;
  water.onBeforeRender = function (renderer, scn, cam) {
    if ((mirrorTick++ & 1) === 0) renderMirror.call(this, renderer, scn, cam);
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
