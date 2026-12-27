import {
  getRotatedFootprint,
  type CatalogItem,
  type MountType,
  type RoomDefinition,
  type RoomEntitySpawn,
  type RotationQuarter,
} from '../schemas';

const ELEVATION_EPSILON = 1e-6;

export type PlacementErrorCode =
  | 'UNKNOWN_CATALOG_ITEM'
  | 'MOUNT_MISMATCH'
  | 'OUT_OF_BOUNDS'
  | 'WALL_ELEVATION_OUT_OF_BOUNDS'
  | 'WALL_OPENING_OVERLAP'
  | 'CELL_OCCUPIED'
  | 'WALL_OVERLAP'
  | 'INVALID_PARENT'
  | 'PARENT_NOT_STACKABLE'
  | 'PARENT_FOOTPRINT_EXCEEDED';

export type PlacementResult =
  | { ok: true }
  | { ok: false; code: PlacementErrorCode; message: string };

/**
 * Inclusive integer grid cell bounds occupied by an entity after rotation.
 */
export interface EntityFootprintCells {
  width: number;
  depth: number;
  minX: number;
  minZ: number;
  maxX: number;
  maxZ: number;
}

export interface ValidatePlacementOptions {
  ignoreInstanceIds?: readonly string[];
}

function isWallMount(
  mountType: MountType,
): mountType is 'wall_north' | 'wall_west' | 'wall_east' | 'wall_south' {
  return (
    mountType === 'wall_north' ||
    mountType === 'wall_west' ||
    mountType === 'wall_east' ||
    mountType === 'wall_south'
  );
}

function getExpectedWallOrthoCoord(
  wall: 'wall_north' | 'wall_west' | 'wall_east' | 'wall_south',
  room: RoomDefinition,
): number {
  switch (wall) {
    case 'wall_north':
    case 'wall_west':
      return 0;
    case 'wall_south':
      return room.gridDepth - 1;
    case 'wall_east':
      return room.gridWidth - 1;
  }
}

function getFootprintWallEdgeSpan(
  fp: EntityFootprintCells,
  wall: 'wall_north' | 'wall_west' | 'wall_east' | 'wall_south',
  room: RoomDefinition,
): { hMin: number; hMax: number } | null {
  switch (wall) {
    case 'wall_north':
      return fp.minZ === 0 ? { hMin: fp.minX, hMax: fp.maxX } : null;
    case 'wall_south':
      return fp.maxZ === room.gridDepth - 1
        ? { hMin: fp.minX, hMax: fp.maxX }
        : null;
    case 'wall_west':
      return fp.minX === 0 ? { hMin: fp.minZ, hMax: fp.maxZ } : null;
    case 'wall_east':
      return fp.maxX === room.gridWidth - 1
        ? { hMin: fp.minZ, hMax: fp.maxZ }
        : null;
  }
}

function isRemovableWallBlocker(item: CatalogItem): boolean {
  return item.category === 'broken_fixture' && item.removableWith === 'crowbar';
}

function getCatalogItemSafe(
  catalog: Record<string, CatalogItem>,
  id: string,
): CatalogItem | undefined {
  if (!Object.prototype.hasOwnProperty.call(catalog, id)) {
    return undefined;
  }
  return catalog[id];
}

function rectsOverlap(
  a: EntityFootprintCells,
  b: EntityFootprintCells,
): boolean {
  return (
    a.minX <= b.maxX &&
    a.maxX >= b.minX &&
    a.minZ <= b.maxZ &&
    a.maxZ >= b.minZ
  );
}

