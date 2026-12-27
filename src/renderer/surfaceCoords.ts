import type * as THREE from 'three';
import type { RoomDefinition, SurfaceId } from '../core';

function clamp01(value: number): number {
  if (value <= 0) {
    return 0;
  }
  if (value >= 1) {
    return 1;
  }
  return value;
}

/**
 * Converts a 3D world-space hit point on a room surface into exact normalized
 * surface UV coordinates `(u, v) in [0, 1] x [0, 1]`, matching SurfaceMaskOverlay 1-to-1:
 *
 * - `floor`: `u = x / roomWidth`, `v = z / roomDepth`
 * - `wall_north` / `wall_south`: `u = x / roomWidth`, `v = y / wallHeight`
 * - `wall_west` / `wall_east`: `u = z / roomDepth`, `v = y / wallHeight`
 */
export function worldPointToSurfaceUv(
  surfaceId: SurfaceId,
  point: Pick<THREE.Vector3, 'x' | 'y' | 'z'>,
  room: RoomDefinition,
): { u: number; v: number } {
  const roomWidth = room.gridWidth * room.cellSizeMeters;
  const roomDepth = room.gridDepth * room.cellSizeMeters;
  const wallHeight = room.wallHeightMeters;

  switch (surfaceId) {
    case 'floor':
      return {
        u: clamp01(point.x / roomWidth),
        v: clamp01(point.z / roomDepth),
      };
    case 'wall_north':
    case 'wall_south':
      return {
        u: clamp01(point.x / roomWidth),
        v: clamp01(point.y / wallHeight),
      };
    case 'wall_west':
    case 'wall_east':
      return {
        u: clamp01(point.z / roomDepth),
        v: clamp01(point.y / wallHeight),
      };
  }
}

/**
 * Inverse of `worldPointToSurfaceUv`: converts normalized surface `(u, v)` to
 * 3D world coordinates slightly offset inward from the surface (e.g., for brush reticle).
 */
export function surfaceUvToWorldPoint(
  surfaceId: SurfaceId,
  u: number,
  v: number,
  room: RoomDefinition,
  inwardOffset = 0.015,
): readonly [number, number, number] {
  const roomWidth = room.gridWidth * room.cellSizeMeters;
  const roomDepth = room.gridDepth * room.cellSizeMeters;
  const wallHeight = room.wallHeightMeters;
  const cu = clamp01(u);
  const cv = clamp01(v);

  switch (surfaceId) {
    case 'floor':
      return [cu * roomWidth, inwardOffset, cv * roomDepth];
    case 'wall_north':
      return [cu * roomWidth, cv * wallHeight, inwardOffset];
    case 'wall_south':
      return [cu * roomWidth, cv * wallHeight, roomDepth - inwardOffset];
    case 'wall_west':
      return [inwardOffset, cv * wallHeight, cu * roomDepth];
    case 'wall_east':
      return [roomWidth - inwardOffset, cv * wallHeight, cu * roomDepth];
  }
}
