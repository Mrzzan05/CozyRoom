import { memo, useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type {
  CatalogItem,
  CleanableZone,
  HexColor,
  LightingMood,
  MaskRect,
  RoomDefinition,
  SurfaceDefinition,
  ZoneMask,
} from '../core';
import { useWallVisibility } from './cutawayContext';
import {
  applyPlaneShellLightmapUv1,
  getShellLightmapIntensities,
  useRoomShellLightmaps,
} from './shellLightmaps';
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
 * Distance from point `(px, py)` to line segment `(ax, ay)-(bx, by)` in normalized [0, 1] space.
 * Used once on mount to author crisp branching hairline plaster cracks and boot prints.
 */
function distToSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const vx = bx - ax;
  const vy = by - ay;
  const wx = px - ax;
  const wy = py - ay;
  const lenSq = vx * vx + vy * vy;
  const t = lenSq > 1e-8 ? Math.max(0, Math.min(1, (wx * vx + wy * vy) / lenSq)) : 0;
  return Math.hypot(px - (ax + vx * t), py - (ay + vy * t));
}

interface CrackSegment {
  readonly ax: number;
  readonly ay: number;
  readonly bx: number;
  readonly by: number;
  readonly width: number;
}

/**
 * Generates deterministic branching hairline plaster cracks radiating softly from
 * upper corners and window headers (runs once per wall zone on mount).
 */
function buildWallCrackSegments(
  seed: number,
  windowOpeningsUv: readonly { u0: number; u1: number; v0: number; v1: number }[],
): readonly CrackSegment[] {
  const segments: CrackSegment[] = [];
  const addBranch = (
    startX: number,
    startY: number,
    angleRad: number,
    steps: number,
    stepLen: number,
    branchSeed: number,
    width: number,
  ) => {
    let cx = startX;
    let cy = startY;
    let ang = angleRad;
    for (let s = 0; s < steps; s++) {
      ang += (hash2d(s, branchSeed, seed + 311) - 0.5) * 0.62;
      const nx = cx + Math.cos(ang) * stepLen;
      const ny = cy + Math.sin(ang) * stepLen;
      segments.push({ ax: cx, ay: cy, bx: nx, by: ny, width });
      if (s === 2 && steps >= 5) {
        addBranch(
          nx,
          ny,
          ang + (hash2d(s, branchSeed, seed + 523) > 0.5 ? 0.58 : -0.58),
          3,
          stepLen * 0.72,
          branchSeed + 17,
          width * 0.75,
        );
      }
      cx = nx;
      cy = ny;
    }
  };

  // Upper corner hairline crack (architectural settling under attic eaves)
  addBranch(0.08 + hash2d(1, 2, seed) * 0.1, 0.94, -1.08, 6, 0.042, 1, 0.0046);
  addBranch(0.84 - hash2d(3, 4, seed) * 0.12, 0.92, -2.18, 5, 0.038, 2, 0.0042);

  // Diagonal hairline settling cracks off upper window lintel corners if a window exists
  for (let i = 0; i < windowOpeningsUv.length; i++) {
    const w = windowOpeningsUv[i];
    if (!w) continue;
    addBranch(w.u0 - 0.01, w.v1 + 0.01, 2.35, 5, 0.034, 10 + i * 2, 0.0044);
    addBranch(w.u1 + 0.01, w.v0 - 0.01, -0.78, 4, 0.032, 11 + i * 2, 0.004);
  }

  return segments;
}

/**
 * Evaluates a recognizable muddy boot/shoe sole silhouette (heel + forefoot arch)
 * centered at `(cx, cy)` rotated by `angle` for realistic `footsteps` floor stains.
 */
function sampleBootPrintAlpha(
  u: number,
  v: number,
  cx: number,
  cy: number,
  angle: number,
  scale: number,
  isRightFoot: boolean,
): number {
  const dx = u - cx;
  const dy = v - cy;
  const cos = Math.cos(-angle);
  const sin = Math.sin(-angle);
  const lx = (dx * cos - dy * sin) / scale;
  const ly = (dx * sin + dy * cos) / scale;
  const archBias = isRightFoot ? 0.14 : -0.14;

  // Forefoot pad (slightly wider & curved)
  const foreDist = Math.hypot((lx - archBias * 0.35) / 0.52, (ly - 0.56) / 0.66);
  // Separate boot heel block behind instep gap
  const heelDist = Math.hypot((lx + archBias * 0.25) / 0.42, (ly + 0.62) / 0.44);

  const fore = Math.max(0, Math.min(1, (1.0 - foreDist) * 4.2));
  const heel = Math.max(0, Math.min(1, (1.0 - heelDist) * 4.5));
  return Math.max(fore, heel);
}