function getWallHorizontalSpan(
  entity: RoomEntitySpawn,
  item: CatalogItem,
  room: RoomDefinition,
): { hMin: number; hMax: number; wallMax: number; orthoCoord: number; orthoMax: number } {
  const spanCells = item.footprint.width;
  if (entity.mountType === 'wall_north' || entity.mountType === 'wall_south') {
    return {
      hMin: entity.gridX,
      hMax: entity.gridX + spanCells - 1,
      wallMax: room.gridWidth - 1,
      orthoCoord: entity.gridZ,
      orthoMax: room.gridDepth - 1,
    };
  }
  return {
    hMin: entity.gridZ,
    hMax: entity.gridZ + spanCells - 1,
    wallMax: room.gridDepth - 1,
    orthoCoord: entity.gridX,
    orthoMax: room.gridWidth - 1,
  };
}

/**
 * Converts a grid anchor + cell footprint to world-space center coordinates (meters)
 * using the corner-origin convention in `docs/ARCHITECTURE.md` (floor spans [0, roomWidth] x [0, roomDepth]).
 */
export function gridToWorldCenter(
  gridX: number,
  gridZ: number,
  widthCells: number,
  depthCells: number,
  room: RoomDefinition,
): { x: number; z: number } {
  return {
    x: (gridX + widthCells * 0.5) * room.cellSizeMeters,
    z: (gridZ + depthCells * 0.5) * room.cellSizeMeters,
  };
}

/**
 * Converts world-space (x, z) meters to integer grid cell indices using corner-origin convention.
 */
export function worldToGridCell(
  worldX: number,
  worldZ: number,
  room: RoomDefinition,
): { x: number; z: number } {
  return {
    x: Math.floor(worldX / room.cellSizeMeters),
    z: Math.floor(worldZ / room.cellSizeMeters),
  };
}

/**
 * Returns rotation-adjusted footprint size and inclusive grid cell bounds for an entity.
 */
export function getEntityFootprintCells(
  entity: RoomEntitySpawn,
  item: CatalogItem,
): EntityFootprintCells {
  const rotated = getRotatedFootprint(item.footprint, entity.rotation);
  return {
    width: rotated.width,
    depth: rotated.depth,
    minX: entity.gridX,
    minZ: entity.gridZ,
    maxX: entity.gridX + rotated.width - 1,
    maxZ: entity.gridZ + rotated.depth - 1,
  };
}

/**
 * Validates whether a candidate entity placement is legal within the room's grid,
 * wall elevations, stacking hierarchy, and collision rules.
 */
