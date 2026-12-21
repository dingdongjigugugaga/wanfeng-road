import * as THREE from 'three';

const SKY_VERTEX = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const SKY_FRAGMENT = /* glsl */ `
precision highp float;

uniform float uTime;
uniform vec3 uSunDir;
uniform vec3 uZenith;
uniform vec3 uUpper;
uniform vec3 uMid;
uniform vec3 uLow;
uniform vec3 uHorizon;
uniform vec3 uWarm;
uniform vec3 uCloudDark;
uniform vec3 uCloudMid;
uniform vec3 uCloudLight;
uniform vec3 uCloudPeach;
uniform float uDim;   // 天气：阴雨压暗 / 去饱和
uniform float uCover; // 天气：额外云量

varying vec3 vDir;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm4(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 m = mat2(0.8, -0.6, 0.6, 0.8);
  for (int i = 0; i < 4; i++) {
    v += a * vnoise(p);
    p = m * p * 2.03 + vec2(11.7, 5.3);
    a *= 0.5;
  }
  return v;
}

float fbm3(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 m = mat2(0.8, -0.6, 0.6, 0.8);
  for (int i = 0; i < 3; i++) {
    v += a * vnoise(p);
    p = m * p * 2.07 + vec2(3.1, 8.7);
    a *= 0.5;
  }
  return v;
}

float cloudField(vec2 p, float hi) {
  float base = fbm4(p);
  float billow = 1.0 - abs(2.0 * fbm3(p * 1.47 + vec2(4.1, 9.3)) - 1.0);
  float lumps = 1.0 - abs(2.0 * fbm3(p * mix(1.5, 3.3, hi) + vec2(8.2, 1.7)) - 1.0);
  float fine = fbm3(p * mix(2.4, 7.6, hi) + vec2(2.3, 6.1));
  return base * 0.42 + billow * 0.24 + lumps * 0.22 + fine * 0.12;
}

void main() {
  vec3 dir = normalize(vDir);
  float y = dir.y;
  float h = clamp(y, 0.0, 1.0);

  // --- base gradient: peach horizon -> rose -> violet -> indigo -------------
  vec3 sky = mix(uHorizon, uLow, smoothstep(0.0, 0.075, h));
  sky = mix(sky, uMid, smoothstep(0.05, 0.22, h));
  sky = mix(sky, uUpper, smoothstep(0.18, 0.48, h));
  sky = mix(sky, uZenith, smoothstep(0.46, 0.95, h));

  vec2 sunXZ = normalize(uSunDir.xz + vec2(0.0001));
  float sunAz = max(dot(normalize(dir.xz + vec2(0.0001)), sunXZ), 0.0);
  float sunGlow = pow(sunAz, 3.2);
  float lowSky = 1.0 - smoothstep(0.02, 0.34, y);
  sky = mix(sky, uWarm, sunGlow * (1.0 - smoothstep(0.0, 0.25, h)) * 0.5);

  // --- altocumulus layer ----------------------------------------------------
  // Planar projection makes the cloud deck recede to the horizon like a real ceiling.
  vec2 cuv = dir.xz / (max(y, 0.0) * 0.82 + 0.21);
  mat2 R = mat2(0.94, -0.34, 0.34, 0.94);
  cuv = R * cuv * 0.9 + vec2(2.7, -1.3);
  cuv += vec2(uTime * 0.0045, uTime * 0.0015) * (0.55 + 0.55 / (y + 0.35));

  vec2 sunUv = (R * sunXZ) * 0.9 * 0.06;

  // high-frequency octaves fade out near the horizon so the stretched deck never aliases
  float hi = smoothstep(0.1, 0.42, y);

  float f0 = cloudField(cuv, hi);
  float f1 = cloudField(cuv + sunUv, hi);
  // slow breathing of coverage
  float coverBias = 0.014 * sin(uTime * 0.07);
  // 天气：阴天时云量整体抬升，云更厚更连片
  coverBias += uCover * (0.16 + 0.05 * sin(uTime * 0.045 + 2.1));
  float lump = smoothstep(0.42, 0.86, 1.0 - abs(2.0 * fbm3(cuv * mix(1.5, 3.3, hi) + vec2(8.2, 1.7)) - 1.0));
  // small "popcorn" puffs: every lump has a lit crown and a shaded crease
  float puff = smoothstep(0.3, 0.9, 1.0 - abs(2.0 * fbm3(cuv * mix(2.8, 6.2, hi) + vec2(3.7, 5.9)) - 1.0));
  float fdet = fbm3(cuv * mix(3.0, 12.5, hi) + vec2(1.3, 7.9));
  float f = f0 + coverBias - (1.0 - lump) * 0.052 + (fdet - 0.5) * 0.07 + (puff - 0.55) * 0.035;
  float cover = smoothstep(0.556, 0.588, f);
  float rise = clamp(
    (f1 - f0) * 9.0 + 0.5 + (lump - 0.5) * 0.42 + (puff - 0.55) * 0.66 +
    (fbm3(cuv * mix(3.0, 9.0, hi) + vec2(5.2, 0.7)) - 0.5) * 0.36,
    0.0, 1.0);
  float thick = smoothstep(0.585, 0.685, f);
  float rim = smoothstep(0.538, 0.578, f) * (1.0 - smoothstep(0.578, 0.635, f));

  // sun-facing faces turn coral / salmon, thick cores sink into violet
  vec3 lit = mix(uCloudMid, uCloudLight, smoothstep(0.14, 0.82, rise));
  lit = mix(lit, uCloudPeach, clamp(sunGlow * (0.28 + 0.46 * lowSky) + lowSky * 0.12, 0.0, 0.75));
  lit = mix(lit, uLow, smoothstep(0.17, 0.01, y) * 0.42);
  vec3 core = mix(uCloudDark, uCloudMid, 0.1 + 0.34 * rise);
  core = mix(core, uCloudDark * 0.72, smoothstep(0.66, 0.86, f) * 0.5);
  vec3 cloudCol = mix(lit, core, thick * (0.88 - 0.34 * rise));
  // luminous thin edges catching the last light
  cloudCol += (uCloudPeach * 0.45 + uCloudLight * 0.55) * rim * (0.2 + 0.46 * sunGlow + 0.28 * lowSky) * 0.36;

  // atmospheric fade of clouds right at the horizon
  vec3 horizonHaze = mix(uHorizon, uLow, 0.45);
  cloudCol = mix(cloudCol, horizonHaze, (1.0 - smoothstep(0.01, 0.12, y)) * 0.55);

  float cloudAlpha = cover * smoothstep(0.008, 0.085, y) * 0.97;

  vec3 col = mix(sky, cloudCol, cloudAlpha);

  // thin bright fringe where clouds meet the horizon glow
  float glowBand = (1.0 - smoothstep(0.0, 0.07, abs(y - 0.016))) * (0.25 + 0.5 * sunGlow);
  col += uWarm * glowBand * 0.2;

  // --- stars, visible through cloud gaps and higher up ----------------------
  vec3 up = dir;
  float az = atan(up.x, -up.z);
  float el = asin(clamp(up.y, -1.0, 1.0));
  vec2 sg = vec2(az * 64.0, el * 84.0);
  vec2 sid = floor(sg);
  vec2 sf = fract(sg) - 0.5;
  float h1 = hash21(sid + 3.17);
  float h2 = hash21(sid + 9.71);
  vec2 off = (vec2(hash21(sid + 1.7), hash21(sid + 5.3)) - 0.5) * 0.72;
  float sd = length(sf - off);
  float star = smoothstep(0.085, 0.0, sd) * step(0.90, h1) * (0.35 + 0.65 * h2);
  float twinkle = 0.55 + 0.45 * sin(uTime * (1.1 + h2 * 2.4) + h1 * 53.0);
  star *= twinkle * smoothstep(0.10, 0.38, y) * (1.0 - smoothstep(0.45, 0.8, y) * 0.3);
  star *= 0.75 + 0.75 * h2;
  col += vec3(0.88, 0.85, 1.0) * star * (1.0 - cloudAlpha) * 1.25 * (1.0 - uDim);

  // below the horizon (mostly hidden by ground and river) keep the haze warm
  if (y < 0.0) {
    col = mix(col, uHorizon * 0.62, smoothstep(0.0, -0.08, y));
  }

  // 天气：阴雨时天空压暗、去饱和，偏向灰蓝
  float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
  vec3 overcast = mix(vec3(lum), vec3(0.42, 0.44, 0.56), 0.3) * 0.82;
  col = mix(col, overcast, uDim);

  gl_FragColor = vec4(col, 1.0);
}
`;

