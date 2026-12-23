import * as THREE from 'three';
import { FighterPalette, PoseStyle } from './types';

export interface FighterRig {
  root: THREE.Group;
  hips: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  sashA: THREE.Mesh;
  sashB: THREE.Mesh;
  leftShoulder: THREE.Group;
  leftElbow: THREE.Group;
  rightShoulder: THREE.Group;
  rightElbow: THREE.Group;
  leftHip: THREE.Group;
  leftKnee: THREE.Group;
  rightHip: THREE.Group;
  rightKnee: THREE.Group;
  shadowDisc: THREE.Mesh;
  steelGlowMat: THREE.MeshPhysicalMaterial;
  bodyMat: THREE.MeshStandardMaterial;
  accentMat: THREE.MeshStandardMaterial;
  leftHandTip: THREE.Object3D;
  leftWristBase: THREE.Object3D;
  rightHandTip: THREE.Object3D;
  rightWristBase: THREE.Object3D;
  leftFootTip: THREE.Object3D;
  leftAnkleBase: THREE.Object3D;
  rightFootTip: THREE.Object3D;
  rightAnkleBase: THREE.Object3D;
  dispose: () => void;
}

export interface PoseInput {
  time: number;
  state:
    | 'idle'
    | 'walk'
    | 'dash_fwd'
    | 'dash_back'
    | 'crouch_dash'
    | 'sidestep'
    | 'guard'
    | 'crouch'
    | 'attack'
    | 'hitstun'
    | 'blockstun'
    | 'launched'
    | 'knockdown'
    | 'wakeup'
    | 'victory';
  poseStyle: PoseStyle | null;
  moveProgress: number;
  movePhase: 'startup' | 'active' | 'recovery';
  moveSide: number;
  walkDir: number;
  heightOffset: number;
  airSpin: number;
  isSteelActive: boolean;
  isJustFrame?: boolean;
  rimFlashColor?: string | null;
  rimFlashIntensity?: number;
}

