import * as THREE from 'three';
import { VehicleType, WeaponId } from './types';

export interface CharacterRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  headGroup: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  weaponMeshes: Record<WeaponId, THREE.Object3D | null>;
  muzzleFlash: THREE.Mesh;
  shadowPlane: THREE.Mesh;
  setWeapon: (w: WeaponId) => void;
  animate: (params: {
    dt: number;
    elapsed: number;
    speed: number;
    sprinting: boolean;
    grounded: boolean;
    inVehicle: boolean;
    isMoto: boolean;
    aiming: boolean;
    muzzleTimer: number;
  }) => void;
}

export interface CharacterOptions {
  shirtColor: number;
  pantsColor: number;
  skinColor?: number;
  hairColor?: number;
  isPolice?: boolean;
  isHero?: boolean;
  shadowTexture: THREE.Texture;
}

export function createCharacterModel(opts: CharacterOptions): CharacterRig {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  bodyPivot.position.y = 0.88; // hip height above ground (feet touch y=0)
  root.add(bodyPivot);

  const skinMat = new THREE.MeshStandardMaterial({
    color: opts.skinColor ?? 0xd8a384,
    roughness: 0.62,
    metalness: 0.02,
  });
  const shirtMat = new THREE.MeshStandardMaterial({
    color: opts.shirtColor,
    roughness: 0.78,
    metalness: 0.05,
  });
  const pantsMat = new THREE.MeshStandardMaterial({
    color: opts.pantsColor,
    roughness: 0.84,
    metalness: 0.04,
  });
  const shoeMat = new THREE.MeshStandardMaterial({
    color: 0x18191e,
    roughness: 0.55,
    metalness: 0.15,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: opts.hairColor ?? 0x1e1815,
    roughness: 0.85,
    metalness: 0.04,
  });
  const metalAccentMat = new THREE.MeshStandardMaterial({
    color: 0xd4af37,
    roughness: 0.25,
    metalness: 0.9,
  });

  // 1. Pelvis / Waist + Belt
  const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.15, 0.22), pantsMat);
  pelvis.position.y = 0.03;
  pelvis.castShadow = true;
  bodyPivot.add(pelvis);

  const belt = new THREE.Mesh(
    new THREE.BoxGeometry(0.375, 0.045, 0.235),
    new THREE.MeshStandardMaterial({ color: 0x151518, roughness: 0.45, metalness: 0.2 }),
  );
  belt.position.y = 0.095;
  bodyPivot.add(belt);

  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.048, 0.02), metalAccentMat);
  buckle.position.set(0, 0.095, 0.12);
  bodyPivot.add(buckle);

  // 2. Sculpted Torso (Beveled Extrude chest + shirt collar)
  const torsoShape = new THREE.Shape();
  torsoShape.moveTo(-0.18, 0);
  torsoShape.lineTo(0.18, 0);
  torsoShape.lineTo(0.22, 0.44);
  torsoShape.lineTo(-0.22, 0.44);
  torsoShape.closePath();

  const torsoGeo = new THREE.ExtrudeGeometry(torsoShape, {
    depth: 0.2,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.025,
    bevelSegments: 2,
  });
  torsoGeo.translate(0, 0, -0.1);
  const torso = new THREE.Mesh(torsoGeo, shirtMat);
  torso.position.y = 0.11;
  torso.castShadow = true;
  torso.receiveShadow = true;
  bodyPivot.add(torso);

  if (opts.isHero) {
    // Miami vice open-collar undershirt + gold chain accent
    const innerTee = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.34, 0.23),
      new THREE.MeshStandardMaterial({ color: 0xf4f4f6, roughness: 0.85, metalness: 0.02 }),
    );
    innerTee.position.set(0, 0.32, 0.015);
    bodyPivot.add(innerTee);
  } else if (opts.isPolice) {
    // Police badge on chest
    const badge = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.015, 6), metalAccentMat);
    badge.rotation.x = Math.PI / 2;
    badge.position.set(0.1, 0.42, 0.13);
    bodyPivot.add(badge);
  }

  // 3. Head + Neck + Hair/Cap + Sunglasses
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.59, 0);
  bodyPivot.add(headGroup);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.07, 0.1, 10), skinMat);
  neck.position.y = 0.03;
  headGroup.add(neck);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.125, 16, 14), skinMat);
  head.scale.set(0.92, 1.08, 0.98);
  head.position.y = 0.17;
  head.castShadow = true;
  headGroup.add(head);

  if (opts.isPolice) {
    const capCrown = new THREE.Mesh(
      new THREE.CylinderGeometry(0.132, 0.122, 0.08, 14),
      new THREE.MeshStandardMaterial({ color: 0x152238, roughness: 0.7, metalness: 0.1 }),
    );
    capCrown.position.y = 0.255;
    headGroup.add(capCrown);
    const visor = new THREE.Mesh(
      new THREE.BoxGeometry(0.19, 0.018, 0.12),
      new THREE.MeshStandardMaterial({ color: 0x0b0e14, roughness: 0.25, metalness: 0.4 }),
    );
    visor.position.set(0, 0.22, 0.11);
    visor.rotation.x = 0.15;
    headGroup.add(visor);
  } else {
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.58), hairMat);
    hair.position.set(0, 0.185, -0.01);
    hair.rotation.x = -0.18;
    headGroup.add(hair);
  }

  if (opts.isHero || opts.isPolice) {
    const glassesMat = new THREE.MeshPhysicalMaterial({
      color: 0x0a0d12,
      roughness: 0.1,
      metalness: 0.85,
      clearcoat: 1.0,
    });
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.036, 0.04), glassesMat);
    bridge.position.set(0, 0.185, 0.112);
    headGroup.add(bridge);
  }

  // 4. Arms (Left + Right with Shoulder Pivots)
  const buildArm = (side: -1 | 1): { group: THREE.Group; handAnchor: THREE.Group } => {
    const armGroup = new THREE.Group();
    armGroup.position.set(side * 0.26, 0.52, 0);

    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.052, 0.24, 10), shirtMat);
    sleeve.position.y = -0.11;
    sleeve.castShadow = true;
    armGroup.add(sleeve);

    const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.038, 0.24, 10), skinMat);
    forearm.position.y = -0.33;
    forearm.castShadow = true;
    armGroup.add(forearm);

    const handAnchor = new THREE.Group();
    handAnchor.position.set(0, -0.46, 0.02);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 8), skinMat);
    handAnchor.add(hand);
    armGroup.add(handAnchor);

    bodyPivot.add(armGroup);
    return { group: armGroup, handAnchor };
  };

  const leftArmObj = buildArm(-1);
  const rightArmObj = buildArm(1);

  // 5. Weapons mounted on Right Hand
  const gunSteelMat = new THREE.MeshStandardMaterial({
    color: 0x20242c,
    roughness: 0.3,
    metalness: 0.88,
  });
  const gunGripMat = new THREE.MeshStandardMaterial({
    color: 0x161616,
    roughness: 0.8,
    metalness: 0.1,
  });

  // Pistol
  const pistolGroup = new THREE.Group();
  const pSlide = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.045, 0.19), gunSteelMat);
  pSlide.position.set(0, 0.02, 0.08);
  const pGrip = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.095, 0.042), gunGripMat);
  pGrip.position.set(0, -0.04, 0.01);
  pGrip.rotation.x = 0.22;
  pistolGroup.add(pSlide, pGrip);
  pistolGroup.rotation.x = Math.PI / 2;
  pistolGroup.visible = false;
  rightArmObj.handAnchor.add(pistolGroup);

  // SMG
  const smgGroup = new THREE.Group();
  const sBody = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.068, 0.28), gunSteelMat);
  sBody.position.set(0, 0.02, 0.11);
  const sBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.14, 8), gunSteelMat);
  sBarrel.rotation.x = Math.PI / 2;
  sBarrel.position.set(0, 0.024, 0.28);
  const sMag = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.15, 0.04), gunGripMat);
  sMag.position.set(0, -0.07, 0.12);
  smgGroup.add(sBody, sBarrel, sMag);
  smgGroup.rotation.x = Math.PI / 2;
  smgGroup.visible = false;
  rightArmObj.handAnchor.add(smgGroup);

  // Carbine Rifle
  const rifleGroup = new THREE.Group();
  const rReceiver = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.075, 0.34), gunSteelMat);
  rReceiver.position.set(0, 0.025, 0.12);
  const rBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.28, 8), gunSteelMat);
  rBarrel.rotation.x = Math.PI / 2;
  rBarrel.position.set(0, 0.032, 0.38);
  const rStock = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.08, 0.18), gunGripMat);
  rStock.position.set(0, 0.01, -0.1);
  const rMag = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.14, 0.05), gunGripMat);
  rMag.position.set(0, -0.06, 0.16);
  rMag.rotation.x = -0.18;
  rifleGroup.add(rReceiver, rBarrel, rStock, rMag);
  rifleGroup.rotation.x = Math.PI / 2;
  rifleGroup.visible = false;
  rightArmObj.handAnchor.add(rifleGroup);

  const muzzleFlash = new THREE.Mesh(
    new THREE.SphereGeometry(0.08, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.92 }),
  );
  muzzleFlash.position.set(0, -0.45, 0.05);
  muzzleFlash.visible = false;
  rightArmObj.group.add(muzzleFlash);

  // 6. Legs (Left + Right Hip Pivots down to y = 0)
  const buildLeg = (side: -1 | 1): THREE.Group => {
    const legGroup = new THREE.Group();
    legGroup.position.set(side * 0.1, -0.02, 0);

    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.064, 0.42, 10), pantsMat);
    thigh.position.y = -0.21;
    thigh.castShadow = true;
    legGroup.add(thigh);

    const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.05, 0.4, 10), pantsMat);
    shin.position.y = -0.6;
    shin.castShadow = true;
    legGroup.add(shin);

    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.08, 0.22), shoeMat);
    shoe.position.set(0, -0.82, 0.045);
    shoe.castShadow = true;
    legGroup.add(shoe);

    bodyPivot.add(legGroup);
    return legGroup;
  };

  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);

  // 7. Radial Contact Shadow Plane
  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(1.1, 1.1),
    new THREE.MeshBasicMaterial({
      map: opts.shadowTexture,
      transparent: true,
      depthWrite: false,
      opacity: 0.55,
    }),
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.02;
  root.add(shadowPlane);

  const weaponMeshes: Record<WeaponId, THREE.Object3D | null> = {
    fists: null,
    pistol: pistolGroup,
    smg: smgGroup,
    rifle: rifleGroup,
  };

  let walkPhase = 0;

  return {
    root,
    bodyPivot,
    headGroup,
    leftArm: leftArmObj.group,
    rightArm: rightArmObj.group,
    leftLeg,
    rightLeg,
    weaponMeshes,
    muzzleFlash,
    shadowPlane,
    setWeapon: (w: WeaponId) => {
      (Object.keys(weaponMeshes) as WeaponId[]).forEach((k) => {
        const m = weaponMeshes[k];
        if (m) m.visible = k === w;
      });
    },
    animate: ({ dt, elapsed, speed, sprinting, grounded, inVehicle, isMoto, aiming, muzzleTimer }) => {
      if (inVehicle) {
        shadowPlane.visible = false;
        if (isMoto) {
          bodyPivot.position.y = 0.62;
          bodyPivot.rotation.x = 0.22;
          leftLeg.rotation.x = -0.75;
          rightLeg.rotation.x = -0.75;
          leftLeg.rotation.z = -0.25;
          rightLeg.rotation.z = 0.25;
          leftArmObj.group.rotation.x = -0.85;
          rightArmObj.group.rotation.x = -0.85;
        } else {
          bodyPivot.position.y = 0.42;
          bodyPivot.rotation.x = -0.06;
          leftLeg.rotation.x = -1.35;
          rightLeg.rotation.x = -1.35;
          leftLeg.rotation.z = 0;
          rightLeg.rotation.z = 0;
          leftArmObj.group.rotation.x = -0.95;
          rightArmObj.group.rotation.x = -0.95;
        }
        muzzleFlash.visible = false;
        return;
      }

      shadowPlane.visible = true;
      leftLeg.rotation.z = 0;
      rightLeg.rotation.z = 0;

      if (!grounded) {
        // Jump pose
        bodyPivot.position.y = 0.88;
        bodyPivot.rotation.x = 0.08;
        leftLeg.rotation.x = -0.45;
        rightLeg.rotation.x = 0.35;
        leftArmObj.group.rotation.x = -0.5;
        rightArmObj.group.rotation.x = aiming ? -1.45 : 0.4;
      } else if (speed > 0.35) {
        const freq = sprinting ? 13.5 : 8.5;
        walkPhase += dt * freq;
        const swing = sprinting ? 0.85 : 0.52;
        leftLeg.rotation.x = Math.sin(walkPhase) * swing;
        rightLeg.rotation.x = -Math.sin(walkPhase) * swing;
        leftArmObj.group.rotation.x = -Math.sin(walkPhase) * (swing * 0.78);
        rightArmObj.group.rotation.x = aiming ? -1.48 : Math.sin(walkPhase) * (swing * 0.78);
        bodyPivot.position.y = 0.88 + Math.abs(Math.cos(walkPhase)) * (sprinting ? 0.055 : 0.028);
        bodyPivot.rotation.x = sprinting ? 0.14 : 0.05;
      } else {
        // Subtle idle breathing
        const breathe = Math.sin(elapsed * 2.1) * 0.015;
        bodyPivot.position.y = 0.88 + breathe;
        bodyPivot.rotation.x = THREE.MathUtils.damp(bodyPivot.rotation.x, 0, 10, dt);
        leftLeg.rotation.x = THREE.MathUtils.damp(leftLeg.rotation.x, 0, 10, dt);
        rightLeg.rotation.x = THREE.MathUtils.damp(rightLeg.rotation.x, 0, 10, dt);
        leftArmObj.group.rotation.x = THREE.MathUtils.damp(leftArmObj.group.rotation.x, 0, 10, dt);
        rightArmObj.group.rotation.x = THREE.MathUtils.damp(
          rightArmObj.group.rotation.x,
          aiming ? -1.48 : 0,
          14,
          dt,
        );
      }

      if (muzzleTimer > 0) {
        muzzleFlash.visible = true;
        muzzleFlash.scale.setScalar(0.8 + Math.random() * 0.6);
      } else {
        muzzleFlash.visible = false;
      }
    },
  };
}

