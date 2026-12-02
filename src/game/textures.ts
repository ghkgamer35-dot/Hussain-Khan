import * as THREE from 'three';

export interface WorldTextureSet {
  roadAlbedo: THREE.CanvasTexture;
  roadRoughness: THREE.CanvasTexture;
  intersectionAlbedo: THREE.CanvasTexture;
  sidewalkAlbedo: THREE.CanvasTexture;
  sandAlbedo: THREE.CanvasTexture;
  waterBump: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  facades: { map: THREE.CanvasTexture; emissiveMap: THREE.CanvasTexture }[];
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function configureTex(
  canvas: HTMLCanvasElement,
  anisotropy: number,
  srgb: boolean,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  if (srgb) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.needsUpdate = true;
  return tex;
}

export function createWorldTextures(maxAnisotropy: number): WorldTextureSet {
  const allTextures: THREE.Texture[] = [];
  const aniso = Math.max(1, Math.min(8, maxAnisotropy));

  // 1. Road Asphalt Albedo (2-lane avenue with dashed yellow centerlines & edge lines)
  const [roadC, roadCtx] = makeCanvas(512, 512);
  roadCtx.fillStyle = '#25272d';
  roadCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 9000; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const v = 28 + Math.floor(Math.random() * 26);
    roadCtx.fillStyle = `rgb(${v},${v + 1},${v + 4})`;
    roadCtx.fillRect(x, y, 2, 2);
  }
  // Subtle tire wear tracks
  roadCtx.fillStyle = 'rgba(15, 16, 20, 0.25)';
  roadCtx.fillRect(105, 0, 55, 512);
  roadCtx.fillRect(352, 0, 55, 512);
  // White outer lane edges
  roadCtx.fillStyle = 'rgba(235, 238, 244, 0.78)';
  roadCtx.fillRect(20, 0, 8, 512);
  roadCtx.fillRect(484, 0, 8, 512);
  // Double dashed yellow center divider
  roadCtx.fillStyle = '#eab308';
  for (let y = 16; y < 512; y += 64) {
    roadCtx.fillRect(247, y, 6, 36);
    roadCtx.fillRect(259, y, 6, 36);
  }
  const roadAlbedo = configureTex(roadC, aniso, true);
  allTextures.push(roadAlbedo);

