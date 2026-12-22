import * as THREE from 'three';
import { ARENA_RADIUS } from './moves';
import { StageConfig, StageTheme } from './types';

export interface ArenaHandle {
  group: THREE.Group;
  applyStage: (stage: StageConfig) => void;
  update: (time: number) => void;
  dispose: () => void;
}

function createDeckTexture(stage: StageConfig): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const c = size / 2;

  ctx.fillStyle = stage.floorBase;
  ctx.fillRect(0, 0, size, size);

  if (stage.theme === 'torii') {
    // Warm dojo timber planks
    const plankH = 64;
    for (let y = 0; y < size; y += plankH) {
      ctx.fillStyle = y % 128 === 0 ? 'rgba(0,0,0,0.08)' : 'rgba(255,220,180,0.04)';
      ctx.fillRect(0, y, size, plankH - 2);
      ctx.strokeStyle = 'rgba(28, 15, 8, 0.42)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(size, y);
      ctx.stroke();
      // Staggered wood joints
      const jointX = ((y * 3) % 384) + 128;
      ctx.beginPath();
      ctx.moveTo(jointX, y);
      ctx.lineTo(jointX, y + plankH);
      ctx.stroke();
    }
    // Wood grain striations
    ctx.strokeStyle = 'rgba(40, 20, 8, 0.09)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 160; i++) {
      const yy = Math.random() * size;
      ctx.beginPath();
      ctx.moveTo(0, yy);
      ctx.lineTo(size, yy + (Math.random() - 0.5) * 6);
      ctx.stroke();
    }
  } else if (stage.theme === 'ice') {
    // Glacial crystalline facets and frost cracks
    ctx.strokeStyle = 'rgba(224, 242, 254, 0.28)';
    ctx.lineWidth = 2.5;
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      const r0 = size * (0.08 + Math.random() * 0.16);
      const r1 = size * (0.28 + Math.random() * 0.2);
      ctx.beginPath();
      ctx.moveTo(c + Math.cos(a) * r0, c + Math.sin(a) * r0);
      ctx.lineTo(c + Math.cos(a + 0.08) * ((r0 + r1) * 0.5), c + Math.sin(a + 0.08) * ((r0 + r1) * 0.5));
      ctx.lineTo(c + Math.cos(a - 0.04) * r1, c + Math.sin(a - 0.04) * r1);
      ctx.stroke();
    }
    for (let i = 0; i < 180; i++) {
      ctx.fillStyle = `rgba(255,255,255,${Math.random() * 0.08})`;
      ctx.beginPath();
      ctx.arc(Math.random() * size, Math.random() * size, 3 + Math.random() * 14, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (stage.theme === 'foundry') {
    // Riveted steel plates
    const step = 128;
    ctx.strokeStyle = 'rgba(10, 12, 16, 0.55)';
    ctx.lineWidth = 4;
    for (let i = 0; i <= size; i += step) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(size, i);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(200, 210, 220, 0.22)';
    for (let x = 0; x < size; x += step) {
      for (let y = 0; y < size; y += step) {
        const inset = 14;
        [
          [x + inset, y + inset],
          [x + step - inset, y + inset],
          [x + inset, y + step - inset],
          [x + step - inset, y + step - inset],
        ].forEach(([rx, ry]) => {
          ctx.beginPath();
          ctx.arc(rx, ry, 4, 0, Math.PI * 2);
          ctx.fill();
        });
      }
    }
  } else if (stage.theme === 'desert') {
    // Sandstone ashlar rings
    ctx.strokeStyle = 'rgba(92, 62, 32, 0.3)';
    ctx.lineWidth = 3;
    for (let r = 80; r <= size * 0.5; r += 68) {
      ctx.beginPath();
      ctx.arc(c, c, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    for (let i = 0; i < 4200; i++) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,244,214,0.06)' : 'rgba(84,56,28,0.08)';
      ctx.fillRect(x, y, 3, 2);
    }
  } else {
    // Architectural stone / asphalt tiles
    ctx.strokeStyle = stage.theme === 'harbor' ? 'rgba(8, 16, 28, 0.4)' : 'rgba(15, 23, 42, 0.24)';
    ctx.lineWidth = 3;
    const step = 128;
    for (let i = 0; i <= size; i += step) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(size, i);
      ctx.stroke();
    }
    for (let i = 0; i < 4200; i++) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      const a = Math.random() * 0.06;
      ctx.fillStyle = i % 2 === 0 ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a * 1.4})`;
      ctx.fillRect(x, y, 2, 2);
    }
  }

  // Harbor dock hazard stripes along perimeter
  if (stage.theme === 'harbor') {
    ctx.save();
    ctx.translate(c, c);
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.45)';
    ctx.lineWidth = 10;
    ctx.setLineDash([24, 18]);
    ctx.beginPath();
    ctx.arc(0, 0, size * 0.458, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Crisp sparring ring markings for razor-sharp 3D spatial depth
  ctx.strokeStyle = stage.floorLine;
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(c, c, size * 0.44, 0, Math.PI * 2);
  ctx.stroke();

  ctx.globalAlpha = 0.28;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(c, c, size * 0.29, 0, Math.PI * 2);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(c, c, size * 0.14, 0, Math.PI * 2);
  ctx.stroke();

  // Radial quadrant lines (makes sidestepping feel unmistakably 3D)
  ctx.lineWidth = 3;
  for (let i = 0; i < 8; i++) {
    const ang = (i * Math.PI) / 4;
    ctx.beginPath();
    ctx.moveTo(c + Math.cos(ang) * size * 0.14, c + Math.sin(ang) * size * 0.14);
    ctx.lineTo(c + Math.cos(ang) * size * 0.44, c + Math.sin(ang) * size * 0.44);
    ctx.stroke();
  }

  // Center accent ring
  ctx.globalAlpha = 0.9;
  ctx.strokeStyle = stage.trimColor;
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.arc(c, c, size * 0.055, 0, Math.PI * 2);
  ctx.stroke();

  ctx.globalAlpha = 0.45;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(c, c, size * 0.475, 0, Math.PI * 2);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createArena(renderer: THREE.WebGLRenderer, initialStage: StageConfig): ArenaHandle {
  const group = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  let deckTex = createDeckTexture(initialStage);
  deckTex.anisotropy = renderer.capabilities.getMaxAnisotropy();

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  // Main playable circular fighting deck flush at y = 0
  const floorMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: deckTex,
      roughness: 0.78,
      metalness: 0.1,
    }),
  );
  const floor = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(ARENA_RADIUS + 0.65, ARENA_RADIUS + 0.9, 0.5, 48)),
    floorMat,
  );
  floor.position.y = -0.25;
  floor.receiveShadow = true;
  group.add(floor);

  // Outer lower apron extending outward into horizon fog
  const outerApronMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: initialStage.pillarColor,
      roughness: 0.9,
      metalness: 0.08,
    }),
  );
  const outerApron = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(160, 160)), outerApronMat);
  outerApron.rotation.x = -Math.PI / 2;
  outerApron.position.y = -1.6;
  outerApron.receiveShadow = true;
  group.add(outerApron);

  // Beveled steel arena edge ring
  const trimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: initialStage.trimColor,
      roughness: 0.28,
      metalness: 0.78,
      emissive: new THREE.Color(initialStage.accentGlow),
      emissiveIntensity: 0.25,
    }),
  );
  const edgeRing = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(ARENA_RADIUS + 0.42, 0.075, 10, 64)),
    trimMat,
  );
  edgeRing.rotation.x = Math.PI / 2;
  edgeRing.position.y = 0.02;
  group.add(edgeRing);

  // 8 subtle low corner bollards around the perimeter
  const bollardMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#1e293b',
      roughness: 0.45,
      metalness: 0.65,
    }),
  );
  const capMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: initialStage.accentGlow,
      emissive: new THREE.Color(initialStage.accentGlow),
      emissiveIntensity: 0.6,
      roughness: 0.3,
      metalness: 0.4,
    }),
  );
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI * 2) / 8 + Math.PI / 8;
    const bx = Math.cos(a) * (ARENA_RADIUS + 0.56);
    const bz = Math.sin(a) * (ARENA_RADIUS + 0.56);

    const post = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.11, 0.14, 0.72, 8)), bollardMat);
    post.position.set(bx, 0.36, bz);
    post.castShadow = true;
    group.add(post);

    const cap = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.115, 0.115, 0.08, 8)), capMat);
    cap.position.set(bx, 0.74, bz);
    group.add(cap);
  }

  // Shared themed skyline/backdrop props map so switching maps reveals unmistakable 3D architecture
  const themeGroups: Record<StageTheme, THREE.Group> = {
    city: new THREE.Group(),
    courtyard: new THREE.Group(),
    twilight: new THREE.Group(),
    torii: new THREE.Group(),
    ice: new THREE.Group(),
    foundry: new THREE.Group(),
    desert: new THREE.Group(),
    harbor: new THREE.Group(),
  };

  // --- CITY (Concrete Spire) ---
  {
    const g = themeGroups.city;
    const pillarMat = trackMat(new THREE.MeshStandardMaterial({ color: '#1f2937', roughness: 0.82, metalness: 0.18 }));
    const towerGeo = trackGeo(new THREE.BoxGeometry(1, 1, 1));
    const towers = new THREE.InstancedMesh(towerGeo, pillarMat, 24);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < 24; i++) {
      const ang = (i / 24) * Math.PI * 2;
      const dist = 16 + (i % 3) * 5.2;
      const h = 4.5 + ((i * 7) % 11) * 1.15;
      dummy.position.set(Math.cos(ang) * dist, h * 0.5 - 1.6, Math.sin(ang) * dist);
      dummy.rotation.set(0, -ang, 0);
      dummy.scale.set(1.6 + (i % 4) * 0.7, h, 1.6 + ((i + 2) % 3) * 0.8);
      dummy.updateMatrix();
      towers.setMatrixAt(i, dummy.matrix);
    }
    towers.instanceMatrix.needsUpdate = true;
    g.add(towers);
  }

  // --- COURTYARD (Stone colonnade with lintels) ---
  {
    const g = themeGroups.courtyard;
    const stoneMat = trackMat(new THREE.MeshStandardMaterial({ color: '#44403c', roughness: 0.88, metalness: 0.05 }));
    const capStoneMat = trackMat(new THREE.MeshStandardMaterial({ color: '#57534e', roughness: 0.85, metalness: 0.05 }));
    const colGeo = trackGeo(new THREE.CylinderGeometry(0.45, 0.52, 6.2, 12));
    const baseGeo = trackGeo(new THREE.BoxGeometry(1.3, 0.55, 1.3));
    const beamGeo = trackGeo(new THREE.BoxGeometry(1.15, 0.65, 6.8));
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const r = 11.4;
      const col = new THREE.Mesh(colGeo, stoneMat);
      col.position.set(Math.cos(a) * r, 1.5, Math.sin(a) * r);
      g.add(col);
      const base = new THREE.Mesh(baseGeo, capStoneMat);
      base.position.set(Math.cos(a) * r, -1.35, Math.sin(a) * r);
      base.rotation.y = -a;
      g.add(base);
      if (i % 2 === 0) {
        const na = a + Math.PI / 12;
        const beam = new THREE.Mesh(beamGeo, capStoneMat);
        beam.position.set(Math.cos(na) * (r - 0.1), 4.75, Math.sin(na) * (r - 0.1));
        beam.rotation.y = -na;
        g.add(beam);
      }
    }
  }

  // --- TWILIGHT (Steel roof truss pylons) ---
  {
    const g = themeGroups.twilight;
    const pylonMat = trackMat(new THREE.MeshStandardMaterial({ color: '#241a1d', roughness: 0.55, metalness: 0.6 }));
    const beaconMat = trackMat(new THREE.MeshStandardMaterial({ color: '#fb923c', emissive: '#f97316', emissiveIntensity: 0.9 }));
    const legGeo = trackGeo(new THREE.BoxGeometry(0.45, 11.5, 0.45));
    const barGeo = trackGeo(new THREE.BoxGeometry(3.2, 0.32, 0.32));
    const bulbGeo = trackGeo(new THREE.BoxGeometry(0.65, 0.25, 0.25));
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
      const r = 12.8;
      const pylon = new THREE.Group();
      pylon.position.set(Math.cos(a) * r, -1.6, Math.sin(a) * r);
      pylon.rotation.y = -a + Math.PI / 2;
      const l1 = new THREE.Mesh(legGeo, pylonMat);
      l1.position.set(-1.1, 5.75, 0);
      const l2 = new THREE.Mesh(legGeo, pylonMat);
      l2.position.set(1.1, 5.75, 0);
      const cross = new THREE.Mesh(barGeo, pylonMat);
      cross.position.set(0, 9.8, 0);
      const midBar = new THREE.Mesh(barGeo, pylonMat);
      midBar.position.set(0, 5.5, 0);
      const bulb = new THREE.Mesh(bulbGeo, beaconMat);
      bulb.position.set(0, 10.1, 0);
      pylon.add(l1, l2, cross, midBar, bulb);
      g.add(pylon);
    }
  }

  // --- DOJO (Torii arches & warm glowing lantern pillars) ---
  {
    const g = themeGroups.torii;
    const redWood = trackMat(new THREE.MeshStandardMaterial({ color: '#991b1b', roughness: 0.62, metalness: 0.08 }));
    const darkTimber = trackMat(new THREE.MeshStandardMaterial({ color: '#2b1912', roughness: 0.78, metalness: 0.05 }));
    const lanternMat = trackMat(
      new THREE.MeshStandardMaterial({ color: '#fde68a', emissive: '#f59e0b', emissiveIntensity: 0.85, roughness: 0.5 }),
    );
    const postGeo = trackGeo(new THREE.CylinderGeometry(0.28, 0.34, 6.8, 10));
    const topBeamGeo = trackGeo(new THREE.BoxGeometry(7.2, 0.5, 0.62));
    const subBeamGeo = trackGeo(new THREE.BoxGeometry(5.6, 0.34, 0.4));
    const lanternPostGeo = trackGeo(new THREE.CylinderGeometry(0.14, 0.18, 2.5, 8));
    const lanternBoxGeo = trackGeo(new THREE.BoxGeometry(0.42, 0.58, 0.42));
    const roofGeo = trackGeo(new THREE.ConeGeometry(0.45, 0.32, 4));

    // 4 cardinal torii gates framing the horizon
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      const r = 11.8;
      const gate = new THREE.Group();
      gate.position.set(Math.cos(a) * r, -1.6, Math.sin(a) * r);
      gate.rotation.y = -a + Math.PI / 2;
      const pL = new THREE.Mesh(postGeo, redWood);
      pL.position.set(-2.3, 3.4, 0);
      const pR = new THREE.Mesh(postGeo, redWood);
      pR.position.set(2.3, 3.4, 0);
      const top = new THREE.Mesh(topBeamGeo, darkTimber);
      top.position.set(0, 6.9, 0);
      const sub = new THREE.Mesh(subBeamGeo, redWood);
      sub.position.set(0, 5.55, 0);
      gate.add(pL, pR, top, sub);
      g.add(gate);
    }
    // 8 amber courtyard lanterns
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const r = 8.4;
      const lp = new THREE.Group();
      lp.position.set(Math.cos(a) * r, -0.35, Math.sin(a) * r);
      const post = new THREE.Mesh(lanternPostGeo, darkTimber);
      post.position.y = 0.85;
      const glow = new THREE.Mesh(lanternBoxGeo, lanternMat);
      glow.position.y = 2.35;
      const roof = new THREE.Mesh(roofGeo, darkTimber);
      roof.position.y = 2.78;
      roof.rotation.y = Math.PI / 4;
      lp.add(post, glow, roof);
      g.add(lp);
    }
  }

  // --- GLACIER (Crystalline jagged spires) ---
  {
    const g = themeGroups.ice;
    const iceMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: '#93c5fd',
        roughness: 0.22,
        metalness: 0.08,
        transmission: 0.22,
        thickness: 1.5,
      }),
    );
    const rockMat = trackMat(new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.9, metalness: 0.05 }));
    const spireGeo = trackGeo(new THREE.ConeGeometry(1.15, 7.2, 6));
    const ridgeGeo = trackGeo(new THREE.DodecahedronGeometry(2.4, 0));
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const r = 13.5 + (i % 3) * 3.8;
      const spire = new THREE.Mesh(spireGeo, i % 3 === 0 ? rockMat : iceMat);
      const hScale = 0.65 + ((i * 5) % 9) * 0.16;
      spire.scale.set(0.85 + (i % 3) * 0.4, hScale, 0.85 + ((i + 1) % 3) * 0.35);
      spire.position.set(Math.cos(a) * r, hScale * 2.2 - 1.6, Math.sin(a) * r);
      spire.rotation.set((i % 2 === 0 ? 1 : -1) * 0.09, a, (i % 3 - 1) * 0.08);
      g.add(spire);
    }
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.2;
      const r = 10.6;
      const chunk = new THREE.Mesh(ridgeGeo, iceMat);
      chunk.scale.set(1.2, 0.45, 0.9);
      chunk.position.set(Math.cos(a) * r, -1.2, Math.sin(a) * r);
      chunk.rotation.y = a;
      g.add(chunk);
    }
  }

  // --- FOUNDRY (Industrial gantries + glowing molten rim trench) ---
  {
    const g = themeGroups.foundry;
    const steelMat = trackMat(new THREE.MeshStandardMaterial({ color: '#27272a', roughness: 0.48, metalness: 0.78 }));
    const lavaMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#ea580c',
        emissive: '#f97316',
        emissiveIntensity: 0.95,
        roughness: 0.4,
      }),
    );
    const lavaRing = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(ARENA_RADIUS + 2.3, 0.85, 8, 48)), lavaMat);
    lavaRing.rotation.x = Math.PI / 2;
    lavaRing.position.y = -1.45;
    g.add(lavaRing);

    const frameLegGeo = trackGeo(new THREE.BoxGeometry(0.6, 10.2, 0.6));
    const frameBeamGeo = trackGeo(new THREE.BoxGeometry(10.5, 0.75, 0.75));
    const stackGeo = trackGeo(new THREE.CylinderGeometry(0.7, 0.95, 13, 10));
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      const r = 13.8;
      const gantry = new THREE.Group();
      gantry.position.set(Math.cos(a) * r, -1.6, Math.sin(a) * r);
      gantry.rotation.y = -a + Math.PI / 2;
      const legL = new THREE.Mesh(frameLegGeo, steelMat);
      legL.position.set(-4.5, 5.1, 0);
      const legR = new THREE.Mesh(frameLegGeo, steelMat);
      legR.position.set(4.5, 5.1, 0);
      const beam = new THREE.Mesh(frameBeamGeo, steelMat);
      beam.position.set(0, 10.1, 0);
      gantry.add(legL, legR, beam);
      g.add(gantry);
    }
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const stack = new THREE.Mesh(stackGeo, steelMat);
      stack.position.set(Math.cos(a) * 19, 4.9, Math.sin(a) * 19);
      g.add(stack);
    }
  }

  // --- DESERT (Monumental sandstone obelisks & dunes) ---
  {
    const g = themeGroups.desert;
    const sandStone = trackMat(new THREE.MeshStandardMaterial({ color: '#8f6d45', roughness: 0.9, metalness: 0.04 }));
    const goldCap = trackMat(new THREE.MeshStandardMaterial({ color: '#d97706', roughness: 0.35, metalness: 0.72 }));
    const duneMat = trackMat(new THREE.MeshStandardMaterial({ color: '#a68255', roughness: 0.96, metalness: 0.0 }));
    const obeliskGeo = trackGeo(new THREE.BoxGeometry(1.15, 7.6, 1.15));
    const tipGeo = trackGeo(new THREE.ConeGeometry(0.84, 1.4, 4));
    const duneGeo = trackGeo(new THREE.SphereGeometry(9, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5));
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const r = 12.2;
      const ob = new THREE.Group();
      ob.position.set(Math.cos(a) * r, -1.6, Math.sin(a) * r);
      ob.rotation.y = -a;
      const shaft = new THREE.Mesh(obeliskGeo, sandStone);
      shaft.position.y = 3.8;
      const tip = new THREE.Mesh(tipGeo, goldCap);
      tip.position.y = 8.3;
      tip.rotation.y = Math.PI / 4;
      ob.add(shaft, tip);
      g.add(ob);
    }
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const dune = new THREE.Mesh(duneGeo, duneMat);
      dune.scale.set(1.8, 0.34, 1.2);
      dune.position.set(Math.cos(a) * 28, -2.0, Math.sin(a) * 28);
      dune.rotation.y = -a;
      g.add(dune);
    }
  }

  // --- HARBOR (Stacked cargo containers & spotlight towers) ---
  {
    const g = themeGroups.harbor;
    const cMats = [
      trackMat(new THREE.MeshStandardMaterial({ color: '#1e3a5f', roughness: 0.65, metalness: 0.32 })),
      trackMat(new THREE.MeshStandardMaterial({ color: '#7c2d12', roughness: 0.68, metalness: 0.25 })),
      trackMat(new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.62, metalness: 0.38 })),
    ];
    const lampMat = trackMat(
      new THREE.MeshStandardMaterial({ color: '#cffafe', emissive: '#06b6d4', emissiveIntensity: 0.95 }),
    );
    const boxGeo = trackGeo(new THREE.BoxGeometry(4.4, 2.0, 2.1));
    const poleGeo = trackGeo(new THREE.CylinderGeometry(0.14, 0.22, 10.5, 8));
    const headGeo = trackGeo(new THREE.BoxGeometry(1.1, 0.35, 0.55));
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const r = 14.2 + (i % 2) * 3.0;
      const stackHeight = 1 + (i % 3);
      for (let s = 0; s < stackHeight; s++) {
        const box = new THREE.Mesh(boxGeo, cMats[(i + s) % cMats.length]);
        box.position.set(Math.cos(a) * r, -0.6 + s * 2.05, Math.sin(a) * r);
        box.rotation.y = -a + Math.PI / 2;
        g.add(box);
      }
    }
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + 0.35;
      const r = 10.8;
      const tower = new THREE.Group();
      tower.position.set(Math.cos(a) * r, -1.6, Math.sin(a) * r);
      tower.rotation.y = -a;
      const pole = new THREE.Mesh(poleGeo, cMats[2]);
      pole.position.y = 5.25;
      const head = new THREE.Mesh(headGeo, lampMat);
      head.position.set(0, 10.45, 0);
      tower.add(pole, head);
      g.add(tower);
    }
  }

  (Object.keys(themeGroups) as StageTheme[]).forEach((k) => {
    themeGroups[k].visible = k === initialStage.theme;
    group.add(themeGroups[k]);
  });

  // Subtle floating dust / snow / ember particles around the arena
  const dustCount = 56;
  const dustPos = new Float32Array(dustCount * 3);
  for (let i = 0; i < dustCount; i++) {
    const r = 1.5 + Math.random() * 8.5;
    const a = Math.random() * Math.PI * 2;
    dustPos[i * 3] = Math.cos(a) * r;
    dustPos[i * 3 + 1] = 0.6 + Math.random() * 4.5;
    dustPos[i * 3 + 2] = Math.sin(a) * r;
  }
  const dustGeo = trackGeo(new THREE.BufferGeometry());
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dustMat = trackMat(
    new THREE.PointsMaterial({
      color: initialStage.floorLine,
      size: 0.055,
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
    }),
  );
  const dust = new THREE.Points(dustGeo, dustMat);
  group.add(dust);

  let currentTheme: StageTheme = initialStage.theme;

  return {
    group,
    applyStage: (stage: StageConfig) => {
      const nextTex = createDeckTexture(stage);
      nextTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
      floorMat.map = nextTex;
      floorMat.roughness = stage.theme === 'ice' ? 0.32 : stage.theme === 'harbor' ? 0.48 : stage.theme === 'torii' ? 0.62 : 0.78;
      floorMat.metalness = stage.theme === 'foundry' ? 0.38 : stage.theme === 'ice' ? 0.2 : 0.1;
      floorMat.needsUpdate = true;
      deckTex.dispose();
      deckTex = nextTex;

      outerApronMat.color.set(stage.pillarColor);
      trimMat.color.set(stage.trimColor);
      trimMat.emissive.set(stage.accentGlow);
      capMat.color.set(stage.accentGlow);
      capMat.emissive.set(stage.accentGlow);
      dustMat.color.set(stage.theme === 'foundry' ? '#fb923c' : stage.theme === 'ice' ? '#e0f2fe' : stage.floorLine);

      if (currentTheme !== stage.theme) {
        themeGroups[currentTheme].visible = false;
        themeGroups[stage.theme].visible = true;
        currentTheme = stage.theme;
      }
    },
    update: (time: number) => {
      dust.rotation.y = time * (currentTheme === 'ice' ? 0.065 : currentTheme === 'foundry' ? 0.09 : 0.04);
      trimMat.emissiveIntensity = 0.22 + Math.sin(time * 1.8) * 0.05;
    },
    dispose: () => {
      deckTex.dispose();
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