export interface VehicleRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  frontWheels: THREE.Group[];
  allWheels: THREE.Group[];
  headlightMat: THREE.MeshStandardMaterial;
  taillightMat: THREE.MeshStandardMaterial;
  sirenRedMat?: THREE.MeshStandardMaterial;
  sirenBlueMat?: THREE.MeshStandardMaterial;
  sirenLight?: THREE.PointLight;
  headlightSpot?: THREE.SpotLight;
  shadowPlane: THREE.Mesh;
  width: number;
  length: number;
  seatOffset: THREE.Vector3;
}

function createWheel(radius: number, width: number): THREE.Group {
  const wheelGroup = new THREE.Group();
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x141518,
    roughness: 0.85,
    metalness: 0.08,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0xd0d6e0,
    roughness: 0.2,
    metalness: 0.92,
  });
  const brakeMat = new THREE.MeshStandardMaterial({
    color: 0xdc2626,
    roughness: 0.4,
    metalness: 0.6,
  });

  const tire = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, 20), tireMat);
  tire.rotation.z = Math.PI / 2;
  tire.castShadow = true;
  wheelGroup.add(tire);

  const rim = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.62, radius * 0.62, width + 0.012, 12), rimMat);
  rim.rotation.z = Math.PI / 2;
  wheelGroup.add(rim);

  const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.22, radius * 0.22, width + 0.025, 8), brakeMat);
  hub.rotation.z = Math.PI / 2;
  wheelGroup.add(hub);

  return wheelGroup;
}

