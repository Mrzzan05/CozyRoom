import * as THREE from 'three';

const PBR_TEX_SIZE = 512;

export interface PbrTextureSet {
  readonly map: THREE.CanvasTexture;
  readonly bumpMap: THREE.CanvasTexture;
  readonly roughnessMap: THREE.CanvasTexture;
  readonly dispose: () => void;
}

function clampByte(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)));
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? `${clean[0]}${clean[0]}${clean[1]}${clean[1]}${clean[2]}${clean[2]}`
      : clean;
  const num = Number.parseInt(full, 16);
  if (Number.isNaN(num)) {
    return { r: 210, g: 196, b: 178 };
  }
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

function hash2d(ix: number, iy: number, seed: number): number {
  let n =
    Math.imul(ix, 374761393) +
    Math.imul(iy, 668265263) +
    Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function valueNoise2d(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);

  const a = hash2d(ix, iy, seed);
  const b = hash2d(ix + 1, iy, seed);
  const c = hash2d(ix, iy + 1, seed);
  const d = hash2d(ix + 1, iy + 1, seed);

  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function createCanvasPair(): {
  albedoCanvas: HTMLCanvasElement;
  bumpCanvas: HTMLCanvasElement;
  roughCanvas: HTMLCanvasElement;
} {
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = PBR_TEX_SIZE;
  albedoCanvas.height = PBR_TEX_SIZE;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = PBR_TEX_SIZE;
  bumpCanvas.height = PBR_TEX_SIZE;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = PBR_TEX_SIZE;
  roughCanvas.height = PBR_TEX_SIZE;

  return { albedoCanvas, bumpCanvas, roughCanvas };
}

function finalizePbrSet(
  albedoCanvas: HTMLCanvasElement,
  bumpCanvas: HTMLCanvasElement,
  roughCanvas: HTMLCanvasElement,
  options: {
    repeatX: number;
    repeatY: number;
    wrap?: THREE.Wrapping;
  },
): PbrTextureSet {
  const wrap = options.wrap ?? THREE.RepeatWrapping;

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = wrap;
  map.wrapT = wrap;
  map.repeat.set(options.repeatX, options.repeatY);
  map.anisotropy = 4;
  map.needsUpdate = true;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = wrap;
  bumpMap.wrapT = wrap;
  bumpMap.repeat.set(options.repeatX, options.repeatY);
  bumpMap.anisotropy = 4;
  bumpMap.needsUpdate = true;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = wrap;
  roughnessMap.wrapT = wrap;
  roughnessMap.repeat.set(options.repeatX, options.repeatY);
  roughnessMap.anisotropy = 4;
  roughnessMap.needsUpdate = true;

  return {
    map,
    bumpMap,
    roughnessMap,
    dispose: () => {
      map.dispose();
      bumpMap.dispose();
      roughnessMap.dispose();
      albedoCanvas.width = 0;
      albedoCanvas.height = 0;
      bumpCanvas.width = 0;
      bumpCanvas.height = 0;
      roughCanvas.width = 0;
      roughCanvas.height = 0;
    },
  };
}

// Shared room-architecture PBR texture cache so switching rooms incurs 0ms CPU texture rebuild.
const sharedPbrCache = new Map<string, PbrTextureSet>();

export function getCachedHerringboneParquetTextures(): PbrTextureSet {
  const key = 'parquet';
  let set = sharedPbrCache.get(key);
  if (!set) {
    set = createHerringboneParquetTextures();
    sharedPbrCache.set(key, set);
  }
  return set;
}

export function getCachedTerracottaBrickTextures(): PbrTextureSet {
  const key = 'brick';
  let set = sharedPbrCache.get(key);
  if (!set) {
    set = createTerracottaBrickTextures();
    sharedPbrCache.set(key, set);
  }
  return set;
}

export function getCachedLimePlasterTextures(baseHex = '#DDD3C5'): PbrTextureSet {
  const key = `plaster:${baseHex.toUpperCase()}`;
  let set = sharedPbrCache.get(key);
  if (!set) {
    set = createLimePlasterTextures(baseHex);
    sharedPbrCache.set(key, set);
  }
  return set;
}

/**
 * Marks all cached shared PBR CanvasTextures for GPU re-upload (e.g., after WebGL context restore).
 */
export function markSharedPbrTexturesNeedsUpdate(): void {
  for (const set of sharedPbrCache.values()) {
    set.map.needsUpdate = true;
    set.bumpMap.needsUpdate = true;
    set.roughnessMap.needsUpdate = true;
  }
}

/**
 * Releases all cached shared architectural PBR textures (used on full canvas teardown/tests).
 */
export function disposeSharedPbrCache(): void {
  for (const set of sharedPbrCache.values()) {
    set.dispose();
  }
  sharedPbrCache.clear();
}

/**
 * Generates a warm honey-walnut herringbone oak parquet PBR texture set (512x512).
 * Satin wood roughness (0.38-0.58) allows angled attic sunlight to create soft floor sheen.
 */
export function createHerringboneParquetTextures(): PbrTextureSet {
  const { albedoCanvas, bumpCanvas, roughCanvas } = createCanvasPair();
  const aCtx = albedoCanvas.getContext('2d');
  const bCtx = bumpCanvas.getContext('2d');
  const rCtx = roughCanvas.getContext('2d');

  if (aCtx && bCtx && rCtx) {
    const size = PBR_TEX_SIZE;
    const aImg = aCtx.createImageData(size, size);
    const bImg = bCtx.createImageData(size, size);
    const rImg = rCtx.createImageData(size, size);

    const aData = aImg.data;
    const bData = bImg.data;
    const rData = rImg.data;

    // Seamless periodic herringbone unit grid:
    // Each plank spans 4 grid units long x 1 grid unit wide.
    // Period is 8 units across the 512px tile -> 64px per unit -> 256px x 64px planks,
    // repeated 2x2 across the 4m floor gives crisp ~0.40m x 0.10m parquet staves.
    const unitsPerTile = 16; // Even multiple of 4 guarantees seamless RepeatWrapping!
    const plankRatio = 4;
    const tileScale = unitsPerTile / size;

    const palette: readonly [number, number, number][] = [
      [188, 134, 80], // warm honey oak
      [172, 118, 68], // toasted amber oak
      [198, 148, 94], // golden birch-oak
      [158, 106, 60], // rich walnut-oak
      [182, 128, 75], // classic warm oak
    ];

    for (let y = 0; y < size; y++) {
      const gy = y * tileScale;
      for (let x = 0; x < size; x++) {
        const gx = x * tileScale;

        // Classic staggered herringbone cell assignment on unit grid (ix, iy):
        const ix = Math.floor(gx);
        const iy = Math.floor(gy);
        const fx = gx - ix;
        const fy = gy - iy;

        // Determine plank orientation and local plank coordinates (uAlong in [0,4), vAcross in [0,1)).
        const diag = (((ix + iy) % (plankRatio * 2)) + plankRatio * 2) % (plankRatio * 2);
        const isHorizontal = diag < plankRatio;

        let plankIdX: number;
        let plankIdY: number;
        let uAlong: number;
        let vAcross: number;

        if (isHorizontal) {
          plankIdX = Math.floor((ix - diag) / plankRatio);
          plankIdY = iy;
          uAlong = diag + fx;
          vAcross = fy;
        } else {
          const offset = diag - plankRatio;
          plankIdX = ix;
          plankIdY = Math.floor((iy - offset) / plankRatio);
          uAlong = offset + fy;
          vAcross = fx;
        }

        // Wrap plank IDs modulo tile period so seam across 512px border stays identical.
        const periodPlanks = unitsPerTile / plankRatio;
        const pidX =
          ((plankIdX % periodPlanks) + periodPlanks) % periodPlanks;
        const pidY =
          ((plankIdY % unitsPerTile) + unitsPerTile) % unitsPerTile;

        const rand = hash2d(pidX * 11 + (isHorizontal ? 1 : 3), pidY * 7, 101);
        const base = palette[Math.floor(rand * palette.length)] ?? [182, 128, 75];
        const toneShift = (hash2d(pidX, pidY, 211) - 0.5) * 20;

        // Fine wood grain running strictly along each individual stave's long axis!
        const grain =
          Math.sin(
            vAcross * 22 +
              valueNoise2d(uAlong * 1.4, vAcross * 6.5, 307 + pidX * 5 + pidY) * 4.5,
          ) *
            0.5 +
          0.5;
        const microStreak =
          valueNoise2d(uAlong * 2.2, vAcross * 18, 419 + pidY * 3) - 0.5;

        // Distance to nearest plank seam for crisp micro-bevel groove.
        const distU = Math.min(uAlong, plankRatio - uAlong);
        const distV = Math.min(vAcross, 1 - vAcross);
        const seamDist = Math.min(distU, distV);
        const seamMask = Math.min(1, seamDist / 0.055); // 0 inside groove, 1 on plank face

        const grainShade = (grain - 0.5) * 16 + microStreak * 12;
        const grooveDarken = 0.58 + seamMask * 0.42;

        const r = clampByte((base[0] + toneShift + grainShade) * grooveDarken);
        const g = clampByte(
          (base[1] + toneShift * 0.85 + grainShade * 0.85) * grooveDarken,
        );
        const b = clampByte(
          (base[2] + toneShift * 0.7 + grainShade * 0.65) * grooveDarken,
        );

        const bumpVal = clampByte(
          seamMask * (198 + grain * 34 + microStreak * 18) + (1 - seamMask) * 32,
        );

        // Satin oak roughness: 0.38..0.56 on faces (~97..143), ~0.86 (220) inside grooves.
        const faceRough = 0.41 + rand * 0.12 + (1 - grain) * 0.05;
        const rough = faceRough * seamMask + 0.86 * (1 - seamMask);
        const roughByte = clampByte(rough * 255);

        const idx = (y * size + x) * 4;
        aData[idx] = r;
        aData[idx + 1] = g;
        aData[idx + 2] = b;
        aData[idx + 3] = 255;

        bData[idx] = bumpVal;
        bData[idx + 1] = bumpVal;
        bData[idx + 2] = bumpVal;
        bData[idx + 3] = 255;

        rData[idx] = roughByte;
        rData[idx + 1] = roughByte;
        rData[idx + 2] = roughByte;
        rData[idx + 3] = 255;
      }
    }

    aCtx.putImageData(aImg, 0, 0);
    bCtx.putImageData(bImg, 0, 0);
    rCtx.putImageData(rImg, 0, 0);
  }

  return finalizePbrSet(albedoCanvas, bumpCanvas, roughCanvas, {
    repeatX: 2,
    repeatY: 2,
  });
}

/**
 * Seamless periodic value noise on a torus [0, period) x [0, period) so
 * tiled plaster surfaces have zero border seams across segmented or holed walls.
 */
function periodicValueNoise2d(
  x: number,
  y: number,
  period: number,
  seed: number,
): number {
  const ix0 = ((Math.floor(x) % period) + period) % period;
  const iy0 = ((Math.floor(y) % period) + period) % period;
  const ix1 = (ix0 + 1) % period;
  const iy1 = (iy0 + 1) % period;
  const fx = x - Math.floor(x);
  const fy = y - Math.floor(y);
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);

  const a = hash2d(ix0, iy0, seed);
  const b = hash2d(ix1, iy0, seed);
  const c = hash2d(ix0, iy1, seed);
  const d = hash2d(ix1, iy1, seed);

  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

/**
 * Generates warm seamless hand-troweled lime plaster wall textures (512x512).
 * Zero baked border AO so walls with window cutouts never display artificial dark seams.
 */
export function createLimePlasterTextures(baseHex: string): PbrTextureSet {
  const { albedoCanvas, bumpCanvas, roughCanvas } = createCanvasPair();
  const aCtx = albedoCanvas.getContext('2d');
  const bCtx = bumpCanvas.getContext('2d');
  const rCtx = roughCanvas.getContext('2d');

  if (aCtx && bCtx && rCtx) {
    const size = PBR_TEX_SIZE;
    const base = hexToRgb(baseHex);
    const aImg = aCtx.createImageData(size, size);
    const bImg = bCtx.createImageData(size, size);
    const rImg = rCtx.createImageData(size, size);

    const aData = aImg.data;
    const bData = bImg.data;
    const rData = rImg.data;

    for (let y = 0; y < size; y++) {
      const ny = y / size;
      for (let x = 0; x < size; x++) {
        const nx = x / size;

        const broad = periodicValueNoise2d(nx * 6, ny * 6, 6, 503) - 0.5;
        const medium = periodicValueNoise2d(nx * 16, ny * 16, 16, 607) - 0.5;
        const fine = hash2d(x, y, 709) - 0.5;

        const mottling = broad * 13 + medium * 8 + fine * 4.5;
        const r = clampByte(base.r + mottling);
        const g = clampByte(base.g + mottling * 0.96);
        const b = clampByte(base.b + mottling * 0.9);

        const bumpVal = clampByte(128 + medium * 52 + fine * 30);
        const roughByte = clampByte((0.87 + medium * 0.07 + fine * 0.04) * 255);

        const idx = (y * size + x) * 4;
        aData[idx] = r;
        aData[idx + 1] = g;
        aData[idx + 2] = b;
        aData[idx + 3] = 255;

        bData[idx] = bumpVal;
        bData[idx + 1] = bumpVal;
        bData[idx + 2] = bumpVal;
        bData[idx + 3] = 255;

        rData[idx] = roughByte;
        rData[idx + 1] = roughByte;
        rData[idx + 2] = roughByte;
        rData[idx + 3] = 255;
      }
    }

    aCtx.putImageData(aImg, 0, 0);
    bCtx.putImageData(bImg, 0, 0);
    rCtx.putImageData(rImg, 0, 0);
  }

  return finalizePbrSet(albedoCanvas, bumpCanvas, roughCanvas, {
    repeatX: 2,
    repeatY: 1.5,
    wrap: THREE.RepeatWrapping,
  });
}

/**
 * Generates handmade exposed terracotta brick & lime mortar PBR textures (512x512)
 * for exterior diorama walls, cutaway edges, and recessed window reveals.
 */
export function createTerracottaBrickTextures(): PbrTextureSet {
  const { albedoCanvas, bumpCanvas, roughCanvas } = createCanvasPair();
  const aCtx = albedoCanvas.getContext('2d');
  const bCtx = bumpCanvas.getContext('2d');
  const rCtx = roughCanvas.getContext('2d');

  if (aCtx && bCtx && rCtx) {
    const size = PBR_TEX_SIZE;
    const aImg = aCtx.createImageData(size, size);
    const bImg = bCtx.createImageData(size, size);
    const rImg = rCtx.createImageData(size, size);

    const aData = aImg.data;
    const bData = bImg.data;
    const rData = rImg.data;

    const brickRows = 14;
    const bricksPerRow = 6;
    const mortarColor: readonly [number, number, number] = [204, 190, 171];
    const brickPalette: readonly [number, number, number][] = [
      [168, 86, 60],
      [184, 98, 69],
      [148, 72, 52],
      [194, 112, 80],
      [158, 82, 58],
    ];

    for (let y = 0; y < size; y++) {
      const fy = (y / size) * brickRows;
      const row = Math.floor(fy);
      const localY = fy - row;

      for (let x = 0; x < size; x++) {
        const stagger = row % 2 === 0 ? 0 : 0.5;
        const fx = (x / size) * bricksPerRow + stagger;
        const col = Math.floor(fx) % bricksPerRow;
        const localX = fx - Math.floor(fx);

        // Subtle hand-molded edge irregularity so brick courses look artisanal.
        const edgeJitter =
          (valueNoise2d(fx * 5.2, fy * 5.2, 811) - 0.5) * 0.04;
        const mortarH = 0.13 + edgeJitter;
        const mortarV = 0.055 + edgeJitter * 0.5;

        const inMortarY = localY < mortarH || localY > 1 - mortarH * 0.4;
        const inMortarX = localX < mortarV || localX > 1 - mortarV * 0.4;
        const isMortar = inMortarX || inMortarY;

        const grit = valueNoise2d(x * 0.12, y * 0.12, 919) - 0.5;
        const fine = hash2d(x, y, 997) - 0.5;

        let r: number;
        let g: number;
        let b: number;
        let bumpVal: number;
        let roughVal: number;

        if (isMortar) {
          const mShift = grit * 18 + fine * 10;
          r = clampByte(mortarColor[0] + mShift);
          g = clampByte(mortarColor[1] + mShift);
          b = clampByte(mortarColor[2] + mShift);
          bumpVal = clampByte(62 + grit * 26 + fine * 16);
          roughVal = 0.94;
        } else {
          const brickRand = hash2d(col, row, 853);
          const tone =
            brickPalette[Math.floor(brickRand * brickPalette.length)] ?? [
              168, 86, 60,
            ];
          const weathering = (hash2d(col + 3, row + 7, 877) - 0.5) * 22;
          const clayGrain = grit * 22 + fine * 12;

          r = clampByte(tone[0] + weathering + clayGrain);
          g = clampByte(tone[1] + weathering * 0.75 + clayGrain * 0.8);
          b = clampByte(tone[2] + weathering * 0.65 + clayGrain * 0.7);
          bumpVal = clampByte(192 + grit * 42 + fine * 20);
          roughVal = 0.84 + brickRand * 0.08;
        }

        const idx = (y * size + x) * 4;
        aData[idx] = r;
        aData[idx + 1] = g;
        aData[idx + 2] = b;
        aData[idx + 3] = 255;

        bData[idx] = bumpVal;
        bData[idx + 1] = bumpVal;
        bData[idx + 2] = bumpVal;
        bData[idx + 3] = 255;

        const roughByte = clampByte(roughVal * 255);
        rData[idx] = roughByte;
        rData[idx + 1] = roughByte;
        rData[idx + 2] = roughByte;
        rData[idx + 3] = 255;
      }
    }

    aCtx.putImageData(aImg, 0, 0);
    bCtx.putImageData(bImg, 0, 0);
    rCtx.putImageData(rImg, 0, 0);
  }

  return finalizePbrSet(albedoCanvas, bumpCanvas, roughCanvas, {
    repeatX: 2,
    repeatY: 1.5,
  });
}

export interface DetailBumpRoughSet {
  readonly bumpMap: THREE.CanvasTexture;
  readonly roughnessMap: THREE.CanvasTexture;
  readonly dispose: () => void;
}

export interface SharedVertexMaterials {
  readonly wood: THREE.MeshStandardMaterial;
  readonly fabric: THREE.MeshStandardMaterial;
  readonly ceramic: THREE.MeshStandardMaterial;
  readonly metal: THREE.MeshStandardMaterial;
  readonly matte: THREE.MeshStandardMaterial;
}

export interface FurniturePbrLibrary {
  readonly wood: DetailBumpRoughSet;
  readonly fabric: DetailBumpRoughSet;
  readonly ceramic: DetailBumpRoughSet;
  readonly lampHalo: THREE.CanvasTexture;
  readonly materials: SharedVertexMaterials;
  readonly dispose: () => void;
}

function finalizeDetailSet(
  bumpCanvas: HTMLCanvasElement,
  roughCanvas: HTMLCanvasElement,
  repeatX: number,
  repeatY: number,
): DetailBumpRoughSet {
  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(repeatX, repeatY);
  bumpMap.anisotropy = 2;
  bumpMap.needsUpdate = true;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(repeatX, repeatY);
  roughnessMap.anisotropy = 2;
  roughnessMap.needsUpdate = true;

  return {
    bumpMap,
    roughnessMap,
    dispose: () => {
      bumpMap.dispose();
      roughnessMap.dispose();
    },
  };
}

/**
 * Creates 3 lightweight shared 256x256 procedural PBR detail sets (wood grain,
 * woven bouclé/linen fabric, and speckled stoneware ceramic) reused across all
 * furniture meshes for rich tactile surface shading at minimal mobile VRAM cost.
 */
export function createFurniturePbrLibrary(): FurniturePbrLibrary {
  const size = 256;

  // 1. Warm Satin Wood Grain
  const woodBump = document.createElement('canvas');
  woodBump.width = size;
  woodBump.height = size;
  const woodRough = document.createElement('canvas');
  woodRough.width = size;
  woodRough.height = size;
  const wbCtx = woodBump.getContext('2d');
  const wrCtx = woodRough.getContext('2d');

  if (wbCtx && wrCtx) {
    const bImg = wbCtx.createImageData(size, size);
    const rImg = wrCtx.createImageData(size, size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const warp = valueNoise2d(x * 0.025, y * 0.09, 1201) * 5.2;
        const streak = Math.sin((y * 0.28 + warp) * 1.45) * 0.5 + 0.5;
        const pore = valueNoise2d(x * 0.16, y * 0.04, 1237);
        const fine = hash2d(x, y, 1279) - 0.5;
        const bVal = clampByte(115 + streak * 78 + (pore - 0.5) * 42 + fine * 14);
        const rVal = clampByte((0.62 + (1 - streak) * 0.16 + fine * 0.05) * 255);
        const idx = (y * size + x) * 4;
        bImg.data[idx] = bVal;
        bImg.data[idx + 1] = bVal;
        bImg.data[idx + 2] = bVal;
        bImg.data[idx + 3] = 255;
        rImg.data[idx] = rVal;
        rImg.data[idx + 1] = rVal;
        rImg.data[idx + 2] = rVal;
        rImg.data[idx + 3] = 255;
      }
    }
    wbCtx.putImageData(bImg, 0, 0);
    wrCtx.putImageData(rImg, 0, 0);
  }
  const wood = finalizeDetailSet(woodBump, woodRough, 2, 2);

  // 2. Cozy Woven Bouclé & Linen Fabric
  const fabBump = document.createElement('canvas');
  fabBump.width = size;
  fabBump.height = size;
  const fabRough = document.createElement('canvas');
  fabRough.width = size;
  fabRough.height = size;
  const fbCtx = fabBump.getContext('2d');
  const frCtx = fabRough.getContext('2d');

  if (fbCtx && frCtx) {
    const bImg = fbCtx.createImageData(size, size);
    const rImg = frCtx.createImageData(size, size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const warpThread = Math.sin(x * 0.85) * 0.5 + 0.5;
        const weftThread = Math.sin(y * 0.85 + ((x >> 2) % 2) * Math.PI) * 0.5 + 0.5;
        const slub = valueNoise2d(x * 0.09, y * 0.09, 1361);
        const lint = hash2d(x, y, 1399) - 0.5;
        const weave = warpThread * 0.45 + weftThread * 0.45 + slub * 0.1;
        const bVal = clampByte(70 + weave * 145 + lint * 22);
        const rVal = clampByte((0.84 + (1 - weave) * 0.12 + lint * 0.04) * 255);
        const idx = (y * size + x) * 4;
        bImg.data[idx] = bVal;
        bImg.data[idx + 1] = bVal;
        bImg.data[idx + 2] = bVal;
        bImg.data[idx + 3] = 255;
        rImg.data[idx] = rVal;
        rImg.data[idx + 1] = rVal;
        rImg.data[idx + 2] = rVal;
        rImg.data[idx + 3] = 255;
      }
    }
    fbCtx.putImageData(bImg, 0, 0);
    frCtx.putImageData(rImg, 0, 0);
  }
  const fabric = finalizeDetailSet(fabBump, fabRough, 4, 4);

  // 3. Hand-thrown Speckled Ceramic / Terracotta
  const cerBump = document.createElement('canvas');
  cerBump.width = size;
  cerBump.height = size;
  const cerRough = document.createElement('canvas');
  cerRough.width = size;
  cerRough.height = size;
  const cbCtx = cerBump.getContext('2d');
  const crCtx = cerRough.getContext('2d');

  if (cbCtx && crCtx) {
    const bImg = cbCtx.createImageData(size, size);
    const rImg = crCtx.createImageData(size, size);
    for (let y = 0; y < size; y++) {
      const wheelRing = Math.sin(y * 0.55) * 0.5 + 0.5;
      for (let x = 0; x < size; x++) {
        const clay = valueNoise2d(x * 0.07, y * 0.07, 1451);
        const speck = hash2d(x, y, 1487) > 0.965 ? -45 : 0;
        const bVal = clampByte(120 + wheelRing * 28 + (clay - 0.5) * 40 + speck);
        const rVal = clampByte((0.46 + (clay - 0.5) * 0.14 + (speck < 0 ? 0.25 : 0)) * 255);
        const idx = (y * size + x) * 4;
        bImg.data[idx] = bVal;
        bImg.data[idx + 1] = bVal;
        bImg.data[idx + 2] = bVal;
        bImg.data[idx + 3] = 255;
        rImg.data[idx] = rVal;
        rImg.data[idx + 1] = rVal;
        rImg.data[idx + 2] = rVal;
        rImg.data[idx + 3] = 255;
      }
    }
    cbCtx.putImageData(bImg, 0, 0);
    crCtx.putImageData(rImg, 0, 0);
  }
  const ceramic = finalizeDetailSet(cerBump, cerRough, 2, 2);

  // 4. Shared Warm Radial Lamp & Candle Halo Texture (reused across all lighting props)
  const haloSize = 128;
  const haloCanvas = document.createElement('canvas');
  haloCanvas.width = haloSize;
  haloCanvas.height = haloSize;
  const hCtx = haloCanvas.getContext('2d');
  if (hCtx) {
    const grad = hCtx.createRadialGradient(
      haloSize * 0.5,
      haloSize * 0.5,
      haloSize * 0.04,
      haloSize * 0.5,
      haloSize * 0.5,
      haloSize * 0.5,
    );
    grad.addColorStop(0, 'rgba(255, 226, 152, 0.94)');
    grad.addColorStop(0.36, 'rgba(255, 184, 90, 0.45)');
    grad.addColorStop(0.72, 'rgba(255, 154, 62, 0.12)');
    grad.addColorStop(1, 'rgba(255, 148, 52, 0)');
    hCtx.fillStyle = grad;
    hCtx.fillRect(0, 0, haloSize, haloSize);
  }
  const lampHalo = new THREE.CanvasTexture(haloCanvas);
  lampHalo.generateMipmaps = false;
  lampHalo.minFilter = THREE.LinearFilter;
  lampHalo.magFilter = THREE.LinearFilter;
  lampHalo.needsUpdate = true;

  // 5. Shared Vertex-Colored PBR Material Buckets (1 shader program per finish, zero per-mesh material churn)
  const materials: SharedVertexMaterials = {
    wood: new THREE.MeshStandardMaterial({
      vertexColors: true,
      bumpMap: wood.bumpMap,
      bumpScale: 0.006,
      roughnessMap: wood.roughnessMap,
      roughness: 0.9,
    }),
    fabric: new THREE.MeshStandardMaterial({
      vertexColors: true,
      bumpMap: fabric.bumpMap,
      bumpScale: 0.008,
      roughnessMap: fabric.roughnessMap,
      roughness: 1.0,
    }),
    ceramic: new THREE.MeshStandardMaterial({
      vertexColors: true,
      bumpMap: ceramic.bumpMap,
      bumpScale: 0.004,
      roughnessMap: ceramic.roughnessMap,
      roughness: 0.82,
    }),
    metal: new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.34,
      metalness: 0.65,
    }),
    matte: new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.84,
      metalness: 0.02,
    }),
  };

  return {
    wood,
    fabric,
    ceramic,
    lampHalo,
    materials,
    dispose: () => {
      wood.dispose();
      fabric.dispose();
      ceramic.dispose();
      lampHalo.dispose();
      materials.wood.dispose();
      materials.fabric.dispose();
      materials.ceramic.dispose();
      materials.metal.dispose();
      materials.matte.dispose();
    },
  };
}
