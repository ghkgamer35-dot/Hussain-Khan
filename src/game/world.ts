import * as THREE from 'three';
import { WorldTextureSet } from './textures';
import { InteractiveBuilding, WeatherMode } from './types';

export interface BuildingCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  height: number;
}

export interface CityWorld {
  group: THREE.Group;
  roadX: number[];
  roadZ: number[];
  colliders: BuildingCollider[];
  interactiveBuildings: InteractiveBuilding[];
  beaconRings: THREE.Mesh[];
  sunLight: THREE.DirectionalLight;
  hemiLight: THREE.HemisphereLight;
  update: (params: {
    dt: number;
    elapsed: number;
    timeOfDay: number;
    weather: WeatherMode;
    cameraPos: THREE.Vector3;
    playerPos: THREE.Vector3;
    lightningFlash: number;
  }) => void;
}

export function buildViceCityWorld(
  scene: THREE.Scene,
  textures: WorldTextureSet,
  isSoftwareGl: boolean,
): CityWorld {
  const group = new THREE.Group();
  scene.add(group);

  const roadX = [-150, -90, -30, 30, 90];
  const roadZ = [-150, -90, -30, 30, 90, 150];
  const roadW = 14;
  const colliders: BuildingCollider[] = [];
  const beaconRings: THREE.Mesh[] = [];

  // 1. Lighting Rig (Warm Sun/Moon Key + Cool Hemisphere Fill)
  const hemiLight = new THREE.HemisphereLight(0x8ecae6, 0x3b332b, 0.85);
  group.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xfff1d6, 2.2);
  sunLight.position.set(90, 130, 60);
  sunLight.castShadow = !isSoftwareGl;
  sunLight.shadow.mapSize.width = 2048;
  sunLight.shadow.mapSize.height = 2048;
  sunLight.shadow.camera.near = 10;
  sunLight.shadow.camera.far = 320;
  const d = 85;
  sunLight.shadow.camera.left = -d;
  sunLight.shadow.camera.right = d;
  sunLight.shadow.camera.top = d;
  sunLight.shadow.camera.bottom = -d;
  sunLight.shadow.bias = -0.0005;
  sunLight.shadow.normalBias = 0.03;
  group.add(sunLight);
  group.add(sunLight.target);

  // Horizon-matched fog
  const fog = new THREE.FogExp2(0x9bc4e2, 0.0026);
  scene.fog = fog;

  // 2. Procedural Atmospheric Sky Dome (Day / Sunset / Night / Stars / Sun)
  const skyUniforms = {
    uZenithColor: { value: new THREE.Color(0x2d6ea8) },
    uHorizonColor: { value: new THREE.Color(0x9bc4e2) },
    uSunDir: { value: new THREE.Vector3(0.4, 0.7, 0.3).normalize() },
    uSunColor: { value: new THREE.Color(0xffe4b5) },
    uStarAlpha: { value: 0.0 },
    uTime: { value: 0.0 },
  };

  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: skyUniforms,
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      varying vec3 vWorldDir;
      uniform vec3 uZenithColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform float uStarAlpha;
      uniform float uTime;

      float hash(vec3 p) {
        p = fract(p * 0.3183099 + 0.1);
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }

      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = clamp(dir.y, 0.0, 1.0);
        vec3 col = mix(uHorizonColor, uZenithColor, pow(h, 0.55));

        // Sun glow & disc
        float sunAmt = max(dot(dir, normalize(uSunDir)), 0.0);
        col += uSunColor * pow(sunAmt, 12.0) * 0.38;
        col += uSunColor * smoothstep(0.9985, 0.9996, sunAmt) * 1.4;

        // Subtle stars at night
        if (uStarAlpha > 0.01 && dir.y > 0.04) {
          vec3 grid = floor(dir * 260.0);
          float s = hash(grid);
          if (s > 0.9965) {
            float twinkle = 0.65 + 0.35 * sin(uTime * 2.5 + s * 100.0);
            col += vec3(0.92, 0.95, 1.0) * uStarAlpha * twinkle * smoothstep(0.04, 0.28, dir.y);
          }
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const skyDome = new THREE.Mesh(new THREE.SphereGeometry(720, 32, 20), skyMat);
  group.add(skyDome);

  // Drifting Volumetric-style Cloud Layer
  const cloudMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.95,
    metalness: 0.0,
    transparent: true,
    opacity: 0.72,
  });
  const cloudGroup = new THREE.Group();
  const cloudPuffs: { mesh: THREE.Mesh; baseX: number; speed: number }[] = [];
  const cloudGeo = new THREE.SphereGeometry(1, 10, 8);
  for (let i = 0; i < 28; i++) {
    const cluster = new THREE.Group();
    const cx = (Math.random() - 0.5) * 680;
    const cz = (Math.random() - 0.5) * 680;
    const cy = 128 + Math.random() * 34;
    const puffs = 3 + Math.floor(Math.random() * 3);
    for (let p = 0; p < puffs; p++) {
      const m = new THREE.Mesh(cloudGeo, cloudMat);
      m.position.set((p - 1.5) * 11, (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 8);
      m.scale.set(14 + Math.random() * 10, 4.5 + Math.random() * 2.5, 10 + Math.random() * 7);
      cluster.add(m);
    }
    cluster.position.set(cx, cy, cz);
    cloudGroup.add(cluster);
    cloudPuffs.push({ mesh: cluster as unknown as THREE.Mesh, baseX: cx, speed: 1.6 + Math.random() * 1.4 });
  }
  group.add(cloudGroup);

  // 3. Base Asphalt & Extended Ground Apron (No Void!)
  const roadMat = new THREE.MeshStandardMaterial({
    map: textures.roadAlbedo,
    roughnessMap: textures.roadRoughness,
    roughness: 0.78,
    metalness: 0.08,
  });
  const roadMatHoriz = roadMat.clone();
  const intMat = new THREE.MeshStandardMaterial({
    map: textures.intersectionAlbedo,
    roughnessMap: textures.roadRoughness,
    roughness: 0.78,
    metalness: 0.08,
  });

  // Extended west/north/south terrain apron
  const outerGround = new THREE.Mesh(
    new THREE.PlaneGeometry(1400, 1400),
    new THREE.MeshStandardMaterial({ color: 0x3b4836, roughness: 0.94, metalness: 0.02 }),
  );
  outerGround.rotation.x = -Math.PI / 2;
  outerGround.position.set(-220, -0.06, 0);
  outerGround.receiveShadow = true;
  group.add(outerGround);

  // City Asphalt Base Slab (covers [-200..97] x [-200..200])
  const cityAsphalt = new THREE.Mesh(
    new THREE.PlaneGeometry(300, 400),
    new THREE.MeshStandardMaterial({ color: 0x22242a, roughness: 0.82, metalness: 0.06 }),
  );
  cityAsphalt.rotation.x = -Math.PI / 2;
  cityAsphalt.position.set(-53, 0, 0);
  cityAsphalt.receiveShadow = true;
  group.add(cityAsphalt);

  // Road Strips with crisp markings
  const segLen = 46;
  const vRoadTex = textures.roadAlbedo.clone();
  vRoadTex.repeat.set(1, 2.2);
  vRoadTex.needsUpdate = true;
  const vRoadMat = roadMat.clone();
  vRoadMat.map = vRoadTex;

  const roadSegGeo = new THREE.PlaneGeometry(roadW, segLen);
  const intGeo = new THREE.PlaneGeometry(roadW, roadW);

  // Vertical road segments between intersections
  for (const rx of roadX) {
    for (let i = 0; i < roadZ.length - 1; i++) {
      const zMid = (roadZ[i] + roadZ[i + 1]) * 0.5;
      const seg = new THREE.Mesh(roadSegGeo, vRoadMat);
      seg.rotation.x = -Math.PI / 2;
      seg.position.set(rx, 0.015, zMid);
      seg.receiveShadow = true;
      group.add(seg);
    }
    // Extensions north & south
    [-180, 180].forEach((ez) => {
      const seg = new THREE.Mesh(new THREE.PlaneGeometry(roadW, 46), vRoadMat);
      seg.rotation.x = -Math.PI / 2;
      seg.position.set(rx, 0.015, ez);
      seg.receiveShadow = true;
      group.add(seg);
    });
  }

  // Horizontal road segments
  for (const rz of roadZ) {
    for (let i = 0; i < roadX.length - 1; i++) {
      const xMid = (roadX[i] + roadX[i + 1]) * 0.5;
      const seg = new THREE.Mesh(roadSegGeo, vRoadMat);
      seg.rotation.x = -Math.PI / 2;
      seg.rotation.z = Math.PI / 2;
      seg.position.set(xMid, 0.016, rz);
      seg.receiveShadow = true;
      group.add(seg);
    }
    const westExt = new THREE.Mesh(new THREE.PlaneGeometry(roadW, 46), vRoadMat);
    westExt.rotation.x = -Math.PI / 2;
    westExt.rotation.z = Math.PI / 2;
    westExt.position.set(-180, 0.016, rz);
    westExt.receiveShadow = true;
    group.add(westExt);
  }

  // Intersections
  for (const rx of roadX) {
    for (const rz of roadZ) {
      const inter = new THREE.Mesh(intGeo, intMat);
      inter.rotation.x = -Math.PI / 2;
      inter.position.set(rx, 0.02, rz);
      inter.receiveShadow = true;
      group.add(inter);
    }
  }

  // 4. Beach, Boardwalk & Animated Tropical Atlantic Ocean (East x > 97)
  const boardwalkMat = new THREE.MeshStandardMaterial({
    map: textures.sidewalkAlbedo,
    roughness: 0.72,
    metalness: 0.05,
    color: 0xe9dfd0,
  });
  const boardwalk = new THREE.Mesh(new THREE.BoxGeometry(10, 0.24, 420), boardwalkMat);
  boardwalk.position.set(102, 0.08, 0);
  boardwalk.receiveShadow = true;
  group.add(boardwalk);

  const sandMat = new THREE.MeshStandardMaterial({
    map: textures.sandAlbedo,
    roughness: 0.92,
    metalness: 0.02,
  });
  const beachGeo = new THREE.PlaneGeometry(58, 760, 12, 16);
  const sandPos = beachGeo.attributes.position;
  for (let i = 0; i < sandPos.count; i++) {
    const px = sandPos.getX(i); // -29..+29 -> x = 107..165
    const t = (px + 29) / 58;
    sandPos.setZ(i, THREE.MathUtils.lerp(0.14, -0.75, t));
  }
  beachGeo.computeVertexNormals();
  const beach = new THREE.Mesh(beachGeo, sandMat);
  beach.rotation.x = -Math.PI / 2;
  beach.position.set(136, 0, 0);
  beach.receiveShadow = true;
  group.add(beach);

  // Tropical Ocean with onBeforeCompile Wave Displacement + PBR Specular
  const waterUniforms = { uTime: { value: 0 } };
  const oceanMat = new THREE.MeshPhysicalMaterial({
    color: 0x0b6e78,
    roughness: 0.14,
    metalness: 0.12,
    clearcoat: 1.0,
    clearcoatRoughness: 0.1,
    bumpMap: textures.waterBump,
    bumpScale: 0.25,
    transparent: true,
    opacity: 0.9,
  });
  oceanMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = waterUniforms.uTime;
    shader.vertexShader =
      `uniform float uTime;\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        float wave1 = sin(position.x * 0.14 + uTime * 1.45) * 0.18;
        float wave2 = cos(position.y * 0.11 - uTime * 1.1) * 0.14;
        transformed.z += wave1 + wave2;
        `,
      );
  };
  const ocean = new THREE.Mesh(new THREE.PlaneGeometry(650, 1400, 40, 40), oceanMat);
  ocean.rotation.x = -Math.PI / 2;
  ocean.position.set(468, -0.18, 0);
  ocean.receiveShadow = true;
  group.add(ocean);

  // Shoreline Foam Strip
  const foamMat = new THREE.MeshBasicMaterial({
    color: 0xe6fbff,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });
  const foam = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 760), foamMat);
  foam.rotation.x = -Math.PI / 2;
  foam.position.set(145.5, -0.09, 0);
  group.add(foam);

  // 5. City Blocks, Sidewalks, Skyscrapers & Interactive Landmarks
  const sidewalkMat = new THREE.MeshStandardMaterial({
    map: textures.sidewalkAlbedo,
    roughness: 0.78,
    metalness: 0.04,
  });

  const facadeMaterials = textures.facades.map(
    (f) =>
      new THREE.MeshStandardMaterial({
        map: f.map,
        emissiveMap: f.emissiveMap,
        emissive: new THREE.Color(0xffffff),
        emissiveIntensity: 0.08,
        roughness: 0.42,
        metalness: 0.28,
      }),
  );

  const roofMat = new THREE.MeshStandardMaterial({ color: 0x3b4049, roughness: 0.85, metalness: 0.1 });
  const neonPink = new THREE.MeshStandardMaterial({
    color: 0xff2e93,
    emissive: 0xff2e93,
    emissiveIntensity: 1.6,
    roughness: 0.2,
  });
  const neonCyan = new THREE.MeshStandardMaterial({
    color: 0x00f0ff,
    emissive: 0x00e5ff,
    emissiveIntensity: 1.6,
    roughness: 0.2,
  });
  const neonAmber = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xf59e0b,
    emissiveIntensity: 1.5,
    roughness: 0.2,
  });

  // Deterministic pseudo-random helper per block
  const hash2 = (a: number, b: number) => {
    const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
    return s - Math.floor(s);
  };

  // Interactive landmark slots (placed on specific blocks facing roads)
  const interactiveBuildings: InteractiveBuilding[] = [
    {
      id: 'ammunation',
      name: 'Ammu-Nation Tactical',
      kind: 'ammunation',
      x: 20,
      z: -30,
      radius: 4.5,
      color: '#ef4444',
      description: 'Purchase weapons, tactical armor & ammunition.',
    },
    {
      id: 'customs',
      name: 'Vice Customs Garage',
      kind: 'customs',
      x: -40,
      z: 30,
      radius: 5.2,
      color: '#f59e0b',
      description: 'Repair chassis, respray metallic finish & refill nitro.',
    },
    {
      id: 'penthouse',
      name: 'Ocean View Penthouse',
      kind: 'penthouse',
      x: 82,
      z: -22,
      radius: 4.5,
      color: '#06b6d4',
      description: 'Recover full health, lay low to clear wanted level, or rest.',
    },
    {
      id: 'club',
      name: 'Malibu Neon Club',
      kind: 'club',
      x: 82,
      z: 42,
      radius: 4.5,
      color: '#ec4899',
      description: 'Trigger high-stakes Vice City street contracts & races.',
    },
  ];

  // Build each city block between roadX[ix]..roadX[ix+1] and roadZ[iz]..roadZ[iz+1]
  const blockGeo = new THREE.BoxGeometry(46, 0.28, 46);
  for (let ix = 0; ix < roadX.length - 1; ix++) {
    for (let iz = 0; iz < roadZ.length - 1; iz++) {
      const cx = (roadX[ix] + roadX[ix + 1]) * 0.5;
      const cz = (roadZ[iz] + roadZ[iz + 1]) * 0.5;

      // Sidewalk block platform
      const pad = new THREE.Mesh(blockGeo, sidewalkMat);
      pad.position.set(cx, 0.08, cz);
      pad.receiveShadow = true;
      group.add(pad);

      // Leave center block (ix=2, iz=2 -> cx=0, cz=0) as a lush Vice Plaza Park with fountain & palms!
      if (ix === 2 && iz === 2) {
        const grass = new THREE.Mesh(
          new THREE.BoxGeometry(36, 0.08, 36),
          new THREE.MeshStandardMaterial({ color: 0x3d6b35, roughness: 0.92 }),
        );
        grass.position.set(cx, 0.24, cz);
        grass.receiveShadow = true;
        group.add(grass);

        // Composite Art Deco Fountain
        const basin = new THREE.Mesh(
          new THREE.CylinderGeometry(5.5, 6.0, 0.7, 20),
          new THREE.MeshStandardMaterial({ color: 0xe6dfd3, roughness: 0.6 }),
        );
        basin.position.set(cx, 0.58, cz);
        basin.castShadow = true;
        basin.receiveShadow = true;
        group.add(basin);

        const waterPool = new THREE.Mesh(
          new THREE.CylinderGeometry(4.9, 4.9, 0.55, 20),
          new THREE.MeshPhysicalMaterial({ color: 0x16a3b8, roughness: 0.1, clearcoat: 1 }),
        );
        waterPool.position.set(cx, 0.68, cz);
        group.add(waterPool);

        const spire = new THREE.Mesh(
          new THREE.CylinderGeometry(0.4, 1.1, 3.6, 12),
          new THREE.MeshStandardMaterial({ color: 0xf4efe6, roughness: 0.45 }),
        );
        spire.position.set(cx, 2.1, cz);
        spire.castShadow = true;
        group.add(spire);
        continue;
      }

      // 2-4 buildings per block with rooftop & neon accents
      const r = hash2(ix, iz);
      const isOceanDrive = ix === roadX.length - 2; // x between 30 and 90
      const subOffsets: [number, number, number, number][] =
        r > 0.45
          ? [
              [-10, -10, 16, 16],
              [10, -10, 16, 16],
              [-10, 10, 16, 16],
              [10, 10, 16, 16],
            ]
          : [
              [-9, 0, 18, 34],
              [10, -9, 16, 16],
              [10, 10, 16, 16],
            ];

      subOffsets.forEach(([ox, oz, bw, bd], bIdx) => {
        const br = hash2(ix * 7 + bIdx, iz * 13 + bIdx);
        const height = isOceanDrive
          ? 12 + Math.floor(br * 22) // Stylish Art Deco hotels along Ocean Drive
          : 18 + Math.floor(br * 46); // Towering Downtown Vice skyscrapers!

        const facadeIdx = isOceanDrive ? 1 : Math.floor(br * 4) % facadeMaterials.length;
        const mat = facadeMaterials[facadeIdx];

        const bx = cx + ox;
        const bz = cz + oz;

        const bMesh = new THREE.Mesh(new THREE.BoxGeometry(bw, height, bd), [
          mat,
          mat,
          roofMat,
          roofMat,
          mat,
          mat,
        ]);
        bMesh.position.set(bx, 0.22 + height * 0.5, bz);
        bMesh.castShadow = true;
        bMesh.receiveShadow = true;
        group.add(bMesh);

        // Stepped Art Deco crown or HVAC rooftop penthouse
        const crownH = 1.6 + br * 3.5;
        const crown = new THREE.Mesh(new THREE.BoxGeometry(bw * 0.65, crownH, bd * 0.65), roofMat);
        crown.position.set(bx, 0.22 + height + crownH * 0.5, bz);
        crown.castShadow = true;
        group.add(crown);

        // Neon rim strip on Ocean Drive & tall towers
        if (isOceanDrive || height > 44) {
          const neonMat = br > 0.66 ? neonPink : br > 0.33 ? neonCyan : neonAmber;
          const strip = new THREE.Mesh(new THREE.BoxGeometry(bw + 0.24, 0.35, bd + 0.24), neonMat);
          strip.position.set(bx, 0.22 + height - 0.5, bz);
          group.add(strip);
        }

        colliders.push({
          minX: bx - bw * 0.5,
          maxX: bx + bw * 0.5,
          minZ: bz - bd * 0.5,
          maxZ: bz + bd * 0.5,
          height: height + 0.22,
        });
      });
    }
  }

  // Interactive Building Beacons & Neon Storefront Portals
  interactiveBuildings.forEach((ib) => {
    const colorHex = new THREE.Color(ib.color);
    const ringGeo = new THREE.RingGeometry(1.4, 1.9, 28);
    const ringMat = new THREE.MeshBasicMaterial({
      color: colorHex,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(ib.x, 0.28, ib.z);
    group.add(ring);
    beaconRings.push(ring);

    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.9, 10, 16, 1, true),
      new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.22,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    beam.position.set(ib.x, 5.2, ib.z);
    group.add(beam);
  });

  // 6. Instanced Palm Trees along Ocean Drive, Boardwalk & Central Plaza
  const palmPositions: [number, number][] = [];
  for (let z = -170; z <= 170; z += 18) {
    palmPositions.push([98.5, z]); // Boardwalk line
    if (Math.abs(z % 60) > 12) {
      palmPositions.push([81.5, z]); // Ocean Drive west sidewalk
    }
  }
  // Plaza park palms
  [
    [-12, -12],
    [12, -12],
    [-12, 12],
    [12, 12],
    [0, -14],
    [0, 14],
  ].forEach(([px, pz]) => palmPositions.push([px, pz]));

  const trunkGeo = new THREE.CylinderGeometry(0.22, 0.36, 7.2, 8);
  trunkGeo.translate(0, 3.6, 0);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x7c5a41, roughness: 0.9, metalness: 0.02 });
  const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, palmPositions.length);
  trunkInst.castShadow = true;

  // Composite frond cluster geometry (merged 5 fronds)
  const frondGeo = new THREE.ConeGeometry(2.8, 1.4, 6);
  frondGeo.scale(1, 0.45, 1);
  frondGeo.translate(0, 7.3, 0);
  const frondMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.65, metalness: 0.04 });
  const frondInst = new THREE.InstancedMesh(frondGeo, frondMat, palmPositions.length);
  frondInst.castShadow = true;

  const dummy = new THREE.Object3D();
  const palmTint = new THREE.Color();
  palmPositions.forEach(([px, pz], idx) => {
    const scale = 0.85 + Math.random() * 0.3;
    dummy.position.set(px, 0.2, pz);
    dummy.rotation.set((Math.random() - 0.5) * 0.08, Math.random() * Math.PI * 2, (Math.random() - 0.5) * 0.08);
    dummy.scale.set(scale, scale, scale);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(idx, dummy.matrix);
    frondInst.setMatrixAt(idx, dummy.matrix);

    palmTint.setHSL(0.29 + (Math.random() - 0.5) * 0.05, 0.58, 0.32 + Math.random() * 0.1);
    frondInst.setColorAt(idx, palmTint);
  });
  trunkInst.instanceMatrix.needsUpdate = true;
  frondInst.instanceMatrix.needsUpdate = true;
  if (frondInst.instanceColor) frondInst.instanceColor.needsUpdate = true;
  trunkInst.computeBoundingSphere();
  frondInst.computeBoundingSphere();
  group.add(trunkInst, frondInst);

  // 7. Instanced Streetlamps along Avenues
  const lampCoords: [number, number][] = [];
  for (const rx of roadX) {
    for (let z = -165; z <= 165; z += 30) {
      if (Math.abs(z % 60) > 10) {
        lampCoords.push([rx - 8.2, z]);
        lampCoords.push([rx + 8.2, z]);
      }
    }
  }
  const poleGeo = new THREE.CylinderGeometry(0.08, 0.12, 5.4, 8);
  poleGeo.translate(0, 2.7, 0);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x262a33, roughness: 0.35, metalness: 0.8 });
  const poleInst = new THREE.InstancedMesh(poleGeo, poleMat, lampCoords.length);

  const bulbGeo = new THREE.SphereGeometry(0.24, 8, 8);
  bulbGeo.translate(0, 5.45, 0);
  const bulbMat = new THREE.MeshStandardMaterial({
    color: 0xfff3c4,
    emissive: 0xffd27d,
    emissiveIntensity: 0.2,
    roughness: 0.2,
  });
  const bulbInst = new THREE.InstancedMesh(bulbGeo, bulbMat, lampCoords.length);

  lampCoords.forEach(([lx, lz], i) => {
    dummy.position.set(lx, 0.2, lz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    poleInst.setMatrixAt(i, dummy.matrix);
    bulbInst.setMatrixAt(i, dummy.matrix);
  });
  poleInst.instanceMatrix.needsUpdate = true;
  bulbInst.instanceMatrix.needsUpdate = true;
  poleInst.computeBoundingSphere();
  bulbInst.computeBoundingSphere();
  group.add(poleInst, bulbInst);

  // 8. Beach Lifeguard Towers & Umbrellas (Composite Props)
  const createLifeguardTower = (x: number, z: number) => {
    const tower = new THREE.Group();
    const woodMat = new THREE.MeshStandardMaterial({ color: 0xf4f4f5, roughness: 0.78 });
    const tealMat = new THREE.MeshStandardMaterial({ color: 0x06b6d4, roughness: 0.55 });
    const deck = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.25, 3.2), woodMat);
    deck.position.y = 2.0;
    tower.add(deck);
    [-1.3, 1.3].forEach((sx) =>
      [-1.3, 1.3].forEach((sz) => {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.2, 2.2, 0.2), woodMat);
        leg.position.set(sx, 1.0, sz);
        tower.add(leg);
      }),
    );
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.9, 2.4), tealMat);
    cabin.position.y = 3.05;
    cabin.castShadow = true;
    tower.add(cabin);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(2.3, 1.1, 4), woodMat);
    roof.rotation.y = Math.PI / 4;
    roof.position.y = 4.55;
    roof.castShadow = true;
    tower.add(roof);
    tower.position.set(x, -0.05, z);
    group.add(tower);
  };
  createLifeguardTower(124, -75);
  createLifeguardTower(124, 15);
  createLifeguardTower(124, 105);

  // Beach Umbrellas
  const umbMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.65, side: THREE.DoubleSide });
  const umbGeo = new THREE.ConeGeometry(1.8, 0.75, 8, 1, true);
  umbGeo.translate(0, 2.1, 0);
  const umbCount = 16;
  const umbInst = new THREE.InstancedMesh(umbGeo, umbMat, umbCount);
  const umbColors = [0xf43f5e, 0x06b6d4, 0xf59e0b, 0x10b981];
  for (let i = 0; i < umbCount; i++) {
    dummy.position.set(114 + (i % 2) * 6, 0, -140 + i * 19);
    dummy.rotation.set(0, i * 0.7, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    umbInst.setMatrixAt(i, dummy.matrix);
    umbInst.setColorAt(i, new THREE.Color(umbColors[i % umbColors.length]));
  }
  umbInst.instanceMatrix.needsUpdate = true;
  if (umbInst.instanceColor) umbInst.instanceColor.needsUpdate = true;
  umbInst.computeBoundingSphere();
  group.add(umbInst);

  // 9. Distant City Silhouette Skyline (North & West perimeter beyond playable grid)
  const distSkyMat = new THREE.MeshStandardMaterial({ color: 0x262d3d, roughness: 0.85, metalness: 0.1 });
  const distCount = 34;
  const distGeo = new THREE.BoxGeometry(1, 1, 1);
  const distInst = new THREE.InstancedMesh(distGeo, distSkyMat, distCount);
  for (let i = 0; i < distCount; i++) {
    const angle = (i / distCount) * Math.PI + Math.PI * 0.5;
    const rad = 250 + (i % 3) * 45;
    const h = 35 + ((i * 19) % 75);
    const w = 18 + (i % 4) * 7;
    dummy.position.set(Math.cos(angle) * rad - 40, h * 0.5 - 1, Math.sin(angle) * rad);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(w, h, w);
    dummy.updateMatrix();
    distInst.setMatrixAt(i, dummy.matrix);
  }
  distInst.instanceMatrix.needsUpdate = true;
  distInst.computeBoundingSphere();
  group.add(distInst);

  // 10. Dynamic Rain Particle Streaks around Camera
  const rainCount = 900;
  const rainPositions = new Float32Array(rainCount * 6); // 2 vertices per streak
  const rainSeeds = new Float32Array(rainCount * 3);
  for (let i = 0; i < rainCount; i++) {
    rainSeeds[i * 3] = (Math.random() - 0.5) * 75;
    rainSeeds[i * 3 + 1] = Math.random() * 38;
    rainSeeds[i * 3 + 2] = (Math.random() - 0.5) * 75;
  }
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPositions, 3));
  const rainMat = new THREE.LineBasicMaterial({
    color: 0xcbe8ff,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
  });
  const rainMesh = new THREE.LineSegments(rainGeo, rainMat);
  rainMesh.frustumCulled = false;
  group.add(rainMesh);

  // Color scratch objects for zero-GC update
  const _zenithDay = new THREE.Color(0x286fb8);
  const _horizonDay = new THREE.Color(0x9cd1ee);
  const _zenithSunset = new THREE.Color(0x3a245c);
  const _horizonSunset = new THREE.Color(0xff7d54);
  const _zenithNight = new THREE.Color(0x060b19);
  const _horizonNight = new THREE.Color(0x16223d);
  const _zenithStorm = new THREE.Color(0x1d2633);
  const _horizonStorm = new THREE.Color(0x3e4b5c);

  const _curZenith = new THREE.Color();
  const _curHorizon = new THREE.Color();
  const _sunCol = new THREE.Color();

  return {
    group,
    roadX,
    roadZ,
    colliders,
    interactiveBuildings,
    beaconRings,
    sunLight,
    hemiLight,
    update: ({ dt, elapsed, timeOfDay, weather, cameraPos, playerPos, lightningFlash }) => {
      waterUniforms.uTime.value = elapsed;
      skyUniforms.uTime.value = elapsed;

      // Drifting clouds
      cloudPuffs.forEach((cp) => {
        cp.mesh.position.x += cp.speed * dt;
        if (cp.mesh.position.x > 360) cp.mesh.position.x = -360;
      });

      // Animate beacon rings
      beaconRings.forEach((ring, idx) => {
        const s = 1 + Math.sin(elapsed * 3.2 + idx) * 0.14;
        ring.scale.set(s, s, 1);
      });

      // Keep shadow frustum centered on player for razor-sharp shadows everywhere in Vice City!
      sunLight.target.position.set(playerPos.x, 0, playerPos.z);

      // Compute Sun Angle from Time of Day (6 = sunrise, 12 = noon, 18.5 = sunset, 0 = midnight)
      const angle = ((timeOfDay - 6) / 24) * Math.PI * 2;
      const sunY = Math.sin(angle);
      const sunX = Math.cos(angle);
      const sunDir = skyUniforms.uSunDir.value.set(sunX, sunY, 0.32).normalize();

      // Determine Sky & Light Colors
      const isNight = sunY < -0.05;
      const sunsetFactor = Math.max(0, 1 - Math.abs(sunY) / 0.35);
      const dayFactor = THREE.MathUtils.clamp((sunY + 0.1) / 0.55, 0, 1);

      _curZenith.copy(_zenithNight).lerp(_zenithDay, dayFactor);
      _curHorizon.copy(_horizonNight).lerp(_horizonDay, dayFactor);

      if (sunsetFactor > 0.01) {
        _curZenith.lerp(_zenithSunset, sunsetFactor * 0.72);
        _curHorizon.lerp(_horizonSunset, sunsetFactor * 0.88);
      }

      const rainFactor = weather === 'storm' ? 1.0 : weather === 'rain' ? 0.72 : weather === 'golden' ? 0.25 : 0;
      if (weather === 'rain' || weather === 'storm') {
        _curZenith.lerp(_zenithStorm, rainFactor * 0.78);
        _curHorizon.lerp(_horizonStorm, rainFactor * 0.78);
      } else if (weather === 'golden') {
        _curHorizon.lerp(_horizonSunset, 0.45);
      }

      if (lightningFlash > 0.01) {
        _curZenith.lerp(new THREE.Color(0xdbeafe), lightningFlash * 0.65);
        _curHorizon.lerp(new THREE.Color(0xeef6ff), lightningFlash * 0.55);
      }

      skyUniforms.uZenithColor.value.copy(_curZenith);
      skyUniforms.uHorizonColor.value.copy(_curHorizon);
      skyUniforms.uStarAlpha.value = isNight && weather !== 'storm' ? THREE.MathUtils.clamp(-sunY * 2.5, 0, 0.9) : 0;

      fog.color.copy(_curHorizon);
      fog.density = weather === 'storm' ? 0.0052 : weather === 'rain' ? 0.0042 : weather === 'golden' ? 0.0032 : 0.0024;

      // Key light position & color
      const lightDirY = Math.max(0.22, Math.abs(sunY));
      sunLight.position.set(
        playerPos.x + sunDir.x * 130,
        lightDirY * 140,
        playerPos.z + sunDir.z * 130,
      );

      if (isNight) {
        _sunCol.setHex(0x8fb8ff);
        sunLight.intensity = 0.65 + lightningFlash * 3.5;
        hemiLight.intensity = 0.52;
        hemiLight.color.setHex(0x3a548a);
        hemiLight.groundColor.setHex(0x181c26);
      } else {
        _sunCol.setHex(0xfff4df).lerp(new THREE.Color(0xff924c), sunsetFactor * 0.75);
        const weatherDim = weather === 'storm' ? 0.45 : weather === 'rain' ? 0.65 : 1.0;
        sunLight.intensity = (1.1 + dayFactor * 1.35) * weatherDim + lightningFlash * 3.5;
        hemiLight.intensity = (0.65 + dayFactor * 0.35) * (weather === 'storm' ? 0.7 : 1);
        hemiLight.color.copy(_curHorizon);
        hemiLight.groundColor.setHex(0x3a322a);
      }
      sunLight.color.copy(_sunCol);
      skyUniforms.uSunColor.value.copy(_sunCol);

      // Night window & streetlamp glow
      const nightGlow = isNight ? 1.0 : sunsetFactor * 0.65;
      facadeMaterials.forEach((fm) => {
        fm.emissiveIntensity = 0.06 + nightGlow * 1.15;
      });
      bulbMat.emissiveIntensity = 0.15 + nightGlow * 2.4;

      // Wet Asphalt reflections in Rain / Storm!
      const wetRough = weather === 'rain' || weather === 'storm' ? 0.16 : 0.78;
      roadMat.roughness = wetRough;
      vRoadMat.roughness = wetRough;
      intMat.roughness = wetRough;
      cloudMat.color.setHex(weather === 'storm' ? 0x475569 : weather === 'rain' ? 0x94a3b8 : 0xffffff);

      // Rain Particles
      if (weather === 'rain' || weather === 'storm') {
        rainMesh.visible = true;
        rainMat.opacity = weather === 'storm' ? 0.52 : 0.36;
        const speedY = weather === 'storm' ? 48 : 36;
        const windX = weather === 'storm' ? -9 : -3;
        const posArr = rainGeo.attributes.position.array as Float32Array;
        for (let i = 0; i < rainCount; i++) {
          rainSeeds[i * 3 + 1] -= speedY * dt;
          rainSeeds[i * 3] += windX * dt;
          if (rainSeeds[i * 3 + 1] < -2) {
            rainSeeds[i * 3 + 1] = 36;
            rainSeeds[i * 3] = (Math.random() - 0.5) * 75;
            rainSeeds[i * 3 + 2] = (Math.random() - 0.5) * 75;
          }
          const wx = cameraPos.x + rainSeeds[i * 3];
          const wy = Math.max(0, rainSeeds[i * 3 + 1]);
          const wz = cameraPos.z + rainSeeds[i * 3 + 2];
          posArr[i * 6] = wx;
          posArr[i * 6 + 1] = wy;
          posArr[i * 6 + 2] = wz;
          posArr[i * 6 + 3] = wx + windX * 0.025;
          posArr[i * 6 + 4] = wy - 1.15;
          posArr[i * 6 + 5] = wz;
        }
        rainGeo.attributes.position.needsUpdate = true;
      } else {
        rainMesh.visible = false;
      }
    },
  };
}
