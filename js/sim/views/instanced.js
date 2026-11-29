// Instanced rendering of one model (one InstancedMesh per material part).
import * as THREE from 'three';
import { getModel, getMaterials, TINT_MATS } from '../../models/index.js';

export class InstancedModel {
  constructor(scene, modelId, capacity, { shadow = true, name } = {}) {
    const def = getModel(modelId);
    const mats = getMaterials();
    this.cap = capacity;
    this.meshes = [];
    this.tintMeshes = [];
    this.anchors = def.anchors || {};
    this.bounds = def.bounds;
    for (const part of def.parts) {
      const mat = mats[part.mat] || mats.std;
      const m = new THREE.InstancedMesh(part.geometry, mat, capacity);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.count = 0;
      m.frustumCulled = false;
      m.castShadow = shadow && part.mat !== 'glass';
      m.receiveShadow = true;
      m.name = (name || modelId) + '_' + part.mat;
      if (part.mat === 'glass') m.userData.noAO = true;
      if (TINT_MATS.has(part.mat)) {
        m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3).fill(1), 3);
        m.instanceColor.setUsage(THREE.DynamicDrawUsage);
        this.tintMeshes.push(m);
      }
      scene.add(m);
      this.meshes.push(m);
    }
    this.n = 0;
  }
  begin() { this.n = 0; }
  push(matrix, color) {
    if (this.n >= this.cap) return -1;
    const i = this.n++;
    for (const m of this.meshes) m.setMatrixAt(i, matrix);
    if (color) for (const m of this.tintMeshes) m.setColorAt(i, color);
    return i;
  }
  end() {
    for (const m of this.meshes) {
      m.count = this.n;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }
  dispose(scene) { for (const m of this.meshes) { scene.remove(m); m.dispose(); } }
}

export const lerpAngle = (a, b, t) => {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2; else if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
};
