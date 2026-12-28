import { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import type {
  LightingMood,
  RoomDefinition,
  SurfaceId,
} from '../core';
import { resolveAssetUrl } from './ModelAssetMesh';

/**
 * Shared 2x2 Quadrant Atlas geometry matching `assets-src/room_01_lightmaps/bake_room01_lightmaps.py`:
 *   Q0 Bottom-Left  (u: [0.0, 0.5], v: [0.0, 0.5]): floor      (su = X/W, sv = Z/D)
 *   Q1 Bottom-Right (u: [0.5, 1.0], v: [0.0, 0.5]): wall_north (su = X/W, sv = Y/H)
 *   Q2 Top-Left     (u: [0.0, 0.5], v: [0.5, 1.0]): wall_west  (su = Z/D, sv = Y/H)
 *   Q3 Top-Right    (u: [0.5, 1.0], v: [0.5, 1.0]): wall_south / wall_east cutaway
 */
export const SHELL_LM_ATLAS_SIZE = 512;
export const SHELL_LM_PAD = 10 / SHELL_LM_ATLAS_SIZE;
export const SHELL_LM_SPAN = 0.5 - 2 * SHELL_LM_PAD;

export interface AtlasUvRect {
  readonly u0: number;
  readonly v0: number;
  readonly u1: number;
  readonly v1: number;
}

const BAKED_ROOM_LIGHTMAP_BASE: Readonly<Record<string, string>> = {
  room_01_attic_nook: 'textures/lightmaps/room_01_attic_nook',
};

/**
 * Maps normalized local surface coordinates `(su, sv)` in `[0, 1]^2` into the
 * exact padded quadrant of the 2x2 room shell lightmap/AO atlas.
 */
export function mapSurfaceToShellAtlasUv(
  surfaceId: SurfaceId,
  su: number,
  sv: number,
): readonly [number, number] {
  const cu = su <= 0 ? 0 : su >= 1 ? 1 : su;
  const cv = sv <= 0 ? 0 : sv >= 1 ? 1 : sv;

  if (surfaceId === 'floor') {
    return [SHELL_LM_PAD + cu * SHELL_LM_SPAN, SHELL_LM_PAD + cv * SHELL_LM_SPAN];
  }
  if (surfaceId === 'wall_north') {
    return [
      0.5 + SHELL_LM_PAD + cu * SHELL_LM_SPAN,
      SHELL_LM_PAD + cv * SHELL_LM_SPAN,
    ];
  }
  if (surfaceId === 'wall_west') {
    return [
      SHELL_LM_PAD + cu * SHELL_LM_SPAN,
      0.5 + SHELL_LM_PAD + cv * SHELL_LM_SPAN,
    ];
  }
  // Cutaway back walls (`wall_south`, `wall_east`) share symmetric Q3 quadrant.
  return [
    0.5 + SHELL_LM_PAD + cu * SHELL_LM_SPAN,
    0.5 + SHELL_LM_PAD + cv * SHELL_LM_SPAN,
  ];
}

/**
 * Writes a `uv1` attribute onto a Three.js PlaneGeometry (whose existing `uv` is
 * `[0..1] x [0..1]`), projecting a sub-rectangle `bounds` of `surfaceId` cleanly
 * into the room shell lightmap & AO atlas.
 *
 * Orientation matches Three.js plane placement in RoomShell & SurfaceMaskOverlay:
 * - `floor` rotated `[-PI/2, 0, 0]`: plane `u -> X/W`, plane `v=1 -> Z=0 (North)` so `sv = 1 - v`!
 * - `wall_north` rotated `[0, 0, 0]`: plane `u -> X/W`, plane `v -> Y/H`.
 * - `wall_west` rotated `[0, +PI/2, 0]`: plane `+X -> -Z`, so `su = 1 - u`, `sv = v`.
 * - `wall_south` rotated `[0, PI, 0]`: plane `+X -> -X`, so `su = 1 - u`, `sv = v`.
 * - `wall_east` rotated `[0, -PI/2, 0]`: plane `+X -> +Z`, so `su = u`, `sv = v`.
 */
export function applyPlaneShellLightmapUv1(
  geometry: THREE.BufferGeometry,
  surfaceId: SurfaceId,
  bounds: AtlasUvRect = { u0: 0, v0: 0, u1: 1, v1: 1 },
): void {
  const uvAttr = geometry.getAttribute('uv');
  if (!uvAttr) {
    return;
  }
  const count = uvAttr.count;
  const out = new Float32Array(count * 2);
  const mirrorH = surfaceId === 'wall_west' || surfaceId === 'wall_south';
  const invertV = surfaceId === 'floor';

  for (let i = 0; i < count; i++) {
    const rawU = uvAttr.getX(i);
    const rawV = uvAttr.getY(i);
    const lu = mirrorH ? 1 - rawU : rawU;
    const lv = invertV ? 1 - rawV : rawV;
    const su = bounds.u0 + lu * (bounds.u1 - bounds.u0);
    const sv = bounds.v0 + lv * (bounds.v1 - bounds.v0);
    const [au, av] = mapSurfaceToShellAtlasUv(surfaceId, su, sv);
    out[i * 2] = au;
    out[i * 2 + 1] = av;
  }
  geometry.setAttribute('uv1', new THREE.BufferAttribute(out, 2));
}

/**
 * Writes world-space-exact `uv1` coordinates onto any RoomShell interior wall geometry
 * (`ExtrudeGeometry` holed plaster wall, `BoxGeometry` plaster wall, or merged cutaway
 * plaster stubs) so Cycles-baked lightmaps and AO align with zero seams.
 */
export function applyWallWorldShellLightmapUv1(
  geometry: THREE.BufferGeometry,
  surfaceId: Exclude<SurfaceId, 'floor'>,
  roomWidth: number,
  roomDepth: number,
  wallHeight: number,
  worldOffset: readonly [number, number, number] = [0, 0, 0],
): void {
  const posAttr = geometry.getAttribute('position');
  if (!posAttr) {
    return;
  }
  const count = posAttr.count;
  const out = new Float32Array(count * 2);
  const [ox, oy, oz] = worldOffset;

  for (let i = 0; i < count; i++) {
    const wx = posAttr.getX(i) + ox;
    const wy = posAttr.getY(i) + oy;
    const wz = posAttr.getZ(i) + oz;

    const su =
      surfaceId === 'wall_north' || surfaceId === 'wall_south'
        ? wx / Math.max(0.01, roomWidth)
        : wz / Math.max(0.01, roomDepth);
    const sv = wy / Math.max(0.01, wallHeight);
    const [au, av] = mapSurfaceToShellAtlasUv(surfaceId, su, sv);
    out[i * 2] = au;
    out[i * 2 + 1] = av;
  }
  geometry.setAttribute('uv1', new THREE.BufferAttribute(out, 2));
}

export interface RoomShellLightmapSet {
  readonly aoMap: THREE.Texture;
  readonly lightMaps: Readonly<Record<LightingMood, THREE.Texture>>;
  readonly isCyclesBaked: boolean;
  readonly dispose: () => void;
}

const FALLBACK_RES = 256;

function clampByte(v: number): number {
  return v <= 0 ? 0 : v >= 255 ? 255 : Math.round(v);
}

/**
 * Deterministically synthesizes a smooth 256x256 2x2 architectural AO + 3-mood
 * indirect GI atlas for rooms without pre-baked Blender WebP lightmaps (such as
 * Room 02 Botanical Sunroom Studio and future procedural/real rooms).
 */
function createProceduralShellLightmapSet(
  room: RoomDefinition,
): RoomShellLightmapSet {
  const size = FALLBACK_RES;
  const half = size / 2;
  const padPx = Math.round(SHELL_LM_PAD * size);
  const spanPx = half - padPx * 2;
  const isSunroom = room.architectureStyle === 'sunroom_conservatory';

  // Locate North window horizontal/vertical fraction for portal bounce glow
  const win = room.wallOpenings.find(
    (o) => o.wallId === 'wall_north' && o.kind === 'window',
  );
  const winU = win
    ? (win.gridStart + win.widthCells * 0.5) / Math.max(1, room.gridWidth)
    : 0.5;
  const winV = win
    ? (win.elevationMeters + win.heightMeters * 0.5) /
      Math.max(0.1, room.wallHeightMeters)
    : 0.55;

  const makeCanvasTex = (
    fillPixel: (
      quad: 'floor' | 'wall_north' | 'wall_west' | 'wall_south',
      su: number,
      sv: number,
    ) => readonly [number, number, number],
    isColor: boolean,
  ): { tex: THREE.CanvasTexture; canvas: HTMLCanvasElement } => {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const img = ctx.createImageData(size, size);
      const data = img.data;
      for (let py = 0; py < size; py++) {
        // Flip Y so canvas row 0 = UV v = 1 (matches Three.js default flipY = true)
        const vy = size - 1 - py;
        const topHalf = vy >= half;
        const localY = topHalf ? vy - half : vy;
        const sv = Math.max(0, Math.min(1, (localY - padPx) / Math.max(1, spanPx)));

        for (let px = 0; px < size; px++) {
          const rightHalf = px >= half;
          const localX = rightHalf ? px - half : px;
          const su = Math.max(
            0,
            Math.min(1, (localX - padPx) / Math.max(1, spanPx)),
          );
          const quad = !topHalf
            ? !rightHalf
              ? 'floor'
              : 'wall_north'
            : !rightHalf
              ? 'wall_west'
              : 'wall_south';

          const [r, g, b] = fillPixel(quad, su, sv);
          const idx = (py * size + px) * 4;
          data[idx] = clampByte(r * 255);
          data[idx + 1] = clampByte(g * 255);
          data[idx + 2] = clampByte(b * 255);
          data[idx + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.channel = 1;
    tex.generateMipmaps = false;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.needsUpdate = true;
    return { tex, canvas };
  };

  // 1. Architectural AO (soft corner, floor-baseboard & upper eaves occlusion)
  const aoRes = makeCanvasTex((quad, su, sv) => {
    let ao = 1.0;
    if (quad === 'floor') {
      const edgeN = Math.min(1, sv / 0.22);
      const edgeW = Math.min(1, su / 0.22);
      const edgeS = Math.min(1, (1 - sv) / 0.16);
      const edgeE = Math.min(1, (1 - su) / 0.16);
      ao = 0.68 + 0.32 * Math.min(edgeN, edgeW, edgeS, edgeE);
      const cornerNW = Math.min(1, Math.hypot(su, sv) / 0.34);
      ao *= 0.84 + 0.16 * cornerNW;
    } else {
      const base = Math.min(1, sv / 0.18);
      const eaves = isSunroom
        ? 0.92 + 0.08 * Math.min(1, (1 - sv) / 0.22)
        : 0.78 + 0.22 * Math.min(1, (1 - sv) / 0.26);
      const leftCorner = Math.min(1, su / 0.24);
      const rightCorner = Math.min(1, (1 - su) / 0.24);
      ao = (0.72 + 0.28 * base) * eaves * (0.78 + 0.22 * Math.min(leftCorner, rightCorner));
    }
    return [ao, ao, ao];
  }, false);

  // 2. Mood GI Lightmaps
  const buildMood = (mood: LightingMood) =>
    makeCanvasTex((quad, su, sv) => {
      const isNight = mood === 'rainy_night';
      const isGolden = mood === 'golden_hour';

      // Base room indirect ambient irradiance
      let r = isNight ? 0.26 : isGolden ? 0.62 : 0.60;
      let g = isNight ? 0.31 : isGolden ? 0.48 : 0.58;
      let b = isNight ? 0.45 : isGolden ? 0.34 : 0.56;

      if (quad === 'floor') {
        // Window portal light spill onto floor
        const distWin = Math.hypot(su - winU, sv - 0.36);
        const spill = Math.exp(-distWin * distWin * 2.6);
        const topBoost = isSunroom && !isNight ? 0.18 : 0.06;
        if (isNight) {
          r += spill * 0.12 + (1 - su) * (1 - sv) * 0.22;
          g += spill * 0.19 + (1 - su) * (1 - sv) * 0.15;
          b += spill * 0.32 + (1 - su) * (1 - sv) * 0.06;
        } else if (isGolden) {
          r += spill * 0.34 + topBoost * 0.95;
          g += spill * 0.24 + topBoost * 0.72;
          b += spill * 0.12 + topBoost * 0.45;
        } else {
          r += spill * 0.26 + topBoost;
          g += spill * 0.26 + topBoost;
          b += spill * 0.24 + topBoost * 1.05;
        }
      } else if (quad === 'wall_north') {
        // Warm oak floor bounce on lower wall + fairy-lights wash at top in night/golden
        const floorBounce = Math.exp(-sv * 3.4);
        const fairyBand = Math.exp(-((sv - 0.88) ** 2) / 0.018);
        const distWin = Math.hypot(su - winU, sv - winV);
        const winHalo = Math.exp(-distWin * distWin * 5.0);

        if (isNight) {
          r += fairyBand * 0.46 + winHalo * 0.08 + floorBounce * 0.07;
          g += fairyBand * 0.31 + winHalo * 0.16 + floorBounce * 0.05;
          b += fairyBand * 0.11 + winHalo * 0.32 + floorBounce * 0.03;
        } else if (isGolden) {
          r += floorBounce * 0.18 + winHalo * 0.22 + fairyBand * 0.08;
          g += floorBounce * 0.12 + winHalo * 0.15 + fairyBand * 0.05;
          b += floorBounce * 0.06 + winHalo * 0.07 + fairyBand * 0.02;
        } else {
          r += floorBounce * 0.12 + winHalo * 0.18;
          g += floorBounce * 0.10 + winHalo * 0.18;
          b += floorBounce * 0.07 + winHalo * 0.19;
        }
      } else if (quad === 'wall_west') {
        const floorBounce = Math.exp(-sv * 3.2);
        const sunReach = Math.exp(-((su - 0.45) ** 2) / 0.22) * (0.45 + 0.55 * (1 - sv * 0.6));
        if (isNight) {
          const cornerWarm = Math.exp(-(su * su * 3.5 + (sv - 0.42) ** 2 * 4.5));
          r += cornerWarm * 0.36 + floorBounce * 0.06;
          g += cornerWarm * 0.24 + floorBounce * 0.04;
          b += cornerWarm * 0.10 + floorBounce * 0.03;
        } else if (isGolden) {
          r += sunReach * 0.28 + floorBounce * 0.16;
          g += sunReach * 0.18 + floorBounce * 0.11;
          b += sunReach * 0.08 + floorBounce * 0.05;
        } else {
          r += sunReach * 0.18 + floorBounce * 0.10;
          g += sunReach * 0.17 + floorBounce * 0.09;
          b += sunReach * 0.16 + floorBounce * 0.07;
        }
      } else {
        const floorBounce = Math.exp(-sv * 3.2);
        r += floorBounce * (isNight ? 0.04 : 0.1);
        g += floorBounce * (isNight ? 0.04 : 0.09);
        b += floorBounce * (isNight ? 0.05 : 0.07);
      }

      return [
        Math.min(0.95, Math.max(0.05, r)),
        Math.min(0.95, Math.max(0.05, g)),
        Math.min(0.95, Math.max(0.05, b)),
      ];
    }, true);

  const morning = buildMood('morning');
  const golden = buildMood('golden_hour');
  const night = buildMood('rainy_night');

  return {
    aoMap: aoRes.tex,
    lightMaps: {
      morning: morning.tex,
      golden_hour: golden.tex,
      rainy_night: night.tex,
    },
    isCyclesBaked: false,
    dispose: () => {
      for (const item of [aoRes, morning, golden, night]) {
        item.tex.dispose();
        item.canvas.width = 0;
        item.canvas.height = 0;
      }
    },
  };
}

// Module-scoped cache per room ID so switching moods or toggling rooms has 0ms stall
// and zero duplicate GPU texture uploads.
const roomLightmapCache = new Map<string, RoomShellLightmapSet>();
const bakedTextureCache = new Map<string, THREE.Texture>();
const sharedLoader = new THREE.TextureLoader();

function configureLightmapTexture(
  tex: THREE.Texture,
  isColor: boolean,
): THREE.Texture {
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.channel = 1;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

export function getOrCreateRoomFallbackLightmaps(
  room: RoomDefinition,
): RoomShellLightmapSet {
  let entry = roomLightmapCache.get(room.id);
  if (!entry) {
    entry = createProceduralShellLightmapSet(room);
    roomLightmapCache.set(room.id, entry);
  }
  return entry;
}

export function markShellLightmapsNeedsUpdate(): void {
  for (const entry of roomLightmapCache.values()) {
    entry.aoMap.needsUpdate = true;
    entry.lightMaps.morning.needsUpdate = true;
    entry.lightMaps.golden_hour.needsUpdate = true;
    entry.lightMaps.rainy_night.needsUpdate = true;
  }
  for (const tex of bakedTextureCache.values()) {
    tex.needsUpdate = true;
  }
}

export function disposeShellLightmapCache(): void {
  for (const entry of roomLightmapCache.values()) {
    entry.dispose();
  }
  roomLightmapCache.clear();
  for (const tex of bakedTextureCache.values()) {
    tex.dispose();
  }
  bakedTextureCache.clear();
}

/**
 * Calibrated lightmap & AO intensities per lighting mood so baked indirect GI
 * complements our <=3 live analytic lights cleanly on both parquet and freshly
 * repainted player walls without washing out or over-darkening corners.
 */
export function getShellLightmapIntensities(
  mood: LightingMood,
  windowOpenRatio = 1,
): { readonly aoMapIntensity: number; readonly lightMapIntensity: number } {
  const openBoost = 0.82 + 0.18 * Math.max(0, Math.min(1, windowOpenRatio));
  if (mood === 'rainy_night') {
    return {
      aoMapIntensity: 0.72,
      lightMapIntensity: 0.88 * (0.9 + 0.1 * windowOpenRatio),
    };
  }
  if (mood === 'golden_hour') {
    return {
      aoMapIntensity: 0.68,
      lightMapIntensity: 1.08 * openBoost,
    };
  }
  return {
    aoMapIntensity: 0.64,
    lightMapIntensity: 0.96 * openBoost,
  };
}

/**
 * React hook returning the active room's `aoMap` and mood-specific `lightMap`
 * (using Blender Cycles baked WebP atlases when bundled for `room.id`, with an
 * instant zero-flash architectural fallback before WebP decode completes or for
 * rooms without offline bakes).
 */
export function useRoomShellLightmaps(
  room: RoomDefinition,
  mood: LightingMood,
): {
  readonly aoMap: THREE.Texture;
  readonly lightMap: THREE.Texture;
} {
  const fallback = useMemo(() => getOrCreateRoomFallbackLightmaps(room), [room]);
  const bakedBase = BAKED_ROOM_LIGHTMAP_BASE[room.id];
  const [, setLoadedRevision] = useState(0);

  const aoKey = bakedBase ? `${bakedBase}_ao.webp` : null;
  const moodKey = bakedBase ? `${bakedBase}_${mood}.webp` : null;

  useEffect(() => {
    if (!aoKey || !moodKey) {
      return;
    }
    let cancelled = false;

    const loadKey = (relPath: string, isColor: boolean) => {
      if (bakedTextureCache.has(relPath)) {
        return;
      }
      const url = resolveAssetUrl(relPath);
      sharedLoader.load(
        url,
        (tex) => {
          configureLightmapTexture(tex, isColor);
          bakedTextureCache.set(relPath, tex);
          if (!cancelled) {
            setLoadedRevision((r) => r + 1);
          }
        },
        undefined,
        () => {
          // Silently retain procedural architectural fallback if asset missing.
        },
      );
    };

    loadKey(aoKey, false);
    loadKey(moodKey, true);

    return () => {
      cancelled = true;
    };
  }, [aoKey, moodKey]);

  const aoMap = (aoKey ? bakedTextureCache.get(aoKey) : undefined) ?? fallback.aoMap;
  const lightMap =
    (moodKey ? bakedTextureCache.get(moodKey) : undefined) ??
    fallback.lightMaps[mood];

  return { aoMap, lightMap };
}
