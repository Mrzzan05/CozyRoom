import { memo, useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type {
  CatalogItem,
  CleanableZone,
  HexColor,
  MaskRect,
  RoomDefinition,
  SurfaceDefinition,
  ZoneMask,
} from '../core';
import { useWallVisibility } from './cutawayContext';
import {
  getRoomWallOpenings,
  type WallOpeningLayout,
} from './windowLayout';

const MASK_CANVAS_SIZE = 256; // Strictly <= 512px budget in docs/ARCHITECTURE.md
const SURFACE_OFFSET_METERS = 0.004;

interface ZoneTransform {
  readonly position: readonly [number, number, number];
  readonly rotation: readonly [number, number, number];
  readonly width: number;
  readonly height: number;
}

interface PrebakedZoneLayers {
  readonly outSize: number;
  readonly mirrorHorizontal: boolean;
  /** Pre-baked organic dirty stain or weathered plaster RGBA buffer (256x256x4). */
  readonly dirtyRgba: Uint8ClampedArray;
  /** Pre-baked subtle matte lime-paint shading + plaster speckle delta (-24..+24). */
  readonly paintShadeDelta: Int8Array | null;
  /** Pre-baked fine edge-modulation grain (-14..+14) for organic Hozy scrub/roll transitions. */
  readonly edgeGrain: Int8Array;
  /** 1 for pixels inside any architectural wall opening cutout (window, doorway, archway). */
  readonly openingCutout: Uint8Array | null;
  readonly hasOpeningCutouts: boolean;
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? `${clean[0]}${clean[0]}${clean[1]}${clean[1]}${clean[2]}${clean[2]}`
      : clean;
  const num = Number.parseInt(full, 16);
  if (Number.isNaN(num)) {
    return { r: 120, g: 100, b: 80 };
  }
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

function clampByte(value: number): number {
  return value <= 0 ? 0 : value >= 255 ? 255 : Math.round(value);
}

/**
 * Deterministic 2D integer hash returning [0, 1).
 */
function hash2d(ix: number, iy: number, seed: number): number {
  let n =
    Math.imul(ix, 374761393) +
    Math.imul(iy, 668265263) +
    Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

/**
 * Smooth bilinear 2D value noise in [0, 1].
 */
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

/**
 * 3-octave organic fractal Brownian motion noise in [-1, 1] — baked ONCE on mount.
 */
function fbm2d(x: number, y: number, seed: number): number {
  const n1 = valueNoise2d(x, y, seed);
  const n2 = valueNoise2d(x * 2.03 + 17.1, y * 2.03 - 9.4, seed + 13);
  const n3 = valueNoise2d(x * 4.11 - 5.7, y * 4.11 + 23.2, seed + 29);
  const combined = n1 * 0.56 + n2 * 0.3 + n3 * 0.14;
  return combined * 2 - 1;
}

function computeZoneTransform(
  zone: CleanableZone,
  room: RoomDefinition,
): ZoneTransform {
  const roomWidth = room.gridWidth * room.cellSizeMeters;
  const roomDepth = room.gridDepth * room.cellSizeMeters;
  const wallHeight = room.wallHeightMeters;
  const { u0, v0, u1, v1 } = zone.bounds;
  const centerU = (u0 + u1) * 0.5;
  const centerV = (v0 + v1) * 0.5;
  const spanU = u1 - u0;
  const spanV = v1 - v0;

  switch (zone.surfaceId) {
    case 'floor': {
      return {
        position: [
          centerU * roomWidth,
          SURFACE_OFFSET_METERS,
          centerV * roomDepth,
        ],
        rotation: [-Math.PI / 2, 0, 0],
        width: spanU * roomWidth,
        height: spanV * roomDepth,
      };
    }
    case 'wall_north': {
      return {
        position: [
          centerU * roomWidth,
          centerV * wallHeight,
          SURFACE_OFFSET_METERS,
        ],
        rotation: [0, 0, 0],
        width: spanU * roomWidth,
        height: spanV * wallHeight,
      };
    }
    case 'wall_south': {
      return {
        position: [
          centerU * roomWidth,
          centerV * wallHeight,
          roomDepth - SURFACE_OFFSET_METERS,
        ],
        rotation: [0, Math.PI, 0],
        width: spanU * roomWidth,
        height: spanV * wallHeight,
      };
    }
    case 'wall_west': {
      return {
        position: [
          SURFACE_OFFSET_METERS,
          centerV * wallHeight,
          centerU * roomDepth,
        ],
        rotation: [0, Math.PI / 2, 0],
        width: spanU * roomDepth,
        height: spanV * wallHeight,
      };
    }
    case 'wall_east': {
      return {
        position: [
          roomWidth - SURFACE_OFFSET_METERS,
          centerV * wallHeight,
          centerU * roomDepth,
        ],
        rotation: [0, -Math.PI / 2, 0],
        width: spanU * roomDepth,
        height: spanV * wallHeight,
      };
    }
  }
}

/**
 * Smooth 3x3 weighted filter over `target` at continuous grid coordinate `(gx, gy)`
 * to produce soft feathered organic stain/peel silhouettes once on mount (zero blur filter).
 */
function sampleSoftTarget(
  target: Uint8Array,
  res: number,
  gx: number,
  gy: number,
  radius: number,
): number {
  const x0 = Math.floor(gx);
  const y0 = Math.floor(gy);
  const fx = gx - x0;
  const fy = gy - y0;

  const sampleAt = (ox: number, oy: number): number => {
    const sx = Math.max(0, Math.min(res - 1, x0 + ox));
    const sy = Math.max(0, Math.min(res - 1, y0 + oy));
    return target[sy * res + sx] === 1 ? 1 : 0;
  };

  // Bilinear core sample (high clarity) blended with 4-tap softened halo for feathered stain edges.
  const c00 = sampleAt(0, 0);
  const c10 = sampleAt(1, 0);
  const c01 = sampleAt(0, 1);
  const c11 = sampleAt(1, 1);
  const bilinear =
    c00 * (1 - fx) * (1 - fy) +
    c10 * fx * (1 - fy) +
    c01 * (1 - fx) * fy +
    c11 * fx * fy;

  if (radius <= 0) {
    return bilinear;
  }

  const left = sampleAt(-1, 0) * (1 - fy) + sampleAt(-1, 1) * fy;
  const right = sampleAt(2, 0) * (1 - fy) + sampleAt(2, 1) * fy;
  const up = sampleAt(0, -1) * (1 - fx) + sampleAt(1, -1) * fx;
  const down = sampleAt(0, 2) * (1 - fx) + sampleAt(1, 2) * fx;
  const halo = (left + right + up + down) * 0.25;

  return bilinear * (1 - radius) + halo * radius;
}

/**
 * Pre-bakes all organic noise, grain, stain silhouettes, aged plaster blotches, and
 * architectural opening cutouts ONCE per zone so runtime brush strokes execute zero
 * `fbm2d` and zero `ctx.filter = blur` passes.
 */
function prebakeZoneLayers(
  zone: CleanableZone,
  target: Uint8Array,
  res: number,
  surface: SurfaceDefinition | undefined,
  room: RoomDefinition,
  wallOpenings: readonly WallOpeningLayout[],
  seed: number,
): PrebakedZoneLayers {
  const outSize = MASK_CANVAS_SIZE;
  const pixelCount = outSize * outSize;
  const dirtyRgba = new Uint8ClampedArray(pixelCount * 4);
  const edgeGrain = new Int8Array(pixelCount);
  const isPaint = zone.kind === 'wall_paint';
  const isFullWall = isPaint && zone.pattern === 'full_wall';
  const isDust = zone.pattern === 'dust_corners';
  const paintShadeDelta = isPaint ? new Int8Array(pixelCount) : null;
  const mirrorHorizontal =
    zone.surfaceId === 'wall_west' || zone.surfaceId === 'wall_south';

  // Compute crisp architectural opening cutouts (window, doorway, archway) in canvas pixel space.
  let openingCutout: Uint8Array | null = null;
  let hasOpeningCutouts = false;

  if (zone.surfaceId !== 'floor' && wallOpenings.length > 0) {
    const wallSpan =
      zone.surfaceId === 'wall_north' || zone.surfaceId === 'wall_south'
        ? room.gridWidth * room.cellSizeMeters
        : room.gridDepth * room.cellSizeMeters;
    const wallHeight = room.wallHeightMeters;
    const { u0, v0, u1, v1 } = zone.bounds;
    const spanU = u1 - u0;
    const spanV = v1 - v0;

    for (const opening of wallOpenings) {
      if (opening.wallId !== zone.surfaceId) {
        continue;
      }
      const openU0 = opening.minAlong / wallSpan;
      const openU1 = opening.maxAlong / wallSpan;
      const openV0 = opening.minY / wallHeight;
      const openV1 = opening.maxY / wallHeight;

      const localU0 = (openU0 - u0) / spanU;
      const localU1 = (openU1 - u0) / spanU;
      const localV0 = (openV0 - v0) / spanV;
      const localV1 = (openV1 - v0) / spanV;

      const lx0 = Math.max(0, Math.floor(localU0 * outSize));
      const lx1 = Math.min(outSize - 1, Math.ceil(localU1 * outSize) - 1);
      const ly0 = Math.max(0, Math.floor(localV0 * outSize));
      const ly1 = Math.min(outSize - 1, Math.ceil(localV1 * outSize) - 1);

      if (lx1 < lx0 || ly1 < ly0) {
        continue;
      }

      if (openingCutout === null) {
        openingCutout = new Uint8Array(pixelCount);
      }
      hasOpeningCutouts = true;

      for (let py = ly0; py <= ly1; py++) {
        const row = py * outSize;
        for (let lx = lx0; lx <= lx1; lx++) {
          const px = mirrorHorizontal ? outSize - 1 - lx : lx;
          openingCutout[row + px] = 1;
        }
      }
    }
  }

  const dirtyRgb = hexToRgb(
    surface?.dirtyColor ?? (zone.kind === 'dirt_stain' ? '#6E5A47' : '#A99C8B'),
  );
  const baseRgb = hexToRgb(surface?.baseColor ?? '#DDD3C5');
  const gridScale = res / outSize;

  for (let py = 0; py < outSize; py++) {
    const gy = (py + 0.5) * gridScale - 0.5;
    const rowOffset = py * outSize;

    for (let px = 0; px < outSize; px++) {
      const pIdx = rowOffset + px;
      const lx = mirrorHorizontal ? outSize - 1 - px : px;
      const gx = (lx + 0.5) * gridScale - 0.5;

      // Fine deterministic plaster/dust micro-grain in [-1, 1].
      const fine = hash2d(lx, py, seed);
      const blotch = valueNoise2d(lx * 0.045, py * 0.045, seed + 7);
      const grainSigned = (fine * 0.45 + blotch * 0.55 - 0.5) * 2;
      edgeGrain[pIdx] = Math.round(grainSigned * 12);

      if (openingCutout !== null && openingCutout[pIdx] === 1) {
        // Architectural opening pixel remains strictly transparent.
        continue;
      }

      const rgbaIdx = pIdx * 4;

      if (!isPaint) {
        // Dirt / dust / footprints: soft pre-feathered silhouette + organic mottled pigment.
        const shapeAlpha = sampleSoftTarget(
          target,
          res,
          gx,
          gy,
          isDust ? 0.34 : 0.24,
        );
        if (shapeAlpha <= 0.01) {
          continue;
        }

        const mottle = fbm2d(gx * 0.14, gy * 0.14, seed);
        const blotchAlpha = 0.82 + mottle * 0.18;
        const grainColor = grainSigned * 14;
        const baseAlpha = isDust ? 168 : 220;

        dirtyRgba[rgbaIdx] = clampByte(dirtyRgb.r + mottle * 18 + grainColor);
        dirtyRgba[rgbaIdx + 1] = clampByte(
          dirtyRgb.g + mottle * 15 + grainColor * 0.9,
        );
        dirtyRgba[rgbaIdx + 2] = clampByte(
          dirtyRgb.b + mottle * 12 + grainColor * 0.8,
        );
        dirtyRgba[rgbaIdx + 3] = clampByte(
          baseAlpha * shapeAlpha * blotchAlpha,
        );
      } else {
        // Wall paint: aged lime plaster undercoat + subtle fresh-coat plaster shade delta.
        const cloud = fbm2d(gx * 0.1, gy * 0.1, seed);
        const waterPatch = valueNoise2d(
          gx * 0.065 + 4.2,
          gy * 0.065 - 2.1,
          seed + 41,
        );
        const peelPocket = valueNoise2d(
          gx * 0.11 - 3.1,
          gy * 0.11 + 5.7,
          seed + 97,
        );
        const stainDarken = waterPatch > 0.58 ? (waterPatch - 0.58) * 58 : 0;
        const mixDirty = isFullWall
          ? Math.max(0.32, Math.min(1, 0.42 + (peelPocket - 0.35) * 1.15))
          : 1;

        const baseR = baseRgb.r * (1 - mixDirty) + dirtyRgb.r * mixDirty;
        const baseG = baseRgb.g * (1 - mixDirty) + dirtyRgb.g * mixDirty;
        const baseB = baseRgb.b * (1 - mixDirty) + dirtyRgb.b * mixDirty;
        const grainBoost = grainSigned * 9;

        let alpha: number;
        if (isFullWall) {
          alpha = 255;
        } else {
          const patchShape = sampleSoftTarget(target, res, gx, gy, 0.25);
          alpha = clampByte((216 + cloud * 24) * patchShape);
        }

        dirtyRgba[rgbaIdx] = clampByte(
          baseR + cloud * 16 - stainDarken * 0.9 + grainBoost,
        );
        dirtyRgba[rgbaIdx + 1] = clampByte(
          baseG + cloud * 14 - stainDarken * 0.85 + grainBoost * 0.92,
        );
        dirtyRgba[rgbaIdx + 2] = clampByte(
          baseB + cloud * 12 - stainDarken + grainBoost * 0.85,
        );
        dirtyRgba[rgbaIdx + 3] = alpha;

        if (paintShadeDelta !== null) {
          const subtle = fbm2d(gx * 0.16, gy * 0.16, seed + 73) * 4.5;
          paintShadeDelta[pIdx] = Math.max(
            -24,
            Math.min(24, Math.round(subtle + grainSigned * 4.5)),
          );
        }
      }
    }
  }

  return {
    outSize,
    mirrorHorizontal,
    dirtyRgba,
    paintShadeDelta,
    edgeGrain,
    openingCutout,
    hasOpeningCutouts,
  };
}

/**
 * Target-aware bilinear sampling of `mask.progress` (0..255) at continuous grid
 * coordinates `(gx, gy)`. Weighting by `target === 1` prevents window/doorway cutouts
 * (`target === 0`) from bleeding dark halos onto adjacent painted walls.
 */
function sampleProgressBilinear(
  progress: Uint8Array,
  target: Uint8Array,
  res: number,
  gx: number,
  gy: number,
  isComplete: boolean,
): number {
  const x0 = gx <= 0 ? 0 : gx >= res - 1 ? res - 1 : Math.floor(gx);
  const y0 = gy <= 0 ? 0 : gy >= res - 1 ? res - 1 : Math.floor(gy);
  const x1 = x0 + 1 < res ? x0 + 1 : res - 1;
  const y1 = y0 + 1 < res ? y0 + 1 : res - 1;
  const fx = gx <= 0 ? 0 : gx >= res - 1 ? 0 : gx - x0;
  const fy = gy <= 0 ? 0 : gy >= res - 1 ? 0 : gy - y0;

  const row0 = y0 * res;
  const row1 = y1 * res;
  const i00 = row0 + x0;
  const i10 = row0 + x1;
  const i01 = row1 + x0;
  const i11 = row1 + x1;

  const w00 = (1 - fx) * (1 - fy);
  const w10 = fx * (1 - fy);
  const w01 = (1 - fx) * fy;
  const w11 = fx * fy;

  let num = 0;
  let den = 0;
  if (target[i00] === 1) {
    num += (progress[i00] ?? 0) * w00;
    den += w00;
  }
  if (target[i10] === 1) {
    num += (progress[i10] ?? 0) * w10;
    den += w10;
  }
  if (target[i01] === 1) {
    num += (progress[i01] ?? 0) * w01;
    den += w01;
  }
  if (target[i11] === 1) {
    num += (progress[i11] ?? 0) * w11;
    den += w11;
  }

  if (den <= 1e-6) {
    return isComplete ? 255 : 0;
  }
  return num / den;
}

/**
 * Incrementally projects ONLY the changed `dirtyRect` (or full canvas when `dirtyRect === null`)
 * from `mask.progress` + pre-baked layers into `outputImageData`, then uploads ONLY that
 * dirty sub-rectangle to `outCtx` — zero `fbm2d`, zero `ctx.filter = blur`, zero GC churn.
 */
function projectMaskRectToCanvas(
  outCtx: CanvasRenderingContext2D,
  outputImageData: ImageData,
  layers: PrebakedZoneLayers,
  zone: CleanableZone,
  mask: ZoneMask,
  paintColorHex: HexColor | undefined,
  surface: SurfaceDefinition | undefined,
  dirtyRect: MaskRect | null,
): void {
  const { outSize, mirrorHorizontal, dirtyRgba, paintShadeDelta, edgeGrain, openingCutout } =
    layers;
  const res = mask.resolution;
  const scale = outSize / res;
  const invScale = res / outSize;
  const outData = outputImageData.data;

  // Map mask-space dirtyRect (padded by 1 cell for bilinear filter support) into canvas pixel bounds.
  let px0 = 0;
  let px1 = outSize - 1;
  let py0 = 0;
  let py1 = outSize - 1;

  if (dirtyRect !== null) {
    const lx0 = Math.max(0, Math.floor((dirtyRect.minX - 1) * scale));
    const lx1 = Math.min(outSize - 1, Math.ceil((dirtyRect.maxX + 2) * scale) - 1);
    py0 = Math.max(0, Math.floor((dirtyRect.minY - 1) * scale));
    py1 = Math.min(outSize - 1, Math.ceil((dirtyRect.maxY + 2) * scale) - 1);
    if (mirrorHorizontal) {
      px0 = outSize - 1 - lx1;
      px1 = outSize - 1 - lx0;
    } else {
      px0 = lx0;
      px1 = lx1;
    }
    if (px0 > px1 || py0 > py1) {
      return;
    }
  }

  const isPaint = zone.kind === 'wall_paint';
  const isFullWall = isPaint && zone.pattern === 'full_wall';
  const paintRgb = isPaint
    ? hexToRgb(paintColorHex ?? surface?.targetPaintColor ?? '#F3EAE0')
    : { r: 243, g: 234, b: 224 };
  const progress = mask.progress;
  const target = mask.target;
  const isComplete = mask.isComplete;

  for (let py = py0; py <= py1; py++) {
    const gy = (py + 0.5) * invScale - 0.5;
    const rowOffset = py * outSize;

    for (let px = px0; px <= px1; px++) {
      const pIdx = rowOffset + px;
      const rgbaIdx = pIdx * 4;

      if (openingCutout !== null && openingCutout[pIdx] === 1) {
        outData[rgbaIdx] = 0;
        outData[rgbaIdx + 1] = 0;
        outData[rgbaIdx + 2] = 0;
        outData[rgbaIdx + 3] = 0;
        continue;
      }

      const dirtyA = dirtyRgba[rgbaIdx + 3] ?? 0;
      if (!isFullWall && dirtyA === 0) {
        outData[rgbaIdx] = 0;
        outData[rgbaIdx + 1] = 0;
        outData[rgbaIdx + 2] = 0;
        outData[rgbaIdx + 3] = 0;
        continue;
      }

      const lx = mirrorHorizontal ? outSize - 1 - px : px;
      const gx = (lx + 0.5) * invScale - 0.5;
      let sampled = isComplete
        ? 255
        : sampleProgressBilinear(progress, target, res, gx, gy, isComplete);

      // Subtle tactile grain modulation strictly on partially transitioned edge cells.
      if (sampled > 1 && sampled < 254) {
        sampled = Math.max(
          0,
          Math.min(255, sampled + (edgeGrain[pIdx] ?? 0)),
        );
      }

      const t = sampled / 255;

      if (!isPaint) {
        // Dirt stain: smooth fade from pre-baked organic grime (t=0) to spotless (t=1).
        outData[rgbaIdx] = dirtyRgba[rgbaIdx] ?? 0;
        outData[rgbaIdx + 1] = dirtyRgba[rgbaIdx + 1] ?? 0;
        outData[rgbaIdx + 2] = dirtyRgba[rgbaIdx + 2] ?? 0;
        outData[rgbaIdx + 3] = clampByte(dirtyA * (1 - t));
      } else {
        // Wall paint: smooth blend from weathered plaster undercoat (t=0) to fresh lime coat (t=1).
        const shade = paintShadeDelta?.[pIdx] ?? 0;
        const cleanR = clampByte(paintRgb.r + shade);
        const cleanG = clampByte(paintRgb.g + shade);
        const cleanB = clampByte(paintRgb.b + shade);

        if (t <= 0) {
          outData[rgbaIdx] = dirtyRgba[rgbaIdx] ?? 0;
          outData[rgbaIdx + 1] = dirtyRgba[rgbaIdx + 1] ?? 0;
          outData[rgbaIdx + 2] = dirtyRgba[rgbaIdx + 2] ?? 0;
          outData[rgbaIdx + 3] = dirtyA;
        } else if (t >= 1) {
          outData[rgbaIdx] = cleanR;
          outData[rgbaIdx + 1] = cleanG;
          outData[rgbaIdx + 2] = cleanB;
          outData[rgbaIdx + 3] = isFullWall ? 255 : Math.max(dirtyA, 246);
        } else {
          const invT = 1 - t;
          outData[rgbaIdx] = clampByte(
            (dirtyRgba[rgbaIdx] ?? 0) * invT + cleanR * t,
          );
          outData[rgbaIdx + 1] = clampByte(
            (dirtyRgba[rgbaIdx + 1] ?? 0) * invT + cleanG * t,
          );
          outData[rgbaIdx + 2] = clampByte(
            (dirtyRgba[rgbaIdx + 2] ?? 0) * invT + cleanB * t,
          );
          outData[rgbaIdx + 3] = isFullWall
            ? 255
            : clampByte(dirtyA * invT + 246 * t);
        }
      }
    }
  }

  outCtx.putImageData(
    outputImageData,
    0,
    0,
    px0,
    py0,
    px1 - px0 + 1,
    py1 - py0 + 1,
  );
}

/**
 * Computes the exact tight diff rect between `current` and `rendered` progress buffers
 * (used when React batches 2+ stroke segments into one render or after Undo/Redo).
 */
function diffProgressBuffers(
  current: Uint8Array,
  rendered: Uint8Array,
  res: number,
): MaskRect | null {
  let minX = res;
  let minY = res;
  let maxX = -1;
  let maxY = -1;

  for (let cy = 0; cy < res; cy++) {
    const row = cy * res;
    for (let cx = 0; cx < res; cx++) {
      const idx = row + cx;
      if (current[idx] !== rendered[idx]) {
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy;
        if (cy > maxY) maxY = cy;
      }
    }
  }

  return minX <= maxX && minY <= maxY ? { minX, minY, maxX, maxY } : null;
}

function copyProgressRect(
  src: Uint8Array,
  dst: Uint8Array,
  res: number,
  rect: MaskRect | null,
): void {
  if (rect === null) {
    dst.set(src);
    return;
  }
  for (let cy = rect.minY; cy <= rect.maxY; cy++) {
    const row = cy * res;
    for (let cx = rect.minX; cx <= rect.maxX; cx++) {
      const idx = row + cx;
      dst[idx] = src[idx] ?? 0;
    }
  }
}

interface ZoneMaskPlaneProps {
  readonly zone: CleanableZone;
  readonly mask: ZoneMask;
  readonly version: number;
  readonly surface: SurfaceDefinition | undefined;
  readonly activePaintColor: HexColor | undefined;
  readonly room: RoomDefinition;
  readonly wallOpenings: readonly WallOpeningLayout[];
  readonly visible: boolean;
}

const ZoneMaskPlane = memo(function ZoneMaskPlane({
  zone,
  mask,
  version,
  surface,
  activePaintColor,
  room,
  wallOpenings,
  visible,
}: ZoneMaskPlaneProps) {
  const transform = useMemo(
    () => computeZoneTransform(zone, room),
    [zone, room],
  );

  // Allocate canvas, ImageData, pre-baked static organic layers, and CanvasTexture ONCE per zone.
  const resources = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = MASK_CANVAS_SIZE;
    canvas.height = MASK_CANVAS_SIZE;
    const ctx = canvas.getContext('2d');
    const imageData = ctx
      ? ctx.createImageData(MASK_CANVAS_SIZE, MASK_CANVAS_SIZE)
      : null;

    let seed = 31;
    for (let i = 0; i < zone.id.length; i++) {
      seed = (Math.imul(seed, 31) + zone.id.charCodeAt(i)) | 0;
    }

    const layers = prebakeZoneLayers(
      zone,
      mask.target,
      mask.resolution,
      surface,
      room,
      wallOpenings,
      seed,
    );

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.generateMipmaps = false;
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.wrapS = THREE.ClampToEdgeWrapping;
    texture.wrapT = THREE.ClampToEdgeWrapping;
    texture.flipY = zone.surfaceId === 'floor';

    const renderedProgress = new Uint8Array(
      mask.resolution * mask.resolution,
    );

    return {
      canvas,
      ctx,
      imageData,
      layers,
      texture,
      renderedProgress,
    };
  }, [zone, mask.target, mask.resolution, surface, room, wallOpenings]);

  // Track last painted revision and paint swatch so we update strictly incrementally.
  const paintStateRef = useRef<{
    initialized: boolean;
    lastRevision: number;
    lastColor: HexColor | undefined;
    wasComplete: boolean;
    lastResources: typeof resources | null;
  }>({
    initialized: false,
    lastRevision: -1,
    lastColor: undefined,
    wasComplete: false,
    lastResources: null,
  });

  useEffect(() => {
    const { canvas, ctx, imageData, layers, texture, renderedProgress } =
      resources;
    if (!ctx || !imageData) {
      return;
    }

    // StrictMode-safe recovery: restore canvas backing store if a prior cleanup cleared it.
    let canvasResized = false;
    if (
      canvas.width !== MASK_CANVAS_SIZE ||
      canvas.height !== MASK_CANVAS_SIZE
    ) {
      canvas.width = MASK_CANVAS_SIZE;
      canvas.height = MASK_CANVAS_SIZE;
      canvasResized = true;
    }

    const tracker = paintStateRef.current;
    const isFreshResources = tracker.lastResources !== resources;
    const colorChanged =
      zone.kind === 'wall_paint' && tracker.lastColor !== activePaintColor;
    const completionChanged = tracker.wasComplete !== mask.isComplete;

    let rectToPaint: MaskRect | null = null;
    let shouldUpload = false;

    if (
      !tracker.initialized ||
      canvasResized ||
      isFreshResources ||
      colorChanged ||
      (completionChanged && mask.lastDirtyRect === null)
    ) {
      // Full initial bake, StrictMode remount, or paint-swatch change across the wall.
      rectToPaint = null;
      shouldUpload = true;
    } else if (
      mask.revision === tracker.lastRevision + 1 &&
      mask.lastDirtyRect !== null
    ) {
      // Fast path (99% of brush strokes): O(1) incremental dirtyRect update!
      rectToPaint = mask.lastDirtyRect;
      shouldUpload = true;
    } else {
      // Batched multi-segment frame or Undo/Redo: diff 4 KB byte buffer (< 0.01ms) for exact dirtyRect.
      const diff = diffProgressBuffers(
        mask.progress,
        renderedProgress,
        mask.resolution,
      );
      if (diff !== null) {
        rectToPaint = diff;
        shouldUpload = true;
      }
    }

    if (shouldUpload) {
      projectMaskRectToCanvas(
        ctx,
        imageData,
        layers,
        zone,
        mask,
        activePaintColor,
        surface,
        rectToPaint,
      );
      copyProgressRect(
        mask.progress,
        renderedProgress,
        mask.resolution,
        rectToPaint,
      );
      texture.needsUpdate = true;
    }

    tracker.initialized = true;
    tracker.lastRevision = mask.revision;
    tracker.lastColor = activePaintColor;
    tracker.wasComplete = mask.isComplete;
    tracker.lastResources = resources;
  }, [
    resources,
    zone,
    mask,
    version,
    surface,
    activePaintColor,
  ]);

  useEffect(() => {
    return () => {
      paintStateRef.current.initialized = false;
      resources.texture.dispose();
      resources.canvas.width = 0;
      resources.canvas.height = 0;
    };
  }, [resources]);

  // Full-wall paint overlays are opaque (cutout via alphaTest only when openings exist),
  // eliminating expensive full-wall alpha-blend overdraw on mobile GPUs!
  const isOpaqueFullWall =
    zone.kind === 'wall_paint' && zone.pattern === 'full_wall';
  const alphaTest =
    isOpaqueFullWall && resources.layers.hasOpeningCutouts ? 0.5 : 0;

  return (
    <mesh
      name={`mask-zone-${zone.id}`}
      visible={visible}
      position={[
        transform.position[0],
        transform.position[1],
        transform.position[2],
      ]}
      rotation={[
        transform.rotation[0],
        transform.rotation[1],
        transform.rotation[2],
      ]}
      receiveShadow
    >
      <planeGeometry args={[transform.width, transform.height]} />
      <meshStandardMaterial
        map={resources.texture}
        transparent={!isOpaqueFullWall}
        alphaTest={alphaTest}
        depthWrite={isOpaqueFullWall}
        roughness={zone.kind === 'dirt_stain' ? 0.94 : 0.88}
        polygonOffset
        polygonOffsetFactor={-1}
        polygonOffsetUnits={-1}
      />
    </mesh>
  );
});

interface SurfaceMaskOverlayProps {
  readonly room: RoomDefinition;
  readonly catalog: Readonly<Record<string, CatalogItem>>;
  readonly masks: Readonly<Record<string, ZoneMask>>;
  readonly maskVersions: Readonly<Record<string, number>>;
  readonly surfacePaintColors: Readonly<Record<string, HexColor>>;
}

/**
 * Renders incremental dirtyRect dirt stain and weathered-plaster wall paint masks
 * over cleanable/paintable surfaces, unmounting completed dirt stains (0 draw calls)
 * and respecting all architectural wall openings (window, doorway, archway).
 */
export const SurfaceMaskOverlay = memo(function SurfaceMaskOverlay({
  room,
  catalog,
  masks,
  maskVersions,
  surfacePaintColors,
}: SurfaceMaskOverlayProps) {
  const visibleWalls = useWallVisibility();
  const wallOpenings = useMemo(
    () => getRoomWallOpenings(room, catalog),
    [room, catalog],
  );

  return (
    <group name="surface-mask-overlays">
      {room.cleanableZones.map((zone) => {
        const mask = Object.prototype.hasOwnProperty.call(masks, zone.id)
          ? masks[zone.id]
          : undefined;
        if (!mask) {
          return null;
        }
        // Unmount completely cleaned floor/surface dirt stains -> 0 draw calls & 0 overdraw!
        if (zone.kind === 'dirt_stain' && mask.isComplete) {
          return null;
        }
        const surface = room.surfaces.find((s) => s.id === zone.surfaceId);
        const visible =
          zone.surfaceId === 'floor' ? true : visibleWalls[zone.surfaceId];
        const version = maskVersions[zone.id] ?? 0;
        const paintColor = surfacePaintColors[zone.surfaceId];

        return (
          <ZoneMaskPlane
            key={zone.id}
            zone={zone}
            mask={mask}
            version={version}
            surface={surface}
            activePaintColor={paintColor}
            room={room}
            wallOpenings={wallOpenings}
            visible={visible}
          />
        );
      })}
    </group>
  );
});