  // 2. Road Roughness (linear data texture — subtle puddle patches)
  const [roadRC, roadRCtx] = makeCanvas(256, 256);
  roadRCtx.fillStyle = '#cfcfcf';
  roadRCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 45; i++) {
    const px = Math.random() * 256;
    const py = Math.random() * 256;
    const pr = 14 + Math.random() * 28;
    const grad = roadRCtx.createRadialGradient(px, py, 2, px, py, pr);
    grad.addColorStop(0, 'rgba(35,35,35,0.85)');
    grad.addColorStop(1, 'rgba(207,207,207,0)');
    roadRCtx.fillStyle = grad;
    roadRCtx.beginPath();
    roadRCtx.arc(px, py, pr, 0, Math.PI * 2);
    roadRCtx.fill();
  }
  const roadRoughness = configureTex(roadRC, aniso, false);
  allTextures.push(roadRoughness);

  // 3. Intersection Asphalt with Crosswalks
  const [intC, intCtx] = makeCanvas(512, 512);
  intCtx.fillStyle = '#25272d';
  intCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 6000; i++) {
    const v = 28 + Math.floor(Math.random() * 24);
    intCtx.fillStyle = `rgb(${v},${v},${v + 3})`;
    intCtx.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
  }
  intCtx.fillStyle = 'rgba(240, 242, 245, 0.85)';
  for (let i = 44; i < 468; i += 38) {
    intCtx.fillRect(i, 12, 20, 46); // North crosswalk
    intCtx.fillRect(i, 454, 20, 46); // South crosswalk
    intCtx.fillRect(12, i, 46, 20); // West crosswalk
    intCtx.fillRect(454, i, 46, 20); // East crosswalk
  }
  const intersectionAlbedo = configureTex(intC, aniso, true);
  allTextures.push(intersectionAlbedo);

  // 4. Sidewalk Terrazzo Concrete
  const [swC, swCtx] = makeCanvas(256, 256);
  swCtx.fillStyle = '#b9b4aa';
  swCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2800; i++) {
    const v = 160 + Math.floor(Math.random() * 40);
    swCtx.fillStyle = `rgb(${v},${v - 4},${v - 10})`;
    swCtx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  swCtx.strokeStyle = 'rgba(70, 68, 64, 0.35)';
  swCtx.lineWidth = 2;
  for (let x = 0; x <= 256; x += 64) {
    swCtx.beginPath();
    swCtx.moveTo(x, 0);
    swCtx.lineTo(x, 256);
    swCtx.stroke();
    swCtx.beginPath();
    swCtx.moveTo(0, x);
    swCtx.lineTo(256, x);
    swCtx.stroke();
  }
  const sidewalkAlbedo = configureTex(swC, aniso, true, 4, 4);
  allTextures.push(sidewalkAlbedo);

  // 5. Beach Sand
  const [sandC, sandCtx] = makeCanvas(256, 256);
  sandCtx.fillStyle = '#e6cfa3';
  sandCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4500; i++) {
    const shade = Math.random() > 0.5 ? 'rgba(255,244,218,0.35)' : 'rgba(189,160,115,0.3)';
    sandCtx.fillStyle = shade;
    sandCtx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  const sandAlbedo = configureTex(sandC, aniso, true, 16, 24);
  allTextures.push(sandAlbedo);

  // 6. Ocean Water Bump Map
  const [wC, wCtx] = makeCanvas(256, 256);
  wCtx.fillStyle = '#808080';
  wCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 2) {
    for (let x = 0; x < 256; x += 2) {
      const wave =
        Math.sin(x * 0.098 + y * 0.049) * 35 +
        Math.cos(x * 0.049 - y * 0.147) * 28 +
        Math.sin((x + y) * 0.196) * 16;
      const v = Math.max(0, Math.min(255, Math.floor(128 + wave)));
      wCtx.fillStyle = `rgb(${v},${v},${v})`;
      wCtx.fillRect(x, y, 2, 2);
    }
  }
  const waterBump = configureTex(wC, aniso, false, 18, 28);
  allTextures.push(waterBump);

  // 7. Contact Shadow Radial Texture
  const [csC, csCtx] = makeCanvas(128, 128);
  const csGrad = csCtx.createRadialGradient(64, 64, 6, 64, 64, 62);
  csGrad.addColorStop(0, 'rgba(0,0,0,0.72)');
  csGrad.addColorStop(0.55, 'rgba(0,0,0,0.32)');
  csGrad.addColorStop(1, 'rgba(0,0,0,0)');
  csCtx.fillStyle = csGrad;
  csCtx.fillRect(0, 0, 128, 128);
  const contactShadow = new THREE.CanvasTexture(csC);
  contactShadow.needsUpdate = true;
  allTextures.push(contactShadow);

  // 8. 4 Architectural Building Facade Atlases (Day Albedo + Night Emissive Window Map)
  const facadeThemes = [
    { wall: '#e4ded5', trim: '#c7bfb3', winDark: '#1b2b3a', litWarm: '#ffd28a', litCool: '#9be7ff', cols: 6, rows: 10 }, // Glass/Concrete Skyscraper
    { wall: '#f2c6ba', trim: '#ffffff', winDark: '#1d2d3e', litWarm: '#ffe0a3', litCool: '#ff90c2', cols: 5, rows: 8 }, // Ocean Drive Art Deco Coral
    { wall: '#c7dce0', trim: '#e8f1f2', winDark: '#122230', litWarm: '#ffe6a8', litCool: '#7ef9ff', cols: 7, rows: 12 }, // Aqua Glass Tower
    { wall: '#313640', trim: '#4b5262', winDark: '#0f1722', litWarm: '#ffcf7d', litCool: '#7dd3fc', cols: 6, rows: 12 }, // Midnight Obsidian Tower
  ];

  const facades = facadeThemes.map((theme) => {
    const [fC, fCtx] = makeCanvas(512, 512);
    const [eC, eCtx] = makeCanvas(512, 512);

    fCtx.fillStyle = theme.wall;
    fCtx.fillRect(0, 0, 512, 512);

    eCtx.fillStyle = '#000000';
    eCtx.fillRect(0, 0, 512, 512);

    const padX = 24;
    const padY = 20;
    const cellW = (512 - padX * 2) / theme.cols;
    const cellH = (512 - padY * 2) / theme.rows;

    for (let r = 0; r < theme.rows; r++) {
      // Floor slab band
      fCtx.fillStyle = theme.trim;
      fCtx.fillRect(0, padY + r * cellH - 4, 512, 5);

      for (let c = 0; c < theme.cols; c++) {
        const wx = padX + c * cellW + 6;
        const wy = padY + r * cellH + 6;
        const ww = cellW - 12;
        const wh = cellH - 12;

        // Window frame
        fCtx.fillStyle = '#11161f';
        fCtx.fillRect(wx - 2, wy - 2, ww + 4, wh + 4);

        // Window glass gradient
        const g = fCtx.createLinearGradient(wx, wy, wx, wy + wh);
        g.addColorStop(0, '#3a5875');
        g.addColorStop(1, theme.winDark);
        fCtx.fillStyle = g;
        fCtx.fillRect(wx, wy, ww, wh);

        // Random lit interior windows for night emissive
        const rand = Math.random();
        if (rand > 0.42) {
          const litColor = rand > 0.84 ? theme.litCool : theme.litWarm;
          eCtx.fillStyle = litColor;
          eCtx.fillRect(wx + 1, wy + 1, ww - 2, wh - 2);
          // Venetian blind / mullion detail
          eCtx.fillStyle = 'rgba(0,0,0,0.28)';
          eCtx.fillRect(wx + 1, wy + wh * 0.45, ww - 2, 2);
        }
      }
    }

    const map = configureTex(fC, aniso, true);
    const emissiveMap = configureTex(eC, aniso, true);
    allTextures.push(map, emissiveMap);
    return { map, emissiveMap };
  });

  return {
    roadAlbedo,
    roadRoughness,
    intersectionAlbedo,
    sidewalkAlbedo,
    sandAlbedo,
    waterBump,
    contactShadow,
    facades,
    dispose: () => {
      allTextures.forEach((t) => t.dispose());
    },
  };
}