function makeRoundedBlock(w: number, h: number, d: number, r = 0.03): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const hw = w / 2 - r;
  const hh = h / 2 - r;
  shape.moveTo(-hw, -hh - r);
  shape.lineTo(hw, -hh - r);
  shape.quadraticCurveTo(hw + r, -hh - r, hw + r, -hh);
  shape.lineTo(hw + r, hh);
  shape.quadraticCurveTo(hw + r, hh + r, hw, hh + r);
  shape.lineTo(-hw, hh + r);
  shape.quadraticCurveTo(-hw - r, hh + r, -hw - r, hh);
  shape.lineTo(-hw - r, -hh);
  shape.quadraticCurveTo(-hw - r, -hh - r, -hw, -hh - r);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: d,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize: Math.min(0.018, r * 0.6),
    bevelThickness: Math.min(0.018, r * 0.6),
  });
  geo.center();
  return geo;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 8, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(0,0,0,0.62)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.28)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createFighterRig(palette: FighterPalette): FighterRig {
  const root = new THREE.Group();
  const s = palette.scale ?? 1.0;
  root.scale.set(s, s, s);

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const bodyMat = trackMat(new THREE.MeshStandardMaterial({ color: palette.bodyMatte, roughness: 0.72, metalness: 0.08 }));
  const accentMat = trackMat(new THREE.MeshStandardMaterial({ color: palette.bodyAccent, roughness: 0.66, metalness: 0.14 }));
  const trimMat = trackMat(new THREE.MeshStandardMaterial({ color: palette.trimColor, roughness: 0.34, metalness: 0.44 }));
  const skinMat = trackMat(new THREE.MeshStandardMaterial({ color: palette.skinTone, roughness: 0.56, metalness: 0.04 }));
  const hairMat = trackMat(new THREE.MeshStandardMaterial({ color: palette.hairColor, roughness: 0.82, metalness: 0.02 }));
  const sashMat = trackMat(new THREE.MeshStandardMaterial({ color: palette.sashColor, roughness: 0.74, metalness: 0.06 }));
  const jointMat = trackMat(new THREE.MeshStandardMaterial({ color: '#18181b', roughness: 0.42, metalness: 0.56 }));
  const steelGlowMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: palette.steelColor,
      metalness: 0.92,
      roughness: 0.22,
      clearcoat: 0.65,
      clearcoatRoughness: 0.18,
      emissive: new THREE.Color(palette.trimColor),
      emissiveIntensity: 0.08,
    }),
  );

  // Soft radial contact shadow flush on ground
  const shadowTex = createContactShadowTexture();
  textures.push(shadowTex);
  const shadowDisc = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(1.38, 1.38)),
    trackMat(new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.74 })),
  );
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = 0.015;
  root.add(shadowDisc);

  const hips = new THREE.Group();
  hips.position.set(0, 0.94, 0);
  root.add(hips);

  const pelvis = new THREE.Mesh(trackGeo(makeRoundedBlock(0.32, 0.17, 0.22, 0.04)), accentMat);
  pelvis.castShadow = true;
  pelvis.receiveShadow = true;
  hips.add(pelvis);

  const belt = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.36, 0.075, 0.26)), sashMat);
  belt.position.set(0, 0.08, 0);
  belt.castShadow = true;
  hips.add(belt);

  const sashA = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.065, 0.34, 0.025)), sashMat);
  sashA.position.set(-0.06, -0.09, 0.145);
  sashA.rotation.z = -0.18;
  sashA.castShadow = true;
  hips.add(sashA);

  const sashB = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.065, 0.28, 0.025)), sashMat);
  sashB.position.set(0.07, -0.06, 0.145);
  sashB.rotation.z = 0.24;
  sashB.castShadow = true;
  hips.add(sashB);

  const torso = new THREE.Group();
  torso.position.set(0, 0.12, 0);
  hips.add(torso);

  const abs = new THREE.Mesh(trackGeo(makeRoundedBlock(0.28, 0.22, 0.2, 0.04)), bodyMat);
  abs.position.set(0, 0.11, 0);
  abs.castShadow = true;
  abs.receiveShadow = true;
  torso.add(abs);

  const chestW = palette.gauntlet === 'heavy' ? 0.47 : palette.gauntlet === 'slim' ? 0.39 : 0.42;
  const chest = new THREE.Mesh(trackGeo(makeRoundedBlock(chestW, 0.3, 0.24, 0.05)), bodyMat);
  chest.position.set(0, 0.34, 0.01);
  chest.castShadow = true;
  chest.receiveShadow = true;
  torso.add(chest);

  const lapelL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.065, 0.3, 0.04)), accentMat);
  lapelL.position.set(-0.08, 0.31, 0.13);
  lapelL.rotation.z = -0.28;
  torso.add(lapelL);

  const lapelR = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.065, 0.3, 0.04)), accentMat);
  lapelR.position.set(0.08, 0.31, 0.13);
  lapelR.rotation.z = 0.28;
  torso.add(lapelR);

  const sternumBadge = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.075, 0.14, 0.04)), trimMat);
  sternumBadge.position.set(0, 0.35, 0.142);
  torso.add(sternumBadge);

  // Head + Unique Silhouette Headgear!
  const head = new THREE.Group();
  head.position.set(0, 0.54, 0.01);
  torso.add(head);

  const neck = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.065, 0.075, 0.1, 10)), skinMat);
  neck.position.set(0, 0.02, 0);
  head.add(neck);

  const skull = new THREE.Mesh(trackGeo(makeRoundedBlock(0.21, 0.24, 0.22, 0.06)), skinMat);
  skull.position.set(0, 0.17, 0.01);
  skull.castShadow = true;
  head.add(skull);

  const eyeLine = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.15, 0.026, 0.025)), jointMat);
  eyeLine.position.set(0, 0.16, 0.125);
  head.add(eyeLine);

  switch (palette.headgear) {
    case 'headband': {
      const hair = new THREE.Mesh(trackGeo(makeRoundedBlock(0.24, 0.13, 0.24, 0.04)), hairMat);
      hair.position.set(0, 0.27, -0.01);
      hair.castShadow = true;
      head.add(hair);
      const band = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.245, 0.046, 0.245)), sashMat);
      band.position.set(0, 0.215, 0.01);
      head.add(band);
      break;
    }
    case 'spiky': {
      const base = new THREE.Mesh(trackGeo(makeRoundedBlock(0.24, 0.11, 0.23, 0.04)), hairMat);
      base.position.set(0, 0.27, 0);
      head.add(base);
      for (let i = -1; i <= 1; i++) {
        const spike = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.055, 0.16, 6)), hairMat);
        spike.position.set(i * 0.07, 0.36, -0.02);
        spike.rotation.x = -0.35;
        spike.rotation.z = -i * 0.25;
        head.add(spike);
      }
      break;
    }
    case 'visor': {
      const hair = new THREE.Mesh(trackGeo(makeRoundedBlock(0.23, 0.12, 0.23, 0.04)), hairMat);
      hair.position.set(0, 0.27, -0.01);
      head.add(hair);
      const visor = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.23, 0.065, 0.08)), trimMat);
      visor.position.set(0, 0.165, 0.105);
      head.add(visor);
      break;
    }
    case 'bun': {
      const hair = new THREE.Mesh(trackGeo(makeRoundedBlock(0.24, 0.12, 0.24, 0.04)), hairMat);
      hair.position.set(0, 0.265, -0.01);
      head.add(hair);
      const bun = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.085, 10, 8)), hairMat);
      bun.position.set(0, 0.33, -0.1);
      head.add(bun);
      const ribbon = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.07, 0.016, 6, 12)), sashMat);
      ribbon.position.set(0, 0.3, -0.07);
      ribbon.rotation.x = Math.PI / 3;
      head.add(ribbon);
      break;
    }
    case 'hood': {
      const hood = new THREE.Mesh(trackGeo(makeRoundedBlock(0.29, 0.29, 0.28, 0.07)), accentMat);
      hood.position.set(0, 0.2, -0.03);
      hood.castShadow = true;
      head.add(hood);
      const mask = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.22, 0.11, 0.14)), trimMat);
      mask.position.set(0, 0.105, 0.065);
      head.add(mask);
      break;
    }
    case 'crown': {
      const hair = new THREE.Mesh(trackGeo(makeRoundedBlock(0.24, 0.12, 0.24, 0.04)), hairMat);
      hair.position.set(0, 0.265, -0.01);
      head.add(hair);
      const rim = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.13, 0.12, 0.055, 8)), trimMat);
      rim.position.set(0, 0.275, 0.01);
      head.add(rim);
      for (let i = -1; i <= 1; i++) {
        const pt = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.035, 0.1, 4)), steelGlowMat);
        pt.position.set(i * 0.075, 0.335, 0.08);
        head.add(pt);
      }
      break;
    }
    case 'helmet': {
      const dome = new THREE.Mesh(trackGeo(makeRoundedBlock(0.26, 0.22, 0.26, 0.07)), steelGlowMat);
      dome.position.set(0, 0.22, -0.005);
      dome.castShadow = true;
      head.add(dome);
      const crest = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.05, 0.1, 0.26)), trimMat);
      crest.position.set(0, 0.34, 0);
      head.add(crest);
      break;
    }
    case 'mask': {
      const hair = new THREE.Mesh(trackGeo(makeRoundedBlock(0.23, 0.12, 0.23, 0.04)), hairMat);
      hair.position.set(0, 0.27, -0.01);
      head.add(hair);
      const mask = new THREE.Mesh(trackGeo(makeRoundedBlock(0.22, 0.13, 0.23, 0.04)), steelGlowMat);
      mask.position.set(0, 0.105, 0.025);
      head.add(mask);
      break;
    }
    case 'mohawk': {
      const crest = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.075, 0.16, 0.26)), sashMat);
      crest.position.set(0, 0.32, 0);
      head.add(crest);
      break;
    }
    case 'cap': {
      const capDome = new THREE.Mesh(trackGeo(makeRoundedBlock(0.24, 0.13, 0.24, 0.05)), accentMat);
      capDome.position.set(0, 0.265, 0);
      head.add(capDome);
      const brim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.22, 0.03, 0.14)), trimMat);
      brim.position.set(0, 0.215, 0.14);
      head.add(brim);
      break;
    }
  }

  // Gauntlet sizing & twin-hand option
  const isTwin = palette.gauntlet === 'twin';
  const gScale = palette.gauntlet === 'heavy' ? 1.24 : palette.gauntlet === 'slim' ? 0.88 : 1.0;

  // Left Arm
  const leftShoulder = new THREE.Group();
  leftShoulder.position.set(-chestW / 2 - 0.08, 0.42, 0);
  torso.add(leftShoulder);

  const lPauldron = new THREE.Mesh(
    trackGeo(isTwin ? makeRoundedBlock(0.15, 0.14, 0.15, 0.04) : new THREE.SphereGeometry(0.095, 10, 8)),
    isTwin ? steelGlowMat : accentMat,
  );
  lPauldron.castShadow = true;
  leftShoulder.add(lPauldron);

  const lUpper = new THREE.Mesh(trackGeo(makeRoundedBlock(0.115, 0.28, 0.115, 0.03)), isTwin ? accentMat : skinMat);
  lUpper.position.set(0, -0.15, 0);
  lUpper.castShadow = true;
  leftShoulder.add(lUpper);

  const leftElbow = new THREE.Group();
  leftElbow.position.set(0, -0.29, 0);
  leftShoulder.add(leftElbow);

  leftElbow.add(new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.06, 8, 8)), jointMat));

  const lForearm = new THREE.Mesh(
    trackGeo(makeRoundedBlock(isTwin ? 0.13 : 0.105, 0.26, isTwin ? 0.13 : 0.105, 0.028)),
    isTwin ? steelGlowMat : bodyMat,
  );
  lForearm.position.set(0, -0.13, 0);
  lForearm.castShadow = true;
  leftElbow.add(lForearm);

  const lFist = new THREE.Mesh(
    trackGeo(makeRoundedBlock(0.12 * gScale, 0.12 * gScale, 0.13 * gScale, 0.03)),
    isTwin ? steelGlowMat : sashMat,
  );
  lFist.position.set(0, -0.29, 0.01);
  lFist.castShadow = true;
  leftElbow.add(lFist);

  const leftWristBase = new THREE.Object3D();
  leftWristBase.position.set(0, -0.14, 0);
  leftElbow.add(leftWristBase);
  const leftHandTip = new THREE.Object3D();
  leftHandTip.position.set(0, -0.36, 0.03);
  leftElbow.add(leftHandTip);

  // Right Arm (Signature STEEL HAND gauntlet)
  const rightShoulder = new THREE.Group();
  rightShoulder.position.set(chestW / 2 + 0.08, 0.42, 0);
  torso.add(rightShoulder);

  const rPauldron = new THREE.Mesh(
    trackGeo(makeRoundedBlock(0.16 * gScale, 0.14 * gScale, 0.16 * gScale, 0.04)),
    steelGlowMat,
  );
  rPauldron.position.set(0.02, 0.02, 0);
  rPauldron.castShadow = true;
  rightShoulder.add(rPauldron);

  const rUpper = new THREE.Mesh(trackGeo(makeRoundedBlock(0.12, 0.28, 0.12, 0.03)), accentMat);
  rUpper.position.set(0, -0.15, 0);
  rUpper.castShadow = true;
  rightShoulder.add(rUpper);

  const rightElbow = new THREE.Group();
  rightElbow.position.set(0, -0.29, 0);
  rightShoulder.add(rightElbow);

  rightElbow.add(new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.062, 8, 8)), jointMat));

  const rightGauntlet = new THREE.Mesh(
    trackGeo(makeRoundedBlock(0.135 * gScale, 0.27, 0.135 * gScale, 0.03)),
    steelGlowMat,
  );
  rightGauntlet.position.set(0, -0.14, 0);
  rightGauntlet.castShadow = true;
  rightElbow.add(rightGauntlet);

  const rKnuckle = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.145 * gScale, 0.042, 0.155 * gScale)),
    trimMat,
  );
  rKnuckle.position.set(0, -0.24, 0.01);
  rightElbow.add(rKnuckle);

  const rFist = new THREE.Mesh(
    trackGeo(makeRoundedBlock(0.135 * gScale, 0.13 * gScale, 0.15 * gScale, 0.03)),
    steelGlowMat,
  );
  rFist.position.set(0, -0.31, 0.015);
  rFist.castShadow = true;
  rightElbow.add(rFist);

  const rightWristBase = new THREE.Object3D();
  rightWristBase.position.set(0, -0.12, 0);
  rightElbow.add(rightWristBase);
  const rightHandTip = new THREE.Object3D();
  rightHandTip.position.set(0, -0.39, 0.04);
  rightElbow.add(rightHandTip);

  // Legs
  const buildLeg = (xSign: -1 | 1) => {
    const hip = new THREE.Group();
    hip.position.set(0.115 * xSign, -0.05, 0);
    hips.add(hip);

    const thigh = new THREE.Mesh(trackGeo(makeRoundedBlock(0.15, 0.42, 0.16, 0.04)), bodyMat);
    thigh.position.set(0, -0.22, 0);
    thigh.castShadow = true;
    thigh.receiveShadow = true;
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.set(0, -0.44, 0);
    hip.add(knee);

    const kneeCap = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.13, 0.1, 0.12)), accentMat);
    kneeCap.position.set(0, 0, 0.04);
    knee.add(kneeCap);

    const shin = new THREE.Mesh(trackGeo(makeRoundedBlock(0.13, 0.4, 0.14, 0.035)), accentMat);
    shin.position.set(0, -0.21, 0);
    shin.castShadow = true;
    knee.add(shin);

    const boot = new THREE.Mesh(trackGeo(makeRoundedBlock(0.135, 0.1, 0.26, 0.03)), trimMat);
    boot.position.set(0, -0.41, 0.055);
    boot.castShadow = true;
    knee.add(boot);

    const ankleBase = new THREE.Object3D();
    ankleBase.position.set(0, -0.22, 0);
    knee.add(ankleBase);
    const footTip = new THREE.Object3D();
    footTip.position.set(0, -0.44, 0.16);
    knee.add(footTip);

    return { hip, knee, ankleBase, footTip };
  };

  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);

  return {
    root,
    hips,
    torso,
    head,
    sashA,
    sashB,
    leftShoulder,
    leftElbow,
    rightShoulder,
    rightElbow,
    leftHip: leftLeg.hip,
    leftKnee: leftLeg.knee,
    rightHip: rightLeg.hip,
    rightKnee: rightLeg.knee,
    shadowDisc,
    steelGlowMat,
    bodyMat,
    accentMat,
    leftHandTip,
    leftWristBase,
    rightHandTip,
    rightWristBase,
    leftFootTip: leftLeg.footTip,
    leftAnkleBase: leftLeg.ankleBase,
    rightFootTip: rightLeg.footTip,
    rightAnkleBase: rightLeg.ankleBase,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
    },
  };
}