export function validateEntityPlacement(
  candidate: RoomEntitySpawn,
  existingEntities: readonly RoomEntitySpawn[],
  catalog: Record<string, CatalogItem>,
  room: RoomDefinition,
  options?: ValidatePlacementOptions,
): PlacementResult {
  const item = getCatalogItemSafe(catalog, candidate.catalogItemId);
  if (!item) {
    return {
      ok: false,
      code: 'UNKNOWN_CATALOG_ITEM',
      message: `Catalog item "${candidate.catalogItemId}" was not found.`,
    };
  }

  // Mount compatibility: floor and surface_top require exact match; wall items may mount on any wall.
  const mountCompatible = isWallMount(item.mountType)
    ? isWallMount(candidate.mountType)
    : candidate.mountType === item.mountType;

  if (!mountCompatible) {
    return {
      ok: false,
      code: 'MOUNT_MISMATCH',
      message: `Catalog item "${item.id}" (${item.mountType}) cannot be mounted on "${candidate.mountType}".`,
    };
  }

  if (
    !Number.isInteger(candidate.gridX) ||
    !Number.isInteger(candidate.gridZ)
  ) {
    return {
      ok: false,
      code: 'OUT_OF_BOUNDS',
      message: `Entity "${candidate.instanceId}" grid coordinates (${candidate.gridX}, ${candidate.gridZ}) must be finite integers.`,
    };
  }

  const ignoredIds = new Set<string>([
    candidate.instanceId,
    ...(options?.ignoreInstanceIds ?? []),
  ]);

  // --- Case 1: Wall-mounted entity ---
  if (isWallMount(candidate.mountType)) {
    const wallMount = candidate.mountType;
    const hasWallSurface = room.surfaces.some((s) => s.id === wallMount);
    if (!hasWallSurface) {
      return {
        ok: false,
        code: 'OUT_OF_BOUNDS',
        message: `Wall surface "${wallMount}" does not exist in room "${room.id}".`,
      };
    }

    const span = getWallHorizontalSpan(candidate, item, room);
    const expectedOrtho = getExpectedWallOrthoCoord(wallMount, room);
    if (
      span.hMin < 0 ||
      span.hMax > span.wallMax ||
      span.orthoCoord !== expectedOrtho
    ) {
      return {
        ok: false,
        code: 'OUT_OF_BOUNDS',
        message: `Wall entity "${candidate.instanceId}" exceeds bounds or is misaligned on ${wallMount}.`,
      };
    }

    const elevation = candidate.wallElevationMeters ?? 0;
    if (
      !Number.isFinite(elevation) ||
      elevation < 0 ||
      elevation + item.footprint.heightMeters >
        room.wallHeightMeters + ELEVATION_EPSILON
    ) {
      return {
        ok: false,
        code: 'WALL_ELEVATION_OUT_OF_BOUNDS',
        message: `Wall entity "${candidate.instanceId}" elevation [${elevation}m, ${elevation + item.footprint.heightMeters}m] exceeds wall height ${room.wallHeightMeters}m.`,
      };
    }

    const candVMin = elevation;
    const candVMax = elevation + item.footprint.heightMeters;

    // Forbid mounting wall decor/shelves over architectural window/door openings
    // (removable crowbar fixtures such as boarded window planks are explicitly permitted).
    const isRemovableBlocker = isRemovableWallBlocker(item);
    if (!isRemovableBlocker) {
      for (const opening of room.wallOpenings) {
        if (opening.wallId !== wallMount) {
          continue;
        }
        const openHMin = opening.gridStart;
        const openHMax = opening.gridStart + opening.widthCells - 1;
        const horizontalOverlap =
          span.hMin <= openHMax && span.hMax >= openHMin;
        if (!horizontalOverlap) {
          continue;
        }

        const openVMin = opening.elevationMeters;
        const openVMax = opening.elevationMeters + opening.heightMeters;
        const verticalOverlap =
          candVMin < openVMax - ELEVATION_EPSILON &&
          candVMax > openVMin + ELEVATION_EPSILON;
        if (verticalOverlap) {
          return {
            ok: false,
            code: 'WALL_OPENING_OVERLAP',
            message: `Wall entity "${candidate.instanceId}" overlaps architectural opening "${opening.id}" on ${wallMount}.`,
          };
        }
      }
    }

    let entitiesById: Map<string, RoomEntitySpawn> | null = null;

    for (const existing of existingEntities) {
      if (ignoredIds.has(existing.instanceId)) {
        continue;
      }
      const existingItem = getCatalogItemSafe(catalog, existing.catalogItemId);
      if (!existingItem) {
        continue;
      }

      if (existing.mountType === wallMount) {
        const otherSpan = getWallHorizontalSpan(existing, existingItem, room);
        const horizontalOverlap =
          span.hMin <= otherSpan.hMax && span.hMax >= otherSpan.hMin;
        if (!horizontalOverlap) {
          continue;
        }

        const otherVMin = existing.wallElevationMeters ?? 0;
        const otherVMax = otherVMin + existingItem.footprint.heightMeters;
        const verticalOverlap =
          candVMin < otherVMax - ELEVATION_EPSILON &&
          candVMax > otherVMin + ELEVATION_EPSILON;

        if (verticalOverlap) {
          return {
            ok: false,
            code: 'WALL_OVERLAP',
            message: `Wall entity "${candidate.instanceId}" overlaps "${existing.instanceId}" on ${wallMount}.`,
          };
        }
        continue;
      }

      // Check vertical height clearance against adjacent blocking floor & tabletop entities flush with this wall.
      if (
        !isRemovableBlocker &&
        existingItem.blocksPlacement &&
        (existing.mountType === 'floor' || existing.mountType === 'surface_top')
      ) {
        const existingFp = getEntityFootprintCells(existing, existingItem);
        const edgeSpan = getFootprintWallEdgeSpan(existingFp, wallMount, room);
        if (!edgeSpan) {
          continue;
        }
        const horizontalOverlap =
          span.hMin <= edgeSpan.hMax && span.hMax >= edgeSpan.hMin;
        if (!horizontalOverlap) {
          continue;
        }

        let otherVMin = 0;
        if (existing.mountType === 'surface_top') {
          if (entitiesById === null) {
            entitiesById = new Map<string, RoomEntitySpawn>();
            for (const entry of existingEntities) {
              entitiesById.set(entry.instanceId, entry);
            }
          }
          otherVMin = getSupportElevationMeters(existing, entitiesById, catalog);
        }
        const otherVMax = otherVMin + existingItem.footprint.heightMeters;
        const verticalOverlap =
          candVMin < otherVMax - ELEVATION_EPSILON &&
          candVMax > otherVMin + ELEVATION_EPSILON;
        if (verticalOverlap) {
          return {
            ok: false,
            code: 'WALL_OVERLAP',
            message: `Wall entity "${candidate.instanceId}" conflicts vertically with "${existing.instanceId}" along ${wallMount}.`,
          };
        }
      }
    }

    return { ok: true };
  }

  const candFootprint = getEntityFootprintCells(candidate, item);

  // Room grid bounds check for floor and surface_top mounts.
  if (
    candFootprint.minX < 0 ||
    candFootprint.minZ < 0 ||
    candFootprint.maxX >= room.gridWidth ||
    candFootprint.maxZ >= room.gridDepth
  ) {
    return {
      ok: false,
      code: 'OUT_OF_BOUNDS',
      message: `Entity "${candidate.instanceId}" (${candFootprint.width}x${candFootprint.depth} at [${candFootprint.minX}, ${candFootprint.minZ}]) exceeds room grid [0, ${room.gridWidth}) x [0, ${room.gridDepth}).`,
    };
  }

  // --- Case 2: Surface-top stacked entity ---
  if (candidate.mountType === 'surface_top') {
    if (
      candidate.parentInstanceId === undefined ||
      candidate.parentInstanceId === candidate.instanceId
    ) {
      return {
        ok: false,
        code: 'INVALID_PARENT',
        message: `Surface-top entity "${candidate.instanceId}" requires a valid parentInstanceId.`,
      };
    }

    const parent = existingEntities.find(
      (entity) => entity.instanceId === candidate.parentInstanceId,
    );
    if (!parent) {
      return {
        ok: false,
        code: 'INVALID_PARENT',
        message: `Parent entity "${candidate.parentInstanceId}" does not exist.`,
      };
    }

    const parentItem = getCatalogItemSafe(catalog, parent.catalogItemId);
    if (!parentItem) {
      return {
        ok: false,
        code: 'INVALID_PARENT',
        message: `Parent catalog item "${parent.catalogItemId}" was not found.`,
      };
    }

    if (!parentItem.canStackOnTop) {
      return {
        ok: false,
        code: 'PARENT_NOT_STACKABLE',
        message: `Parent entity "${parent.instanceId}" (${parentItem.id}) does not allow stacking on top.`,
      };
    }

    const parentFootprint = getEntityFootprintCells(parent, parentItem);
    if (
      candFootprint.minX < parentFootprint.minX ||
      candFootprint.maxX > parentFootprint.maxX ||
      candFootprint.minZ < parentFootprint.minZ ||
      candFootprint.maxZ > parentFootprint.maxZ
    ) {
      return {
        ok: false,
        code: 'PARENT_FOOTPRINT_EXCEEDED',
        message: `Entity "${candidate.instanceId}" extends outside parent "${parent.instanceId}" surface bounds.`,
      };
    }

    if (item.blocksPlacement) {
      const entitiesById = new Map<string, RoomEntitySpawn>();
      for (const entry of existingEntities) {
        entitiesById.set(entry.instanceId, entry);
      }
      const candVMin = getSupportElevationMeters(candidate, entitiesById, catalog);
      const candVMax = candVMin + item.footprint.heightMeters;

      for (const existing of existingEntities) {
        if (ignoredIds.has(existing.instanceId)) {
          continue;
        }
        const existingItem = getCatalogItemSafe(catalog, existing.catalogItemId);
        if (!existingItem) {
          continue;
        }

        if (
          existing.mountType === 'surface_top' &&
          existing.parentInstanceId === candidate.parentInstanceId
        ) {
          if (!existingItem.blocksPlacement) {
            continue;
          }
          const existingFootprint = getEntityFootprintCells(
            existing,
            existingItem,
          );
          if (rectsOverlap(candFootprint, existingFootprint)) {
            return {
              ok: false,
              code: 'CELL_OCCUPIED',
              message: `Surface-top entity "${candidate.instanceId}" overlaps sibling "${existing.instanceId}" on "${parent.instanceId}".`,
            };
          }
          continue;
        }

        if (
          isWallMount(existing.mountType) &&
          !isRemovableWallBlocker(existingItem)
        ) {
          const edgeSpan = getFootprintWallEdgeSpan(
            candFootprint,
            existing.mountType,
            room,
          );
          if (!edgeSpan) {
            continue;
          }
          const wallSpan = getWallHorizontalSpan(existing, existingItem, room);
          const horizontalOverlap =
            edgeSpan.hMin <= wallSpan.hMax && edgeSpan.hMax >= wallSpan.hMin;
          if (!horizontalOverlap) {
            continue;
          }
          const wallVMin = existing.wallElevationMeters ?? 0;
          const wallVMax = wallVMin + existingItem.footprint.heightMeters;
          if (
            candVMin < wallVMax - ELEVATION_EPSILON &&
            candVMax > wallVMin + ELEVATION_EPSILON
          ) {
            return {
              ok: false,
              code: 'WALL_OVERLAP',
              message: `Surface-top entity "${candidate.instanceId}" conflicts vertically with wall item "${existing.instanceId}".`,
            };
          }
        }
      }
    }

    return { ok: true };
  }

  // --- Case 3: Floor-mounted entity ---
  // Symmetric non-blocking rule: rugs (blocksPlacement=false) neither block furniture
  // nor are blocked by furniture — HOWEVER rugs MUST NOT overlap other rugs!
  if (item.category === 'rug') {
    for (const existing of existingEntities) {
      if (ignoredIds.has(existing.instanceId) || existing.mountType !== 'floor') {
        continue;
      }
      const existingItem = getCatalogItemSafe(catalog, existing.catalogItemId);
      if (!existingItem || existingItem.category !== 'rug') {
        continue;
      }
      const existingFootprint = getEntityFootprintCells(existing, existingItem);
      if (rectsOverlap(candFootprint, existingFootprint)) {
        return {
          ok: false,
          code: 'CELL_OCCUPIED',
          message: `Rug "${candidate.instanceId}" overlaps existing rug "${existing.instanceId}".`,
        };
      }
    }
  }

  if (item.blocksPlacement) {
    const candVMax = item.footprint.heightMeters;

    for (const existing of existingEntities) {
      if (ignoredIds.has(existing.instanceId)) {
        continue;
      }
      const existingItem = getCatalogItemSafe(catalog, existing.catalogItemId);
      if (!existingItem) {
        continue;
      }

      if (existing.mountType === 'floor') {
        if (!existingItem.blocksPlacement) {
          continue;
        }
        const existingFootprint = getEntityFootprintCells(existing, existingItem);
        if (rectsOverlap(candFootprint, existingFootprint)) {
          return {
            ok: false,
            code: 'CELL_OCCUPIED',
            message: `Floor entity "${candidate.instanceId}" overlaps blocking entity "${existing.instanceId}".`,
          };
        }
        continue;
      }

      if (
        isWallMount(existing.mountType) &&
        !isRemovableWallBlocker(existingItem)
      ) {
        const edgeSpan = getFootprintWallEdgeSpan(
          candFootprint,
          existing.mountType,
          room,
        );
        if (!edgeSpan) {
          continue;
        }
        const wallSpan = getWallHorizontalSpan(existing, existingItem, room);
        const horizontalOverlap =
          edgeSpan.hMin <= wallSpan.hMax && edgeSpan.hMax >= wallSpan.hMin;
        if (!horizontalOverlap) {
          continue;
        }
        const wallVMin = existing.wallElevationMeters ?? 0;
        const wallVMax = wallVMin + existingItem.footprint.heightMeters;
        if (
          wallVMin < candVMax - ELEVATION_EPSILON &&
          wallVMax > ELEVATION_EPSILON
        ) {
          return {
            ok: false,
            code: 'WALL_OVERLAP',
            message: `Floor entity "${candidate.instanceId}" conflicts vertically with wall item "${existing.instanceId}" on ${existing.mountType}.`,
          };
        }
      }
    }
  }

  return { ok: true };
}