export function createVehicleModel(
  type: VehicleType,
  paintColor: number,
  shadowTexture: THREE.Texture,
  enableHeadlightSpot = false,
): VehicleRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const bodyPaint = new THREE.MeshPhysicalMaterial({
    color: type === 'police' ? 0xf8fafc : paintColor,
    metalness: 0.72,
    roughness: 0.22,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
  });
  const darkTrim = new THREE.MeshStandardMaterial({
    color: 0x15171c,
    roughness: 0.74,
    metalness: 0.14,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0e1824,
    roughness: 0.06,
    metalness: 0.15,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.84,
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xe5e7eb,
    roughness: 0.15,
    metalness: 0.95,
  });
  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xfff8e7,
    emissive: 0xfff3c4,
    emissiveIntensity: 0.6,
    roughness: 0.2,
  });
  const taillightMat = new THREE.MeshStandardMaterial({
    color: 0xdc2626,
    emissive: 0xef4444,
    emissiveIntensity: 0.65,
    roughness: 0.25,
  });

  if (type === 'moto') {
    // Composite Superbike ("PCJ-600 Vice")
    const wheelR = 0.34;
    const frontPivot = new THREE.Group();
    frontPivot.position.set(0, wheelR, 0.78);
    const frontWheel = createWheel(wheelR, 0.14);
    frontPivot.add(frontWheel);
    root.add(frontPivot);

    const rearPivot = new THREE.Group();
    rearPivot.position.set(0, wheelR, -0.74);
    const rearWheel = createWheel(wheelR, 0.18);
    rearPivot.add(rearWheel);
    root.add(rearPivot);

    // Frame + Engine block
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.32, 1.05), darkTrim);
    frame.position.set(0, 0.56, 0.02);
    frame.castShadow = true;
    bodyGroup.add(frame);

    // Sculpted Fuel Tank & Fairing
    const tank = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.24, 0.55), bodyPaint);
    tank.position.set(0, 0.82, 0.24);
    tank.rotation.x = 0.15;
    tank.castShadow = true;
    bodyGroup.add(tank);

    const cowl = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.34, 0.48), bodyPaint);
    cowl.position.set(0, 0.8, 0.64);
    cowl.rotation.x = -0.35;
    cowl.castShadow = true;
    bodyGroup.add(cowl);

    const windscreen = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.22, 0.05), glassMat);
    windscreen.position.set(0, 1.02, 0.56);
    windscreen.rotation.x = -0.65;
    bodyGroup.add(windscreen);

    // Seat + Tail
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.12, 0.62), darkTrim);
    seat.position.set(0, 0.78, -0.35);
    seat.rotation.x = -0.14;
    bodyGroup.add(seat);

    // Forks & Handlebars
    const fork = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.03, 0.72, 8), chromeMat);
    fork.position.set(0, 0.66, 0.68);
    fork.rotation.x = -0.32;
    bodyGroup.add(fork);

    const bars = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.72, 8), chromeMat);
    bars.rotation.z = Math.PI / 2;
    bars.position.set(0, 0.96, 0.52);
    bodyGroup.add(bars);

    // Headlight + Tail
    const headLight = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.11, 0.06), headlightMat);
    headLight.position.set(0, 0.78, 0.88);
    bodyGroup.add(headLight);

    const tailLight = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.06, 0.06), taillightMat);
    tailLight.position.set(0, 0.82, -0.68);
    bodyGroup.add(tailLight);

    // Exhaust
    const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.58, 10), chromeMat);
    exhaust.rotation.x = Math.PI / 2 - 0.16;
    exhaust.position.set(0.19, 0.42, -0.42);
    bodyGroup.add(exhaust);

    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(1.1, 2.2),
      new THREE.MeshBasicMaterial({ map: shadowTexture, transparent: true, depthWrite: false, opacity: 0.6 }),
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = 0.025;
    root.add(shadowPlane);

    let headlightSpot: THREE.SpotLight | undefined;
    if (enableHeadlightSpot) {
      headlightSpot = new THREE.SpotLight(0xfff5d6, 0, 42, Math.PI / 5, 0.55, 1.5);
      headlightSpot.position.set(0, 0.8, 0.9);
      headlightSpot.target.position.set(0, 0.1, 14);
      bodyGroup.add(headlightSpot);
      bodyGroup.add(headlightSpot.target);
    }

    return {
      root,
      bodyGroup,
      frontWheels: [frontPivot],
      allWheels: [frontWheel, rearWheel],
      headlightMat,
      taillightMat,
      headlightSpot,
      shadowPlane,
      width: 0.9,
      length: 2.1,
      seatOffset: new THREE.Vector3(0, 0.2, -0.15),
    };
  }

  // 4-wheel Cars (Supercar, Sports, Muscle, Police)
  const isSuper = type === 'supercar';
  const isPolice = type === 'police';
  const length = isSuper ? 4.45 : 4.55;
  const width = isSuper ? 2.02 : 1.96;
  const wheelR = isSuper ? 0.36 : 0.38;
  const wheelW = 0.27;
  const halfW = width * 0.5 - 0.11;
  const frontZ = length * 0.31;
  const rearZ = -length * 0.31;

  // Sculpted side-profile silhouette via ExtrudeGeometry
  const sideProfile = new THREE.Shape();
  const hl = length * 0.5;
  sideProfile.moveTo(-hl, 0.24);
  sideProfile.lineTo(hl - 0.15, 0.22);
  sideProfile.lineTo(hl, 0.45);
  sideProfile.lineTo(hl - 0.35, isSuper ? 0.68 : 0.78);
  sideProfile.lineTo(0.85, isSuper ? 0.78 : 0.88); // Hood
  sideProfile.lineTo(0.25, isSuper ? 1.16 : 1.32); // Windshield
  sideProfile.lineTo(-0.85, isSuper ? 1.16 : 1.32); // Roof
  sideProfile.lineTo(-hl + 0.18, isSuper ? 0.86 : 0.95); // Rear deck
  sideProfile.lineTo(-hl, 0.72);
  sideProfile.closePath();

  const bodyGeo = new THREE.ExtrudeGeometry(sideProfile, {
    depth: width - 0.16,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.05,
    bevelSegments: 2,
  });
  // Extrude is in X-Y plane along +Z; rotate so X profile becomes Z forward-back!
  bodyGeo.translate(0, 0, -(width - 0.16) * 0.5);
  bodyGeo.rotateY(-Math.PI / 2);

  const mainChassis = new THREE.Mesh(bodyGeo, bodyPaint);
  mainChassis.castShadow = true;
  mainChassis.receiveShadow = true;
  bodyGroup.add(mainChassis);

  // Underbody skirt & carbon splitter
  const underbody = new THREE.Mesh(new THREE.BoxGeometry(width - 0.06, 0.14, length - 0.08), darkTrim);
  underbody.position.y = 0.25;
  bodyGroup.add(underbody);

  const frontSplitter = new THREE.Mesh(new THREE.BoxGeometry(width + 0.04, 0.06, 0.34), darkTrim);
  frontSplitter.position.set(0, 0.22, hl - 0.05);
  bodyGroup.add(frontSplitter);

  // Police two-tone black doors & roof/pillars
  if (isPolice) {
    const blackDoors = new THREE.Mesh(
      new THREE.BoxGeometry(width + 0.01, 0.52, 1.55),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.3, metalness: 0.6 }),
    );
    blackDoors.position.set(0, 0.62, -0.05);
    bodyGroup.add(blackDoors);

    const pushBar = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.34, 0.16), darkTrim);
    pushBar.position.set(0, 0.45, hl + 0.06);
    bodyGroup.add(pushBar);
  }

  // Wraparound Canopy Glass (windshield + side windows + rear glass)
  const cabinGlass = new THREE.Mesh(
    new THREE.BoxGeometry(width - 0.34, isSuper ? 0.36 : 0.42, isSuper ? 1.85 : 2.05),
    glassMat,
  );
  cabinGlass.position.set(0, isSuper ? 0.96 : 1.07, -0.18);
  bodyGroup.add(cabinGlass);

  // Side Mirrors
  [-1, 1].forEach((side) => {
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.08, 0.12), bodyPaint);
    mirror.position.set(side * (width * 0.5 + 0.04), 0.85, 0.52);
    bodyGroup.add(mirror);
  });

  // Rear Spoiler Wing (Supercar / Sports)
  if (isSuper || type === 'sports') {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(width - 0.1, 0.05, 0.32), darkTrim);
    wing.position.set(0, isSuper ? 1.08 : 1.04, -hl + 0.22);
    wing.rotation.x = 0.08;
    wing.castShadow = true;
    bodyGroup.add(wing);
    [-0.55, 0.55].forEach((sx) => {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.22, 0.16), darkTrim);
      strut.position.set(sx, isSuper ? 0.95 : 0.92, -hl + 0.22);
      bodyGroup.add(strut);
    });
  }

  // Dual Chrome Exhaust Tips
  [-0.52, 0.52].forEach((ex) => {
    const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.18, 10), chromeMat);
    tip.rotation.x = Math.PI / 2;
    tip.position.set(ex, 0.28, -hl - 0.02);
    bodyGroup.add(tip);
  });

  // Headlights & Taillights
  [-0.68, 0.68].forEach((lx) => {
    const hlMesh = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.11, 0.08), headlightMat);
    hlMesh.position.set(lx, 0.56, hl - 0.01);
    bodyGroup.add(hlMesh);

    const tlMesh = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.1, 0.08), taillightMat);
    tlMesh.position.set(lx, 0.66, -hl + 0.01);
    bodyGroup.add(tlMesh);
  });

  // Police Roof Lightbar
  let sirenRedMat: THREE.MeshStandardMaterial | undefined;
  let sirenBlueMat: THREE.MeshStandardMaterial | undefined;
  let sirenLight: THREE.PointLight | undefined;
  if (isPolice) {
    const barBase = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.06, 0.28), darkTrim);
    barBase.position.set(0, 1.38, -0.2);
    bodyGroup.add(barBase);

    sirenRedMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xff1111,
      emissiveIntensity: 2.0,
      roughness: 0.2,
    });
    sirenBlueMat = new THREE.MeshStandardMaterial({
      color: 0x3b82f6,
      emissive: 0x1d4ed8,
      emissiveIntensity: 0.2,
      roughness: 0.2,
    });

    const redPod = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.1, 0.24), sirenRedMat);
    redPod.position.set(-0.32, 1.43, -0.2);
    const bluePod = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.1, 0.24), sirenBlueMat);
    bluePod.position.set(0.32, 1.43, -0.2);
    bodyGroup.add(redPod, bluePod);

    sirenLight = new THREE.PointLight(0xff2222, 0, 14, 1.8);
    sirenLight.position.set(0, 1.65, -0.2);
    bodyGroup.add(sirenLight);
  }

  // 4 Wheels with Front Steering Pivots
  const frontWheels: THREE.Group[] = [];
  const allWheels: THREE.Group[] = [];
  const wheelCoords: [number, number, boolean][] = [
    [-halfW, frontZ, true],
    [halfW, frontZ, true],
    [-halfW, rearZ, false],
    [halfW, rearZ, false],
  ];

  wheelCoords.forEach(([wx, wz, isFront]) => {
    const pivot = new THREE.Group();
    pivot.position.set(wx, wheelR, wz);
    const wheelMesh = createWheel(wheelR, wheelW);
    pivot.add(wheelMesh);
    root.add(pivot);
    allWheels.push(wheelMesh);
    if (isFront) frontWheels.push(pivot);
  });

  // Soft Radial Contact Shadow
  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(width + 0.85, length + 0.9),
    new THREE.MeshBasicMaterial({
      map: shadowTexture,
      transparent: true,
      depthWrite: false,
      opacity: 0.65,
    }),
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.025;
  root.add(shadowPlane);

  let headlightSpot: THREE.SpotLight | undefined;
  if (enableHeadlightSpot) {
    headlightSpot = new THREE.SpotLight(0xfff5d6, 0, 52, Math.PI / 4.6, 0.55, 1.4);
    headlightSpot.position.set(0, 0.72, hl + 0.1);
    headlightSpot.target.position.set(0, 0.05, hl + 16);
    bodyGroup.add(headlightSpot);
    bodyGroup.add(headlightSpot.target);
  }

  return {
    root,
    bodyGroup,
    frontWheels,
    allWheels,
    headlightMat,
    taillightMat,
    sirenRedMat,
    sirenBlueMat,
    sirenLight,
    headlightSpot,
    shadowPlane,
    width,
    length,
    seatOffset: new THREE.Vector3(-0.34, 0.25, -0.08),
  };
}
