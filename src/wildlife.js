/**
 * 城外野甸的小动物们（纯氛围，不参与碰撞、不接玩法）
 * ------------------------------------------------------------------
 *   - 白鹭：浅水与岸边站立（会慢慢转头看人）+ 塘面上空盘旋
 *   - 野鸭：带着一队小鸭在镜水塘里游来游去
 *   - 野兔：草甸上蹦跳觅食，人走近 4 米内会惊逃
 *   - 松鼠：树根旁窜来窜去，人靠近就躲到树后
 *   - 小鹿：草甸与林缘吃草慢走，人走近 8 米内会小跑避开
 *   - 蝴蝶：花丛草甸间扇着翅膀飞
 *   - 萤火虫：池塘边、树影里一闪一闪
 *   - 小飞鸟群：绕着池塘与山坡低飞
 *
 * 每个物种只占 1 个 draw call（合并几何体 + InstancedMesh / Points）。
 */
import * as THREE from 'three';
import { makeRng, TAU, clamp, damp, mergeGeometries } from './utils.js';
import { WILDS, wildHeight } from './layout.js';

const W = WILDS;
const P = W.pond;
const YW = W.y;
const PI = Math.PI;

/* ------------------------------------------------------------------ */
/* geometry helpers                                                    */
/* ------------------------------------------------------------------ */

function pt(geo, color, pos = [0, 0, 0], rot = null, scale = null) {
  return { geo, color, pos, rot, scale };
}

/** Merge several coloured primitives into one geometry (position/normal/uv/color). */
function mergeColored(parts) {
  const geos = [];
  const c = new THREE.Color();
  for (const p of parts) {
    const g = p.geo.clone();
    if (p.scale) g.scale(p.scale[0], p.scale[1], p.scale[2]);
    if (p.rot) {
      g.rotateX(p.rot[0] || 0);
      g.rotateY(p.rot[1] || 0);
      g.rotateZ(p.rot[2] || 0);
    }
    g.translate(p.pos[0], p.pos[1], p.pos[2]);
    c.set(p.color);
    const n = g.attributes.position.count;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      arr[i * 3] = c.r;
      arr[i * 3 + 1] = c.g;
      arr[i * 3 + 2] = c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    geos.push(g);
  }
  const merged = mergeGeometries(geos, false);
  for (const g of geos) g.dispose();
  return merged;
}

const S = (r = 0.5, w = 9, h = 7) => new THREE.SphereGeometry(r, w, h);
const C = (rt, rb, h, seg = 7) => new THREE.CylinderGeometry(rt, rb, h, seg);
const K = (r, h, seg = 7) => new THREE.ConeGeometry(r, h, seg);
const B = (w, h, d) => new THREE.BoxGeometry(w, h, d);

/* ------------------------------------------------------------------ */
/* 白鹭                                                                */
/* ------------------------------------------------------------------ */

function egretStandingGeo() {
  const white = '#f4f1e7';
  const shade = '#e0ddd2';
  const dark = '#26242c';
  const beak = '#e3b24c';
  return mergeColored([
    // legs
    pt(C(0.016, 0.02, 0.46, 6), dark, [-0.058, 0.23, 0.02]),
    pt(C(0.016, 0.02, 0.46, 6), dark, [0.058, 0.23, 0.02]),
    // body
    pt(S(0.5, 10, 8), white, [0, 0.57, 0.0], [-0.26, 0, 0], [0.42, 0.36, 0.72]),
    // folded wing
    pt(S(0.5, 8, 6), shade, [-0.08, 0.57, 0.05], [-0.3, 0, 0.12], [0.2, 0.28, 0.6]),
    pt(S(0.5, 8, 6), shade, [0.08, 0.57, 0.05], [-0.3, 0, -0.12], [0.2, 0.28, 0.6]),
    // tail
    pt(K(0.075, 0.26, 6), shade, [0, 0.47, 0.32], [1.95, 0, 0]),
    // neck (leaning forward)
    pt(C(0.028, 0.045, 0.32, 6), white, [0, 0.81, 0.03], [-0.3, 0, 0]),
    // head
    pt(S(0.5, 10, 8), white, [0, 1.0, -0.035], [0, 0, 0], [0.21, 0.19, 0.25]),
    // beak
    pt(K(0.024, 0.22, 6), beak, [0, 0.995, -0.2], [-PI / 2, 0, 0]),
    // plume
    pt(S(0.5, 6, 5), white, [0, 1.05, 0.05], [0.7, 0, 0], [0.05, 0.05, 0.17]),
  ]);
}

function egretFlyingGeo() {
  const white = '#f6f3ea';
  const shade = '#dfdcd2';
  const dark = '#26242c';
  const beak = '#e3b24c';
  const parts = [
    pt(S(0.5, 10, 8), white, [0, 0, 0.05], [0, 0, 0], [0.36, 0.3, 1.0]),
    pt(S(0.5, 8, 6), shade, [0, 0.06, 0.12], [0, 0, 0], [0.3, 0.2, 0.7]),
    pt(C(0.03, 0.045, 0.34, 6), white, [0, 0.03, -0.42], [-PI / 2 + 0.12, 0, 0]),
    pt(S(0.5, 10, 8), white, [0, 0.04, -0.62], [0, 0, 0], [0.18, 0.17, 0.23]),
    pt(K(0.024, 0.24, 6), beak, [0, 0.035, -0.82], [-PI / 2, 0, 0]),
    // trailing legs
    pt(C(0.014, 0.018, 0.42, 5), dark, [-0.04, -0.03, 0.62], [PI / 2 - 0.12, 0, 0]),
    pt(C(0.014, 0.018, 0.42, 5), dark, [0.04, -0.03, 0.62], [PI / 2 - 0.12, 0, 0]),
  ];
  // wings: inner + swept outer panel, thin boxes so they keep proper normals
  for (const sx of [1, -1]) {
    const inner = B(0.72, 0.028, 0.36);
    inner.translate(sx * 0.36, 0, 0);
    const outer = B(0.58, 0.024, 0.28);
    outer.translate(sx * 0.29, 0, 0);
    parts.push(pt(inner, white, [sx * 0.04, 0.07, 0.02]));
    parts.push(pt(outer, shade, [sx * 0.75, 0.07, 0.05], [0, sx * -0.16, 0]));
  }
  return mergeColored(parts);
}