/**
 * Returns all direct child entities stacked on top of `parentInstanceId`.
 */
export function getChildEntities(
  parentInstanceId: string,
  entities: readonly RoomEntitySpawn[],
): RoomEntitySpawn[] {
  return entities.filter(
    (entity) => entity.parentInstanceId === parentInstanceId,
  );
}

/**
 * Returns all recursive `surface_top` descendant entities stacked atop `parentInstanceId`
 * in top-down BFS order (parents before children), guarded against cycles.
 */
export function getDescendantEntities(
  parentInstanceId: string,
  entities: readonly RoomEntitySpawn[],
): RoomEntitySpawn[] {
  const descendants: RoomEntitySpawn[] = [];
  const visited = new Set<string>([parentInstanceId]);
  const queue: string[] = [parentInstanceId];

  while (queue.length > 0) {
    const currentParentId = queue.shift()!;
    for (const entity of entities) {
      if (
        entity.parentInstanceId === currentParentId &&
        !visited.has(entity.instanceId)
      ) {
        visited.add(entity.instanceId);
        descendants.push(entity);
        queue.push(entity.instanceId);
      }
    }
  }

  return descendants;
}

/**
 * Computes the cumulative world Y elevation (meters) supporting a `surface_top` entity
 * across arbitrarily nested stackable parents, guarded against cycles.
 */
