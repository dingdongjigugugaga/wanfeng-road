/**
 * 可骑车辆工厂：单车（kind: 'bike'）与电动车（kind: 'ebike'）。
 * 场景里所有单车 / 电动车都用这里的统一对象，玩家都能按 F 骑上去。
 * 朝向约定：模型车头朝局部 -Z，与 main.js 的 forward = (-sin(yaw), -cos(yaw)) 一致。
 */
import * as THREE from 'three';
import { hasHero, heroObject } from './heroes.js';
import { groundHeight } from './layout.js';

function fallbackBike(tint) {
  const g = new THREE.Group();
  const fm = new THREE.MeshStandardMaterial({ color: tint || '#173c35', roughness: 0.4, metalness: 0.5 });
  const rm = new THREE.MeshStandardMaterial({ color: '#141218', roughness: 0.9 });
  const wheelGeo = new THREE.TorusGeometry(0.33, 0.035, 6, 18);
  for (const dz of [-0.52, 0.52]) {
    const w = new THREE.Mesh(wheelGeo, rm);
    w.position.set(0, 0.34, dz);
    w.rotation.y = Math.PI / 2;
    g.add(w);
  }
  const bar = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 1.0), fm);
  bar.position.y = 0.72;
  g.add(bar);
  const post = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.5, 0.05), fm);
  post.position.set(0, 0.55, 0.42);
  g.add(post);
  const saddle = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.06, 0.28), rm);
  saddle.position.set(0, 0.92, 0.42);
  g.add(saddle);
  return g;
}

function fallbackScooter(tint) {
  const g = new THREE.Group();
  const bm = new THREE.MeshStandardMaterial({ color: tint || '#bcd8c8', roughness: 0.45, metalness: 0.3 });
  const dm = new THREE.MeshStandardMaterial({ color: '#2b3a40', roughness: 0.5, metalness: 0.4 });
  const rm = new THREE.MeshStandardMaterial({ color: '#141218', roughness: 0.9 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.5, 1.3), bm);
  body.position.set(0, 0.55, 0.02);
  g.add(body);
  const floor = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.08, 0.6), dm);
  floor.position.set(0, 0.34, -0.02);
  g.add(floor);
  const shield = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.8, 0.12), bm);
  shield.position.set(0, 0.82, -0.56);
  shield.rotation.x = -0.18;
  g.add(shield);
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 0.62), rm);
  seat.position.set(0, 0.84, 0.34);
  g.add(seat);
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.4, 0.42), dm);
  box.position.set(0, 1.06, 0.72);
  g.add(box);
  const wheelGeo = new THREE.TorusGeometry(0.2, 0.05, 6, 16);
  for (const dz of [-0.58, 0.56]) {
    const w = new THREE.Mesh(wheelGeo, rm);
    w.position.set(0, 0.24, dz);
    w.rotation.y = Math.PI / 2;
    g.add(w);
  }
  return g;
}

/**
 * 创建一辆可骑车辆并落位到地面。
 * @param {'bike'|'ebike'} kind
 * @param {{id:string,x:number,z:number,yaw:number,tint?:string|null,name?:string}} opts
 */
export function makeRideable(kind, { id, x, z, yaw, tint = null, name = null }) {
  const isEbike = kind === 'ebike';
  const heroKey = isEbike ? 'scooter' : 'bike';
  let g = null;
  if (hasHero(heroKey)) {
    const tints = tint ? { [isEbike ? 'M_scooter' : 'M_bike_frame']: tint } : null;
    g = heroObject(heroKey, { name: name || id, tints });
  }
  if (!g) g = isEbike ? fallbackScooter(tint) : fallbackBike(tint);
  const gy = groundHeight(x, z);
  g.position.set(x, gy, z);
  g.rotation.order = 'YXZ';
  g.rotation.set(0, yaw, 0);
  return {
    id,
    kind,
    group: g,
    home: { x, z, yaw },
    x,
    z,
    yaw,
    vel: 0,
    parkedY: gy,
    onMount: null,
  };
}