function flapMaterial(uTime, { basic = false, color = '#ffffff' } = {}) {
  const mat = basic
    ? new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide })
    : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0 });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uTime;
    shader.vertexShader =
      'uniform float uTime;\nattribute float aPhase;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        /* glsl */ `
      vec3 transformed = vec3(position);
      float ax = abs(position.x);
      float fl = sin(uTime * 5.4 + aPhase);
      transformed.y += ax * fl * 0.62 + ax * ax * 0.06 * (0.4 + 0.6 * fl);
      transformed.x *= 1.0 - 0.1 * abs(fl) * smoothstep(0.2, 1.2, ax);
        `,
      );
  };
  mat.customProgramCacheKey = () => 'wf-wildlife-flap-v1';
  return mat;
}

/* ------------------------------------------------------------------ */
/* 野鸭                                                                */
/* ------------------------------------------------------------------ */

function duckGeo() {
  const brown = '#96714f';
  const chest = '#b48c64';
  const dark = '#4a3a30';
  const green = '#2c5a45';
  const beak = '#e8b24a';
  return mergeColored([
    pt(S(0.5, 10, 8), brown, [0, 0.1, 0.03], [0, 0, 0], [0.27, 0.17, 0.42]),
    pt(S(0.5, 9, 7), chest, [0, 0.115, -0.13], [0, 0, 0], [0.22, 0.15, 0.2]),
    pt(S(0.5, 8, 6), dark, [0, 0.14, 0.17], [0.25, 0, 0], [0.2, 0.12, 0.24]),
    pt(K(0.07, 0.17, 6), dark, [0, 0.19, 0.27], [1.9, 0, 0]),
    pt(C(0.042, 0.052, 0.14, 6), green, [0, 0.235, -0.165], [-0.2, 0, 0]),
    pt(S(0.5, 10, 8), green, [0, 0.325, -0.195], [0, 0, 0], [0.15, 0.14, 0.17]),
    pt(K(0.036, 0.13, 6), beak, [0, 0.315, -0.31], [-PI / 2 + 0.06, 0, 0]),
    // folded wings
    pt(S(0.5, 8, 6), '#6f553f', [-0.115, 0.125, 0.05], [0, 0, 0], [0.07, 0.1, 0.3]),
    pt(S(0.5, 8, 6), '#6f553f', [0.115, 0.125, 0.05], [0, 0, 0], [0.07, 0.1, 0.3]),
  ]);
}

/* ------------------------------------------------------------------ */
/* 野兔                                                                */
/* ------------------------------------------------------------------ */

function rabbitGeo() {
  const fur = '#9a8370';
  const light = '#cbb9a4';
  const white = '#f0ebe0';
  const pink = '#d9a69a';
  return mergeColored([
    pt(S(0.5, 10, 8), fur, [0, 0.17, 0.02], [0, 0, 0], [0.26, 0.22, 0.38]),
    pt(S(0.5, 9, 7), light, [0, 0.17, -0.1], [0, 0, 0], [0.19, 0.18, 0.22]),
    pt(S(0.5, 10, 8), fur, [0, 0.3, -0.18], [0, 0, 0], [0.18, 0.17, 0.21]),
    pt(S(0.5, 8, 6), light, [0, 0.265, -0.28], [0, 0, 0], [0.11, 0.09, 0.1]),
    pt(S(0.5, 8, 6), white, [0, 0.18, 0.23], [0, 0, 0], [0.12, 0.12, 0.1]),
    // ears
    pt(S(0.5, 8, 6), fur, [-0.06, 0.46, -0.14], [0.28, 0, -0.16], [0.065, 0.27, 0.085]),
    pt(S(0.5, 8, 6), fur, [0.06, 0.46, -0.14], [0.28, 0, 0.16], [0.065, 0.27, 0.085]),
    pt(S(0.5, 6, 5), pink, [-0.06, 0.455, -0.155], [0.28, 0, -0.16], [0.03, 0.19, 0.035]),
    pt(S(0.5, 6, 5), pink, [0.06, 0.455, -0.155], [0.28, 0, 0.16], [0.03, 0.19, 0.035]),
    // haunches + paws
    pt(S(0.5, 8, 6), fur, [-0.115, 0.1, 0.08], [0, 0, 0], [0.11, 0.15, 0.22]),
    pt(S(0.5, 8, 6), fur, [0.115, 0.1, 0.08], [0, 0, 0], [0.11, 0.15, 0.22]),
    pt(S(0.5, 6, 5), light, [-0.05, 0.05, -0.18], [0, 0, 0], [0.06, 0.06, 0.14]),
    pt(S(0.5, 6, 5), light, [0.05, 0.05, -0.18], [0, 0, 0], [0.06, 0.06, 0.14]),
  ]);
}

/* ------------------------------------------------------------------ */
/* 松鼠                                                                */
/* ------------------------------------------------------------------ */

function squirrelGeo() {
  const fur = '#9c5f38';
  const light = '#dcb88e';
  const tail = '#7f4828';
  const tailTip = '#b5764a';
  return mergeColored([
    pt(S(0.5, 10, 8), fur, [0, 0.17, 0], [0, 0, 0], [0.16, 0.22, 0.24]),
    pt(S(0.5, 8, 6), light, [0, 0.16, -0.07], [0, 0, 0], [0.12, 0.15, 0.17]),
    pt(S(0.5, 10, 8), fur, [0, 0.31, -0.08], [0, 0, 0], [0.145, 0.135, 0.16]),
    pt(K(0.03, 0.09, 5), fur, [-0.055, 0.4, -0.055], [0, 0, 0.12]),
    pt(K(0.03, 0.09, 5), fur, [0.055, 0.4, -0.055], [0, 0, -0.12]),
    pt(S(0.5, 8, 6), light, [0, 0.275, -0.16], [0, 0, 0], [0.08, 0.07, 0.08]),
    // big curled tail
    pt(S(0.5, 9, 7), tail, [0, 0.33, 0.15], [-0.2, 0, 0], [0.14, 0.3, 0.16]),
    pt(S(0.5, 9, 7), tail, [0, 0.52, 0.2], [0.2, 0, 0], [0.15, 0.24, 0.17]),
    pt(S(0.5, 8, 6), tailTip, [0, 0.65, 0.13], [-0.5, 0, 0], [0.12, 0.18, 0.14]),
    // paws
    pt(S(0.5, 6, 5), light, [-0.06, 0.06, -0.14], [0, 0, 0], [0.05, 0.05, 0.09]),
    pt(S(0.5, 6, 5), light, [0.06, 0.06, -0.14], [0, 0, 0], [0.05, 0.05, 0.09]),
  ]);
}

/* ------------------------------------------------------------------ */
/* 小鹿                                                                */
/* ------------------------------------------------------------------ */

function deerGeo() {
  const coat = '#9a6b45';
  const dark = '#84593a';
  const belly = '#d8bfa0';
  const hoof = '#3a2c22';
  const spot = '#e6d2b2';
  const parts = [
    // torso + belly
    pt(S(0.5, 11, 8), coat, [0, 0.8, 0.02], [0, 0, 0], [0.56, 0.5, 1.08]),
    pt(S(0.5, 9, 7), belly, [0, 0.66, 0.0], [0, 0, 0], [0.46, 0.34, 0.9]),
    // neck + head
    pt(C(0.14, 0.2, 0.52, 8), coat, [0, 1.08, -0.42], [-0.42, 0, 0]),
    pt(S(0.5, 10, 8), coat, [0, 1.34, -0.6], [0, 0, 0], [0.25, 0.25, 0.37]),
    pt(S(0.5, 9, 7), belly, [0, 1.28, -0.82], [0, 0, 0], [0.16, 0.15, 0.22]),
    pt(S(0.5, 6, 5), '#2f2622', [0, 1.28, -0.93], [0, 0, 0], [0.07, 0.06, 0.06]),
    // ears
    pt(S(0.5, 8, 6), dark, [-0.18, 1.52, -0.52], [0, 0, 0.55], [0.09, 0.2, 0.06]),
    pt(S(0.5, 8, 6), dark, [0.18, 1.52, -0.52], [0, 0, -0.55], [0.09, 0.2, 0.06]),
    // tail
    pt(S(0.5, 8, 6), '#f0e8da', [0, 0.98, 0.56], [0.3, 0, 0], [0.13, 0.17, 0.12]),
    // legs: front pair + rear pair
    pt(C(0.05, 0.06, 0.62, 6), dark, [-0.22, 0.36, -0.38]),
    pt(C(0.05, 0.06, 0.62, 6), dark, [0.22, 0.36, -0.38]),
    pt(C(0.055, 0.068, 0.62, 6), dark, [-0.25, 0.36, 0.42]),
    pt(C(0.055, 0.068, 0.62, 6), dark, [0.25, 0.36, 0.42]),
    pt(C(0.048, 0.052, 0.1, 6), hoof, [-0.22, 0.05, -0.38]),
    pt(C(0.048, 0.052, 0.1, 6), hoof, [0.22, 0.05, -0.38]),
    pt(C(0.052, 0.056, 0.1, 6), hoof, [-0.25, 0.05, 0.42]),
    pt(C(0.052, 0.056, 0.1, 6), hoof, [0.25, 0.05, 0.42]),
    // haunches
    pt(S(0.5, 8, 6), coat, [-0.26, 0.72, 0.4], [0, 0, 0], [0.22, 0.32, 0.34]),
    pt(S(0.5, 8, 6), coat, [0.26, 0.72, 0.4], [0, 0, 0], [0.22, 0.32, 0.34]),
  ];
  // fawn spots on the back
  for (const [sx, sz] of [[-0.16, -0.2], [0.16, -0.1], [-0.12, 0.1], [0.14, 0.22], [0.0, -0.32]]) {
    parts.push(pt(S(0.5, 6, 5), spot, [sx, 1.03, sz], [0, 0, 0], [0.09, 0.035, 0.1]));
  }
  return mergeColored(parts);
}

/* ------------------------------------------------------------------ */
/* 蝴蝶 / 小飞鸟 / 萤火虫 的几何体与着色器                              */
/* ------------------------------------------------------------------ */

function butterflyGeo() {
  const pos = [];
  const tri = (a, b, c) => pos.push(...a, ...b, ...c);
  // right wing (x > 0)
  tri([0.03, 0, 0.02], [0.52, 0, -0.3], [0.42, 0, 0.16]);
  tri([0.42, 0, 0.16], [0.52, 0, -0.3], [0.3, 0, 0.38]);
  // left wing
  tri([-0.03, 0, 0.02], [-0.42, 0, 0.16], [-0.52, 0, -0.3]);
  tri([-0.42, 0, 0.16], [-0.3, 0, 0.38], [-0.52, 0, -0.3]);
  // little body
  tri([0, 0.02, -0.12], [0.035, 0.02, 0.1], [-0.035, 0.02, 0.1]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

function butterflyMaterial(uTime) {
  const mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uTime;
    shader.vertexShader =
      'uniform float uTime;\nattribute float aPhase;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        /* glsl */ `
      vec3 transformed = vec3(position);
      float ax = abs(position.x);
      float f = sin(uTime * 15.0 + aPhase);
      float ang = 0.25 + 0.85 * f;
      transformed.y += ax * ang;
      transformed.x *= 1.0 - 0.16 * abs(f);
        `,
      );
  };
  mat.customProgramCacheKey = () => 'wf-wildlife-butterfly-v1';
  return mat;
}

function smallBirdGeo() {
  const pos = [];
  const idx = [];
  const tri = (a, b, c) => {
    const i = pos.length / 3;
    pos.push(...a, ...b, ...c);
    idx.push(i, i + 1, i + 2);
  };
  const quad = (a, b, c, d) => {
    const i = pos.length / 3;
    pos.push(...a, ...b, ...c, ...d);
    idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  };
  // body: nose +Z, tail -Z
  const N = [0, 0, 0.22];
  const T = [0, 0.01, -0.32];
  const U = [0, 0.055, 0];
  const D = [0, -0.04, 0];
  const L = [0.05, 0, 0.02];
  const R = [-0.05, 0, 0.02];
  tri(N, U, L); tri(N, L, D); tri(N, D, R); tri(N, R, U);
  tri(T, L, U); tri(T, D, L); tri(T, R, D); tri(T, U, R);
  for (const sx of [1, -1]) {
    const m = (p) => [p[0] * sx, p[1], p[2]];
    quad(m([0.04, 0, 0.1]), m([0.46, 0, 0.06]), m([0.42, 0, -0.12]), m([0.04, 0, -0.1]));
    quad(m([0.46, 0, 0.06]), m([0.9, 0, -0.06]), m([0.74, 0, -0.2]), m([0.42, 0, -0.12]));
  }
  quad([-0.09, 0.01, -0.3], [0.09, 0.01, -0.3], [0.045, 0.02, -0.48], [-0.045, 0.02, -0.48]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function smallBirdMaterial(uTime) {
  const mat = new THREE.MeshBasicMaterial({ color: '#2a2238', side: THREE.DoubleSide });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uTime;
    shader.vertexShader =
      'uniform float uTime;\nattribute float aPhase;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        /* glsl */ `
      vec3 transformed = vec3(position);
      float ax = abs(position.x);
      float fl = sin(uTime * 7.2 + aPhase);
      transformed.y += ax * fl * 0.52 + ax * ax * 0.04 * (0.4 + 0.6 * fl);
      transformed.z += ax * fl * 0.05;
        `,
      );
  };
  mat.customProgramCacheKey = () => 'wf-wildlife-bird-v1';
  return mat;
}

function fireflyMaterial(uTime, glowTex) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime,
      uMap: { value: glowTex },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      uniform float uTime;
      attribute float aPhase;
      attribute float aSize;
      varying float vA;
      void main() {
        vec3 p = position;
        p.x += sin(uTime * 0.34 + aPhase * 2.1) * 0.9;
        p.z += cos(uTime * 0.27 + aPhase * 1.7) * 0.9;
        p.y += sin(uTime * 0.9 + aPhase * 3.0) * 0.32;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = aSize * (64.0 / max(2.0, -mv.z));
        gl_Position = projectionMatrix * mv;
        float tw = 0.5 + 0.5 * sin(uTime * 1.7 + aPhase * 5.0);
        vA = 0.18 + 0.82 * tw * tw;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      varying float vA;
      void main() {
        vec4 t = texture2D(uMap, gl_PointCoord);
        vec3 col = vec3(1.0, 0.84, 0.46) * (0.75 + 0.5 * t.r);
        gl_FragColor = vec4(col * t.a * vA * 1.55, 1.0);
      }
    `,
  });
}