export function getSupportElevationMeters(
  entity: RoomEntitySpawn,
  entitiesById: ReadonlyMap<string, RoomEntitySpawn>,
  catalog: Readonly<Record<string, CatalogItem>>,
): number {
  if (entity.mountType !== 'surface_top' || entity.parentInstanceId === undefined) {
    return 0;
  }

  let elevation = 0;
  let currentParentId: string | undefined = entity.parentInstanceId;
  const visited = new Set<string>([entity.instanceId]);

  while (currentParentId !== undefined && !visited.has(currentParentId)) {
    visited.add(currentParentId);
    const parent = entitiesById.get(currentParentId);
    if (!parent) {
      break;
    }
    const parentItem = Object.prototype.hasOwnProperty.call(
      catalog,
      parent.catalogItemId,
    )
      ? catalog[parent.catalogItemId]
      : undefined;
    if (!parentItem) {
      break;
    }
    elevation +=
      parentItem.surfaceTopHeightMeters ?? parentItem.footprint.heightMeters;
    currentParentId =
      parent.mountType === 'surface_top' ? parent.parentInstanceId : undefined;
  }

  return elevation;
}

/**
 * Deterministically searches outward by Manhattan ring distance from `preferred`
 * (or room center) for the first valid floor grid anchor for `item` at `rotation`.
 */
