export type GameScreen = 'title' | 'playing' | 'paused' | 'wasted';

export type WeatherMode = 'clear' | 'golden' | 'rain' | 'storm';

export type TimePreset = 'dawn' | 'noon' | 'sunset' | 'night';

export type WeaponId = 'fists' | 'pistol' | 'smg' | 'rifle';

export interface WeaponSpec {
  id: WeaponId;
  name: string;
  damage: number;
  fireRate: number; // shots per second
  range: number;
  spread: number;
  automatic: boolean;
  price: number;
  ammoPack: number;
}

export const WEAPONS: Record<WeaponId, WeaponSpec> = {
  fists: {
    id: 'fists',
    name: 'Melee',
    damage: 28,
    fireRate: 2.2,
    range: 2.8,
    spread: 0,
    automatic: false,
    price: 0,
    ammoPack: 0,
  },
  pistol: {
    id: 'pistol',
    name: '9mm Tactical',
    damage: 38,
    fireRate: 3.8,
    range: 65,
    spread: 0.018,
    automatic: false,
    price: 350,
    ammoPack: 36,
  },
  smg: {
    id: 'smg',
    name: 'Vice Micro-SMG',
    damage: 24,
    fireRate: 10.5,
    range: 55,
    spread: 0.045,
    automatic: true,
    price: 900,
    ammoPack: 90,
  },
  rifle: {
    id: 'rifle',
    name: 'Carbine M4',
    damage: 45,
    fireRate: 7.5,
    range: 90,
    spread: 0.022,
    automatic: true,
    price: 1850,
    ammoPack: 90,
  },
};

export type VehicleType = 'supercar' | 'sports' | 'muscle' | 'moto' | 'police';

export type BuildingKind = 'ammunation' | 'customs' | 'penthouse' | 'club';

export interface InteractiveBuilding {
  id: string;
  name: string;
  kind: BuildingKind;
  x: number;
  z: number;
  radius: number;
  color: string;
  description: string;
}

export interface MissionInfo {
  id: string;
  title: string;
  objective: string;
  kind: 'pickup' | 'race' | 'takedown' | 'evade';
  reward: number;
  targetX: number;
  targetZ: number;
  distanceMeters: number;
  step: number;
  totalSteps: number;
}

export interface RadarBlip {
  x: number;
  z: number;
  kind: 'police' | 'vehicle' | 'mission' | 'building' | 'hostile';
  color?: string;
}

export interface HudSnapshot {
  screen: GameScreen;
  health: number;
  maxHealth: number;
  armor: number;
  cash: number;
  wantedLevel: number; // 0..5
  wantedHeat: number; // 0..100
  weapon: WeaponId;
  unlockedWeapons: WeaponId[];
  ammo: Record<WeaponId, number>;
  inVehicle: boolean;
  vehicleName: string;
  vehicleType: VehicleType | null;
  speedMph: number;
  nitro: number;
  timeOfDay: number; // 0..24
  weather: WeatherMode;
  mission: MissionInfo | null;
  missionsCompleted: number;
  nearbyPrompt: {
    label: string;
    actionType: 'vehicle' | 'building' | 'mission';
    buildingKind?: BuildingKind;
  } | null;
  playerPos: { x: number; z: number; yaw: number };
  radarBlips: RadarBlip[];
  toast: { text: string; id: number } | null;
  activeBuilding: BuildingKind | null;
  cameraHint: string;
}

export interface TouchControlState {
  moveX: number; // -1..1
  moveY: number; // -1..1 (forward positive)
  sprint: boolean;
  accelerate: boolean;
  brake: boolean;
}
