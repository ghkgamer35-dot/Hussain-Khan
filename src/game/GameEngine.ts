import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { SoundEngine } from './audio';
import { CharacterRig, createCharacterModel, createVehicleModel, VehicleRig } from './entities';
import { createWorldTextures, WorldTextureSet } from './textures';
import {
  BuildingKind,
  GameScreen,
  HudSnapshot,
  MissionInfo,
  RadarBlip,
  TimePreset,
  TouchControlState,
  VehicleType,
  WEAPONS,
  WeaponId,
  WeatherMode,
} from './types';
import { buildViceCityWorld, BuildingCollider, CityWorld } from './world';

// Pre-allocated scratch math objects (Zero GC inside 60fps loop)
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _camTarget = new THREE.Vector3();
const _camDesired = new THREE.Vector3();

interface VehicleEntity {
  id: string;
  name: string;
  type: VehicleType;
  rig: VehicleRig;
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number; // forward speed m/s
  steerAngle: number;
  maxSpeed: number;
  accel: number;
  handling: number;
  isTraffic: boolean;
  isPolice: boolean;
  occupiedByPlayer: boolean;
  aiDirX: number;
  aiDirZ: number;
  aiTargetSpeed: number;
  health: number;
  paintColor: number;
}

interface NpcEntity {
  id: string;
  rig: CharacterRig;
  x: number;
  y: number;
  z: number;
  yaw: number;
  vx: number;
  vz: number;
  health: number;
  isPolice: boolean;
  isHostile: boolean;
  fleeTimer: number;
  shootCooldown: number;
  walkDirAngle: number;
  turnTimer: number;
  alive: boolean;
  respawnTimer: number;
}

interface ProjectileTracer {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
}

interface ParticleBurst {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
}

interface CashPickup {
  mesh: THREE.Group;
  x: number;
  z: number;
  amount: number;
  active: boolean;
}

const VEHICLE_NAMES: Record<VehicleType, string[]> = {
  supercar: ['Infernus Vice', 'Zentorno Neon', 'Vacca GT'],
  sports: ['Cheetah Classic', 'Comet Miami', 'Banshee 900R'],
  muscle: ['Dominator V8', 'Sabre Turbo', 'Gauntlet Vice'],
  moto: ['PCJ-600 Vice', 'Bati 801RR'],
  police: ['VCPD Interceptor'],
};