export const SKY_PALETTE = {
  zenith: '#5b5fb4',
  upper: '#7d7ecb',
  mid: '#a97fd0',
  low: '#d99ec8',
  horizon: '#f9b9cf',
  warm: '#ffb5b0',
  cloudDark: '#6b4da8',
  cloudMid: '#c472b4',
  cloudLight: '#ff92b6',
  cloudPeach: '#ffb0ac',
};

export function createSkyMaterial({ stars = true } = {}) {
  const uniforms = {
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(-0.3, 0.045, -1).normalize() },
    uZenith: { value: new THREE.Color(SKY_PALETTE.zenith) },
    uUpper: { value: new THREE.Color(SKY_PALETTE.upper) },
    uMid: { value: new THREE.Color(SKY_PALETTE.mid) },
    uLow: { value: new THREE.Color(SKY_PALETTE.low) },
    uHorizon: { value: new THREE.Color(SKY_PALETTE.horizon) },
    uWarm: { value: new THREE.Color(SKY_PALETTE.warm) },
    uCloudDark: { value: new THREE.Color(SKY_PALETTE.cloudDark) },
    uCloudMid: { value: new THREE.Color(SKY_PALETTE.cloudMid) },
    uCloudLight: { value: new THREE.Color(SKY_PALETTE.cloudLight) },
    uCloudPeach: { value: new THREE.Color(SKY_PALETTE.cloudPeach) },
    uDim: { value: 0 },
    uCover: { value: 0 },
  };
  const material = new THREE.ShaderMaterial({
    name: 'DuskSky',
    uniforms,
    vertexShader: SKY_VERTEX,
    fragmentShader: SKY_FRAGMENT,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  material.defines = stars ? { USE_STARS: 1 } : {};
  return material;
}

/**
 * Adds the dusk sky dome, bakes a matching PMREM environment map for PBR
 * reflections, and returns handles used by the main loop.
 */
export function createSky({ scene, renderer, camera }) {
  const material = createSkyMaterial();
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(600, 72, 44), material);
  mesh.name = 'sky';
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  mesh.matrixAutoUpdate = true;
  scene.add(mesh);

  // ---- PMREM environment from the same sky shader -------------------------
  const envScene = new THREE.Scene();
  const envMat = createSkyMaterial({ stars: false });
  envMat.uniforms.uTime.value = 0;
  const envMesh = new THREE.Mesh(new THREE.SphereGeometry(60, 48, 32), envMat);
  envMesh.frustumCulled = false;
  envScene.add(envMesh);
  // a dim ground disc so reflections have a dark lower hemisphere
  const groundDisc = new THREE.Mesh(
    new THREE.CircleGeometry(60, 32),
    new THREE.MeshBasicMaterial({ color: 0x1b132b, side: THREE.DoubleSide }),
  );
  groundDisc.rotation.x = -Math.PI / 2;
  groundDisc.position.y = -0.5;
  envScene.add(groundDisc);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envRT = pmrem.fromScene(envScene, 0.035, 0.1, 200);
  scene.environment = envRT.texture;
  scene.environmentIntensity = 0.26;
  pmrem.dispose();
  envScene.remove(envMesh, groundDisc);
  envMesh.geometry.dispose();
  envMesh.material.dispose();
  groundDisc.geometry.dispose();
  groundDisc.material.dispose();

  return {
    mesh,
    material,
    envTexture: envRT.texture,
    update(time, cam) {
      material.uniforms.uTime.value = time;
      if (cam) {
        mesh.position.set(cam.position.x, 0, cam.position.z);
      }
    },
  };
}