function setPoseDefaults(rig: FighterRig, t: number) {
  const breathe = Math.sin(t * 4.2);
  rig.hips.position.set(0, 0.91 + breathe * 0.016, 0);
  rig.hips.rotation.set(0, -0.32, 0);
  rig.torso.rotation.set(0.08 + breathe * 0.02, 0.14, 0);
  rig.head.rotation.set(-0.04, 0.18, 0);

  rig.leftShoulder.rotation.set(-0.78, 0.25, 0.26);
  rig.leftElbow.rotation.set(-1.35, 0, 0);

  rig.rightShoulder.rotation.set(-0.92, -0.25, -0.28);
  rig.rightElbow.rotation.set(-1.42, 0, 0);

  rig.leftHip.rotation.set(-0.28, 0.08, -0.08);
  rig.leftKnee.rotation.set(0.38, 0, 0);

  rig.rightHip.rotation.set(0.18, -0.08, 0.08);
  rig.rightKnee.rotation.set(0.28, 0, 0);

  rig.sashA.rotation.x = Math.sin(t * 3.8) * 0.14;
  rig.sashB.rotation.x = Math.sin(t * 3.4 + 1.2) * 0.18;
}

export function applyFighterPose(rig: FighterRig, p: PoseInput): void {
  setPoseDefaults(rig, p.time);
  rig.steelGlowMat.emissiveIntensity = p.isJustFrame ? 1.85 : p.isSteelActive ? 1.05 : 0.08;

  if (p.rimFlashColor && (p.rimFlashIntensity ?? 0) > 0.01) {
    rig.bodyMat.emissive.set(p.rimFlashColor);
    rig.bodyMat.emissiveIntensity = (p.rimFlashIntensity ?? 0) * 0.55;
    rig.accentMat.emissive.set(p.rimFlashColor);
    rig.accentMat.emissiveIntensity = (p.rimFlashIntensity ?? 0) * 0.45;
  } else {
    rig.bodyMat.emissiveIntensity = 0;
    rig.accentMat.emissiveIntensity = 0;
  }

  const sScale = Math.max(0.45, 1 - p.heightOffset * 0.22);
  rig.shadowDisc.scale.set(sScale, sScale, 1);

  if (p.state === 'walk') {
    const stride = Math.sin(p.time * 12) * p.walkDir;
    rig.hips.position.y = 0.9 + Math.abs(Math.sin(p.time * 12)) * 0.035;
    rig.leftHip.rotation.x = -0.15 + stride * 0.42;
    rig.leftKnee.rotation.x = 0.24 + Math.max(0, stride * 0.22);
    rig.rightHip.rotation.x = -0.15 - stride * 0.42;
    rig.rightKnee.rotation.x = 0.24 + Math.max(0, -stride * 0.22);
    rig.torso.rotation.x = p.walkDir > 0 ? 0.16 : 0.02;
  } else if (p.state === 'dash_fwd') {
    rig.hips.position.y = 0.84;
    rig.torso.rotation.x = 0.34;
    rig.leftHip.rotation.x = -0.68;
    rig.leftKnee.rotation.x = 0.72;
    rig.rightHip.rotation.x = 0.42;
    rig.rightKnee.rotation.x = 0.25;
  } else if (p.state === 'crouch_dash') {
    rig.hips.position.y = 0.62;
    rig.torso.rotation.set(0.48, -0.22, 0);
    rig.head.rotation.set(-0.34, 0.2, 0);
    rig.leftHip.rotation.set(-0.98, 0.12, -0.1);
    rig.leftKnee.rotation.set(1.25, 0, 0);
    rig.rightHip.rotation.set(0.42, -0.12, 0.1);
    rig.rightKnee.rotation.set(0.75, 0, 0);
    rig.rightShoulder.rotation.set(-0.42, -0.2, -0.35);
    rig.rightElbow.rotation.set(-1.15, 0, 0);
  } else if (p.state === 'dash_back') {
    rig.hips.position.y = 0.84;
    rig.torso.rotation.x = -0.22;
    rig.leftHip.rotation.x = 0.35;
    rig.rightHip.rotation.x = -0.58;
    rig.rightKnee.rotation.x = 0.6;
  } else if (p.state === 'sidestep') {
    rig.hips.rotation.y = p.moveSide * 0.38;
    rig.hips.position.y = 0.86;
    rig.torso.rotation.z = -p.moveSide * 0.26;
    rig.leftHip.rotation.z = -p.moveSide * 0.22;
    rig.rightHip.rotation.z = -p.moveSide * 0.22;
  } else if (p.state === 'guard') {
    rig.torso.rotation.set(0.14, -0.05, 0);
    rig.leftShoulder.rotation.set(-1.35, 0.38, 0.34);
    rig.leftElbow.rotation.set(-1.65, 0, 0);
    rig.rightShoulder.rotation.set(-1.35, -0.38, -0.34);
    rig.rightElbow.rotation.set(-1.65, 0, 0);
  } else if (p.state === 'crouch') {
    rig.hips.position.y = 0.56;
    rig.torso.rotation.set(0.28, -0.1, 0);
    rig.head.rotation.set(-0.2, 0.1, 0);
    rig.leftHip.rotation.set(-1.05, 0.15, -0.15);
    rig.leftKnee.rotation.set(1.55, 0, 0);
    rig.rightHip.rotation.set(-0.85, -0.15, 0.15);
    rig.rightKnee.rotation.set(1.38, 0, 0);
    rig.leftShoulder.rotation.set(-1.18, 0.35, 0.3);
    rig.rightShoulder.rotation.set(-1.18, -0.35, -0.3);
  } else if (p.state === 'hitstun') {
    rig.hips.position.y = 0.87;
    rig.torso.rotation.set(-0.34, -0.25, 0.12);
    rig.head.rotation.set(-0.38, 0.2, 0);
    rig.leftShoulder.rotation.set(-0.4, 0.1, 0.65);
    rig.rightShoulder.rotation.set(-0.5, -0.1, -0.75);
  } else if (p.state === 'blockstun') {
    rig.hips.position.y = 0.85;
    rig.torso.rotation.set(-0.14, 0, 0);
    rig.leftShoulder.rotation.set(-1.42, 0.44, 0.42);
    rig.leftElbow.rotation.set(-1.75, 0, 0);
    rig.rightShoulder.rotation.set(-1.42, -0.44, -0.42);
    rig.rightElbow.rotation.set(-1.75, 0, 0);
  } else if (p.state === 'launched') {
    rig.hips.position.y = 0.92 + p.heightOffset;
    rig.hips.rotation.x = -1.25 - p.airSpin;
    rig.torso.rotation.x = -0.3;
    rig.leftShoulder.rotation.set(-0.3, 0, 1.15);
    rig.rightShoulder.rotation.set(-0.3, 0, -1.15);
    rig.leftHip.rotation.x = -0.45;
    rig.leftKnee.rotation.x = 0.55;
    rig.rightHip.rotation.x = -0.2;
    rig.rightKnee.rotation.x = 0.25;
  } else if (p.state === 'knockdown') {
    rig.hips.position.y = 0.19;
    rig.hips.rotation.set(-Math.PI / 2, 0, 0);
    rig.torso.rotation.set(0.05, 0, 0);
    rig.head.rotation.set(0.28, 0, 0);
    rig.leftShoulder.rotation.set(0, 0, 1.25);
    rig.rightShoulder.rotation.set(0, 0, -1.15);
    rig.leftKnee.rotation.x = 0.35;
    rig.rightKnee.rotation.x = 0.22;
  } else if (p.state === 'wakeup') {
    const k = p.moveProgress;
    rig.hips.position.y = 0.22 + k * 0.68;
    rig.hips.rotation.set(-(1 - k) * 1.4, -0.25 * k, 0);
    rig.leftKnee.rotation.x = 0.9 * (1 - k) + 0.35 * k;
    rig.rightKnee.rotation.x = 0.8 * (1 - k) + 0.28 * k;
  } else if (p.state === 'victory') {
    rig.hips.position.y = 0.94;
    rig.rightShoulder.rotation.set(-2.55, 0, -0.2);
    rig.rightElbow.rotation.set(-0.22, 0, 0);
    rig.leftShoulder.rotation.set(-0.55, 0.2, 0.38);
  } else if (p.state === 'attack' && p.poseStyle) {
    let ext = 0;
    if (p.movePhase === 'startup') ext = -0.35 * Math.sin(p.moveProgress * Math.PI);
    else if (p.movePhase === 'active') ext = 1.0;
    else ext = Math.max(0, 1 - p.moveProgress * 1.35);

    switch (p.poseStyle) {
      case 'jab':
        rig.hips.rotation.y = 0.18 * ext;
        rig.torso.rotation.y = 0.42 * ext;
        rig.leftShoulder.rotation.set(-1.55 * ext - 0.5 * (1 - ext), 0.1, 0.1);
        rig.leftElbow.rotation.set(-0.08 * ext - 1.2 * (1 - ext), 0, 0);
        rig.torso.rotation.x = 0.18 * ext;
        break;
      case 'cross':
        rig.hips.rotation.y = -0.45 * ext;
        rig.torso.rotation.y = -0.68 * ext;
        rig.torso.rotation.x = 0.25 * ext;
        rig.rightShoulder.rotation.set(-1.6 * ext - 0.6 * (1 - ext), -0.05, -0.08);
        rig.rightElbow.rotation.set(-0.06 * ext - 1.3 * (1 - ext), 0, 0);
        break;
      case 'hook':
        rig.hips.rotation.y = 0.35 * ext;
        rig.torso.rotation.y = 0.62 * ext;
        rig.torso.rotation.x = 0.22 * ext;
        rig.leftShoulder.rotation.set(-1.35, -0.65 * ext, 0.35);
        rig.leftElbow.rotation.set(-0.95, 0, 0);
        rig.hips.position.y = 0.85;
        break;
      case 'straight_heavy':
        rig.hips.position.y = 0.86;
        rig.hips.rotation.y = -0.62 * ext;
        rig.torso.rotation.y = -0.84 * ext;
        rig.torso.rotation.x = 0.32 * ext;
        rig.rightShoulder.rotation.set(-1.54, -0.1, -0.06);
        rig.rightElbow.rotation.set(-0.05, 0, 0);
        rig.leftHip.rotation.x = -0.58;
        rig.rightHip.rotation.x = 0.45;
        break;
      case 'backfist':
        rig.hips.rotation.y = p.moveProgress * Math.PI * 0.9;
        rig.torso.rotation.y = -0.55 * ext;
        rig.rightShoulder.rotation.set(-1.45, 0.55 * ext, -0.65);
        rig.rightElbow.rotation.set(-0.22, 0, 0);
        break;
      case 'uppercut':
        rig.hips.position.y = p.movePhase === 'startup' ? 0.64 : 0.98 + 0.12 * ext;
        rig.torso.rotation.set(-0.22 * ext + 0.28 * (1 - ext), -0.65 * ext, -0.12 * ext);
        rig.rightShoulder.rotation.set(-2.35 * ext - 0.3 * (1 - ext), -0.25, -0.15);
        rig.rightElbow.rotation.set(-0.35 * ext - 1.2 * (1 - ext), 0, 0);
        break;
      case 'knee_strike':
        rig.hips.position.y = 0.94 + 0.08 * ext;
        rig.torso.rotation.x = -0.12 * ext;
        rig.rightHip.rotation.set(-1.48 * ext, 0, 0);
        rig.rightKnee.rotation.set(1.85 * ext, 0, 0);
        break;
      case 'high_kick':
        rig.hips.position.y = 0.92;
        rig.torso.rotation.z = -0.32 * ext;
        rig.rightHip.rotation.set(-1.68 * ext, 0, 0.25 * ext);
        rig.rightKnee.rotation.set(0.08, 0, 0);
        break;
      case 'roundhouse':
        rig.hips.rotation.y = -0.55 * ext;
        rig.torso.rotation.z = -0.44 * ext;
        rig.leftHip.rotation.set(-1.55 * ext, 0, -0.55 * ext);
        rig.leftKnee.rotation.set(0.1, 0, 0);
        break;
      case 'spin_kick':
        rig.hips.rotation.y = p.moveProgress * Math.PI * 2;
        rig.hips.position.y = 0.96;
        rig.torso.rotation.z = -0.42 * ext;
        rig.rightHip.rotation.set(-1.62 * ext, 0, 0.72 * ext);
        rig.rightKnee.rotation.set(0.08, 0, 0);
        break;
      case 'low_sweep':
        rig.hips.position.y = 0.62;
        rig.torso.rotation.set(0.32, 0.35 * ext, 0);
        rig.rightHip.rotation.set(-1.35 * ext, -0.45 * ext, 0.35 * ext);
        rig.rightKnee.rotation.set(0.15, 0, 0);
        rig.leftHip.rotation.set(-0.9, 0, 0);
        rig.leftKnee.rotation.set(1.25, 0, 0);
        break;
      case 'low_poke':
        rig.hips.position.y = 0.66;
        rig.torso.rotation.set(0.28, -0.15 * ext, 0);
        rig.rightHip.rotation.set(-1.12 * ext, 0, 0);
        rig.rightKnee.rotation.set(0.35, 0, 0);
        rig.leftHip.rotation.set(-0.78, 0, 0);
        rig.leftKnee.rotation.set(1.1, 0, 0);
        break;
      case 'throw_grab':
        rig.torso.rotation.x = 0.36 * ext;
        rig.leftShoulder.rotation.set(-1.58 * ext, 0.2, 0.12);
        rig.leftElbow.rotation.set(-0.16, 0, 0);
        rig.rightShoulder.rotation.set(-1.58 * ext, -0.2, -0.12);
        rig.rightElbow.rotation.set(-0.16, 0, 0);
        break;
    }
  }
}
