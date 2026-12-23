import * as THREE from 'three';

const TRAIL_POINTS = 12;

interface RibbonStrip {
  mesh: THREE.Mesh;
  geo: THREE.BufferGeometry;
  mat: THREE.MeshBasicMaterial;
  positions: Float32Array;
  alphas: number[];
  tips: THREE.Vector3[];
  bases: THREE.Vector3[];
  count: number;
  fadeTimer: number;
  activeColor: THREE.Color;
  recording: boolean;
}

function makeRibbonStrip(): RibbonStrip {
  const geo = new THREE.BufferGeometry();
  const positions = new Float32Array(TRAIL_POINTS * 2 * 3);
  const uvs = new Float32Array(TRAIL_POINTS * 2 * 2);
  const indices: number[] = [];

  for (let i = 0; i < TRAIL_POINTS; i++) {
    const u = i / (TRAIL_POINTS - 1);
    uvs[i * 4 + 0] = u;
    uvs[i * 4 + 1] = 0;
    uvs[i * 4 + 2] = u;
    uvs[i * 4 + 3] = 1;
    if (i < TRAIL_POINTS - 1) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }
  }

  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.setDrawRange(0, 0);

  const mat = new THREE.MeshBasicMaterial({
    color: '#38bdf8',
    transparent: true,
    opacity: 0.68,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  mesh.visible = false;

  const tips: THREE.Vector3[] = [];
  const bases: THREE.Vector3[] = [];
  const alphas: number[] = [];
  for (let i = 0; i < TRAIL_POINTS; i++) {
    tips.push(new THREE.Vector3());
    bases.push(new THREE.Vector3());
    alphas.push(0);
  }

  return {
    mesh,
    geo,
    mat,
    positions,
    alphas,
    tips,
    bases,
    count: 0,
    fadeTimer: 0,
    activeColor: new THREE.Color('#38bdf8'),
    recording: false,
  };
}

export type LimbSlot = 'leftHand' | 'rightHand' | 'leftFoot' | 'rightFoot';

export class LimbTrailPool {
  private scene: THREE.Scene;
  private strips: Record<LimbSlot, RibbonStrip>;
  private tmpTip = new THREE.Vector3();
  private tmpBase = new THREE.Vector3();

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.strips = {
      leftHand: makeRibbonStrip(),
      rightHand: makeRibbonStrip(),
      leftFoot: makeRibbonStrip(),
      rightFoot: makeRibbonStrip(),
    };
    (Object.values(this.strips) as RibbonStrip[]).forEach((s) => this.scene.add(s.mesh));
  }

  public sample(
    limb: LimbSlot,
    tipAnchor: THREE.Object3D,
    baseAnchor: THREE.Object3D,
    colorHex: string,
    recording: boolean,
    dt: number,
  ): void {
    const strip = this.strips[limb];
    if (recording) {
      if (!strip.recording) {
        strip.count = 0;
        strip.activeColor.set(colorHex);
        strip.mat.color.copy(strip.activeColor);
        strip.mat.opacity = 0.72;
        strip.fadeTimer = 0.16;
      }
      strip.recording = true;
      strip.fadeTimer = 0.16;

      tipAnchor.getWorldPosition(this.tmpTip);
      baseAnchor.getWorldPosition(this.tmpBase);

      // Shift ring right-to-left (newest at index 0)
      for (let i = TRAIL_POINTS - 1; i > 0; i--) {
        strip.tips[i].copy(strip.tips[i - 1]);
        strip.bases[i].copy(strip.bases[i - 1]);
      }
      strip.tips[0].copy(this.tmpTip);
      strip.bases[0].copy(this.tmpBase);
      strip.count = Math.min(TRAIL_POINTS, strip.count + 1);
      this.rebuildGeometry(strip);
      strip.mesh.visible = strip.count >= 2;
    } else if (strip.count >= 2) {
      strip.recording = false;
      strip.fadeTimer -= dt;
      if (strip.fadeTimer <= 0) {
        strip.count = 0;
        strip.mesh.visible = false;
        strip.geo.setDrawRange(0, 0);
      } else {
        strip.mat.opacity = Math.max(0, (strip.fadeTimer / 0.16) * 0.62);
      }
    } else {
      strip.recording = false;
      strip.mesh.visible = false;
    }
  }

  public clear(): void {
    (Object.values(this.strips) as RibbonStrip[]).forEach((strip) => {
      strip.count = 0;
      strip.recording = false;
      strip.fadeTimer = 0;
      strip.mesh.visible = false;
      strip.geo.setDrawRange(0, 0);
    });
  }

  private rebuildGeometry(strip: RibbonStrip): void {
    const pos = strip.positions;
    const n = strip.count;
    for (let i = 0; i < n; i++) {
      const taper = 1 - i / Math.max(1, n - 1);
      const tip = strip.tips[i];
      const base = strip.bases[i];
      const midX = (tip.x + base.x) * 0.5;
      const midY = (tip.y + base.y) * 0.5;
      const midZ = (tip.z + base.z) * 0.5;

      const idx = i * 6;
      pos[idx + 0] = midX + (tip.x - midX) * (0.45 + 0.55 * taper);
      pos[idx + 1] = midY + (tip.y - midY) * (0.45 + 0.55 * taper);
      pos[idx + 2] = midZ + (tip.z - midZ) * (0.45 + 0.55 * taper);

      pos[idx + 3] = midX + (base.x - midX) * (0.3 + 0.7 * taper);
      pos[idx + 4] = midY + (base.y - midY) * (0.3 + 0.7 * taper);
      pos[idx + 5] = midZ + (base.z - midZ) * (0.3 + 0.7 * taper);
    }

    const attr = strip.geo.getAttribute('position') as THREE.BufferAttribute;
    attr.needsUpdate = true;
    strip.geo.setDrawRange(0, Math.max(0, (n - 1) * 6));
  }

  public dispose(): void {
    (Object.values(this.strips) as RibbonStrip[]).forEach((strip) => {
      this.scene.remove(strip.mesh);
      strip.geo.dispose();
      strip.mat.dispose();
    });
  }
}