export function findFirstAvailableFloorSpot(
  item: CatalogItem,
  rotation: RotationQuarter,
  existingEntities: readonly RoomEntitySpawn[],
  catalog: Record<string, CatalogItem>,
  room: RoomDefinition,
  preferred?: { x: number; z: number },
): { x: number; z: number } | null {
  if (item.mountType !== 'floor') {
    return null;
  }

  const rotated = getRotatedFootprint(item.footprint, rotation);
  const maxValidX = room.gridWidth - rotated.width;
  const maxValidZ = room.gridDepth - rotated.depth;
  if (maxValidX < 0 || maxValidZ < 0) {
    return null;
  }

  const startX =
    preferred !== undefined
      ? Math.max(0, Math.min(maxValidX, Math.round(preferred.x)))
      : Math.floor(maxValidX / 2);
  const startZ =
    preferred !== undefined
      ? Math.max(0, Math.min(maxValidZ, Math.round(preferred.z)))
      : Math.floor(maxValidZ / 2);

  const effectiveCatalog = getCatalogItemSafe(catalog, item.id)
    ? catalog
    : { ...catalog, [item.id]: item };

  const existingIds = new Set(existingEntities.map((e) => e.instanceId));
  let probeId = '__floor_spot_probe__';
  while (existingIds.has(probeId)) {
    probeId += '_';
  }

  // Pre-build a compact 2D occupancy bitmap once instead of re-scanning all entities per candidate cell.
  // Blocking furniture collides with blocking floor items; rugs collide with other rugs.
  const isRug = item.category === 'rug';
  const checkBitmap = item.blocksPlacement || isRug;
  const floorOccupied = new Uint8Array(room.gridWidth * room.gridDepth);
  if (checkBitmap) {
    for (const existing of existingEntities) {
      if (existing.mountType !== 'floor') {
        continue;
      }
      const existingItem = getCatalogItemSafe(
        effectiveCatalog,
        existing.catalogItemId,
      );
      if (!existingItem) {
        continue;
      }
      const conflicts = isRug
        ? existingItem.category === 'rug'
        : existingItem.blocksPlacement;
      if (!conflicts) {
        continue;
      }
      const fp = getEntityFootprintCells(existing, existingItem);
      const minX = Math.max(0, fp.minX);
      const maxX = Math.min(room.gridWidth - 1, fp.maxX);
      const minZ = Math.max(0, fp.minZ);
      const maxZ = Math.min(room.gridDepth - 1, fp.maxZ);
      for (let gz = minZ; gz <= maxZ; gz++) {
        const rowOffset = gz * room.gridWidth;
        for (let gx = minX; gx <= maxX; gx++) {
          floorOccupied[rowOffset + gx] = 1;
        }
      }
    }
  }

  const maxDist = room.gridWidth + room.gridDepth;

  for (let dist = 0; dist <= maxDist; dist++) {
    for (let dx = -dist; dx <= dist; dx++) {
      const x = startX + dx;
      if (x < 0 || x > maxValidX) {
        continue;
      }
      const rem = dist - Math.abs(dx);
      const zCandidates = rem === 0 ? [startZ] : [startZ - rem, startZ + rem];

      for (const z of zCandidates) {
        if (z < 0 || z > maxValidZ) {
          continue;
        }
        if (checkBitmap) {
          let blocked = false;
          for (let cz = z; cz < z + rotated.depth && !blocked; cz++) {
            const rowOffset = cz * room.gridWidth;
            for (let cx = x; cx < x + rotated.width; cx++) {
              if (floorOccupied[rowOffset + cx] === 1) {
                blocked = true;
                break;
              }
            }
          }
          if (blocked) {
            continue;
          }
        }
        const result = validateEntityPlacement(
          {
            instanceId: probeId,
            catalogItemId: item.id,
            mountType: 'floor',
            gridX: x,
            gridZ: z,
            rotation,
          },
          existingEntities,
          effectiveCatalog,
          room,
        );
        if (result.ok) {
          return { x, z };
        }
      }
    }
  }

  return null;
}