export class GameEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private textures: WorldTextureSet;
  private world: CityWorld;
  public audio: SoundEngine;
  private isSoftwareGl: boolean;

  private frameId = 0;
  private disposed = false;
  private lastTime = performance.now();
  private elapsed = 0;
  private hudTimer = 0;
  private hitstopTimer = 0;
  private shakeIntensity = 0;
  private lightningTimer = 8;
  private lightningFlash = 0;

  // Game State
  private screen: GameScreen = 'title';
  private activeBuilding: BuildingKind | null = null;
  private timeOfDay = 17.6; // Golden Miami Sunset on launch!
  private autoDayCycle = true;
  private weather: WeatherMode = 'clear';
  private onHudUpdate: (snap: HudSnapshot) => void;

  // Player State
  private playerRig: CharacterRig;
  private px = 84;
  private py = 0.22;
  private pz = 14;
  private pvy = 0;
  private pYaw = Math.PI;
  private pGrounded = true;
  private coyoteTimer = 0;
  private jumpBuffer = 0;
  private health = 100;
  private maxHealth = 100;
  private armor = 50;
  private cash = 2400;
  private wantedLevel = 0;
  private wantedHeat = 0; // 0..100
  private wantedCooldown = 0;
  private weapon: WeaponId = 'pistol';
  private unlockedWeapons = new Set<WeaponId>(['fists', 'pistol']);
  private ammo: Record<WeaponId, number> = {
    fists: 999,
    pistol: 48,
    smg: 0,
    rifle: 0,
  };
  private fireCooldown = 0;
  private muzzleTimer = 0;

  // Vehicle State
  private vehicles: VehicleEntity[] = [];
  private activeVehicle: VehicleEntity | null = null;
  private nitro = 100;

  // NPCs, Tracers, Particles & Pickups
  private npcs: NpcEntity[] = [];
  private tracers: ProjectileTracer[] = [];
  private particles: ParticleBurst[] = [];
  private pickups: CashPickup[] = [];
  private sharedTracerGeo = new THREE.BoxGeometry(0.08, 0.08, 1.35);
  private sharedTracerMat = new THREE.MeshBasicMaterial({ color: 0xffe066 });
  private sharedSparkGeo = new THREE.BoxGeometry(0.14, 0.14, 0.14);

  // Mission System
  private missionIndex = 0;
  private missionsCompleted = 0;
  private currentMission: MissionInfo | null = null;
  private missionMarker: THREE.Group;
  private raceCheckpoints: [number, number][] = [];

  // Camera Control
  private camYaw = Math.PI * 0.92;
  private camPitch = 0.24;
  private camDist = 6.2;
  private camDragging = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private touchCamId: number | null = null;

  // Input State (Continuous held + Edge-triggered)
  private keysHeld = new Set<string>();
  private fireHeld = false;
  private touchInput: TouchControlState = {
    moveX: 0,
    moveY: 0,
    sprint: false,
    accelerate: false,
    brake: false,
  };
  private toast: { text: string; id: number } | null = null;
  private toastCounter = 0;
  private toastTimer = 0;

  constructor(container: HTMLElement, onHudUpdate: (snap: HudSnapshot) => void) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;
    this.audio = new SoundEngine();

    // Detect software WebGL
    this.isSoftwareGl = (() => {
      try {
        const gl = document.createElement('canvas').getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);

    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(
      62,
      (container.clientWidth || window.innerWidth) / (container.clientHeight || window.innerHeight),
      0.2,
      900,
    );

    // Mandatory Studio Environment Reflection
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    // Build World & Textures
    this.textures = createWorldTextures(this.renderer.capabilities.getMaxAnisotropy());
    this.world = buildViceCityWorld(this.scene, this.textures, this.isSoftwareGl);

    // Create Player Hero Character
    this.playerRig = createCharacterModel({
      shirtColor: 0x0f766e, // Vice teal open-collar shirt
      pantsColor: 0x1e293b,
      skinColor: 0xd59f7e,
      hairColor: 0x1c1410,
      isHero: true,
      shadowTexture: this.textures.contactShadow,
    });
    this.playerRig.setWeapon(this.weapon);
    this.playerRig.root.position.set(this.px, this.py, this.pz);
    this.scene.add(this.playerRig.root);

    // Mission Waypoint Pillar
    this.missionMarker = new THREE.Group();
    const mBeam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.4, 1.4, 26, 18, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xfacc15,
        transparent: true,
        opacity: 0.28,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    mBeam.position.y = 13;
    const mRing = new THREE.Mesh(
      new THREE.RingGeometry(1.6, 2.2, 28),
      new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide, transparent: true, opacity: 0.9 }),
    );
    mRing.rotation.x = -Math.PI / 2;
    mRing.position.y = 0.28;
    this.missionMarker.add(mBeam, mRing);
    this.scene.add(this.missionMarker);

    // Populate Vehicles, Traffic & Pedestrians
    this.spawnInitialVehicles();
    this.spawnPedestrians();
    this.startMission(0);

    // Pre-warm shaders on GPU
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.emitHud();
    this.scheduleNextTick();
  }

  private showToast(text: string): void {
    this.toastCounter += 1;
    this.toast = { text, id: this.toastCounter };
    this.toastTimer = 3.2;
  }

  private groundHeightAt(x: number, z: number): number {
    // Roads & Intersections are at y = 0.02
    const onRoadX = this.world.roadX.some((rx) => Math.abs(x - rx) <= 7.2);
    const onRoadZ = this.world.roadZ.some((rz) => Math.abs(z - rz) <= 7.2);
    if (x <= 97 && (onRoadX || onRoadZ)) {
      return 0.02;
    }
    if (x > 97 && x <= 107) return 0.2; // Boardwalk
    if (x > 107) {
      const t = THREE.MathUtils.clamp((x - 107) / 58, 0, 1);
      return THREE.MathUtils.lerp(0.14, -0.55, t);
    }
    return 0.22; // Sidewalk block
  }

  private spawnInitialVehicles(): void {
    // 4 Hero / Parked Vehicles around Ocean Drive & Downtown
    const heroSpecs: { type: VehicleType; color: number; x: number; z: number; yaw: number; name: string }[] = [
      { type: 'supercar', color: 0xf43f5e, x: 86, z: 6, yaw: 0, name: 'Infernus Vice' },
      { type: 'moto', color: 0xec4899, x: 86, z: 22, yaw: 0, name: 'PCJ-600 Vice' },
      { type: 'sports', color: 0x06b6d4, x: 26, z: -20, yaw: Math.PI, name: 'Cheetah Classic' },
      { type: 'muscle', color: 0xf59e0b, x: -34, z: 22, yaw: Math.PI * 0.5, name: 'Dominator V8' },
      { type: 'supercar', color: 0xa855f7, x: -4, z: -22, yaw: 0, name: 'Zentorno Neon' },
    ];

    heroSpecs.forEach((spec, idx) => {
      const rig = createVehicleModel(spec.type, spec.color, this.textures.contactShadow, true);
      rig.root.position.set(spec.x, this.groundHeightAt(spec.x, spec.z), spec.z);
      rig.root.rotation.y = spec.yaw;
      this.scene.add(rig.root);
      this.vehicles.push({
        id: `hero_${idx}`,
        name: spec.name,
        type: spec.type,
        rig,
        x: spec.x,
        y: rig.root.position.y,
        z: spec.z,
        yaw: spec.yaw,
        speed: 0,
        steerAngle: 0,
        maxSpeed: spec.type === 'supercar' ? 54 : spec.type === 'moto' ? 49 : 43,
        accel: spec.type === 'supercar' ? 28 : spec.type === 'moto' ? 30 : 22,
        handling: spec.type === 'moto' ? 3.2 : 2.5,
        isTraffic: false,
        isPolice: false,
        occupiedByPlayer: false,
        aiDirX: 0,
        aiDirZ: 1,
        aiTargetSpeed: 0,
        health: 100,
        paintColor: spec.color,
      });
    });

    // 14 Traffic AI Vehicles cruising Vice avenues
    const trafficColors = [0xe2e8f0, 0x3b82f6, 0x10b981, 0xf97316, 0x64748b, 0xeab308, 0x14b8a6];
    const trafficTypes: VehicleType[] = ['sports', 'muscle', 'supercar', 'moto'];
    for (let i = 0; i < 14; i++) {
      const horiz = i % 2 === 0;
      const laneIdx = i % (horiz ? this.world.roadZ.length : this.world.roadX.length);
      const laneCenter = horiz ? this.world.roadZ[laneIdx] : this.world.roadX[laneIdx];
      const dir = i % 4 < 2 ? 1 : -1;
      const laneOffset = 3.4;

      const x = horiz ? -140 + ((i * 47) % 210) : laneCenter + dir * laneOffset;
      const z = horiz ? laneCenter - dir * laneOffset : -140 + ((i * 53) % 260);
      const yaw = horiz ? (dir > 0 ? Math.PI / 2 : -Math.PI / 2) : dir > 0 ? 0 : Math.PI;
      const type = trafficTypes[i % trafficTypes.length];
      const color = trafficColors[i % trafficColors.length];
      const rig = createVehicleModel(type, color, this.textures.contactShadow, false);
      rig.root.position.set(x, 0.02, z);
      rig.root.rotation.y = yaw;
      this.scene.add(rig.root);

      const names = VEHICLE_NAMES[type];
      this.vehicles.push({
        id: `traffic_${i}`,
        name: names[i % names.length],
        type,
        rig,
        x,
        y: 0.02,
        z,
        yaw,
        speed: 11,
        steerAngle: 0,
        maxSpeed: type === 'supercar' ? 50 : 40,
        accel: 21,
        handling: 2.4,
        isTraffic: true,
        isPolice: false,
        occupiedByPlayer: false,
        aiDirX: horiz ? dir : 0,
        aiDirZ: horiz ? 0 : dir,
        aiTargetSpeed: 10 + (i % 4) * 1.8,
        health: 100,
        paintColor: color,
      });
    }
  }

  private spawnPedestrians(): void {
    const shirtPalette = [0xf43f5e, 0x06b6d4, 0xf59e0b, 0x8b5cf6, 0x10b981, 0xf8fafc, 0xec4899];
    const pantsPalette = [0x1e293b, 0x334155, 0xe2e8f0, 0x3f3f46];

    for (let i = 0; i < 24; i++) {
      const rig = createCharacterModel({
        shirtColor: shirtPalette[i % shirtPalette.length],
        pantsColor: pantsPalette[i % pantsPalette.length],
        skinColor: i % 3 === 0 ? 0x8d5524 : i % 3 === 1 ? 0xc68642 : 0xe0ac69,
        isPolice: false,
        shadowTexture: this.textures.contactShadow,
      });
      const rx = this.world.roadX[i % this.world.roadX.length];
      const side = i % 2 === 0 ? 8.8 : -8.8;
      const x = i >= 20 ? 112 + (i % 3) * 4 : rx + side; // Some beachgoers!
      const z = -140 + ((i * 29) % 280);
      const y = this.groundHeightAt(x, z);
      rig.root.position.set(x, y, z);
      this.scene.add(rig.root);

      this.npcs.push({
        id: `ped_${i}`,
        rig,
        x,
        y,
        z,
        yaw: Math.random() * Math.PI * 2,
        vx: 0,
        vz: 0,
        health: 60,
        isPolice: false,
        isHostile: false,
        fleeTimer: 0,
        shootCooldown: 0,
        walkDirAngle: (i % 2) * Math.PI,
        turnTimer: 2 + Math.random() * 5,
        alive: true,
        respawnTimer: 0,
      });
    }
  }

  private spawnPoliceWave(count: number): void {
    // Spawn Police Cruisers on nearby roads if not enough active
    const existingCopCars = this.vehicles.filter((v) => v.isPolice && !v.occupiedByPlayer).length;
    if (existingCopCars < Math.min(4, count)) {
      const angle = Math.random() * Math.PI * 2;
      const sx = THREE.MathUtils.clamp(this.px + Math.cos(angle) * 75, -165, 92);
      const sz = THREE.MathUtils.clamp(this.pz + Math.sin(angle) * 75, -165, 165);
      const rig = createVehicleModel('police', 0xffffff, this.textures.contactShadow, false);
      rig.root.position.set(sx, 0.02, sz);
      this.scene.add(rig.root);
      this.vehicles.push({
        id: `copcar_${Date.now()}_${Math.random()}`,
        name: 'VCPD Interceptor',
        type: 'police',
        rig,
        x: sx,
        y: 0.02,
        z: sz,
        yaw: Math.atan2(this.px - sx, this.pz - sz),
        speed: 14,
        steerAngle: 0,
        maxSpeed: 42,
        accel: 24,
        handling: 2.6,
        isTraffic: true,
        isPolice: true,
        occupiedByPlayer: false,
        aiDirX: 0,
        aiDirZ: 1,
        aiTargetSpeed: 24,
        health: 140,
        paintColor: 0xffffff,
      });
    }

    // Spawn on-foot VCPD Officers if below cap
    const existingCops = this.npcs.filter((n) => n.isPolice && n.alive).length;
    if (existingCops < Math.min(5, count + 1)) {
      const ang = Math.random() * Math.PI * 2;
      const cx = THREE.MathUtils.clamp(this.px + Math.cos(ang) * 42, -165, 110);
      const cz = THREE.MathUtils.clamp(this.pz + Math.sin(ang) * 42, -165, 165);
      const rig = createCharacterModel({
        shirtColor: 0x172554,
        pantsColor: 0x0f172a,
        isPolice: true,
        shadowTexture: this.textures.contactShadow,
      });
      rig.setWeapon('pistol');
      const cy = this.groundHeightAt(cx, cz);
      rig.root.position.set(cx, cy, cz);
      this.scene.add(rig.root);
      this.npcs.push({
        id: `cop_${Date.now()}_${Math.random()}`,
        rig,
        x: cx,
        y: cy,
        z: cz,
        yaw: 0,
        vx: 0,
        vz: 0,
        health: 95,
        isPolice: true,
        isHostile: true,
        fleeTimer: 0,
        shootCooldown: 1.0,
        walkDirAngle: 0,
        turnTimer: 0,
        alive: true,
        respawnTimer: 0,
      });
    }
  }

  private startMission(idx: number): void {
    this.missionIndex = idx % 4;
    // Clean any leftover hostile mission NPCs
    this.npcs = this.npcs.filter((n) => {
      if (n.isHostile && !n.isPolice) {
        this.scene.remove(n.rig.root);
        return false;
      }
      return true;
    });

    if (this.missionIndex === 0) {
      this.currentMission = {
        id: 'm_ocean_drop',
        title: 'Ocean Drive Pickup',
        objective: 'Recover the cartel briefcase on Ocean Beach boardwalk.',
        kind: 'pickup',
        reward: 1200,
        targetX: 118,
        targetZ: -75,
        distanceMeters: 0,
        step: 1,
        totalSteps: 1,
      };
    } else if (this.missionIndex === 1) {
      this.raceCheckpoints = [
        [90, -90],
        [-30, -90],
        [-30, 90],
        [90, 90],
      ];
      this.currentMission = {
        id: 'm_vice_sprint',
        title: 'Vice Neon Sprint',
        objective: 'Hit Checkpoint 1/4 along Ocean Drive (Vehicle recommended).',
        kind: 'race',
        reward: 2000,
        targetX: this.raceCheckpoints[0][0],
        targetZ: this.raceCheckpoints[0][1],
        distanceMeters: 0,
        step: 1,
        totalSteps: this.raceCheckpoints.length,
      };
    } else if (this.missionIndex === 2) {
      // Spawn 4 Cartel Enforcers at Central Plaza (0, 0)
      const offsets: [number, number][] = [
        [-10, -10],
        [10, -10],
        [-10, 10],
        [10, 10],
      ];
      offsets.forEach(([ox, oz], k) => {
        const rig = createCharacterModel({
          shirtColor: 0x7f1d1d,
          pantsColor: 0x18181b,
          shadowTexture: this.textures.contactShadow,
        });
        rig.setWeapon('smg');
        rig.root.position.set(ox, 0.22, oz);
        this.scene.add(rig.root);
        this.npcs.push({
          id: `cartel_${k}`,
          rig,
          x: ox,
          y: 0.22,
          z: oz,
          yaw: 0,
          vx: 0,
          vz: 0,
          health: 85,
          isPolice: false,
          isHostile: true,
          fleeTimer: 0,
          shootCooldown: 0.8 + k * 0.3,
          walkDirAngle: 0,
          turnTimer: 0,
          alive: true,
          respawnTimer: 0,
        });
      });
      this.currentMission = {
        id: 'm_cartel_plaza',
        title: 'Plaza Cartel Sweep',
        objective: 'Eliminate the 4 cartel enforcers at Vice Central Plaza (0/4).',
        kind: 'takedown',
        reward: 2800,
        targetX: 0,
        targetZ: 0,
        distanceMeters: 0,
        step: 0,
        totalSteps: 4,
      };
    } else {
      this.currentMission = {
        id: 'm_heat_evasion',
        title: 'Coastal Heat Evasion',
        objective: 'Reach the Malibu Safehouse Pier & lose any VCPD tail.',
        kind: 'evade',
        reward: 2400,
        targetX: 126,
        targetZ: 105,
        distanceMeters: 0,
        step: 1,
        totalSteps: 1,
      };
    }
    if (this.currentMission) {
      this.missionMarker.visible = true;
      this.missionMarker.position.set(this.currentMission.targetX, 0, this.currentMission.targetZ);
    }
  }

  private completeCurrentMission(): void {
    if (!this.currentMission) return;
    const reward = this.currentMission.reward;
    this.cash += reward;
    this.missionsCompleted += 1;
    this.audio.playMissionComplete();
    this.showToast(`Mission Passed! +$${reward.toLocaleString()}`);
    this.startMission(this.missionIndex + 1);
  }

  private addCrimeHeat(amount: number): void {
    const prevStars = this.wantedLevel;
    this.wantedHeat = Math.min(100, this.wantedHeat + amount);
    this.wantedCooldown = 14;
    const newStars = Math.min(5, Math.ceil(this.wantedHeat / 20));
    if (newStars > prevStars) {
      this.wantedLevel = newStars;
      this.showToast(`Wanted Level: ${newStars} Star${newStars > 1 ? 's' : ''} — VCPD Dispatched`);
      this.spawnPoliceWave(newStars);
    } else if (this.wantedLevel > 0) {
      this.spawnPoliceWave(this.wantedLevel);
    }
  }

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleWindowBlur);

    const canvas = this.renderer.domElement;
    canvas.addEventListener('mousedown', this.handleMouseDown);
    window.addEventListener('mousemove', this.handleMouseMove);
    window.addEventListener('mouseup', this.handleMouseUp);
    canvas.addEventListener('wheel', this.handleWheel, { passive: true });
    canvas.addEventListener('contextmenu', this.handleContextMenu);
    canvas.addEventListener('touchstart', this.handleTouchStart, { passive: false });
    canvas.addEventListener('touchmove', this.handleTouchMove, { passive: false });
    canvas.addEventListener('touchend', this.handleTouchEnd);
    canvas.addEventListener('webglcontextlost', this.handleContextLost);
  }

  private handleContextLost = (e: Event) => {
    e.preventDefault();
  };

  private handleContextMenu = (e: MouseEvent) => {
    e.preventDefault();
  };

  private handleResize = () => {
    if (this.disposed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
  };

  private handleWindowBlur = () => {
    this.keysHeld.clear();
    this.fireHeld = false;
    this.camDragging = false;
  };

  private handleKeyDown = (e: KeyboardEvent) => {
    if (e.repeat) {
      this.keysHeld.add(e.code);
      return;
    }

    this.keysHeld.add(e.code);

    if (this.screen === 'title' && (e.code === 'Enter' || e.code === 'Space')) {
      e.preventDefault();
      this.startGame();
      return;
    }

    if (e.code === 'Escape') {
      if (this.activeBuilding) {
        this.closeBuilding();
      } else if (this.screen === 'playing') {
        this.setScreen('paused');
      } else if (this.screen === 'paused') {
        this.setScreen('playing');
      }
      return;
    }

    if (this.screen !== 'playing' || this.activeBuilding) return;

    this.audio.init();

    if (e.code === 'Space') {
      if (!this.activeVehicle) {
        this.jumpBuffer = 0.14;
      }
    } else if (e.code === 'KeyE') {
      this.triggerInteract();
    } else if (e.code === 'KeyF') {
      this.fireHeld = true;
      this.tryFireWeapon();
    } else if (e.code === 'Digit1') {
      this.selectWeapon('fists');
    } else if (e.code === 'Digit2') {
      this.selectWeapon('pistol');
    } else if (e.code === 'Digit3') {
      this.selectWeapon('smg');
    } else if (e.code === 'Digit4') {
      this.selectWeapon('rifle');
    } else if (e.code === 'KeyQ') {
      this.cycleWeapon();
    }
  };

  private handleKeyUp = (e: KeyboardEvent) => {
    this.keysHeld.delete(e.code);
    if (e.code === 'KeyF') {
      this.fireHeld = false;
    }
  };

  private handleMouseDown = (e: MouseEvent) => {
    if (this.screen !== 'playing' || this.activeBuilding) return;
    this.audio.init();

    if (e.button === 0) {
      this.camDragging = true;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      // Left click fires weapon when on foot, or hold-drag rotates 360° camera
      if (!this.activeVehicle) {
        this.fireHeld = true;
        this.tryFireWeapon();
      }
    } else if (e.button === 2) {
      this.camDragging = true;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
    }
  };

  private handleMouseMove = (e: MouseEvent) => {
    if (this.screen !== 'playing' || this.activeBuilding) return;
    if (document.pointerLockElement === this.renderer.domElement) {
      this.camYaw -= e.movementX * 0.0032;
      this.camPitch = THREE.MathUtils.clamp(this.camPitch + e.movementY * 0.0028, -0.22, 1.08);
    } else if (this.camDragging) {
      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      this.camYaw -= dx * 0.0055;
      this.camPitch = THREE.MathUtils.clamp(this.camPitch + dy * 0.0045, -0.22, 1.08);
    }
  };

  private handleMouseUp = () => {
    this.camDragging = false;
    this.fireHeld = false;
  };

  private handleWheel = (e: WheelEvent) => {
    if (this.screen !== 'playing') return;
    this.camDist = THREE.MathUtils.clamp(this.camDist + e.deltaY * 0.004, 3.8, 12.5);
  };

  private handleTouchStart = (e: TouchEvent) => {
    if (this.screen !== 'playing' || this.activeBuilding) return;
    this.audio.init();
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (this.touchCamId === null) {
        this.touchCamId = t.identifier;
        this.lastPointerX = t.clientX;
        this.lastPointerY = t.clientY;
      }
    }
  };

  private handleTouchMove = (e: TouchEvent) => {
    if (this.screen !== 'playing' || this.activeBuilding) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === this.touchCamId) {
        e.preventDefault();
        const dx = t.clientX - this.lastPointerX;
        const dy = t.clientY - this.lastPointerY;
        this.lastPointerX = t.clientX;
        this.lastPointerY = t.clientY;
        this.camYaw -= dx * 0.0065;
        this.camPitch = THREE.MathUtils.clamp(this.camPitch + dy * 0.005, -0.2, 1.05);
      }
    }
  };

  private handleTouchEnd = (e: TouchEvent) => {
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === this.touchCamId) {
        this.touchCamId = null;
      }
    }
  };

  // Public Controls API for React UI & Touch Buttons
  public startGame(): void {
    this.audio.init();
    this.screen = 'playing';
    this.showToast('Welcome to Vice City — Explore, Drive & Build Your Empire');
    this.emitHud();
  }

  public setScreen(screen: GameScreen): void {
    this.screen = screen;
    this.keysHeld.clear();
    this.fireHeld = false;
    this.emitHud();
  }

  public respawnPlayer(): void {
    this.health = this.maxHealth;
    this.armor = 25;
    this.wantedLevel = 0;
    this.wantedHeat = 0;
    this.cash = Math.max(0, this.cash - 250);
    if (this.activeVehicle) {
      this.activeVehicle.occupiedByPlayer = false;
      this.activeVehicle = null;
    }
    this.px = 84;
    this.pz = 14;
    this.py = this.groundHeightAt(this.px, this.pz);
    this.pvy = 0;
    this.playerRig.root.visible = true;
    this.screen = 'playing';
    this.showToast('Discharged from Vice Medical Center (-$250)');
    this.emitHud();
  }

  public setTouchControls(patch: Partial<TouchControlState>): void {
    Object.assign(this.touchInput, patch);
  }

  public triggerJump(): void {
    if (this.screen !== 'playing' || this.activeBuilding) return;
    this.audio.init();
    if (!this.activeVehicle) {
      this.jumpBuffer = 0.16;
    }
  }

  public triggerFire(active: boolean): void {
    if (this.screen !== 'playing' || this.activeBuilding) return;
    this.audio.init();
    this.fireHeld = active;
    if (active) this.tryFireWeapon();
  }

  public triggerInteract(): void {
    if (this.screen !== 'playing' || this.activeBuilding) return;
    this.audio.init();

    // 1. If in vehicle, exit cleanly beside driver door
    if (this.activeVehicle) {
      const v = this.activeVehicle;
      v.occupiedByPlayer = false;
      this.activeVehicle = null;
      const exitX = v.x - Math.cos(v.yaw) * 2.1;
      const exitZ = v.z + Math.sin(v.yaw) * 2.1;
      this.px = exitX;
      this.pz = exitZ;
      this.py = this.groundHeightAt(exitX, exitZ);
      this.pvy = 0;
      this.playerRig.root.visible = true;
      this.audio.playVehicleDoor();
      this.emitHud();
      return;
    }

    // 2. Check nearby interactive building
    for (const ib of this.world.interactiveBuildings) {
      const dist = Math.hypot(this.px - ib.x, this.pz - ib.z);
      if (dist <= ib.radius) {
        if (ib.kind === 'club') {
          this.showToast('Malibu Neon Club: New Vice Contract Activated');
          this.startMission((this.missionIndex + 1) % 4);
        } else {
          this.activeBuilding = ib.kind;
          this.keysHeld.clear();
          this.fireHeld = false;
          this.emitHud();
        }
        return;
      }
    }

    // 3. Find nearest vehicle within 4.4m
    let bestV: VehicleEntity | null = null;
    let bestDist = 4.4;
    for (const v of this.vehicles) {
      const d = Math.hypot(this.px - v.x, this.pz - v.z);
      if (d < bestDist) {
        bestDist = d;
        bestV = v;
      }
    }

    if (bestV) {
      this.activeVehicle = bestV;
      bestV.occupiedByPlayer = true;
      bestV.isTraffic = false;
      if (bestV.isPolice) {
        this.addCrimeHeat(22);
      }
      this.audio.playVehicleDoor();
      this.showToast(`Entered ${bestV.name}`);
      this.emitHud();
    }
  }

  public closeBuilding(): void {
    this.activeBuilding = null;
    this.emitHud();
  }

  public selectWeapon(w: WeaponId): void {
    if (!this.unlockedWeapons.has(w)) return;
    this.weapon = w;
    this.playerRig.setWeapon(w);
    this.emitHud();
  }

  public cycleWeapon(): void {
    const order: WeaponId[] = ['fists', 'pistol', 'smg', 'rifle'];
    const unlocked = order.filter((w) => this.unlockedWeapons.has(w));
    const idx = unlocked.indexOf(this.weapon);
    const next = unlocked[(idx + 1) % unlocked.length];
    this.selectWeapon(next);
  }

  public setWeather(w: WeatherMode): void {
    this.weather = w;
    this.showToast(`Weather: ${w.charAt(0).toUpperCase() + w.slice(1)}`);
    this.emitHud();
  }

  public setTimePreset(preset: TimePreset): void {
    const map: Record<TimePreset, number> = { dawn: 6.4, noon: 12.5, sunset: 17.8, night: 22.5 };
    this.timeOfDay = map[preset];
    this.autoDayCycle = false;
    this.showToast(`Time: ${preset.charAt(0).toUpperCase() + preset.slice(1)}`);
    this.emitHud();
  }

  public buyWeaponOrAmmo(w: WeaponId): void {
    const spec = WEAPONS[w];
    if (this.cash < spec.price) {
      this.showToast('Not enough cash!');
      return;
    }
    this.cash -= spec.price;
    this.unlockedWeapons.add(w);
    this.ammo[w] += spec.ammoPack;
    this.selectWeapon(w);
    this.audio.playCashPickup();
    this.showToast(`Purchased ${spec.name} (+${spec.ammoPack} ammo)`);
    this.emitHud();
  }

  public buyArmor(): void {
    if (this.cash < 300) {
      this.showToast('Need $300 for Tactical Vest');
      return;
    }
    this.cash -= 300;
    this.armor = 100;
    this.audio.playCashPickup();
    this.showToast('Body Armor Restored (100%)');
    this.emitHud();
  }

  public serviceVehicle(colorHex?: number): void {
    if (this.cash < 250) {
      this.showToast('Need $250 for Vice Customs');
      return;
    }
    this.cash -= 250;
    this.nitro = 100;
    if (this.activeVehicle) {
      this.activeVehicle.health = 100;
      if (colorHex !== undefined) {
        this.activeVehicle.paintColor = colorHex;
        this.activeVehicle.rig.bodyGroup.traverse((obj) => {
          if (obj instanceof THREE.Mesh && obj.material instanceof THREE.MeshPhysicalMaterial && obj.material.clearcoat > 0.5 && !obj.material.transparent) {
            obj.material.color.setHex(colorHex);
          }
        });
      }
    }
    this.wantedHeat = 0;
    this.wantedLevel = 0;
    this.audio.playCashPickup();
    this.showToast('Vehicle Repaired, Resprayed & Heat Cleared');
    this.emitHud();
  }

  public usePenthouseService(action: 'heal' | 'sleep'): void {
    this.health = this.maxHealth;
    this.wantedHeat = 0;
    this.wantedLevel = 0;
    if (action === 'sleep') {
      this.timeOfDay = (this.timeOfDay + 6) % 24;
    }
    this.audio.playMissionComplete();
    this.showToast(action === 'sleep' ? 'Rested 6 hours — Health & Heat Cleared' : 'Full Health Restored & Heat Cleared');
    this.closeBuilding();
  }

  public toggleAutoCycle(): void {
    this.autoDayCycle = !this.autoDayCycle;
    this.emitHud();
  }

  public toggleMute(): boolean {
    const next = !this.audio.isMuted();
    this.audio.setMuted(next);
    return next;
  }

  private tryFireWeapon(): void {
    if (this.fireCooldown > 0 || this.activeVehicle) return;
    const spec = WEAPONS[this.weapon];
    if (this.weapon !== 'fists' && this.ammo[this.weapon] <= 0) {
      this.showToast('Out of ammo! Visit Ammu-Nation');
      this.selectWeapon('fists');
      return;
    }

    this.fireCooldown = 1 / spec.fireRate;
    if (this.weapon !== 'fists') {
      this.ammo[this.weapon] -= 1;
      this.muzzleTimer = 0.06;
    }
    this.audio.playWeaponFire(this.weapon);

    // Face camera aim direction when firing
    this.pYaw = this.camYaw + Math.PI;
    this.shakeIntensity = Math.max(this.shakeIntensity, this.weapon === 'fists' ? 0.05 : 0.14);

    // Compute shot origin & direction
    const originX = this.px;
    const originY = this.py + 1.35;
    const originZ = this.pz;
    const spreadYaw = (Math.random() - 0.5) * spec.spread;
    const dirX = Math.sin(this.pYaw + spreadYaw);
    const dirZ = Math.cos(this.pYaw + spreadYaw);

    if (this.weapon !== 'fists') {
      // Spawn visual tracer
      const tracer = new THREE.Mesh(this.sharedTracerGeo, this.sharedTracerMat);
      tracer.position.set(originX + dirX * 0.7, originY, originZ + dirZ * 0.7);
      tracer.rotation.y = this.pYaw + spreadYaw;
      this.scene.add(tracer);
      this.tracers.push({
        mesh: tracer,
        vel: new THREE.Vector3(dirX * 115, 0, dirZ * 115),
        life: 0.45,
      });
    }

    // Hitscan check against NPCs & Vehicles
    let hitAny = false;
    for (const npc of this.npcs) {
      if (!npc.alive) continue;
      const toX = npc.x - originX;
      const toZ = npc.z - originZ;
      const proj = toX * dirX + toZ * dirZ;
      if (proj < 0 || proj > spec.range) continue;
      const perp = Math.abs(toX * dirZ - toZ * dirX);
      if (perp < 0.95) {
        npc.health -= spec.damage;
        hitAny = true;
        this.spawnSparkBurst(npc.x, npc.y + 1.1, npc.z, 0xef4444, 6);
        this.audio.playImpact(0.8);
        if (npc.health <= 0) {
          this.handleNpcEliminated(npc);
        } else if (!npc.isHostile) {
          npc.fleeTimer = 8;
        }
        break;
      }
    }

    if (!hitAny && this.weapon !== 'fists') {
      this.addCrimeHeat(4);
    } else if (hitAny) {
      this.hitstopTimer = 0.04;
      this.addCrimeHeat(10);
    }

    // Panic nearby pedestrians when gunshots fire
    if (this.weapon !== 'fists') {
      for (const npc of this.npcs) {
        if (!npc.alive || npc.isHostile || npc.isPolice) continue;
        if (Math.hypot(npc.x - this.px, npc.z - this.pz) < 28) {
          npc.fleeTimer = 7;
        }
      }
    }
  }

  private handleNpcEliminated(npc: NpcEntity): void {
    npc.alive = false;
    npc.rig.root.visible = false;
    npc.respawnTimer = npc.isHostile && !npc.isPolice ? 9999 : 18;
    this.spawnSparkBurst(npc.x, npc.y + 0.8, npc.z, 0xfbbf24, 10);

    // Drop cash pickup
    this.spawnCashPickup(npc.x, npc.z, npc.isPolice ? 120 : npc.isHostile ? 220 : 65);

    if (npc.isPolice) {
      this.addCrimeHeat(22);
    } else if (!npc.isHostile) {
      this.addCrimeHeat(14);
    }

    // Check Cartel Takedown mission progress
    if (this.currentMission && this.currentMission.kind === 'takedown' && npc.isHostile && !npc.isPolice) {
      this.currentMission.step += 1;
      this.currentMission.objective = `Eliminate the 4 cartel enforcers at Vice Central Plaza (${this.currentMission.step}/${this.currentMission.totalSteps}).`;
      if (this.currentMission.step >= this.currentMission.totalSteps) {
        this.completeCurrentMission();
      }
    }
  }

  private spawnCashPickup(x: number, z: number, amount: number): void {
    const g = new THREE.Group();
    const stack = new THREE.Mesh(
      new THREE.BoxGeometry(0.48, 0.22, 0.28),
      new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x16a34a, emissiveIntensity: 0.45, roughness: 0.4 }),
    );
    stack.position.y = 0.4;
    g.add(stack);
    g.position.set(x, this.groundHeightAt(x, z), z);
    this.scene.add(g);
    this.pickups.push({ mesh: g, x, z, amount, active: true });
  }

  private spawnSparkBurst(x: number, y: number, z: number, colorHex: number, count: number): void {
    const mat = new THREE.MeshBasicMaterial({ color: colorHex });
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(this.sharedSparkGeo, mat);
      m.position.set(x, y, z);
      this.scene.add(m);
      this.particles.push({
        mesh: m,
        vel: new THREE.Vector3((Math.random() - 0.5) * 9, 2 + Math.random() * 6, (Math.random() - 0.5) * 9),
        life: 0.35 + Math.random() * 0.2,
        maxLife: 0.55,
      });
    }
  }

  private resolveBuildingCollision(x: number, z: number, radius: number): [number, number, boolean] {
    let rx = x;
    let rz = z;
    let hit = false;
    const colliders: BuildingCollider[] = this.world.colliders;
    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      const closestX = THREE.MathUtils.clamp(rx, c.minX, c.maxX);
      const closestZ = THREE.MathUtils.clamp(rz, c.minZ, c.maxZ);
      const dx = rx - closestX;
      const dz = rz - closestZ;
      const distSq = dx * dx + dz * dz;
      if (distSq < radius * radius) {
        hit = true;
        const dist = Math.sqrt(distSq) || 0.001;
        const push = radius - dist;
        rx += (dx / dist) * push;
        rz += (dz / dist) * push;
      }
    }
    // World Bounds (keep inside Miami Beach coastline & city avenues)
    rx = THREE.MathUtils.clamp(rx, -185, 146);
    rz = THREE.MathUtils.clamp(rz, -185, 185);
    return [rx, rz, hit];
  }

  private scheduleNextTick(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(() => this.tick());
    } else {
      this.frameId = requestAnimationFrame(() => this.tick());
    }
  }

  private afterDraw(cb: () => void): void {
    if (this.disposed) return;
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick(): void {
    if (this.disposed) return;
    const now = performance.now();
    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const dt = Math.min(rawDt, 0.05);

    if (this.screen === 'title') {
      // Live cinematic Vice City flyover on Title Screen!
      this.elapsed += dt;
      if (this.autoDayCycle) {
        this.timeOfDay = (this.timeOfDay + dt * 0.05) % 24;
      }
      const orbitA = this.elapsed * 0.11;
      const cx = 60 + Math.cos(orbitA) * 58;
      const cz = Math.sin(orbitA) * 65;
      this.camera.position.set(cx, 24 + Math.sin(this.elapsed * 0.3) * 4, cz);
      this.camera.lookAt(20, 9, 0);
      this.world.update({
        dt,
        elapsed: this.elapsed,
        timeOfDay: this.timeOfDay,
        weather: this.weather,
        cameraPos: this.camera.position,
        playerPos: _v1.set(60, 0, 0),
        lightningFlash: 0,
      });
      this.renderer.render(this.scene, this.camera);
      this.scheduleNextTick();
      return;
    }

    if (this.screen === 'playing' && !this.activeBuilding) {
      if (this.hitstopTimer > 0) {
        this.hitstopTimer -= dt;
      } else {
        this.elapsed += dt;
        this.stepSimulation(dt);
      }
    } else {
      this.audio.updateContinuous({
        inVehicle: false,
        speedRatio: 0,
        isMoto: false,
        drifting: false,
        sirenIntensity: 0,
        rainIntensity: 0,
        elapsed: this.elapsed,
        paused: true,
      });
    }

    this.renderer.render(this.scene, this.camera);
    this.scheduleNextTick();
  }

  private stepSimulation(dt: number): void {
    // Dynamic Day-Night Cycle (1 full cycle ~ 4 minutes real time)
    if (this.autoDayCycle) {
      this.timeOfDay = (this.timeOfDay + dt * 0.1) % 24;
    }

    // Thunderstorm lightning
    if (this.weather === 'storm') {
      this.lightningTimer -= dt;
      if (this.lightningTimer <= 0) {
        this.lightningFlash = 1.0;
        this.lightningTimer = 7 + Math.random() * 9;
        this.audio.playThunder();
      }
    }
    this.lightningFlash = Math.max(0, this.lightningFlash - dt * 3.2);

    // Cooldowns & Toast
    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    this.muzzleTimer = Math.max(0, this.muzzleTimer - dt);
    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) this.toast = null;
    }

    // Continuous automatic weapon firing
    if (this.fireHeld && WEAPONS[this.weapon].automatic && !this.activeVehicle) {
      this.tryFireWeapon();
    }

    // Wanted Level Decay
    if (this.wantedLevel > 0) {
      this.wantedCooldown -= dt;
      if (this.wantedCooldown <= 0) {
        this.wantedHeat = Math.max(0, this.wantedHeat - dt * 6);
        const targetStars = Math.ceil(this.wantedHeat / 20);
        if (targetStars < this.wantedLevel) {
          this.wantedLevel = targetStars;
          if (this.wantedLevel === 0) {
            this.showToast('Evaded VCPD Pursuit!');
          }
        }
      }
    }

    // 1. Update Player or Active Vehicle
    let playerSpeed = 0;
    let isSprinting = false;
    let drifting = false;

    if (this.activeVehicle) {
      const v = this.activeVehicle;
      const throttle =
        (this.keysHeld.has('KeyW') || this.keysHeld.has('ArrowUp') || this.touchInput.accelerate || this.touchInput.moveY > 0.2 ? 1 : 0) -
        (this.keysHeld.has('KeyS') || this.keysHeld.has('ArrowDown') || this.touchInput.brake || this.touchInput.moveY < -0.2 ? 1 : 0);

      const steerInput =
        (this.keysHeld.has('KeyA') || this.keysHeld.has('ArrowLeft') ? 1 : 0) -
        (this.keysHeld.has('KeyD') || this.keysHeld.has('ArrowRight') ? 1 : 0) -
        this.touchInput.moveX;

      const boosting = (this.keysHeld.has('ShiftLeft') || this.keysHeld.has('ShiftRight') || this.touchInput.sprint) && this.nitro > 1 && throttle > 0;
      if (boosting) {
        this.nitro = Math.max(0, this.nitro - dt * 26);
      } else {
        this.nitro = Math.min(100, this.nitro + dt * 7.5);
      }

      const maxSpd = v.maxSpeed * (boosting ? 1.32 : 1.0);
      const accelForce = v.accel * (boosting ? 1.5 : 1.0);

      if (throttle > 0) {
        v.speed += accelForce * dt;
      } else if (throttle < 0) {
        v.speed -= (v.speed > 2 ? accelForce * 1.6 : accelForce * 0.75) * dt;
      } else {
        v.speed = THREE.MathUtils.damp(v.speed, 0, 1.4, dt);
      }
      v.speed = THREE.MathUtils.clamp(v.speed, -14, maxSpd);

      const steerTarget = THREE.MathUtils.clamp(steerInput, -1, 1) * 0.52;
      v.steerAngle = THREE.MathUtils.damp(v.steerAngle, steerTarget, 10, dt);

      const speedTurnFactor = THREE.MathUtils.clamp(Math.abs(v.speed) / 8, 0, 1);
      const reverseSign = v.speed >= 0 ? 1 : -1;
      v.yaw += v.steerAngle * v.handling * speedTurnFactor * reverseSign * dt;

      if (Math.abs(v.speed) > 15 && Math.abs(steerInput) > 0.5) {
        drifting = true;
      }

      const nextX = v.x + Math.sin(v.yaw) * v.speed * dt;
      const nextZ = v.z + Math.cos(v.yaw) * v.speed * dt;
      const [colX, colZ, hitWall] = this.resolveBuildingCollision(nextX, nextZ, v.type === 'moto' ? 0.9 : 1.65);

      if (hitWall && Math.abs(v.speed) > 8) {
        this.audio.playImpact(Math.abs(v.speed) / 24);
        this.shakeIntensity = Math.max(this.shakeIntensity, Math.min(0.65, Math.abs(v.speed) / 40));
        v.speed *= -0.32;
      }

      v.x = colX;
      v.z = colZ;
      v.y = this.groundHeightAt(v.x, v.z);
      v.rig.root.position.set(v.x, v.y, v.z);
      v.rig.root.rotation.y = v.yaw;

      // Suspension body pitch & roll + wheel rotation
      v.rig.bodyGroup.rotation.z = THREE.MathUtils.damp(
        v.rig.bodyGroup.rotation.z,
        v.type === 'moto' ? -v.steerAngle * speedTurnFactor * 0.55 : v.steerAngle * speedTurnFactor * 0.14,
        10,
        dt,
      );
      v.rig.bodyGroup.rotation.x = THREE.MathUtils.damp(
        v.rig.bodyGroup.rotation.x,
        -throttle * 0.045,
        8,
        dt,
      );

      v.rig.frontWheels.forEach((fw) => {
        fw.rotation.y = v.steerAngle;
      });
      v.rig.allWheels.forEach((w) => {
        w.rotation.x += (v.speed * dt) / 0.36;
      });

      // Position seated player inside vehicle
      this.px = v.x;
      this.py = v.y;
      this.pz = v.z;
      this.pYaw = v.yaw;
      this.playerRig.root.visible = v.type === 'moto';
      if (v.type === 'moto') {
        this.playerRig.root.position.set(v.x, v.y, v.z);
        this.playerRig.root.rotation.y = v.yaw;
      }

      // Gentle chase camera auto-align unless dragging
      if (!this.camDragging && this.touchCamId === null && Math.abs(v.speed) > 3.5) {
        const desiredCamYaw = v.yaw + Math.PI;
        let diff = desiredCamYaw - this.camYaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.camYaw += diff * (1 - Math.exp(-2.6 * dt));
      }

      playerSpeed = Math.abs(v.speed);
    } else {
      // On-Foot Movement (Camera-relative)
      const inForward =
        (this.keysHeld.has('KeyW') || this.keysHeld.has('ArrowUp') ? 1 : 0) -
        (this.keysHeld.has('KeyS') || this.keysHeld.has('ArrowDown') ? 1 : 0) +
        this.touchInput.moveY;
      const inRight =
        (this.keysHeld.has('KeyD') || this.keysHeld.has('ArrowRight') ? 1 : 0) -
        (this.keysHeld.has('KeyA') || this.keysHeld.has('ArrowLeft') ? 1 : 0) +
        this.touchInput.moveX;

      const mag = Math.hypot(inForward, inRight);
      isSprinting = this.keysHeld.has('ShiftLeft') || this.keysHeld.has('ShiftRight') || this.touchInput.sprint;
      const moveSpeed = isSprinting ? 10.6 : 5.4;

      if (mag > 0.08) {
        const nf = inForward / Math.max(1, mag);
        const nr = inRight / Math.max(1, mag);
        // Camera forward in XZ: (-sin(camYaw), -cos(camYaw)); right: (cos(camYaw), -sin(camYaw))
        const fwdX = -Math.sin(this.camYaw);
        const fwdZ = -Math.cos(this.camYaw);
        const rightX = Math.cos(this.camYaw);
        const rightZ = -Math.sin(this.camYaw);

        const dirX = fwdX * nf + rightX * nr;
        const dirZ = fwdZ * nf + rightZ * nr;
        const moveScale = Math.min(1, mag) * moveSpeed;

        const nextX = this.px + dirX * moveScale * dt;
        const nextZ = this.pz + dirZ * moveScale * dt;
        const [colX, colZ] = this.resolveBuildingCollision(nextX, nextZ, 0.45);
        this.px = colX;
        this.pz = colZ;
        playerSpeed = moveScale;

        const targetYaw = Math.atan2(dirX, dirZ);
        let dYaw = targetYaw - this.pYaw;
        while (dYaw > Math.PI) dYaw -= Math.PI * 2;
        while (dYaw < -Math.PI) dYaw += Math.PI * 2;
        this.pYaw += dYaw * (1 - Math.exp(-14 * dt));

        if (this.pGrounded) {
          this.audio.playFootstep(isSprinting);
        }
      }

      // Jump & Gravity with Coyote Time
      if (this.pGrounded) {
        this.coyoteTimer = 0.1;
      } else {
        this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
      }
      if (this.jumpBuffer > 0) {
        this.jumpBuffer = Math.max(0, this.jumpBuffer - dt);
        if (this.coyoteTimer > 0) {
          this.pvy = 8.4;
          this.pGrounded = false;
          this.coyoteTimer = 0;
          this.jumpBuffer = 0;
          this.audio.playJump();
        }
      }

      const groundY = this.groundHeightAt(this.px, this.pz);
      this.pvy -= 22 * dt;
      this.py += this.pvy * dt;
      if (this.py <= groundY) {
        this.py = groundY;
        this.pvy = 0;
        this.pGrounded = true;
      }

      this.playerRig.root.position.set(this.px, this.py, this.pz);
      this.playerRig.root.rotation.y = this.pYaw;
    }

    this.playerRig.animate({
      dt,
      elapsed: this.elapsed,
      speed: playerSpeed,
      sprinting: isSprinting,
      grounded: this.pGrounded,
      inVehicle: Boolean(this.activeVehicle),
      isMoto: this.activeVehicle?.type === 'moto',
      aiming: this.fireHeld && this.weapon !== 'fists',
      muzzleTimer: this.muzzleTimer,
    });

    // 2. Step Traffic & Police Vehicles AI
    const isNight = this.timeOfDay < 6.2 || this.timeOfDay > 18.2;
    let closestCopDist = 999;

    for (const v of this.vehicles) {
      // Night headlight glow
      v.rig.headlightMat.emissiveIntensity = isNight ? 2.4 : 0.45;
      if (v.rig.headlightSpot) {
        v.rig.headlightSpot.intensity = v.occupiedByPlayer && isNight ? 3.8 : 0;
      }

      if (v.isPolice && v.rig.sirenRedMat && v.rig.sirenBlueMat && v.rig.sirenLight) {
        const activeSiren = this.wantedLevel > 0 && !v.occupiedByPlayer;
        if (activeSiren) {
          const phase = Math.sin(this.elapsed * 14) > 0;
          v.rig.sirenRedMat.emissiveIntensity = phase ? 3.2 : 0.15;
          v.rig.sirenBlueMat.emissiveIntensity = phase ? 0.15 : 3.2;
          v.rig.sirenLight.intensity = 2.8;
          v.rig.sirenLight.color.setHex(phase ? 0xff2222 : 0x2266ff);
        } else {
          v.rig.sirenRedMat.emissiveIntensity = 0.2;
          v.rig.sirenBlueMat.emissiveIntensity = 0.2;
          v.rig.sirenLight.intensity = 0;
        }
      }

      if (v.occupiedByPlayer) continue;

      if (v.isPolice && this.wantedLevel > 0) {
        // Police Chase AI
        const dx = this.px - v.x;
        const dz = this.pz - v.z;
        const dist = Math.hypot(dx, dz);
        closestCopDist = Math.min(closestCopDist, dist);
        if (dist > 6.5) {
          const desiredYaw = Math.atan2(dx, dz);
          let diff = desiredYaw - v.yaw;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          v.yaw += THREE.MathUtils.clamp(diff, -2.2 * dt, 2.2 * dt);
          v.speed = THREE.MathUtils.damp(v.speed, Math.min(34, 20 + this.wantedLevel * 3), 4, dt);
        } else {
          v.speed = THREE.MathUtils.damp(v.speed, 0, 8, dt);
        }
        const nx = v.x + Math.sin(v.yaw) * v.speed * dt;
        const nz = v.z + Math.cos(v.yaw) * v.speed * dt;
        const [cx, cz, hitB] = this.resolveBuildingCollision(nx, nz, 1.65);
        if (hitB) v.yaw += 0.9 * dt;
        v.x = cx;
        v.z = cz;
      } else if (v.isTraffic) {
        // Regular Traffic Cruising along City Grid
        const nx = v.x + v.aiDirX * v.aiTargetSpeed * dt;
        const nz = v.z + v.aiDirZ * v.aiTargetSpeed * dt;
        const distToPlayer = Math.hypot(nx - this.px, nz - this.pz);
        const moveSpd = distToPlayer < 8 ? 0 : v.aiTargetSpeed;
        v.speed = THREE.MathUtils.damp(v.speed, moveSpd, 5, dt);
        v.x += v.aiDirX * v.speed * dt;
        v.z += v.aiDirZ * v.speed * dt;

        // Wrap around city perimeter seamlessly
        if (v.x > 100) v.x = -165;
        if (v.x < -175) v.x = 95;
        if (v.z > 175) v.z = -175;
        if (v.z < -175) v.z = 175;
        v.yaw = Math.atan2(v.aiDirX, v.aiDirZ);
      }

      // Collision between Player Vehicle and AI Vehicles
      if (this.activeVehicle && this.activeVehicle !== v) {
        const dx = v.x - this.activeVehicle.x;
        const dz = v.z - this.activeVehicle.z;
        const d = Math.hypot(dx, dz);
        if (d < 3.1 && d > 0.01) {
          const push = 3.1 - d;
          v.x += (dx / d) * push * 0.6;
          v.z += (dz / d) * push * 0.6;
          this.activeVehicle.x -= (dx / d) * push * 0.4;
          this.activeVehicle.z -= (dz / d) * push * 0.4;
          if (Math.abs(this.activeVehicle.speed) > 9) {
            this.audio.playImpact(0.9);
            this.shakeIntensity = Math.max(this.shakeIntensity, 0.35);
            this.spawnSparkBurst((v.x + this.activeVehicle.x) * 0.5, 0.7, (v.z + this.activeVehicle.z) * 0.5, 0xfbbf24, 6);
            this.activeVehicle.speed *= 0.6;
            if (v.isPolice) this.addCrimeHeat(15);
          }
        }
      }

      v.y = this.groundHeightAt(v.x, v.z);
      v.rig.root.position.set(v.x, v.y, v.z);
      v.rig.root.rotation.y = v.yaw;
      v.rig.allWheels.forEach((w) => {
        w.rotation.x += (v.speed * dt) / 0.36;
      });
    }

    // 3. Step Pedestrian, Cartel & Police NPCs
    for (const npc of this.npcs) {
      if (!npc.alive) {
        npc.respawnTimer -= dt;
        if (npc.respawnTimer <= 0 && (!npc.isPolice || this.wantedLevel > 0)) {
          npc.alive = true;
          npc.health = npc.isPolice ? 95 : 60;
          npc.rig.root.visible = true;
        }
        continue;
      }

      const distToPlayer = Math.hypot(this.px - npc.x, this.pz - npc.z);

      // Vehicle hit-and-run check
      if (this.activeVehicle && Math.abs(this.activeVehicle.speed) > 6 && distToPlayer < 1.9) {
        this.handleNpcEliminated(npc);
        this.audio.playImpact(0.7);
        this.hitstopTimer = 0.035;
        continue;
      }

      let speed = 1.75;
      let sprinting = false;

      if (npc.isHostile || (npc.isPolice && this.wantedLevel > 0)) {
        if (npc.isPolice) closestCopDist = Math.min(closestCopDist, distToPlayer);
        // Chase & Shoot Player
        const dx = this.px - npc.x;
        const dz = this.pz - npc.z;
        npc.yaw = Math.atan2(dx, dz);
        if (distToPlayer > 12) {
          speed = 4.6;
          sprinting = true;
        } else {
          speed = 0;
        }
        npc.shootCooldown -= dt;
        if (distToPlayer < 32 && npc.shootCooldown <= 0) {
          npc.shootCooldown = npc.isPolice ? 1.35 : 1.55;
          this.audio.playWeaponFire('pistol');
          if (Math.random() < (this.activeVehicle ? 0.25 : 0.48)) {
            this.damagePlayer(npc.isPolice ? 7 : 9);
          }
          // Enemy visual tracer toward player
          const tr = new THREE.Mesh(this.sharedTracerGeo, this.sharedTracerMat);
          tr.position.set(npc.x, npc.y + 1.3, npc.z);
          tr.rotation.y = npc.yaw;
          this.scene.add(tr);
          this.tracers.push({
            mesh: tr,
            vel: new THREE.Vector3(Math.sin(npc.yaw) * 75, 0, Math.cos(npc.yaw) * 75),
            life: 0.35,
          });
        }
      } else if (npc.fleeTimer > 0) {
        npc.fleeTimer -= dt;
        npc.yaw = Math.atan2(npc.x - this.px, npc.z - this.pz);
        speed = 5.2;
        sprinting = true;
      } else {
        npc.turnTimer -= dt;
        if (npc.turnTimer <= 0) {
          npc.walkDirAngle += (Math.random() - 0.5) * 1.8;
          npc.turnTimer = 3 + Math.random() * 5;
        }
        npc.yaw = npc.walkDirAngle;
      }

      if (speed > 0.1) {
        const nx = npc.x + Math.sin(npc.yaw) * speed * dt;
        const nz = npc.z + Math.cos(npc.yaw) * speed * dt;
        const [cx, cz, hitB] = this.resolveBuildingCollision(nx, nz, 0.42);
        if (hitB) npc.walkDirAngle += Math.PI * 0.65;
        npc.x = cx;
        npc.z = cz;
      }
      npc.y = this.groundHeightAt(npc.x, npc.z);
      npc.rig.root.position.set(npc.x, npc.y, npc.z);
      npc.rig.root.rotation.y = npc.yaw;
      npc.rig.animate({
        dt,
        elapsed: this.elapsed,
        speed,
        sprinting,
        grounded: true,
        inVehicle: false,
        isMoto: false,
        aiming: (npc.isHostile || (npc.isPolice && this.wantedLevel > 0)) && distToPlayer < 32,
        muzzleTimer: 0,
      });
    }

    // Police keep wanted timer refreshed if close
    if (this.wantedLevel > 0 && closestCopDist < 38) {
      this.wantedCooldown = Math.max(this.wantedCooldown, 9);
    }

    // 4. Update Tracers, Sparks & Cash Pickups
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const tr = this.tracers[i];
      tr.mesh.position.addScaledVector(tr.vel, dt);
      tr.life -= dt;
      if (tr.life <= 0) {
        this.scene.remove(tr.mesh);
        this.tracers.splice(i, 1);
      }
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.vel.y -= 16 * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.life -= dt;
      p.mesh.scale.setScalar(Math.max(0.01, p.life / p.maxLife));
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        this.particles.splice(i, 1);
      }
    }

    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const pk = this.pickups[i];
      pk.mesh.rotation.y += dt * 2.5;
      if (Math.hypot(this.px - pk.x, this.pz - pk.z) < 2.2) {
        this.cash += pk.amount;
        this.audio.playCashPickup();
        this.showToast(`+$${pk.amount}`);
        this.scene.remove(pk.mesh);
        this.pickups.splice(i, 1);
      }
    }

    // 5. Mission Objective Progression
    if (this.currentMission) {
      const m = this.currentMission;
      m.distanceMeters = Math.round(Math.hypot(this.px - m.targetX, this.pz - m.targetZ));
      this.missionMarker.rotation.y += dt * 1.4;
      if (m.kind === 'pickup' && m.distanceMeters < 3.8) {
        this.completeCurrentMission();
      } else if (m.kind === 'race' && m.distanceMeters < 6.0) {
        if (m.step < this.raceCheckpoints.length) {
          m.step += 1;
          const [nx, nz] = this.raceCheckpoints[m.step - 1];
          m.targetX = nx;
          m.targetZ = nz;
          m.objective = `Hit Checkpoint ${m.step}/${this.raceCheckpoints.length} — Keep pushing!`;
          this.missionMarker.position.set(nx, 0, nz);
          this.audio.playCashPickup();
        } else {
          this.completeCurrentMission();
        }
      } else if (m.kind === 'evade' && m.distanceMeters < 4.5 && this.wantedLevel === 0) {
        this.completeCurrentMission();
      }
    }

    // 6. Camera Update (360° Orbit + Speed FOV + Decay Shake)
    const targetFov = this.activeVehicle ? 62 + THREE.MathUtils.clamp(playerSpeed / 4.5, 0, 14) : 60;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 6, dt);
      this.camera.updateProjectionMatrix();
    }

    const lookH = this.activeVehicle ? 1.35 : 1.55;
    _camTarget.set(this.px, this.py + lookH, this.pz);
    const dist = this.activeVehicle ? this.camDist + 1.4 : this.camDist;
    const horizDist = Math.cos(this.camPitch) * dist;
    const vertOffset = Math.sin(this.camPitch) * dist;

    _camDesired.set(
      _camTarget.x + Math.sin(this.camYaw) * horizDist,
      Math.max(0.8, _camTarget.y + vertOffset),
      _camTarget.z + Math.cos(this.camYaw) * horizDist,
    );

    this.camera.position.lerp(_camDesired, 1 - Math.exp(-16 * dt));
    if (this.shakeIntensity > 0.005) {
      this.camera.position.x += (Math.random() - 0.5) * this.shakeIntensity;
      this.camera.position.y += (Math.random() - 0.5) * this.shakeIntensity;
      this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 2.4);
    }
    this.camera.lookAt(_camTarget);

    // 7. World Lighting, Weather & Audio Update
    this.world.update({
      dt,
      elapsed: this.elapsed,
      timeOfDay: this.timeOfDay,
      weather: this.weather,
      cameraPos: this.camera.position,
      playerPos: _v2.set(this.px, this.py, this.pz),
      lightningFlash: this.lightningFlash,
    });

    const sirenInt = this.wantedLevel > 0 ? THREE.MathUtils.clamp(1 - closestCopDist / 90, 0.25, 1) : 0;
    const rainInt = this.weather === 'storm' ? 1.0 : this.weather === 'rain' ? 0.65 : 0;
    this.audio.updateContinuous({
      inVehicle: Boolean(this.activeVehicle),
      speedRatio: this.activeVehicle ? Math.abs(this.activeVehicle.speed) / this.activeVehicle.maxSpeed : 0,
      isMoto: this.activeVehicle?.type === 'moto',
      drifting,
      sirenIntensity: sirenInt,
      rainIntensity: rainInt,
      elapsed: this.elapsed,
      paused: false,
    });

    // Throttled HUD Snapshot (~15Hz)
    this.hudTimer += dt;
    if (this.hudTimer >= 0.065) {
      this.hudTimer = 0;
      this.emitHud();
    }
  }

  private damagePlayer(dmg: number): void {
    this.shakeIntensity = Math.max(this.shakeIntensity, 0.24);
    this.audio.playImpact(0.5);
    if (this.armor > 0) {
      const absorbed = Math.min(this.armor, dmg * 0.7);
      this.armor -= absorbed;
      this.health -= dmg - absorbed;
    } else {
      this.health -= dmg;
    }
    if (this.health <= 0) {
      this.health = 0;
      this.setScreen('wasted');
    }
  }

  private emitHud(): void {
    // Nearby prompt
    let nearbyPrompt: HudSnapshot['nearbyPrompt'] = null;
    if (this.activeVehicle) {
      nearbyPrompt = { label: `Exit ${this.activeVehicle.name}`, actionType: 'vehicle' };
    } else {
      for (const ib of this.world.interactiveBuildings) {
        if (Math.hypot(this.px - ib.x, this.pz - ib.z) <= ib.radius) {
          nearbyPrompt = {
            label: ib.kind === 'club' ? 'Start Contract at Malibu Club' : `Enter ${ib.name}`,
            actionType: 'building',
            buildingKind: ib.kind,
          };
          break;
        }
      }
      if (!nearbyPrompt) {
        let bestV: VehicleEntity | null = null;
        let bestD = 4.4;
        for (const v of this.vehicles) {
          const d = Math.hypot(this.px - v.x, this.pz - v.z);
          if (d < bestD) {
            bestD = d;
            bestV = v;
          }
        }
        if (bestV) {
          nearbyPrompt = { label: `Drive ${bestV.name}`, actionType: 'vehicle' };
        }
      }
    }

    // Radar Blips
    const radarBlips: RadarBlip[] = [];
    this.world.interactiveBuildings.forEach((ib) => {
      radarBlips.push({ x: ib.x, z: ib.z, kind: 'building', color: ib.color });
    });
    if (this.currentMission) {
      radarBlips.push({ x: this.currentMission.targetX, z: this.currentMission.targetZ, kind: 'mission' });
    }
    this.vehicles.forEach((v) => {
      if (!v.occupiedByPlayer && !v.isTraffic) {
        radarBlips.push({ x: v.x, z: v.z, kind: 'vehicle' });
      } else if (v.isPolice && this.wantedLevel > 0) {
        radarBlips.push({ x: v.x, z: v.z, kind: 'police' });
      }
    });
    this.npcs.forEach((n) => {
      if (!n.alive) return;
      if (n.isPolice && this.wantedLevel > 0) {
        radarBlips.push({ x: n.x, z: n.z, kind: 'police' });
      } else if (n.isHostile && !n.isPolice) {
        radarBlips.push({ x: n.x, z: n.z, kind: 'hostile' });
      }
    });

    this.onHudUpdate({
      screen: this.screen,
      health: Math.round(this.health),
      maxHealth: this.maxHealth,
      armor: Math.round(this.armor),
      cash: this.cash,
      wantedLevel: this.wantedLevel,
      wantedHeat: Math.round(this.wantedHeat),
      weapon: this.weapon,
      unlockedWeapons: Array.from(this.unlockedWeapons),
      ammo: { ...this.ammo },
      inVehicle: Boolean(this.activeVehicle),
      vehicleName: this.activeVehicle?.name ?? '',
      vehicleType: this.activeVehicle?.type ?? null,
      speedMph: this.activeVehicle ? Math.round(Math.abs(this.activeVehicle.speed) * 2.237) : 0,
      nitro: Math.round(this.nitro),
      timeOfDay: this.timeOfDay,
      weather: this.weather,
      mission: this.currentMission ? { ...this.currentMission } : null,
      missionsCompleted: this.missionsCompleted,
      nearbyPrompt,
      playerPos: { x: this.px, z: this.pz, yaw: this.camYaw },
      radarBlips,
      toast: this.toast,
      activeBuilding: this.activeBuilding,
      cameraHint: this.activeVehicle ? 'Drag 360° Camera · Shift Nitro · E Exit' : 'Drag 360° Camera · Click Fire · E Drive',
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleWindowBlur);
    window.removeEventListener('mousemove', this.handleMouseMove);
    window.removeEventListener('mouseup', this.handleMouseUp);
    const canvas = this.renderer.domElement;
    canvas.removeEventListener('mousedown', this.handleMouseDown);
    canvas.removeEventListener('wheel', this.handleWheel);
    canvas.removeEventListener('contextmenu', this.handleContextMenu);
    canvas.removeEventListener('touchstart', this.handleTouchStart);
    canvas.removeEventListener('touchmove', this.handleTouchMove);
    canvas.removeEventListener('touchend', this.handleTouchEnd);
    canvas.removeEventListener('webglcontextlost', this.handleContextLost);

    this.audio.dispose();
    this.textures.dispose();
    this.sharedTracerGeo.dispose();
    this.sharedTracerMat.dispose();
    this.sharedSparkGeo.dispose();
    this.renderer.dispose();
    if (canvas.parentElement === this.container) {
      this.container.removeChild(canvas);
    }
  }
}