/* ------------------------------------------------------------------ */
/* main                                                                */
/* ------------------------------------------------------------------ */

export function createWildlife(scene, { glowTex } = {}) {
  const group = new THREE.Group();
  group.name = 'wildlife';
  scene.add(group);
  const rng = makeRng(424242);
  const uTime = { value: 0 };
  const dummy = new THREE.Object3D();
  dummy.rotation.order = 'YXZ';
  const colTmp = new THREE.Color();

  const inWilds = (x, z, margin = 2.0) =>
    x > W.xMin + margin && x < W.xMax - margin && z > W.zMin + margin && z < W.zMax - margin;
  const pondDist = (x, z) => Math.hypot(x - P.x, z - P.z);

  /* ---------------- 白鹭：站立的 ---------------- */
  const egretStandSpots = [
    { x: 163.2, z: -164.6, yaw: 1.1, inWater: true },
    { x: 177.6, z: -163.6, yaw: 2.4, inWater: true },
    { x: 181.8, z: -171.2, yaw: 0.4, inWater: false },
    { x: 160.4, z: -152.4, yaw: -0.8, inWater: true },
    { x: 124.8, z: -150.6, yaw: 1.9, inWater: false },
    { x: 125.4, z: -176.8, yaw: 2.9, inWater: false },
  ];
  const egretsStand = egretStandSpots.map((s, i) => {
    const pd = pondDist(s.x, s.z);
    const y = s.inWater ? P.waterY - 0.1 : wildHeight(s.x, s.z);
    return { ...s, y, yaw0: s.yaw, yaw: s.yaw, phase: i * 1.37 + 0.4, s: rng.range(0.92, 1.08), y0: y };
  });
  const egretStandGeo = egretStandingGeo();
  const egretStandMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0 });
  const egretStandMesh = new THREE.InstancedMesh(egretStandGeo, egretStandMat, egretsStand.length);
  egretStandMesh.name = 'egrets-standing';
  egretStandMesh.castShadow = true;
  egretStandMesh.receiveShadow = false;
  egretStandMesh.frustumCulled = false;
  group.add(egretStandMesh);

  /* ---------------- 白鹭：盘旋的 ---------------- */
  const egretFlyers = [
    { cx: P.x, cz: P.z, rx: 21, rz: 15, y: 8.4, a0: 0.4, speed: 0.17, bob: 0.5, s: 1.15 },
    { cx: P.x, cz: P.z, rx: 27, rz: 20, y: 10.8, a0: 2.3, speed: -0.14, bob: 0.7, s: 1.25 },
    { cx: 128, cz: -136, rx: 34, rz: 13, y: 9.4, a0: 3.4, speed: 0.11, bob: 0.6, s: 1.2 },
  ];
  const egretFlyGeo = egretFlyingGeo();
  const flyPhases = new Float32Array(egretFlyers.length);
  for (let i = 0; i < egretFlyers.length; i++) flyPhases[i] = i * 2.1 + 0.7;
  egretFlyGeo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(flyPhases, 1));
  const egretFlyMesh = new THREE.InstancedMesh(egretFlyGeo, flapMaterial(uTime), egretFlyers.length);
  egretFlyMesh.name = 'egrets-flying';
  egretFlyMesh.castShadow = false;
  egretFlyMesh.receiveShadow = false;
  egretFlyMesh.frustumCulled = false;
  group.add(egretFlyMesh);

  /* ---------------- 野鸭 ---------------- */
  const duckAdults = [
    { rho: 6.2, theta: 0.3, speed: 0.62, dir: 1, phase: 0.2 },
    { rho: 8.8, theta: 2.1, speed: 0.5, dir: -1, phase: 1.4 },
    { rho: 4.0, theta: 4.0, speed: 0.55, dir: 1, phase: 2.7 },
    { rho: 9.8, theta: 5.3, speed: 0.44, dir: 1, phase: 3.9 },
  ].map((d, i) => ({ ...d, x: 0, z: 0, y: P.waterY, yaw: 0, s: rng.range(0.95, 1.12), phase: d.phase + i }));
  const ducklingN = 4;
  const ducklings = [];
  for (let i = 0; i < ducklingN; i++) {
    ducklings.push({ x: 0, z: 0, y: P.waterY, yaw: 0, lag: 0.6 + i * 0.55, phase: i * 1.3, s: 0.5 });
  }
  const duckTotal = duckAdults.length + ducklings.length;
  const duckMesh = new THREE.InstancedMesh(duckGeo(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 }), duckTotal);
  duckMesh.name = 'wild-ducks';
  duckMesh.castShadow = false;
  duckMesh.receiveShadow = false;
  duckMesh.frustumCulled = false;
  for (let i = 0; i < duckTotal; i++) {
    if (i < duckAdults.length) {
      const a = duckAdults[i];
      duckMesh.setColorAt(i, colTmp.setRGB(1, 1, 1));
      a.x = P.x + Math.cos(a.theta) * a.rho;
      a.z = P.z + Math.sin(a.theta) * a.rho;
    } else {
      // ducklings get a warm yellow down tint (multiplies the merged vertex colours)
      duckMesh.setColorAt(i, colTmp.set('#ffe08a'));
    }
  }
  if (duckMesh.instanceColor) duckMesh.instanceColor.needsUpdate = true;
  group.add(duckMesh);
  // mother's wake trail for the ducklings to follow
  const duckTrail = [];
  {
    const m = duckAdults[0];
    for (let i = 0; i < 120; i++) duckTrail.push({ x: m.x, z: m.z });
    for (let i = 0; i < ducklings.length; i++) {
      const d = ducklings[i];
      const pt0 = duckTrail[duckTrail.length - 1 - Math.min(duckTrail.length - 1, Math.round(d.lag / 0.06))];
      d.x = pt0.x;
      d.z = pt0.z;
    }
  }

  /* ---------------- 野兔 ---------------- */
  const rabbitHomes = [
    [137, -158],
    [146, -146],
    [157, -135],
    [188, -165],
    [191, -143],
    [143, -124],
    [176, -121],
    [199, -172],
  ];
  const rabbits = rabbitHomes.map(([x, z], i) => ({
    x,
    z,
    y: wildHeight(x, z),
    homeX: x,
    homeZ: z,
    yaw: rng() * TAU,
    mode: 'sit',
    timer: rng.range(0.4, 2.4),
    hopT: 0,
    s: rng.range(0.85, 1.08),
    phase: i * 1.1,
  }));
  const rabbitMesh = new THREE.InstancedMesh(rabbitGeo(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 }), rabbits.length);
  rabbitMesh.name = 'wild-rabbits';
  rabbitMesh.castShadow = true;
  rabbitMesh.receiveShadow = false;
  rabbitMesh.frustumCulled = false;
  for (let i = 0; i < rabbits.length; i++) {
    rabbitMesh.setColorAt(i, colTmp.set(i % 3 === 0 ? '#d8c0a4' : i % 3 === 1 ? '#ffffff' : '#e6d2c0'));
  }
  if (rabbitMesh.instanceColor) rabbitMesh.instanceColor.needsUpdate = true;
  group.add(rabbitMesh);

  /* ---------------- 松鼠 ---------------- */
  const squirrelHomes = [
    [137.2, -137.6],
    [160.5, -169.5],
    [182.5, -163.0],
    [170.5, -125.5],
  ];
  const squirrels = squirrelHomes.map(([hx, hz], i) => {
    const a = i * 1.7 + 0.4;
    return {
      hx,
      hz,
      x: hx + Math.cos(a) * 1.8,
      z: hz + Math.sin(a) * 1.8,
      y: wildHeight(hx, hz),
      tx: hx + Math.cos(a) * 1.8,
      tz: hz + Math.sin(a) * 1.8,
      mode: 'freeze',
      timer: rng.range(0.3, 1.0),
      yaw: rng() * TAU,
      hopT: 0,
      s: rng.range(0.9, 1.1),
      phase: i * 1.9,
    };
  });
  const squirrelMesh = new THREE.InstancedMesh(squirrelGeo(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }), squirrels.length);
  squirrelMesh.name = 'wild-squirrels';
  squirrelMesh.castShadow = true;
  squirrelMesh.receiveShadow = false;
  squirrelMesh.frustumCulled = false;
  group.add(squirrelMesh);

  /* ---------------- 小鹿 ---------------- */
  const deerList = [
    { x: 147, z: -158, yaw: 0.6, s: 1.0, tint: '#ffffff' },
    { x: 190, z: -148, yaw: 2.4, s: 0.94, tint: '#ffffff' },
    { x: 176, z: -112, yaw: -0.8, s: 1.05, tint: '#f2e6da' },
    { x: 155, z: -160, yaw: 3.4, s: 0.62, tint: '#f6dcc0' },
  ].map((d, i) => ({
    ...d,
    y: wildHeight(d.x, d.z),
    mode: 'graze',
    timer: rng.range(1.5, 4.5),
    tx: d.x,
    tz: d.z,
    phase: i * 1.6 + 0.3,
  }));
  const deerMesh = new THREE.InstancedMesh(deerGeo(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }), deerList.length);
  deerMesh.name = 'wild-deer';
  deerMesh.castShadow = true;
  deerMesh.receiveShadow = false;
  deerMesh.frustumCulled = false;
  for (let i = 0; i < deerList.length; i++) deerMesh.setColorAt(i, colTmp.set(deerList[i].tint));
  if (deerMesh.instanceColor) deerMesh.instanceColor.needsUpdate = true;
  group.add(deerMesh);

  /* ---------------- 蝴蝶 ---------------- */
  const bfColors = ['#ffe6a8', '#ffc9dc', '#fff3e0', '#e6c4ff', '#ffb48a', '#d8f0ff', '#fff0b8'];
  const butterflies = [];
  const bfAnchors = [
    [P.x - 18, P.z + 3],
    [P.x + 16, P.z - 6],
    [P.x - 4, P.z - 19],
    [P.x + 5, P.z + 18],
    [142, -138],
    [150, -150],
    [166, -128],
    [180, -178],
    [190, -160],
    [196, -112],
    [208, -122],
    [134, -168],
    [176, -100],
    [206, -140],
  ];
  for (let i = 0; i < 30; i++) {
    const [ax, az] = bfAnchors[i % bfAnchors.length];
    const hx = ax + rng.range(-4, 4);
    const hz = az + rng.range(-4, 4);
    butterflies.push({
      hx,
      hz,
      x: hx,
      z: hz,
      y: wildHeight(hx, hz) + 0.8,
      a0: rng() * TAU,
      r1: rng.range(0.9, 2.6),
      r2: rng.range(0.4, 1.4),
      w1: rng.range(0.35, 0.72),
      w2: rng.range(0.75, 1.35),
      baseY: wildHeight(hx, hz) + rng.range(0.5, 1.1),
      bob: rng.range(0.2, 0.4),
      s: rng.range(0.15, 0.24),
      color: bfColors[i % bfColors.length],
    });
  }
  const bfGeo = butterflyGeo();
  const bfPhases = new Float32Array(butterflies.length);
  for (let i = 0; i < butterflies.length; i++) bfPhases[i] = i * 1.31 + 0.2;
  bfGeo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(bfPhases, 1));
  const bfMesh = new THREE.InstancedMesh(bfGeo, butterflyMaterial(uTime), butterflies.length);
  bfMesh.name = 'wild-butterflies';
  bfMesh.castShadow = false;
  bfMesh.receiveShadow = false;
  bfMesh.frustumCulled = false;
  for (let i = 0; i < butterflies.length; i++) bfMesh.setColorAt(i, colTmp.set(butterflies[i].color));
  if (bfMesh.instanceColor) bfMesh.instanceColor.needsUpdate = true;
  group.add(bfMesh);

  /* ---------------- 萤火虫 ---------------- */
  const FFN = 120;
  const ffPos = new Float32Array(FFN * 3);
  const ffPhase = new Float32Array(FFN);
  const ffSize = new Float32Array(FFN);
  for (let i = 0; i < FFN; i++) {
    let x, z, y;
    if (i < 74) {
      // 环塘一圈
      const a = rng() * TAU;
      const rr = rng.range(P.r - 2.0, P.rim + 5.5);
      x = P.x + Math.cos(a) * rr;
      z = P.z + Math.sin(a) * rr;
      const gy = Math.max(P.waterY, wildHeight(x, z));
      y = gy + rng.range(0.35, 1.7);
    } else if (i < 100) {
      // 草甸树影
      const a = rng() * TAU;
      const rr = rng.range(4, 26);
      x = clamp(160 + Math.cos(a) * rr, W.xMin + 3, W.xMax - 3);
      z = clamp(-140 + Math.sin(a) * rr, W.zMin + 3, W.zMax - 3);
      y = wildHeight(x, z) + rng.range(0.45, 1.9);
    } else {
      // 村舍与亭子附近
      const a = rng() * TAU;
      const rr = rng.range(2, 13);
      x = clamp(198 + Math.cos(a) * rr, W.xMin + 3, W.xMax - 3);
      z = clamp(-108 + Math.sin(a) * rr, W.zMin + 3, W.zMax - 3);
      y = wildHeight(x, z) + rng.range(0.5, 1.8);
    }
    ffPos[i * 3] = x;
    ffPos[i * 3 + 1] = y;
    ffPos[i * 3 + 2] = z;
    ffPhase[i] = rng() * TAU;
    ffSize[i] = rng.range(0.65, 1.25);
  }
  const ffGeo = new THREE.BufferGeometry();
  ffGeo.setAttribute('position', new THREE.BufferAttribute(ffPos, 3));
  ffGeo.setAttribute('aPhase', new THREE.BufferAttribute(ffPhase, 1));
  ffGeo.setAttribute('aSize', new THREE.BufferAttribute(ffSize, 1));
  const ffMat = fireflyMaterial(uTime, glowTex);
  const fireflies = new THREE.Points(ffGeo, ffMat);
  fireflies.name = 'wild-fireflies';
  fireflies.frustumCulled = false;
  group.add(fireflies);

  /* ---------------- 小飞鸟群 ---------------- */
  const birdFlocks = [
    { cx: P.x, cy: 12.6, cz: P.z, rx: 23, rz: 16, n: 9 },
    { cx: 199, cy: 16.5, cz: -128, rx: 16, rz: 13, n: 7 },
  ];
  const smallBirds = [];
  for (const f of birdFlocks) {
    for (let k = 0; k < f.n; k++) {
      smallBirds.push({
        f,
        a0: rng() * TAU,
        speed: rng.range(0.09, 0.15),
        rs: rng.range(0.72, 1.12),
        hOff: rng.range(-2.0, 2.6),
        phase: rng() * TAU,
        bob: rng.range(0.5, 1.3),
        s: rng.range(0.5, 0.72),
        dir: rng.chance(0.75) ? 1 : -1,
      });
    }
  }
  const sbGeo = smallBirdGeo();
  const sbPhases = new Float32Array(smallBirds.length);
  for (let i = 0; i < smallBirds.length; i++) sbPhases[i] = smallBirds[i].phase;
  sbGeo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(sbPhases, 1));
  const sbMesh = new THREE.InstancedMesh(sbGeo, smallBirdMaterial(uTime), smallBirds.length);
  sbMesh.name = 'wild-small-birds';
  sbMesh.castShadow = false;
  sbMesh.receiveShadow = false;
  sbMesh.frustumCulled = false;
  group.add(sbMesh);

  /* ---------------- behaviour helpers ---------------- */
  const steerAwayFromPond = (x, z, yaw) => {
    const dx = x - P.x;
    const dz = z - P.z;
    return Math.atan2(-dx, -dz); // forward = (-sin, -cos) points away from pond centre
  };
  const steerToCenter = (x, z) => {
    const dx = (W.xMin + W.xMax) / 2 - x;
    const dz = (W.zMin + W.zMax) / 2 - z;
    return Math.atan2(-dx, -dz);
  };
  const angleDamp = (a, b, rate, dt) => {
    let d = b - a;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    return a + d * (1 - Math.exp(-rate * dt));
  };

  /* ---------------- update ---------------- */
  const update = (time, dt, camPos) => {
    uTime.value = time;
    const px = camPos ? camPos.x : 0;
    const pz = camPos ? camPos.z : 0;
    if (dt > 0.1) dt = 0.1;

    /* 白鹭：站立 */
    for (let i = 0; i < egretsStand.length; i++) {
      const e = egretsStand[i];
      const d = Math.hypot(px - e.x, pz - e.z);
      let targetYaw = e.yaw0 + Math.sin(time * 0.13 + e.phase) * 0.5;
      if (d < 9) {
        // slowly turn the head toward the visitor
        const dx = px - e.x;
        const dz = pz - e.z;
        targetYaw = Math.atan2(-dx, -dz);
      }
      e.yaw = angleDamp(e.yaw, targetYaw, 1.4, dt);
      const peck = Math.pow(Math.max(0, Math.sin(time * 0.37 + e.phase * 2.3)), 12);
      const bobY = Math.sin(time * 1.1 + e.phase) * 0.008 - peck * 0.05;
      dummy.position.set(e.x, e.y + bobY, e.z);
      dummy.rotation.set(peck * 0.35, e.yaw, 0);
      dummy.scale.setScalar(e.s);
      dummy.updateMatrix();
      egretStandMesh.setMatrixAt(i, dummy.matrix);
    }
    egretStandMesh.instanceMatrix.needsUpdate = true;

    /* 白鹭：盘旋 */
    for (let i = 0; i < egretFlyers.length; i++) {
      const f = egretFlyers[i];
      const a = f.a0 + time * f.speed;
      const dir = Math.sign(f.speed) || 1;
      const x = f.cx + Math.cos(a) * f.rx;
      const z = f.cz + Math.sin(a) * f.rz;
      const y = f.y + Math.sin(time * 0.42 + i * 1.7) * f.bob;
      const dx = -Math.sin(a) * f.rx * dir;
      const dz = Math.cos(a) * f.rz * dir;
      dummy.position.set(x, y, z);
      dummy.rotation.set(0.05 * Math.sin(time * 0.5 + i), Math.atan2(-dx, -dz), -0.22 * dir);
      dummy.scale.setScalar(f.s);
      dummy.updateMatrix();
      egretFlyMesh.setMatrixAt(i, dummy.matrix);
    }
    egretFlyMesh.instanceMatrix.needsUpdate = true;

    /* 野鸭 */
    for (let i = 0; i < duckAdults.length; i++) {
      const d = duckAdults[i];
      const prevX = d.x;
      const prevZ = d.z;
      d.theta += (d.dir * d.speed * dt) / Math.max(2.2, d.rho);
      const rho = clamp(d.rho + Math.sin(time * 0.23 + d.phase) * 1.05, 2.4, 10.6);
      d.x = P.x + Math.cos(d.theta) * rho;
      d.z = P.z + Math.sin(d.theta) * rho;
      const vx = d.x - prevX;
      const vz = d.z - prevZ;
      if (Math.hypot(vx, vz) > 1e-5) d.yaw = angleDamp(d.yaw, Math.atan2(-vx, -vz), 4.5, dt);
      d.y = P.waterY + 0.006 + Math.sin(time * 1.6 + d.phase) * 0.012;
      dummy.position.set(d.x, d.y, d.z);
      dummy.rotation.set(Math.sin(time * 1.3 + d.phase) * 0.035, d.yaw, Math.sin(time * 1.1 + d.phase * 1.4) * 0.03);
      dummy.scale.setScalar(d.s);
      dummy.updateMatrix();
      duckMesh.setMatrixAt(i, dummy.matrix);
    }
    // mother's trail
    {
      const m = duckAdults[0];
      const last = duckTrail[duckTrail.length - 1];
      if (Math.hypot(m.x - last.x, m.z - last.z) > 0.06) {
        duckTrail.push({ x: m.x, z: m.z });
        if (duckTrail.length > 140) duckTrail.shift();
      }
      for (let i = 0; i < ducklings.length; i++) {
        const d = ducklings[i];
        const back = Math.min(duckTrail.length - 1, Math.round(d.lag / 0.06));
        const target = duckTrail[duckTrail.length - 1 - back];
        const nx = damp(d.x, target.x, 7, dt);
        const nz = damp(d.z, target.z, 7, dt);
        const vx = nx - d.x;
        const vz = nz - d.z;
        d.x = nx;
        d.z = nz;
        if (Math.hypot(vx, vz) > 1e-4) d.yaw = angleDamp(d.yaw, Math.atan2(-vx, -vz), 6, dt);
        d.y = P.waterY + 0.008 + Math.sin(time * 2.0 + d.phase) * 0.014;
        dummy.position.set(d.x, d.y, d.z);
        dummy.rotation.set(Math.sin(time * 1.6 + d.phase) * 0.04, d.yaw, Math.sin(time * 1.4 + d.phase) * 0.035);
        dummy.scale.setScalar(d.s);
        dummy.updateMatrix();
        duckMesh.setMatrixAt(duckAdults.length + i, dummy.matrix);
      }
    }
    duckMesh.instanceMatrix.needsUpdate = true;

    /* 野兔 */
    for (let i = 0; i < rabbits.length; i++) {
      const r = rabbits[i];
      const pd = Math.hypot(px - r.x, pz - r.z);
      if (r.mode !== 'flee' && pd < 4.2) {
        r.mode = 'flee';
        r.timer = 1.35;
        r.hopT = 0;
        r.yaw = Math.atan2(-(r.x - px), -(r.z - pz));
      }
      let speed = 0;
      let hopH = 0;
      let hopFreq = 2.2;
      if (r.mode === 'sit') {
        r.timer -= dt;
        if (r.timer <= 0) {
          r.mode = 'hop';
          r.timer = rng.range(0.5, 1.1);
          r.hopT = 0;
          r.yaw = rng() * TAU;
        }
      } else if (r.mode === 'hop') {
        speed = 2.5;
        r.timer -= dt;
        r.hopT += dt;
        hopH = Math.abs(Math.sin(r.hopT * PI * hopFreq)) * 0.2;
        if (r.timer <= 0) {
          r.mode = 'sit';
          r.timer = rng.range(0.9, 3.0);
        }
      } else {
        speed = 4.7;
        r.timer -= dt;
        r.hopT += dt;
        hopFreq = 2.8;
        hopH = Math.abs(Math.sin(r.hopT * PI * hopFreq)) * 0.3;
        if (r.timer <= 0) {
          r.mode = 'sit';
          r.timer = rng.range(0.9, 2.2);
        }
      }
      if (speed > 0) {
        let nx = r.x - Math.sin(r.yaw) * speed * dt;
        let nz = r.z - Math.cos(r.yaw) * speed * dt;
        if (!inWilds(nx, nz, 2.2)) {
          r.yaw = steerToCenter(r.x, r.z);
          nx = r.x - Math.sin(r.yaw) * speed * dt;
          nz = r.z - Math.cos(r.yaw) * speed * dt;
        }
        if (pondDist(nx, nz) < P.r + 1.8) {
          r.yaw = steerAwayFromPond(r.x, r.z, r.yaw);
          nx = r.x - Math.sin(r.yaw) * speed * dt;
          nz = r.z - Math.cos(r.yaw) * speed * dt;
        }
        r.x = clamp(nx, W.xMin + 2.0, W.xMax - 2.0);
        r.z = clamp(nz, W.zMin + 2.0, W.zMax - 2.0);
      }
      r.y = wildHeight(r.x, r.z) + hopH;
      dummy.position.set(r.x, r.y, r.z);
      // nibble / alert tilt
      const nibble = r.mode === 'sit' ? Math.sin(time * 2.2 + r.phase) * 0.07 : 0;
      dummy.rotation.set(nibble + (r.mode === 'hop' || r.mode === 'flee' ? -0.1 : 0), r.yaw, 0);
      dummy.scale.setScalar(r.s);
      dummy.updateMatrix();
      rabbitMesh.setMatrixAt(i, dummy.matrix);
    }
    rabbitMesh.instanceMatrix.needsUpdate = true;

    /* 松鼠 */
    for (let i = 0; i < squirrels.length; i++) {
      const q = squirrels[i];
      const pd = Math.hypot(px - q.x, pz - q.z);
      if (q.mode === 'freeze') {
        q.timer -= dt;
        // twitch toward the visitor when close, otherwise dart off again
        if (q.timer <= 0) {
          q.mode = 'dart';
          q.timer = rng.range(0.35, 0.8);
          q.hopT = 0;
          const a = rng() * TAU;
          const rr = rng.range(1.0, 2.7);
          q.tx = clamp(q.hx + Math.cos(a) * rr, W.xMin + 2.5, W.xMax - 2.5);
          q.tz = clamp(q.hz + Math.sin(a) * rr, W.zMin + 2.5, W.zMax - 2.5);
          if (pondDist(q.tx, q.tz) < P.r + 2.0) {
            q.tx = q.hx;
            q.tz = q.hz;
          }
        } else if (pd < 2.7) {
          // scurry to the far side of the home tree
          q.mode = 'dart';
          q.timer = 0.7;
          q.hopT = 0;
          const dx = q.x - px;
          const dz = q.z - pz;
          const dl = Math.hypot(dx, dz) || 1;
          q.tx = clamp(q.hx + (dx / dl) * 2.3, W.xMin + 2.5, W.xMax - 2.5);
          q.tz = clamp(q.hz + (dz / dl) * 2.3, W.zMin + 2.5, W.zMax - 2.5);
          if (pondDist(q.tx, q.tz) < P.r + 2.0) {
            q.tx = q.hx;
            q.tz = q.hz;
          }
        }
      } else {
        q.timer -= dt;
        q.hopT += dt;
        const dx = q.tx - q.x;
        const dz = q.tz - q.z;
        const d = Math.hypot(dx, dz);
        if (d < 0.22 || q.timer <= 0) {
          q.mode = 'freeze';
          q.timer = rng.range(0.45, 1.6);
        } else {
          const sp = 2.6;
          q.x += (dx / d) * Math.min(d, sp * dt);
          q.z += (dz / d) * Math.min(d, sp * dt);
          q.yaw = angleDamp(q.yaw, Math.atan2(-dx, -dz), 12, dt);
        }
      }
      const hop = q.mode === 'dart' ? Math.abs(Math.sin(q.hopT * PI * 5.0)) * 0.07 : 0;
      q.y = wildHeight(q.x, q.z) + hop;
      dummy.position.set(q.x, q.y, q.z);
      const wig = q.mode === 'freeze' ? Math.sin(time * 7 + q.phase) * 0.08 : 0;
      dummy.rotation.set(q.mode === 'dart' ? -0.12 : 0, q.yaw + wig, 0);
      dummy.scale.setScalar(q.s);
      dummy.updateMatrix();
      squirrelMesh.setMatrixAt(i, dummy.matrix);
    }
    squirrelMesh.instanceMatrix.needsUpdate = true;

    /* 小鹿 */
    for (let i = 0; i < deerList.length; i++) {
      const d = deerList[i];
      const pd = Math.hypot(px - d.x, pz - d.z);
      if (d.mode !== 'flee' && pd < 8.5) {
        d.mode = 'flee';
        d.timer = 2.1;
        d.yaw = Math.atan2(-(d.x - px), -(d.z - pz));
      }
      let speed = 0;
      let moving = false;
      if (d.mode === 'graze') {
        d.timer -= dt;
        if (d.timer <= 0) {
          // amble to a new grazing spot
          for (let k = 0; k < 8; k++) {
            const a = rng() * TAU;
            const rr = rng.range(3, 8);
            const tx = d.x + Math.cos(a) * rr;
            const tz = d.z + Math.sin(a) * rr;
            if (inWilds(tx, tz, 5) && pondDist(tx, tz) > P.r + 3.0) {
              d.tx = tx;
              d.tz = tz;
              break;
            }
          }
          d.mode = 'walk';
          d.timer = 9;
        }
      } else if (d.mode === 'walk') {
        speed = 1.15;
        moving = true;
        d.timer -= dt;
        const dx = d.tx - d.x;
        const dz = d.tz - d.z;
        if (Math.hypot(dx, dz) < 0.5 || d.timer <= 0) {
          d.mode = 'graze';
          d.timer = rng.range(2.4, 5.2);
        }
      } else {
        speed = 4.0;
        moving = true;
        d.timer -= dt;
        if (d.timer <= 0) {
          d.mode = 'graze';
          d.timer = rng.range(1.6, 3.2);
        }
      }
      if (moving) {
        let yaw = d.yaw;
        let nx = d.x - Math.sin(yaw) * speed * dt;
        let nz = d.z - Math.cos(yaw) * speed * dt;
        if (!inWilds(nx, nz, 5)) {
          yaw = steerToCenter(d.x, d.z);
          nx = d.x - Math.sin(yaw) * speed * dt;
          nz = d.z - Math.cos(yaw) * speed * dt;
        }
        if (pondDist(nx, nz) < P.r + 2.8) {
          yaw = steerAwayFromPond(d.x, d.z, yaw);
          nx = d.x - Math.sin(yaw) * speed * dt;
          nz = d.z - Math.cos(yaw) * speed * dt;
        }
        d.yaw = angleDamp(d.yaw, yaw, d.mode === 'flee' ? 5.5 : 2.2, dt);
        d.x = clamp(d.x - Math.sin(d.yaw) * speed * dt, W.xMin + 4.5, W.xMax - 4.5);
        d.z = clamp(d.z - Math.cos(d.yaw) * speed * dt, W.zMin + 4.5, W.zMax - 4.5);
      }
      const grazeK = d.mode === 'graze' ? 0.5 + 0.5 * Math.sin(time * 0.7 + d.phase) : 0;
      const bob = moving ? Math.abs(Math.sin(time * (d.mode === 'flee' ? 9.5 : 4.6) + d.phase)) * (d.mode === 'flee' ? 0.07 : 0.025) : 0;
      d.y = wildHeight(d.x, d.z) + bob;
      dummy.position.set(d.x, d.y, d.z);
      dummy.rotation.set(grazeK * 0.09 + (d.mode === 'flee' ? -0.06 : 0), d.yaw, 0);
      dummy.scale.setScalar(d.s);
      dummy.updateMatrix();
      deerMesh.setMatrixAt(i, dummy.matrix);
    }
    deerMesh.instanceMatrix.needsUpdate = true;

    /* 蝴蝶 */
    for (let i = 0; i < butterflies.length; i++) {
      const b = butterflies[i];
      const x = b.hx + Math.sin(time * b.w1 + b.a0) * b.r1 + Math.sin(time * b.w2 + b.a0 * 2.1) * b.r2 * 0.55;
      const z = b.hz + Math.cos(time * b.w1 * 0.83 + b.a0 * 1.3) * b.r1 * 0.82 + Math.cos(time * b.w2 * 1.07 + b.a0) * b.r2 * 0.55;
      const gy = wildHeight(x, z);
      const y = Math.max(gy + 0.35, b.baseY + Math.sin(time * 1.35 + b.a0) * b.bob + Math.sin(time * 2.3 + b.a0 * 1.7) * 0.12);
      const vx = Math.cos(time * b.w1 + b.a0) * b.w1 * b.r1 + Math.cos(time * b.w2 + b.a0 * 2.1) * b.w2 * b.r2 * 0.55;
      const vz = -Math.sin(time * b.w1 * 0.83 + b.a0 * 1.3) * b.w1 * 0.83 * b.r1 * 0.82 - Math.sin(time * b.w2 * 1.07 + b.a0) * b.w2 * 1.07 * b.r2 * 0.55;
      b.x = x;
      b.y = y;
      b.z = z;
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, Math.atan2(-vx, -vz), Math.sin(time * 1.8 + b.a0) * 0.25);
      dummy.scale.setScalar(b.s);
      dummy.updateMatrix();
      bfMesh.setMatrixAt(i, dummy.matrix);
    }
    bfMesh.instanceMatrix.needsUpdate = true;

    /* 小飞鸟群 */
    for (let i = 0; i < smallBirds.length; i++) {
      const b = smallBirds[i];
      const f = b.f;
      const a = b.a0 + time * b.speed * b.dir;
      const x = f.cx + Math.cos(a) * f.rx * b.rs;
      const z = f.cz + Math.sin(a) * f.rz * b.rs;
      const y = f.cy + b.hOff + Math.sin(time * 0.47 + b.phase) * b.bob;
      const dx = -Math.sin(a) * f.rx * b.dir;
      const dz = Math.cos(a) * f.rz * b.dir;
      dummy.position.set(x, y, z);
      dummy.rotation.set(0.05 * Math.sin(time * 0.6 + b.phase), Math.atan2(-dx, -dz), -0.2 * b.dir);
      dummy.scale.setScalar(b.s);
      dummy.updateMatrix();
      sbMesh.setMatrixAt(i, dummy.matrix);
    }
    sbMesh.instanceMatrix.needsUpdate = true;
  };

  const info = () => ({
    counts: {
      egret: egretsStand.length + egretFlyers.length,
      duck: duckAdults.length + ducklings.length,
      rabbit: rabbits.length,
      squirrel: squirrels.length,
      deer: deerList.length,
      butterfly: butterflies.length,
      firefly: FFN,
      bird: smallBirds.length,
    },
    egrets: [
      ...egretsStand.map((e) => ({ x: e.x, z: e.z, y: e.y, state: 'stand', yaw: e.yaw })),
      ...egretFlyers.map((f, i) => {
        const a = f.a0 + uTime.value * f.speed;
        return { x: f.cx + Math.cos(a) * f.rx, z: f.cz + Math.sin(a) * f.rz, y: f.y, state: 'fly' };
      }),
    ],
    ducks: [
      ...duckAdults.map((d) => ({ x: d.x, z: d.z, y: d.y, yaw: d.yaw, adult: true })),
      ...ducklings.map((d) => ({ x: d.x, z: d.z, y: d.y, yaw: d.yaw, adult: false })),
    ],
    rabbits: rabbits.map((r) => ({ x: r.x, z: r.z, y: r.y, mode: r.mode, homeX: r.homeX, homeZ: r.homeZ })),
    squirrels: squirrels.map((q) => ({ x: q.x, z: q.z, y: q.y, mode: q.mode, homeX: q.hx, homeZ: q.hz })),
    deer: deerList.map((d) => ({ x: d.x, z: d.z, y: d.y, mode: d.mode, yaw: d.yaw })),
    butterflies: butterflies.map((b) => ({ x: b.x, z: b.z, y: b.y })),
    fireflies: { count: FFN, positions: ffPos },
    birds: smallBirds.length,
    pond: { x: P.x, z: P.z, r: P.r, waterY: P.waterY },
  });

  return { group, update, info };
}