/**
 * Pre-bakes layered architectural distress (ceiling/window moisture tide-marks,
 * curled peeled plaster exposing warm sand undercoat, branching hairline cracks,
 * capillary coffee/water spill rings, wispy corner dust, and muddy boot prints)
 * ONCE per zone on mount — zero `fbm2d` and zero GC churn during runtime strokes!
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
  const isFootsteps = zone.pattern === 'footsteps';
  const paintShadeDelta = isPaint ? new Int8Array(pixelCount) : null;
  const mirrorHorizontal =
    zone.surfaceId === 'wall_west' || zone.surfaceId === 'wall_south';

  // Compute crisp architectural opening cutouts (window, doorway, archway) in canvas & local UV space.
  let openingCutout: Uint8Array | null = null;
  let hasOpeningCutouts = false;
  const localWindowOpenings: Array<{
    u0: number;
    u1: number;
    v0: number;
    v1: number;
  }> = [];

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

      localWindowOpenings.push({
        u0: localU0,
        u1: localU1,
        v0: localV0,
        v1: localV1,
      });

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

  const wallCracks = isPaint
    ? buildWallCrackSegments(seed, localWindowOpenings)
    : [];

  // Deterministic muddy shoeprint sequence along diagonal walking path for `footsteps`
  const bootPrints: readonly {
    u: number;
    v: number;
    angle: number;
    right: boolean;
  }[] = isFootsteps
    ? [
        { u: 0.18, v: 0.72, angle: 0.42, right: false },
        { u: 0.34, v: 0.55, angle: 0.36, right: true },
        { u: 0.50, v: 0.62, angle: 0.25, right: false },
        { u: 0.66, v: 0.44, angle: 0.32, right: true },
        { u: 0.82, v: 0.34, angle: 0.28, right: false },
      ]
    : [];

  const dirtyRgb = hexToRgb(
    surface?.dirtyColor ?? (zone.kind === 'dirt_stain' ? '#6E5A47' : '#A99C8B'),
  );
  const baseRgb = hexToRgb(surface?.baseColor ?? '#DDD3C5');
  // Subtle warm sand-lime plaster exposed beneath flaky peeled paint (never heavy muddy brown!)
  const undercoatRgb = {
    r: clampByte(baseRgb.r * 0.62 + dirtyRgb.r * 0.38 - 6),
    g: clampByte(baseRgb.g * 0.59 + dirtyRgb.g * 0.41 - 10),
    b: clampByte(baseRgb.b * 0.54 + dirtyRgb.b * 0.46 - 14),
  };
  const gridScale = res / outSize;

  // Compact, asymmetric flaky-paint clusters near architectural wear zones (lower wall, corner, under window)
  const peelSpots = isPaint
    ? [
        {
          u: 0.19 + hash2d(1, 5, seed) * 0.1,
          v: 0.66 + hash2d(2, 6, seed) * 0.08,
          rx: 0.072,
          ry: 0.095,
        },
        {
          u: 0.27 + hash2d(7, 11, seed) * 0.07,
          v: 0.24 + hash2d(8, 12, seed) * 0.08,
          rx: 0.085,
          ry: 0.052,
        },
        {
          u: 0.78 - hash2d(3, 7, seed) * 0.09,
          v: 0.28 + hash2d(4, 8, seed) * 0.09,
          rx: 0.078,
          ry: 0.062,
        },
        {
          u: 0.54 + hash2d(5, 9, seed) * 0.09,
          v: 0.18 + hash2d(6, 10, seed) * 0.06,
          rx: 0.092,
          ry: 0.048,
        },
      ]
    : [];

  for (let py = 0; py < outSize; py++) {
    const gy = (py + 0.5) * gridScale - 0.5;
    const nv = (py + 0.5) / outSize; // 0 = bottom (baseboard), 1 = top (eaves) for walls
    const rowOffset = py * outSize;

    for (let px = 0; px < outSize; px++) {
      const pIdx = rowOffset + px;
      const lx = mirrorHorizontal ? outSize - 1 - px : px;
      const gx = (lx + 0.5) * gridScale - 0.5;
      const nu = (lx + 0.5) / outSize;

      // Fine deterministic plaster/dust micro-grain in [-1, 1].
      const fine = hash2d(lx, py, seed);
      const blotch = valueNoise2d(lx * 0.045, py * 0.045, seed + 7);
      const grainSigned = (fine * 0.45 + blotch * 0.55 - 0.5) * 2;
      edgeGrain[pIdx] = Math.round(grainSigned * 12);

      if (openingCutout !== null && openingCutout[pIdx] === 1) {
        continue;
      }

      const rgbaIdx = pIdx * 4;

      if (!isPaint) {
        const shapeAlpha = sampleSoftTarget(
          target,
          res,
          gx,
          gy,
          isDust ? 0.34 : 0.22,
        );
        if (shapeAlpha <= 0.01) {
          continue;
        }

        const fineDetail = fbm2d(gx * 0.22, gy * 0.22, seed + 17);
        const grainColor = grainSigned * 11;

        if (isFootsteps) {
          // Layered muddy boot/shoe prints + dried mud crumb flecks inside footprint mask
          let bootMax = 0;
          for (const bp of bootPrints) {
            const b = sampleBootPrintAlpha(nu, nv, bp.u, bp.v, bp.angle, 0.115, bp.right);
            if (b > bootMax) bootMax = b;
          }
          const mudSpeck = valueNoise2d(nu * 36, nv * 36, seed + 51);
          const crumb = mudSpeck > 0.78 ? (mudSpeck - 0.78) * 3.2 : 0;
          const combined = Math.min(1, bootMax * 0.92 + crumb * 0.55 + shapeAlpha * 0.16);
          const heelTread = bootMax > 0.25 ? Math.sin((nu + nv) * 95) * 7 : 0;

          dirtyRgba[rgbaIdx] = clampByte(dirtyRgb.r - 12 + fineDetail * 14 + heelTread + grainColor);
          dirtyRgba[rgbaIdx + 1] = clampByte(dirtyRgb.g - 11 + fineDetail * 12 + heelTread * 0.8 + grainColor * 0.9);
          dirtyRgba[rgbaIdx + 2] = clampByte(dirtyRgb.b - 10 + fineDetail * 9 + grainColor * 0.8);
          dirtyRgba[rgbaIdx + 3] = clampByte(226 * shapeAlpha * combined);
        } else if (isDust) {
          // Delicate layered corner dust & lint drifts (pale warm ash-ochre, wispy edges)
          const wisp = valueNoise2d(nu * 9.5 + fineDetail * 0.35, nv * 14.0, seed + 61);
          const drift = 0.45 + wisp * 0.55;
          dirtyRgba[rgbaIdx] = clampByte(dirtyRgb.r + 36 + grainColor);
          dirtyRgba[rgbaIdx + 1] = clampByte(dirtyRgb.g + 32 + grainColor * 0.92);
          dirtyRgba[rgbaIdx + 2] = clampByte(dirtyRgb.b + 26 + grainColor * 0.86);
          dirtyRgba[rgbaIdx + 3] = clampByte(158 * shapeAlpha * drift);
        } else {
          // Dried tea/water/mud spill: authentic capillary darker outer drying tide-ring!
          const rimBand = Math.exp(-((shapeAlpha - 0.44) ** 2) / 0.032);
          const innerPool = Math.min(1, shapeAlpha * 1.15);
          const tideDarken = rimBand * 34;
          const mottle = fbm2d(gx * 0.18, gy * 0.18, seed) * 12;

          dirtyRgba[rgbaIdx] = clampByte(dirtyRgb.r + mottle - tideDarken + grainColor);
          dirtyRgba[rgbaIdx + 1] = clampByte(dirtyRgb.g + mottle * 0.88 - tideDarken * 0.95 + grainColor * 0.9);
          dirtyRgba[rgbaIdx + 2] = clampByte(dirtyRgb.b + mottle * 0.78 - tideDarken * 0.9 + grainColor * 0.8);
          dirtyRgba[rgbaIdx + 3] = clampByte((195 * innerPool + 46 * rimBand) * Math.min(1, shapeAlpha * 1.45));
        }
      } else {
        // --- ARCHITECTURAL WALL DISTRESS (replaces cloudy fBm noise!) ---
        // 1. Hand-troweled aged lime base with subtle vertical plaster warmth (zero mottled gray clouds)
        const trowelBroad = valueNoise2d(nu * 3.8, nv * 5.2, seed + 13) - 0.5;
        const trowelStroke = valueNoise2d(nu * 14.0, nv * 4.5, seed + 29) - 0.5;
        let r = baseRgb.r * 0.82 + dirtyRgb.r * 0.18 + trowelBroad * 10 + trowelStroke * 5 + grainSigned * 5;
        let g = baseRgb.g * 0.82 + dirtyRgb.g * 0.18 + trowelBroad * 9 + trowelStroke * 4.5 + grainSigned * 4.6;
        let b = baseRgb.b * 0.80 + dirtyRgb.b * 0.20 + trowelBroad * 8 + trowelStroke * 4 + grainSigned * 4.2;

        // 2. Ceiling/eaves moisture tide-mark creeping down top edge with capillary ring
        const eavesWave = 0.82 + (valueNoise2d(nu * 5.5, 1.3, seed + 41) - 0.5) * 0.15
          + (valueNoise2d(nu * 13.0, 2.7, seed + 43) - 0.5) * 0.05;
        if (nv > eavesWave - 0.025) {
          const depthIn = Math.max(0, Math.min(1, (nv - eavesWave) / 0.12));
          const tideLine = Math.exp(-((nv - eavesWave) ** 2) / 0.00032);
          const stainAmt = depthIn * 0.32 + tideLine * 0.45;
          r -= stainAmt * 26;
          g -= stainAmt * 29;
          b -= stainAmt * 34;
        }

        // 3. Under-window-sill water seepage streaks & tide-mark (strictly below physical window sill!)
        for (const win of localWindowOpenings) {
          if (nu >= win.u0 - 0.04 && nu <= win.u1 + 0.04 && nv < win.v0 + 0.01) {
            const sillDist = win.v0 - nv;
            const dripLen =
              0.14 +
              valueNoise2d(nu * 18.0, 0.5, seed + 67) * 0.16 +
              Math.sin((nu - win.u0) * 42) * 0.03;
            if (sillDist >= 0 && sillDist < dripLen + 0.02) {
              const inside = Math.max(0, 1 - sillDist / Math.max(0.02, dripLen));
              const dripRim = Math.exp(-((sillDist - dripLen) ** 2) / 0.00028);
              const dripAmt = inside * 0.24 + dripRim * 0.36;
              r -= dripAmt * 28;
              g -= dripAmt * 30;
              b -= dripAmt * 35;
            }
          }
        }

        // 4. Subtle baseboard dust & furniture scuff band along lower wall (nv < 0.15)
        if (nv < 0.16) {
          const scuffEnv = (1 - nv / 0.16) ** 1.6;
          const scuffStreak = valueNoise2d(nu * 19, nv * 9, seed + 83);
          const scuff = scuffEnv * (0.35 + scuffStreak * 0.65);
          r -= scuff * 20;
          g -= scuff * 21;
          b -= scuff * 22;
        }

        // 5. Jagged multi-octave flaky paint chips exposing subtle raw sand-lime undercoat
        //    with crisp delicate paper-thin peel relief (never round blobby ovals!).
        const flakeWarpU =
          fbm2d(nu * 7.5, nv * 7.5, seed + 101) * 0.055 +
          (valueNoise2d(nu * 26.0, nv * 26.0, seed + 113) - 0.5) * 0.022;
        const flakeWarpV =
          fbm2d(nu * 7.5 + 4.3, nv * 7.5 - 2.1, seed + 109) * 0.055 +
          (valueNoise2d(nu * 26.0 + 3.1, nv * 26.0 - 1.7, seed + 127) - 0.5) * 0.022;
        const chipBreakup = valueNoise2d(nu * 18.0, nv * 18.0, seed + 139);
        for (const spot of peelSpots) {
          const d =
            Math.hypot(
              (nu + flakeWarpU - spot.u) / spot.rx,
              (nv + flakeWarpV - spot.v) / spot.ry,
            ) +
            (chipBreakup - 0.5) * 0.34;
          if (d < 1.06) {
            if (d < 0.88) {
              // Inside chipped flake: warm sand-lime undercoat with subtle plaster tooth
              const underMix = Math.min(1, (0.88 - d) * 12.0) * 0.78;
              const sand = (fine - 0.5) * 9;
              r = r * (1 - underMix) + (undercoatRgb.r + sand) * underMix;
              g = g * (1 - underMix) + (undercoatRgb.g + sand * 0.92) * underMix;
              b = b * (1 - underMix) + (undercoatRgb.b + sand * 0.86) * underMix;
            } else {
              // Crisp hairline paint-edge catchlight / micro-shadow (subtle, never blurry halo!)
              const rimDir = (nu - spot.u) * -0.7 + (nv - spot.v) * 0.7;
              const rimMask = Math.exp(-((d - 0.92) ** 2) / 0.0014);
              const delta = rimDir >= 0 ? 11 * rimMask : -14 * rimMask;
              r += delta;
              g += delta * 0.96;
              b += delta * 0.92;
            }
          }
        }

        // 6. Delicate branching hairline architectural plaster cracks
        let crackMin = 1.0;
        for (let c = 0; c < wallCracks.length; c++) {
          const seg = wallCracks[c];
          if (!seg) continue;
          const d = distToSegment(nu, nv, seg.ax, seg.ay, seg.bx, seg.by) / seg.width;
          if (d < crackMin) crackMin = d;
        }
        if (crackMin < 1.0) {
          const crackAlpha = (1 - crackMin) ** 1.65;
          r -= crackAlpha * 34;
          g -= crackAlpha * 33;
          b -= crackAlpha * 32;
        }

        let alpha: number;
        if (isFullWall) {
          alpha = 255;
        } else {
          const patchShape = sampleSoftTarget(target, res, gx, gy, 0.25);
          alpha = clampByte(224 * patchShape);
        }

        dirtyRgba[rgbaIdx] = clampByte(r);
        dirtyRgba[rgbaIdx + 1] = clampByte(g);
        dirtyRgba[rgbaIdx + 2] = clampByte(b);
        dirtyRgba[rgbaIdx + 3] = alpha;

        if (paintShadeDelta !== null) {
          // Subtle hand-troweled limewash & roller stipple on freshly painted wall
          const limewash = trowelBroad * 5.0 + trowelStroke * 2.5 + grainSigned * 3.8;
          paintShadeDelta[pIdx] = Math.max(-20, Math.min(20, Math.round(limewash)));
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
  readonly aoMap: THREE.Texture;
  readonly lightMap: THREE.Texture;
  readonly aoMapIntensity: number;
  readonly lightMapIntensity: number;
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
  aoMap,
  lightMap,
  aoMapIntensity,
  lightMapIntensity,
}: ZoneMaskPlaneProps) {
  const transform = useMemo(
    () => computeZoneTransform(zone, room),
    [zone, room],
  );

  // Build plane geometry with uv1 mapped cleanly into the room's baked shell lightmap/AO atlas
  // so freshly rolled player wall paint inherits exact Cycles corner shadows & indirect GI bounce!
  const planeGeometry = useMemo(() => {
    const geom = new THREE.PlaneGeometry(transform.width, transform.height);
    if (zone.kind === 'wall_paint') {
      applyPlaneShellLightmapUv1(geom, zone.surfaceId, zone.bounds);
    }
    return geom;
  }, [transform.width, transform.height, zone.kind, zone.surfaceId, zone.bounds]);

  useEffect(() => {
    return () => {
      planeGeometry.dispose();
    };
  }, [planeGeometry]);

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
      geometry={planeGeometry}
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
      <meshStandardMaterial
        map={resources.texture}
        transparent={!isOpaqueFullWall}
        alphaTest={alphaTest}
        depthWrite={isOpaqueFullWall}
        roughness={zone.kind === 'dirt_stain' ? 0.94 : 0.89}
        aoMap={zone.kind === 'wall_paint' ? aoMap : undefined}
        aoMapIntensity={zone.kind === 'wall_paint' ? aoMapIntensity : 0}
        lightMap={zone.kind === 'wall_paint' ? lightMap : undefined}
        lightMapIntensity={zone.kind === 'wall_paint' ? lightMapIntensity : 0}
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
  readonly mood: LightingMood;
  readonly windowOpenRatio?: number;
}

/**
 * Renders incremental dirtyRect dirt stain and weathered-plaster wall paint masks
 * over cleanable/paintable surfaces, compositing dynamic wall paint with the room's
 * Cycles-baked 3-mood lightmap + architectural AO, unmounting completed dirt stains
 * (0 draw calls), and respecting all architectural wall openings.
 */
export const SurfaceMaskOverlay = memo(function SurfaceMaskOverlay({
  room,
  catalog,
  masks,
  maskVersions,
  surfacePaintColors,
  mood,
  windowOpenRatio = 1,
}: SurfaceMaskOverlayProps) {
  const visibleWalls = useWallVisibility();
  const shellLightmaps = useRoomShellLightmaps(room, mood);
  const lmIntensities = getShellLightmapIntensities(mood, windowOpenRatio);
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
            aoMap={shellLightmaps.aoMap}
            lightMap={shellLightmaps.lightMap}
            aoMapIntensity={lmIntensities.aoMapIntensity}
            lightMapIntensity={lmIntensities.lightMapIntensity}
          />
        );
      })}
    </group>
  );
});
