import {
  MaskSnapshotSchema,
  type CleanableZone,
  type CleanableZonePattern,
  type MaskSnapshot,
  type NormalizedUvBounds,
  type RoomDefinition,
  type SurfaceId,
} from '../schemas';

/**
 * Coverage threshold (0..255 byte progress) above which a mask cell counts
 * as scrubbed/painted for completion math (`docs/ARCHITECTURE.md` section 4).
 */
export const MASK_COVERAGE_THRESHOLD = 128;

/**
 * Full clean/painted byte value for a ZoneMask progress cell.
 */
export const MASK_FULL_VALUE = 255;

/**
 * Inclusive integer cell bounds within a ZoneMask grid.
 */
export interface MaskRect {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/**
 * Immutable-by-convention dynamic mask state for a single cleanable or paintable zone.
 *
 * Design choice (Immutability):
 * - `target` is immutable after zone creation and safely shared by reference across snapshots.
 * - `progress` is a compact `Uint8Array` (0..255 soft coverage; 4 KB at 64x64, 16 KB at 128x128)
 *   cloned lazily at most once per stroke call when at least one cell actually changes.
 * - `revision` increments strictly by 1 on every mutation; `lastDirtyRect` records the tight
 *   cell bounds of that mutation so the renderer can repaint incrementally without scanning.
 */
export interface ZoneMask {
  readonly zoneId: string;
  readonly kind: CleanableZone['kind'];
  readonly resolution: CleanableZone['maskResolution'];
  readonly threshold: number;
  readonly target: Uint8Array;
  readonly progress: Uint8Array;
  readonly totalTargetCells: number;
  readonly completedTargetCells: number;
  readonly coverageRatio: number;
  readonly isComplete: boolean;
  readonly revision: number;
  readonly lastDirtyRect: MaskRect | null;
}

export interface MaskMutationResult {
  mask: ZoneMask;
  changedCells: number;
  dirtyRect: MaskRect | null;
  justCompleted: boolean;
}

export interface UnfinishedMaskCluster {
  readonly zoneId: string;
  readonly surfaceId: SurfaceId;
  readonly kind: CleanableZone['kind'];
  readonly surfaceU: number;
  readonly surfaceV: number;
  readonly remainingCells: number;
}

const BASE64_ALPHABET =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

const BASE64_DECODE_TABLE: Readonly<Record<string, number>> = (() => {
  const table: Record<string, number> = {};
  for (let i = 0; i < BASE64_ALPHABET.length; i++) {
    const ch = BASE64_ALPHABET[i];
    if (ch !== undefined) {
      table[ch] = i;
    }
  }
  return table;
})();

/**
 * Deterministic 32-bit FNV-1a hash (pure ES2022).
 */
function hashString32(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * Deterministic Mulberry32 PRNG producing floats in [0, 1).
 */
function createSeededPrng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Pure ES2022 Base64 encoder (no DOM `btoa` or Node `Buffer`).
 */
function encodeBase64Pure(bytes: Uint8Array): string {
  let out = '';
  const len = bytes.length;
  for (let i = 0; i < len; i += 3) {
    const b0 = bytes[i] ?? 0;
    const hasB1 = i + 1 < len;
    const hasB2 = i + 2 < len;
    const b1 = hasB1 ? (bytes[i + 1] ?? 0) : 0;
    const b2 = hasB2 ? (bytes[i + 2] ?? 0) : 0;

    const c0 = b0 >> 2;
    const c1 = ((b0 & 0x03) << 4) | (b1 >> 4);
    const c2 = ((b1 & 0x0f) << 2) | (b2 >> 6);
    const c3 = b2 & 0x3f;

    out += BASE64_ALPHABET[c0] ?? '';
    out += BASE64_ALPHABET[c1] ?? '';
    out += hasB1 ? (BASE64_ALPHABET[c2] ?? '') : '=';
    out += hasB2 ? (BASE64_ALPHABET[c3] ?? '') : '=';
  }
  return out;
}

/**
 * Pure ES2022 Base64 decoder with strict format validation.
 */
function decodeBase64Pure(encoded: string): Uint8Array {
  if (encoded.length === 0) {
    return new Uint8Array(0);
  }
  if (encoded.length % 4 !== 0) {
    throw new Error(
      `Invalid base64 payload: length ${encoded.length} is not a multiple of 4.`,
    );
  }

  let padding = 0;
  if (encoded.endsWith('==')) {
    padding = 2;
  } else if (encoded.endsWith('=')) {
    padding = 1;
  }

  const outLength = (encoded.length / 4) * 3 - padding;
  const output = new Uint8Array(outLength);
  let outIdx = 0;

  for (let i = 0; i < encoded.length; i += 4) {
    const ch0 = encoded[i];
    const ch1 = encoded[i + 1];
    const ch2 = encoded[i + 2];
    const ch3 = encoded[i + 3];
    const isLastQuad = i + 4 === encoded.length;

    if (
      ch0 === undefined ||
      ch1 === undefined ||
      ch2 === undefined ||
      ch3 === undefined
    ) {
      throw new Error('Invalid base64 payload: unexpected end of input.');
    }

    const v0 = BASE64_DECODE_TABLE[ch0];
    const v1 = BASE64_DECODE_TABLE[ch1];
    if (v0 === undefined || v1 === undefined) {
      throw new Error(
        `Invalid base64 payload: unexpected character at index ${i}.`,
      );
    }

    const isPad2 = ch2 === '=';
    const isPad3 = ch3 === '=';
    if ((isPad2 || isPad3) && !isLastQuad) {
      throw new Error(
        `Invalid base64 payload: unexpected padding before final block at index ${i}.`,
      );
    }
    if (isPad2 && !isPad3) {
      throw new Error('Invalid base64 payload: malformed padding sequence.');
    }

    const v2 = isPad2 ? 0 : BASE64_DECODE_TABLE[ch2];
    const v3 = isPad3 ? 0 : BASE64_DECODE_TABLE[ch3];
    if (v2 === undefined || v3 === undefined) {
      throw new Error(
        `Invalid base64 payload: unexpected character in block at index ${i}.`,
      );
    }

    // Strict RFC 4648 canonical check: trailing unused padding bits must be zero.
    if (isPad2 && (v1 & 0x0f) !== 0) {
      throw new Error(
        'Invalid base64 payload: non-zero trailing padding bits.',
      );
    }
    if (!isPad2 && isPad3 && (v2 & 0x03) !== 0) {
      throw new Error(
        'Invalid base64 payload: non-zero trailing padding bits.',
      );
    }

    output[outIdx++] = (v0 << 2) | (v1 >> 4);
    if (!isPad2) {
      output[outIdx++] = ((v1 & 0x0f) << 4) | (v2 >> 2);
    }
    if (!isPad3) {
      output[outIdx++] = ((v2 & 0x03) << 6) | v3;
    }
  }

  return output;
}

function generateTargetMask(
  pattern: CleanableZonePattern,
  resolution: number,
  seedString: string,
): { target: Uint8Array; totalTargetCells: number } {
  const cellCount = resolution * resolution;
  const target = new Uint8Array(cellCount);

  if (pattern === 'full_wall') {
    target.fill(1);
    return { target, totalTargetCells: cellCount };
  }

  const rand = createSeededPrng(hashString32(seedString));

  if (pattern === 'spill') {
    const cx = 0.5 + (rand() - 0.5) * 0.14;
    const cy = 0.5 + (rand() - 0.5) * 0.14;
    const baseR = 0.25 + rand() * 0.06;
    const p1 = rand() * Math.PI * 2;
    const p2 = rand() * Math.PI * 2;
    const p3 = rand() * Math.PI * 2;
    const a1 = 0.04 + rand() * 0.03;
    const a2 = 0.03 + rand() * 0.025;
    const a3 = 0.015 + rand() * 0.02;

    const droplets: Array<{ x: number; y: number; r: number }> = [];
    const dropletCount = 4;
    for (let i = 0; i < dropletCount; i++) {
      const angle = (i / dropletCount) * Math.PI * 2 + rand() * 0.9;
      const dist = baseR + 0.08 + rand() * 0.12;
      droplets.push({
        x: Math.min(0.88, Math.max(0.12, cx + Math.cos(angle) * dist)),
        y: Math.min(0.88, Math.max(0.12, cy + Math.sin(angle) * dist)),
        r: 0.045 + rand() * 0.045,
      });
    }

    for (let y = 0; y < resolution; y++) {
      const ny = (y + 0.5) / resolution;
      for (let x = 0; x < resolution; x++) {
        const nx = (x + 0.5) / resolution;
        const dx = nx - cx;
        const dy = ny - cy;
        const dist = Math.hypot(dx, dy);
        const angle = Math.atan2(dy, dx);
        const lobeR =
          baseR +
          a1 * Math.sin(2 * angle + p1) +
          a2 * Math.cos(3 * angle + p2) +
          a3 * Math.sin(5 * angle + p3);

        let inside = dist <= lobeR;
        if (!inside) {
          for (const drop of droplets) {
            if (Math.hypot(nx - drop.x, ny - drop.y) <= drop.r) {
              inside = true;
              break;
            }
          }
        }
        if (inside) {
          target[y * resolution + x] = 1;
        }
      }
    }
  } else if (pattern === 'dust_corners') {
    // Organic attic dust pockets pooled in two adjacent edges/corners.
    const cornerFlipX = rand() > 0.5;
    const cornerFlipY = rand() > 0.5;
    const phaseA = rand() * Math.PI * 2;
    const phaseB = rand() * Math.PI * 2;
    const pockets: Array<{ x: number; y: number; r: number }> = [];
    for (let i = 0; i < 6; i++) {
      const alongX = i % 2 === 0;
      const px = alongX ? 0.08 + rand() * 0.72 : 0.06 + rand() * 0.22;
      const py = alongX ? 0.06 + rand() * 0.22 : 0.08 + rand() * 0.72;
      pockets.push({
        x: cornerFlipX ? 1 - px : px,
        y: cornerFlipY ? 1 - py : py,
        r: 0.1 + rand() * 0.08,
      });
    }

    for (let y = 0; y < resolution; y++) {
      const ny = (y + 0.5) / resolution;
      const ly = cornerFlipY ? 1 - ny : ny;
      for (let x = 0; x < resolution; x++) {
        const nx = (x + 0.5) / resolution;
        const lx = cornerFlipX ? 1 - nx : nx;

        const edgeWaveX = 0.18 + 0.06 * Math.sin(ny * Math.PI * 3 + phaseA);
        const edgeWaveY = 0.18 + 0.06 * Math.cos(nx * Math.PI * 3 + phaseB);
        const cornerRadius = Math.hypot(lx, ly);

        let inside =
          cornerRadius <= 0.42 + 0.04 * Math.sin((lx + ly) * 8 + phaseA) ||
          (lx <= edgeWaveX && ly <= 0.78) ||
          (ly <= edgeWaveY && lx <= 0.78);

        if (!inside) {
          for (const pocket of pockets) {
            if (Math.hypot(nx - pocket.x, ny - pocket.y) <= pocket.r) {
              inside = true;
              break;
            }
          }
        }
        if (inside) {
          target[y * resolution + x] = 1;
        }
      }
    }
  } else if (pattern === 'footsteps') {
    // Diagonal trail of muddy bootprints (alternating left/right sole + heel ovals).
    const stepCount = 6;
    const dirAngle = Math.PI * 0.22 + (rand() - 0.5) * 0.3;
    const cosA = Math.cos(dirAngle);
    const sinA = Math.sin(dirAngle);
    const perpX = -sinA;
    const perpY = cosA;

    const prints: Array<{ cx: number; cy: number; angle: number }> = [];
    for (let i = 0; i < stepCount; i++) {
      const t = (i + 0.5) / stepCount;
      const along = -0.36 + t * 0.72;
      const side = (i % 2 === 0 ? 1 : -1) * 0.075;
      prints.push({
        cx: 0.5 + cosA * along + perpX * side + (rand() - 0.5) * 0.02,
        cy: 0.5 + sinA * along + perpY * side + (rand() - 0.5) * 0.02,
        angle: dirAngle + (rand() - 0.5) * 0.16,
      });
    }

    for (let y = 0; y < resolution; y++) {
      const ny = (y + 0.5) / resolution;
      for (let x = 0; x < resolution; x++) {
        const nx = (x + 0.5) / resolution;
        let inside = false;
        for (const print of prints) {
          const dx = nx - print.cx;
          const dy = ny - print.cy;
          const ca = Math.cos(-print.angle);
          const sa = Math.sin(-print.angle);
          const lx = dx * ca - dy * sa;
          const ly = dx * sa + dy * ca;
          // Forefoot oval + slightly smaller heel oval along local X axis.
          const forefoot =
            ((lx - 0.028) / 0.052) ** 2 + (ly / 0.036) ** 2 <= 1;
          const heel =
            ((lx + 0.042) / 0.032) ** 2 + (ly / 0.029) ** 2 <= 1;
          if (forefoot || heel) {
            inside = true;
            break;
          }
        }
        if (inside) {
          target[y * resolution + x] = 1;
        }
      }
    }
  } else {
    // 'wall_peel': organic merged patches of peeling/aged wall plaster.
    const patches: Array<{
      x: number;
      y: number;
      rx: number;
      ry: number;
      phase: number;
    }> = [];
    const patchCount = 5;
    for (let i = 0; i < patchCount; i++) {
      patches.push({
        x: 0.18 + (i / (patchCount - 1)) * 0.64 + (rand() - 0.5) * 0.1,
        y: 0.25 + rand() * 0.5,
        rx: 0.16 + rand() * 0.1,
        ry: 0.18 + rand() * 0.12,
        phase: rand() * Math.PI * 2,
      });
    }

    for (let y = 0; y < resolution; y++) {
      const ny = (y + 0.5) / resolution;
      for (let x = 0; x < resolution; x++) {
        const nx = (x + 0.5) / resolution;
        let inside = false;
        for (const patch of patches) {
          const dx = (nx - patch.x) / patch.rx;
          const dy = (ny - patch.y) / patch.ry;
          const angle = Math.atan2(dy, dx);
          const edge =
            1 +
            0.18 * Math.sin(3 * angle + patch.phase) +
            0.1 * Math.cos(5 * angle - patch.phase);
          if (dx * dx + dy * dy <= edge * edge) {
            inside = true;
            break;
          }
        }
        if (inside) {
          target[y * resolution + x] = 1;
        }
      }
    }
  }

  let totalTargetCells = 0;
  for (let i = 0; i < cellCount; i++) {
    if (target[i] === 1) {
      totalTargetCells++;
    }
  }

  // Defensive invariant: every generated zone must require at least one cell.
  if (totalTargetCells === 0) {
    const center = Math.floor(resolution / 2);
    target[center * resolution + center] = 1;
    totalTargetCells = 1;
  }

  return { target, totalTargetCells };
}

/**
 * Smooth C1 radial feather profile in [0, 1].
 * - `dNorm <= coreRatio`: 1.0 (solid brush core)
 * - `coreRatio < dNorm < 1`: smoothstep feather down to 0
 * - `dNorm >= 1`: 0 (outside brush)
 */
function computeBrushFalloff(dNorm: number, coreRatio: number): number {
  if (dNorm >= 1) {
    return 0;
  }
  if (dNorm <= coreRatio) {
    return 1;
  }
  const t = (1 - dNorm) / (1 - coreRatio);
  return t * t * (3 - 2 * t);
}

/**
 * Liang-Barsky parametric segment clipping against axis-aligned box [minU, maxU] x [minV, maxV].
 * Returns `[t0, t1]` in [0, 1] when the segment intersects the box, or `null` if completely outside.
 */
function clipSegmentToBox(
  fromU: number,
  fromV: number,
  toU: number,
  toV: number,
  minU: number,
  maxU: number,
  minV: number,
  maxV: number,
): readonly [number, number] | null {
  const du = toU - fromU;
  const dv = toV - fromV;
  let t0 = 0;
  let t1 = 1;

  // Test each of the 4 clip half-planes without allocating arrays.
  const clipEdge = (p: number, q: number): boolean => {
    if (p === 0) {
      return q >= 0;
    }
    const r = q / p;
    if (p < 0) {
      if (r > t1) return false;
      if (r > t0) t0 = r;
    } else {
      if (r < t0) return false;
      if (r < t1) t1 = r;
    }
    return true;
  };

  if (!clipEdge(-du, fromU - minU)) return null;
  if (!clipEdge(du, maxU - fromU)) return null;
  if (!clipEdge(-dv, fromV - minV)) return null;
  if (!clipEdge(dv, maxV - fromV)) return null;

  return [t0, t1];
}

/**
 * Squared Euclidean distance from point `(px, py)` to line segment `(ax, ay) -> (bx, by)`
 * in brush-normalized space where the brush is a unit circle of radius 1.
 */
function pointToSegmentDistSq(
  px: number,
  py: number,
  ax: number,
  ay: number,
  dx: number,
  dy: number,
  segLenSq: number,
): number {
  if (segLenSq <= 1e-12) {
    const ex = px - ax;
    const ey = py - ay;
    return ex * ex + ey * ey;
  }
  let t = ((px - ax) * dx + (py - ay) * dy) / segLenSq;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const cx = ax + dx * t;
  const cy = ay + dy * t;
  const ex = px - cx;
  const ey = py - cy;
  return ex * ex + ey * ey;
}

interface CapsuleStampResult {
  readonly progress: Uint8Array | null;
  readonly changedCells: number;
  readonly newlyCompletedCells: number;
  readonly dirtyMinX: number;
  readonly dirtyMinY: number;
  readonly dirtyMaxX: number;
  readonly dirtyMaxY: number;
}

/**
 * Stamps a true physical capsule `(fromU, fromV) -> (toU, toV)` with independent local
 * radii `(radiusU, radiusV)` onto `mask.progress` in a single pass with ZERO per-cell
 * object allocations and at most one lazy `Uint8Array.slice()` copy-on-write.
 */
function stampCapsuleOntoBuffer(
  mask: ZoneMask,
  fromU: number,
  fromV: number,
  toU: number,
  toV: number,
  radiusU: number,
  radiusV: number,
): CapsuleStampResult {
  const res = mask.resolution;
  const clipped = clipSegmentToBox(
    fromU,
    fromV,
    toU,
    toV,
    -radiusU,
    1 + radiusU,
    -radiusV,
    1 + radiusV,
  );
  if (clipped === null) {
    return {
      progress: null,
      changedCells: 0,
      newlyCompletedCells: 0,
      dirtyMinX: res,
      dirtyMinY: res,
      dirtyMaxX: -1,
      dirtyMaxY: -1,
    };
  }

  const [t0, t1] = clipped;
  const cFromU = fromU + (toU - fromU) * t0;
  const cFromV = fromV + (toV - fromV) * t0;
  const cToU = fromU + (toU - fromU) * t1;
  const cToV = fromV + (toV - fromV) * t1;

  const minX = Math.max(
    0,
    Math.floor((Math.min(cFromU, cToU) - radiusU) * res),
  );
  const maxX = Math.min(
    res - 1,
    Math.floor((Math.max(cFromU, cToU) + radiusU) * res),
  );
  const minY = Math.max(
    0,
    Math.floor((Math.min(cFromV, cToV) - radiusV) * res),
  );
  const maxY = Math.min(
    res - 1,
    Math.floor((Math.max(cFromV, cToV) + radiusV) * res),
  );

  if (minX > maxX || minY > maxY) {
    return {
      progress: null,
      changedCells: 0,
      newlyCompletedCells: 0,
      dirtyMinX: res,
      dirtyMinY: res,
      dirtyMaxX: -1,
      dirtyMaxY: -1,
    };
  }

  const invRadiusU = 1 / radiusU;
  const invRadiusV = 1 / radiusV;
  const ax = cFromU * invRadiusU;
  const ay = cFromV * invRadiusV;
  const bx = cToU * invRadiusU;
  const by = cToV * invRadiusV;
  const segDx = bx - ax;
  const segDy = by - ay;
  const segLenSq = segDx * segDx + segDy * segDy;

  // Full unclipped physical travel in brush-radius units determines dirt scrub pass strength.
  const fullDx = (toU - fromU) * invRadiusU;
  const fullDy = (toV - fromV) * invRadiusV;
  const fullDistNorm = Math.hypot(fullDx, fullDy);

  const isDirt = mask.kind === 'dirt_stain';
  const coreRatio = isDirt ? 0.5 : 0.72;
  // Hozy gradual 1-to-2 pass scrub for dirt stains; crisp 1-pass feathered coat for paint roller.
  const dirtPassFraction =
    fullDistNorm <= 1e-6
      ? 0.68
      : Math.min(0.68, Math.max(0.18, fullDistNorm * 0.62));

  const target = mask.target;
  const sourceProgress = mask.progress;
  let nextProgress: Uint8Array | null = null;
  let readBuffer = sourceProgress;
  let changedCells = 0;
  let newlyCompletedCells = 0;
  let dirtyMinX: number = res;
  let dirtyMinY: number = res;
  let dirtyMaxX = -1;
  let dirtyMaxY = -1;

  for (let cy = minY; cy <= maxY; cy++) {
    const py = ((cy + 0.5) / res) * invRadiusV;
    const rowOffset = cy * res;

    for (let cx = minX; cx <= maxX; cx++) {
      const idx = rowOffset + cx;
      if (target[idx] !== 1) {
        continue;
      }
      const prevVal = readBuffer[idx] ?? 0;
      if (prevVal >= MASK_FULL_VALUE) {
        continue;
      }

      const px = ((cx + 0.5) / res) * invRadiusU;
      const distSq = pointToSegmentDistSq(
        px,
        py,
        ax,
        ay,
        segDx,
        segDy,
        segLenSq,
      );
      if (distSq >= 1) {
        continue;
      }

      const dNorm = Math.sqrt(distSq);
      const falloff = computeBrushFalloff(dNorm, coreRatio);
      if (falloff <= 0) {
        continue;
      }

      const cap = Math.round(falloff * MASK_FULL_VALUE);
      if (cap <= prevVal) {
        continue;
      }

      let nextVal: number;
      if (isDirt) {
        const gain = Math.max(1, Math.ceil(cap * dirtPassFraction));
        nextVal = Math.min(cap, prevVal + gain);
      } else {
        nextVal = cap;
      }

      if (nextVal <= prevVal) {
        continue;
      }

      if (nextProgress === null) {
        nextProgress = sourceProgress.slice();
        readBuffer = nextProgress;
      }
      nextProgress[idx] = nextVal;
      changedCells++;
      if (
        prevVal < MASK_COVERAGE_THRESHOLD &&
        nextVal >= MASK_COVERAGE_THRESHOLD
      ) {
        newlyCompletedCells++;
      }

      if (cx < dirtyMinX) dirtyMinX = cx;
      if (cx > dirtyMaxX) dirtyMaxX = cx;
      if (cy < dirtyMinY) dirtyMinY = cy;
      if (cy > dirtyMaxY) dirtyMaxY = cy;
    }
  }

  return {
    progress: nextProgress,
    changedCells,
    newlyCompletedCells,
    dirtyMinX,
    dirtyMinY,
    dirtyMaxX,
    dirtyMaxY,
  };
}

function finalizeMutation(
  mask: ZoneMask,
  stamped: CapsuleStampResult,
): MaskMutationResult {
  const nextProgress = stamped.progress;
  if (stamped.changedCells === 0 || nextProgress === null) {
    return {
      mask,
      changedCells: 0,
      dirtyRect: null,
      justCompleted: false,
    };
  }

  let completedTargetCells =
    mask.completedTargetCells + stamped.newlyCompletedCells;
  let coverageRatio =
    mask.totalTargetCells > 0
      ? completedTargetCells / mask.totalTargetCells
      : 1;
  let isComplete = mask.isComplete;
  let justCompleted = false;
  let totalChanged = stamped.changedCells;
  let dirtyMinX = stamped.dirtyMinX;
  let dirtyMinY = stamped.dirtyMinY;
  let dirtyMaxX = stamped.dirtyMaxX;
  let dirtyMaxY = stamped.dirtyMaxY;

  if (!isComplete && coverageRatio >= mask.threshold) {
    const res = mask.resolution;
    for (let cy = 0; cy < res; cy++) {
      const rowOffset = cy * res;
      for (let cx = 0; cx < res; cx++) {
        const idx = rowOffset + cx;
        if (
          mask.target[idx] === 1 &&
          (nextProgress[idx] ?? 0) < MASK_FULL_VALUE
        ) {
          nextProgress[idx] = MASK_FULL_VALUE;
          totalChanged++;
          if (cx < dirtyMinX) dirtyMinX = cx;
          if (cx > dirtyMaxX) dirtyMaxX = cx;
          if (cy < dirtyMinY) dirtyMinY = cy;
          if (cy > dirtyMaxY) dirtyMaxY = cy;
        }
      }
    }
    completedTargetCells = mask.totalTargetCells;
    coverageRatio = 1;
    isComplete = true;
    justCompleted = true;
  }

  const finalDirty: MaskRect | null =
    dirtyMinX <= dirtyMaxX && dirtyMinY <= dirtyMaxY
      ? { minX: dirtyMinX, minY: dirtyMinY, maxX: dirtyMaxX, maxY: dirtyMaxY }
      : null;

  return {
    mask: {
      ...mask,
      progress: nextProgress,
      completedTargetCells,
      coverageRatio,
      isComplete,
      revision: mask.revision + 1,
      lastDirtyRect: finalDirty,
    },
    changedCells: totalChanged,
    dirtyRect: finalDirty,
    justCompleted,
  };
}

/**
 * Projects a room's architectural `wallOpenings` onto a zone's local [0, 1] x [0, 1]
 * UV coordinate space so window glass and doorway cutouts are excluded from required
 * paint/scrub mask cells.
 */
export function computeZoneExcludedUvRects(
  zone: CleanableZone,
  room: RoomDefinition,
): NormalizedUvBounds[] {
  if (zone.surfaceId === 'floor' || room.wallOpenings.length === 0) {
    return [];
  }

  const wallSpanMeters =
    zone.surfaceId === 'wall_north' || zone.surfaceId === 'wall_south'
      ? room.gridWidth * room.cellSizeMeters
      : room.gridDepth * room.cellSizeMeters;
  if (wallSpanMeters <= 0 || room.wallHeightMeters <= 0) {
    return [];
  }

  const { u0, v0, u1, v1 } = zone.bounds;
  const spanU = u1 - u0;
  const spanV = v1 - v0;
  if (spanU <= 0 || spanV <= 0) {
    return [];
  }

  const rects: NormalizedUvBounds[] = [];
  for (const opening of room.wallOpenings) {
    if (opening.wallId !== zone.surfaceId) {
      continue;
    }
    const openU0 = (opening.gridStart * room.cellSizeMeters) / wallSpanMeters;
    const openU1 =
      ((opening.gridStart + opening.widthCells) * room.cellSizeMeters) /
      wallSpanMeters;
    const openV0 = opening.elevationMeters / room.wallHeightMeters;
    const openV1 =
      (opening.elevationMeters + opening.heightMeters) / room.wallHeightMeters;

    const localU0 = Math.max(0, (openU0 - u0) / spanU);
    const localU1 = Math.min(1, (openU1 - u0) / spanU);
    const localV0 = Math.max(0, (openV0 - v0) / spanV);
    const localV1 = Math.min(1, (openV1 - v0) / spanV);

    if (localU1 > localU0 && localV1 > localV0) {
      rects.push({ u0: localU0, v0: localV0, u1: localU1, v1: localV1 });
    }
  }

  return rects;
}

function applyExcludedRectsToTarget(
  target: Uint8Array,
  resolution: number,
  excludedLocalRects: readonly NormalizedUvBounds[] | undefined,
): number {
  const cellCount = resolution * resolution;
  if (excludedLocalRects !== undefined && excludedLocalRects.length > 0) {
    for (let y = 0; y < resolution; y++) {
      const ny = (y + 0.5) / resolution;
      const rowOffset = y * resolution;
      for (let x = 0; x < resolution; x++) {
        const idx = rowOffset + x;
        if (target[idx] !== 1) {
          continue;
        }
        const nx = (x + 0.5) / resolution;
        for (const rect of excludedLocalRects) {
          if (
            nx >= rect.u0 &&
            nx <= rect.u1 &&
            ny >= rect.v0 &&
            ny <= rect.v1
          ) {
            target[idx] = 0;
            break;
          }
        }
      }
    }
  }

  let totalTargetCells = 0;
  for (let i = 0; i < cellCount; i++) {
    if (target[i] === 1) {
      totalTargetCells++;
    }
  }

  // Never force a target cell inside an excluded opening cutout (e.g., window glass).
  // If openings occlude 100% of this zone, return 0 so createZoneMask treats it as already complete.
  return totalTargetCells;
}

/**
 * Creates a deterministic ZoneMask for a cleanable or paintable zone,
 * optionally excluding architectural opening cutouts in zone-local UV space.
 */
export function createZoneMask(
  zone: CleanableZone,
  seed?: string,
  excludedLocalRects?: readonly NormalizedUvBounds[],
): ZoneMask {
  const seedString =
    seed !== undefined
      ? `${zone.id}:${zone.pattern}:${seed}`
      : `${zone.id}:${zone.pattern}`;
  const generated = generateTargetMask(
    zone.pattern,
    zone.maskResolution,
    seedString,
  );
  const totalTargetCells =
    excludedLocalRects !== undefined && excludedLocalRects.length > 0
      ? applyExcludedRectsToTarget(
          generated.target,
          zone.maskResolution,
          excludedLocalRects,
        )
      : generated.totalTargetCells;
  const progress = new Uint8Array(zone.maskResolution * zone.maskResolution);
  const isEmptyOccluded = totalTargetCells === 0;

  return {
    zoneId: zone.id,
    kind: zone.kind,
    resolution: zone.maskResolution,
    threshold: zone.completionThreshold,
    target: generated.target,
    progress,
    totalTargetCells,
    completedTargetCells: 0,
    coverageRatio: isEmptyOccluded ? 1 : 0,
    isComplete: isEmptyOccluded,
    revision: 0,
    lastDirtyRect: null,
  };
}

/**
 * Pure hit test checking whether a capsule brush stroke intersects at least one
 * required `target === 1` cell in `mask` (excluding window/doorway cutouts).
 * When `onlyUnfinished` is true, only counts cells whose `progress < MASK_FULL_VALUE`.
 */
export function doesStrokeHitMaskTarget(
  mask: ZoneMask,
  fromU: number,
  fromV: number,
  toU: number,
  toV: number,
  radiusU: number,
  radiusV: number = radiusU,
  onlyUnfinished = false,
): boolean {
  if (
    mask.totalTargetCells === 0 ||
    !Number.isFinite(fromU) ||
    !Number.isFinite(fromV) ||
    !Number.isFinite(toU) ||
    !Number.isFinite(toV) ||
    !Number.isFinite(radiusU) ||
    !Number.isFinite(radiusV) ||
    radiusU <= 0 ||
    radiusV <= 0
  ) {
    return false;
  }

  const clipped = clipSegmentToBox(
    fromU,
    fromV,
    toU,
    toV,
    -radiusU,
    1 + radiusU,
    -radiusV,
    1 + radiusV,
  );
  if (clipped === null) {
    return false;
  }

  const [t0, t1] = clipped;
  const cFromU = fromU + (toU - fromU) * t0;
  const cFromV = fromV + (toV - fromV) * t0;
  const cToU = fromU + (toU - fromU) * t1;
  const cToV = fromV + (toV - fromV) * t1;

  const res = mask.resolution;
  const minX = Math.max(
    0,
    Math.floor((Math.min(cFromU, cToU) - radiusU) * res),
  );
  const maxX = Math.min(
    res - 1,
    Math.floor((Math.max(cFromU, cToU) + radiusU) * res),
  );
  const minY = Math.max(
    0,
    Math.floor((Math.min(cFromV, cToV) - radiusV) * res),
  );
  const maxY = Math.min(
    res - 1,
    Math.floor((Math.max(cFromV, cToV) + radiusV) * res),
  );

  if (minX > maxX || minY > maxY) {
    return false;
  }

  const invRadiusU = 1 / radiusU;
  const invRadiusV = 1 / radiusV;
  const ax = cFromU * invRadiusU;
  const ay = cFromV * invRadiusV;
  const segDx = cToU * invRadiusU - ax;
  const segDy = cToV * invRadiusV - ay;
  const segLenSq = segDx * segDx + segDy * segDy;

  for (let cy = minY; cy <= maxY; cy++) {
    const py = ((cy + 0.5) / res) * invRadiusV;
    const rowOffset = cy * res;
    for (let cx = minX; cx <= maxX; cx++) {
      const idx = rowOffset + cx;
      if (mask.target[idx] !== 1) {
        continue;
      }
      if (onlyUnfinished && (mask.progress[idx] ?? 0) >= MASK_FULL_VALUE) {
        continue;
      }
      const px = ((cx + 0.5) / res) * invRadiusU;
      if (pointToSegmentDistSq(px, py, ax, ay, segDx, segDy, segLenSq) < 1) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Applies a single circular or elliptical brush dab in normalized zone-local UV space [0, 1]^2.
 * Returns an immutable updated ZoneMask if any target cell changed, or the
 * original mask reference with zero buffer allocations when nothing changed.
 */
export function applyMaskDab(
  mask: ZoneMask,
  u: number,
  v: number,
  radiusU: number,
  radiusV: number = radiusU,
): MaskMutationResult {
  if (
    mask.isComplete ||
    !Number.isFinite(u) ||
    !Number.isFinite(v) ||
    !Number.isFinite(radiusU) ||
    !Number.isFinite(radiusV) ||
    radiusU <= 0 ||
    radiusV <= 0
  ) {
    return {
      mask,
      changedCells: 0,
      dirtyRect: null,
      justCompleted: false,
    };
  }

  const stamped = stampCapsuleOntoBuffer(mask, u, v, u, v, radiusU, radiusV);
  return finalizeMutation(mask, stamped);
}

/**
 * Applies a continuous brush capsule along the zone-local UV segment `(fromU, fromV) -> (toU, toV)`
 * with aspect-accurate local radii `(radiusU, radiusV)`, clipping out-of-bounds strokes cleanly.
 */
export function applyMaskStroke(
  mask: ZoneMask,
  fromU: number,
  fromV: number,
  toU: number,
  toV: number,
  radiusU: number,
  radiusV: number = radiusU,
): MaskMutationResult {
  if (
    mask.isComplete ||
    !Number.isFinite(fromU) ||
    !Number.isFinite(fromV) ||
    !Number.isFinite(toU) ||
    !Number.isFinite(toV) ||
    !Number.isFinite(radiusU) ||
    !Number.isFinite(radiusV) ||
    radiusU <= 0 ||
    radiusV <= 0
  ) {
    return {
      mask,
      changedCells: 0,
      dirtyRect: null,
      justCompleted: false,
    };
  }

  const stamped = stampCapsuleOntoBuffer(
    mask,
    fromU,
    fromV,
    toU,
    toV,
    radiusU,
    radiusV,
  );
  return finalizeMutation(mask, stamped);
}

/**
 * Forces all remaining target cells in a ZoneMask to completed state (255).
 */
export function snapMaskComplete(mask: ZoneMask): ZoneMask {
  if (
    mask.isComplete &&
    mask.completedTargetCells === mask.totalTargetCells &&
    mask.coverageRatio === 1
  ) {
    return mask;
  }

  const res = mask.resolution;
  const nextProgress = mask.progress.slice();
  let dirtyMinX: number = res;
  let dirtyMinY: number = res;
  let dirtyMaxX = -1;
  let dirtyMaxY = -1;

  for (let cy = 0; cy < res; cy++) {
    const rowOffset = cy * res;
    for (let cx = 0; cx < res; cx++) {
      const idx = rowOffset + cx;
      if (mask.target[idx] === 1 && (nextProgress[idx] ?? 0) < MASK_FULL_VALUE) {
        nextProgress[idx] = MASK_FULL_VALUE;
        if (cx < dirtyMinX) dirtyMinX = cx;
        if (cx > dirtyMaxX) dirtyMaxX = cx;
        if (cy < dirtyMinY) dirtyMinY = cy;
        if (cy > dirtyMaxY) dirtyMaxY = cy;
      }
    }
  }

  const lastDirtyRect: MaskRect | null =
    dirtyMinX <= dirtyMaxX && dirtyMinY <= dirtyMaxY
      ? { minX: dirtyMinX, minY: dirtyMinY, maxX: dirtyMaxX, maxY: dirtyMaxY }
      : null;

  return {
    ...mask,
    progress: nextProgress,
    completedTargetCells: mask.totalTargetCells,
    coverageRatio: 1,
    isComplete: true,
    revision: mask.revision + 1,
    lastDirtyRect,
  };
}

/**
 * Deterministically locates the densest remaining uncleaned/unpainted cluster inside
 * `mask` using a 4x4 spatial bucket grid, returning its surface-space UV centroid.
 * Returns `null` once the zone is complete or has zero remaining cells.
 */
export function findRemainingMaskCentroid(
  zone: CleanableZone,
  mask: ZoneMask,
): UnfinishedMaskCluster | null {
  if (mask.isComplete || mask.completedTargetCells >= mask.totalTargetCells) {
    return null;
  }

  const res = mask.resolution;
  const buckets = 4;
  const bucketCount = buckets * buckets;
  const counts = new Int32Array(bucketCount);
  const sumX = new Float64Array(bucketCount);
  const sumY = new Float64Array(bucketCount);
  let totalRemaining = 0;

  for (let cy = 0; cy < res; cy++) {
    const by = Math.min(buckets - 1, Math.floor((cy / res) * buckets));
    const rowOffset = cy * res;
    for (let cx = 0; cx < res; cx++) {
      const idx = rowOffset + cx;
      if (
        mask.target[idx] !== 1 ||
        (mask.progress[idx] ?? 0) >= MASK_COVERAGE_THRESHOLD
      ) {
        continue;
      }
      const bx = Math.min(buckets - 1, Math.floor((cx / res) * buckets));
      const bIdx = by * buckets + bx;
      counts[bIdx] = (counts[bIdx] ?? 0) + 1;
      sumX[bIdx] = (sumX[bIdx] ?? 0) + (cx + 0.5) / res;
      sumY[bIdx] = (sumY[bIdx] ?? 0) + (cy + 0.5) / res;
      totalRemaining++;
    }
  }

  if (totalRemaining === 0) {
    return null;
  }

  let bestBucket = 0;
  let bestCount = -1;
  for (let i = 0; i < bucketCount; i++) {
    const c = counts[i] ?? 0;
    if (c > bestCount) {
      bestCount = c;
      bestBucket = i;
    }
  }

  const localU = (sumX[bestBucket] ?? 0.5) / Math.max(1, bestCount);
  const localV = (sumY[bestBucket] ?? 0.5) / Math.max(1, bestCount);
  const { u0, v0, u1, v1 } = zone.bounds;

  return {
    zoneId: zone.id,
    surfaceId: zone.surfaceId,
    kind: zone.kind,
    surfaceU: u0 + localU * (u1 - u0),
    surfaceV: v0 + localV * (v1 - v0),
    remainingCells: totalRemaining,
  };
}

function encodeProgressRleHex(progress: Uint8Array): string {
  if (progress.length === 0) {
    return '';
  }

  const runs: string[] = [];
  let currentVal = (progress[0] ?? 0) >= MASK_COVERAGE_THRESHOLD ? 1 : 0;
  let runLength = 1;

  for (let i = 1; i < progress.length; i++) {
    const val = (progress[i] ?? 0) >= MASK_COVERAGE_THRESHOLD ? 1 : 0;
    if (val === currentVal) {
      runLength++;
    } else {
      runs.push(`${currentVal}:${runLength.toString(16)}`);
      currentVal = val;
      runLength = 1;
    }
  }
  runs.push(`${currentVal}:${runLength.toString(16)}`);
  return runs.join(',');
}

function decodeProgressRleHex(data: string, expectedCells: number): Uint8Array {
  if (data.length === 0) {
    throw new Error('Malformed rle_hex mask snapshot: data string is empty.');
  }

  const progress = new Uint8Array(expectedCells);
  const segments = data.split(',');
  let cursor = 0;

  for (const segment of segments) {
    const match = /^([01]):([0-9a-fA-F]+)$/.exec(segment);
    if (!match) {
      throw new Error(
        `Malformed rle_hex mask snapshot segment "${segment}".`,
      );
    }
    const bitStr = match[1];
    const hexCount = match[2];
    if (bitStr === undefined || hexCount === undefined) {
      throw new Error(`Malformed rle_hex mask snapshot segment "${segment}".`);
    }
    const count = Number.parseInt(hexCount, 16);
    if (!Number.isSafeInteger(count) || count <= 0) {
      throw new Error(
        `Malformed rle_hex mask snapshot: invalid run length "${hexCount}".`,
      );
    }
    if (cursor + count > expectedCells) {
      throw new Error(
        `Malformed rle_hex mask snapshot: decoded length exceeds ${expectedCells} cells.`,
      );
    }
    if (bitStr === '1') {
      progress.fill(MASK_FULL_VALUE, cursor, cursor + count);
    }
    cursor += count;
  }

  if (cursor !== expectedCells) {
    throw new Error(
      `Malformed rle_hex mask snapshot: decoded ${cursor} cells, expected ${expectedCells}.`,
    );
  }

  return progress;
}

function encodeProgressBase64Bitset(progress: Uint8Array): string {
  const byteLength = Math.ceil(progress.length / 8);
  const packed = new Uint8Array(byteLength);
  for (let i = 0; i < progress.length; i++) {
    if ((progress[i] ?? 0) >= MASK_COVERAGE_THRESHOLD) {
      const byteIndex = i >> 3;
      const current = packed[byteIndex] ?? 0;
      packed[byteIndex] = current | (1 << (i & 7));
    }
  }
  return encodeBase64Pure(packed);
}

function decodeProgressBase64Bitset(
  data: string,
  expectedCells: number,
): Uint8Array {
  const bytes = decodeBase64Pure(data);
  const expectedBytes = Math.ceil(expectedCells / 8);
  if (bytes.length !== expectedBytes) {
    throw new Error(
      `Malformed base64_bitset mask snapshot: decoded ${bytes.length} bytes, expected ${expectedBytes} bytes for ${expectedCells} cells.`,
    );
  }

  const progress = new Uint8Array(expectedCells);
  for (let i = 0; i < expectedCells; i++) {
    const byte = bytes[i >> 3] ?? 0;
    progress[i] = (byte & (1 << (i & 7))) !== 0 ? MASK_FULL_VALUE : 0;
  }
  return progress;
}

function encodeProgressRleU8(progress: Uint8Array): string {
  if (progress.length === 0) {
    return '';
  }

  const runs: string[] = [];
  let currentVal = progress[0] ?? 0;
  let runLength = 1;

  for (let i = 1; i < progress.length; i++) {
    const val = progress[i] ?? 0;
    if (val === currentVal) {
      runLength++;
    } else {
      runs.push(
        `${currentVal.toString(16).padStart(2, '0')}:${runLength.toString(16)}`,
      );
      currentVal = val;
      runLength = 1;
    }
  }
  runs.push(
    `${currentVal.toString(16).padStart(2, '0')}:${runLength.toString(16)}`,
  );
  return runs.join(',');
}

function decodeProgressRleU8(data: string, expectedCells: number): Uint8Array {
  if (data.length === 0) {
    throw new Error('Malformed rle_u8 mask snapshot: data string is empty.');
  }

  const progress = new Uint8Array(expectedCells);
  const segments = data.split(',');
  let cursor = 0;

  for (const segment of segments) {
    const match = /^([0-9a-fA-F]{2}):([0-9a-fA-F]+)$/.exec(segment);
    if (!match || match[1] === undefined || match[2] === undefined) {
      throw new Error(`Malformed rle_u8 mask snapshot segment "${segment}".`);
    }
    const byteVal = Number.parseInt(match[1], 16);
    const count = Number.parseInt(match[2], 16);
    if (!Number.isSafeInteger(count) || count <= 0) {
      throw new Error(
        `Malformed rle_u8 mask snapshot: invalid run length "${match[2]}".`,
      );
    }
    if (cursor + count > expectedCells) {
      throw new Error(
        `Malformed rle_u8 mask snapshot: decoded length exceeds ${expectedCells} cells.`,
      );
    }
    if (byteVal > 0) {
      progress.fill(byteVal, cursor, cursor + count);
    }
    cursor += count;
  }

  if (cursor !== expectedCells) {
    throw new Error(
      `Malformed rle_u8 mask snapshot: decoded ${cursor} cells, expected ${expectedCells}.`,
    );
  }

  return progress;
}

/**
 * Serializes a ZoneMask into a compact, Zod-validated MaskSnapshot.
 * Defaults to lossless `'rle_u8'` so partial sub-threshold (1..127) and feathered
 * (128..254) scrubbing progress survives save/reload intact.
 */
export function encodeMaskSnapshot(
  mask: ZoneMask,
  encoding: MaskSnapshot['encoding'] = 'rle_u8',
): MaskSnapshot {
  const data =
    encoding === 'rle_u8'
      ? encodeProgressRleU8(mask.progress)
      : encoding === 'rle_hex'
        ? encodeProgressRleHex(mask.progress)
        : encodeProgressBase64Bitset(mask.progress);

  return MaskSnapshotSchema.parse({
    zoneId: mask.zoneId,
    resolution: mask.resolution,
    encoding,
    data,
    coverageRatio: mask.coverageRatio,
  });
}

/**
 * Restores a ZoneMask deterministically from a validated MaskSnapshot.
 */
export function decodeMaskSnapshot(
  zone: CleanableZone,
  snapshot: MaskSnapshot,
  seed?: string,
  excludedLocalRects?: readonly NormalizedUvBounds[],
): ZoneMask {
  if (snapshot.zoneId !== zone.id) {
    throw new Error(
      `Mask snapshot zoneId "${snapshot.zoneId}" does not match zone "${zone.id}".`,
    );
  }

  if (snapshot.resolution !== zone.maskResolution) {
    throw new Error(
      `Mask snapshot resolution ${snapshot.resolution} does not match zone "${zone.id}" resolution ${zone.maskResolution}.`,
    );
  }

  const validated = MaskSnapshotSchema.parse(snapshot);

  const baseMask = createZoneMask(zone, seed, excludedLocalRects);
  const expectedCells = zone.maskResolution * zone.maskResolution;
  const rawProgress =
    validated.encoding === 'rle_u8'
      ? decodeProgressRleU8(validated.data, expectedCells)
      : validated.encoding === 'rle_hex'
        ? decodeProgressRleHex(validated.data, expectedCells)
        : decodeProgressBase64Bitset(validated.data, expectedCells);

  const progress = new Uint8Array(expectedCells);
  let completedTargetCells = 0;
  for (let i = 0; i < expectedCells; i++) {
    if (baseMask.target[i] !== 1) {
      continue;
    }
    const val = rawProgress[i] ?? 0;
    if (val > 0) {
      progress[i] = val;
      if (val >= MASK_COVERAGE_THRESHOLD) {
        completedTargetCells++;
      }
    }
  }

  const coverageRatio =
    baseMask.totalTargetCells > 0
      ? completedTargetCells / baseMask.totalTargetCells
      : 1;
  const isComplete =
    baseMask.totalTargetCells === 0 || coverageRatio >= baseMask.threshold;

  const restored: ZoneMask = {
    ...baseMask,
    progress,
    completedTargetCells,
    coverageRatio,
    isComplete,
    revision: 0,
    lastDirtyRect: null,
  };

  if (isComplete && completedTargetCells < baseMask.totalTargetCells) {
    const snapped = snapMaskComplete(restored);
    return { ...snapped, revision: 0, lastDirtyRect: null };
  }
  return restored;
}
