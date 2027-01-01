import {
  calculateRoomProgress,
  captureUndoSnapshot,
  evaluateSecretNoteUnlocks,
  findFirstAvailableFloorSpot,
  flushPendingStrokeIfAny,
  getDescendantEntities,
  getEntityFootprintCells,
  pushUndoSnapshot,
  validateEntityPlacement,
  type ActionResult,
  type RoomDomainEvent,
  type RoomSessionState,
} from '../engine';
import {
  getRotatedFootprint,
  type CatalogItem,
  type MountType,
  type RoomDefinition,
  type RoomEntitySpawn,
  type RotationQuarter,
} from '../schemas';

export interface MoveEntityTarget {
  readonly gridX: number;
  readonly gridZ: number;
  readonly mountType?: MountType;
  readonly wallElevationMeters?: number;
  readonly parentInstanceId?: string;
}

export interface PlaceCatalogItemInput {
  readonly mountType: MountType;
  readonly gridX: number;
  readonly gridZ: number;
  readonly rotation: RotationQuarter;
  readonly wallElevationMeters?: number;
  readonly parentInstanceId?: string;
  readonly instanceId?: string;
}

type WallMountType = 'wall_north' | 'wall_west' | 'wall_east' | 'wall_south';

const ALL_WALL_MOUNTS: readonly WallMountType[] = [
  'wall_north',
  'wall_west',
  'wall_east',
  'wall_south',
];

const PREFERRED_WALL_ELEVATIONS_METERS: readonly number[] = [
  1.4, 1.1, 1.7, 0.8, 0.4, 2.0, 0.0,
];

function getCatalogItemSafe(
  catalog: Readonly<Record<string, CatalogItem>>,
  id: string,
): CatalogItem | undefined {
  if (!Object.prototype.hasOwnProperty.call(catalog, id)) {
    return undefined;
  }
  return catalog[id];
}

function isWallMount(mount: MountType): mount is WallMountType {
  return (
    mount === 'wall_north' ||
    mount === 'wall_west' ||
    mount === 'wall_east' ||
    mount === 'wall_south'
  );
}

/**
 * Steps a right-handed +Y CCW rotation quarter (`0 | 90 | 180 | 270`):
 * - `'cw'` (clockwise top-down) decrements by 90° (`0 -> 270 -> 180 -> 90 -> 0`).
 * - `'ccw'` (counter-clockwise top-down) increments by 90° (`0 -> 90 -> 180 -> 270 -> 0`).
 */
function stepRotation(
  rotation: RotationQuarter,
  direction: 'cw' | 'ccw',
): RotationQuarter {
  const delta = direction === 'cw' ? 270 : 90;
  return ((rotation + delta) % 360) as RotationQuarter;
}

function findFirstAvailableSurfaceTopSpot(
  item: CatalogItem,
  instanceId: string,
  existingEntities: readonly RoomEntitySpawn[],
  catalog: Readonly<Record<string, CatalogItem>>,
  room: RoomDefinition,
  preferredOrigin: { x: number; z: number },
): RoomEntitySpawn | null {
  const stackableParents: Array<{
    entity: RoomEntitySpawn;
    item: CatalogItem;
    surfaceHeight: number;
    distance: number;
  }> = [];

  for (const entity of existingEntities) {
    const parentItem = getCatalogItemSafe(catalog, entity.catalogItemId);
    if (!parentItem || !parentItem.canStackOnTop) {
      continue;
    }
    const fp = getEntityFootprintCells(entity, parentItem);
    const centerX = (fp.minX + fp.maxX) * 0.5;
    const centerZ = (fp.minZ + fp.maxZ) * 0.5;
    const distance =
      Math.abs(centerX - preferredOrigin.x) +
      Math.abs(centerZ - preferredOrigin.z);
    stackableParents.push({
      entity,
      item: parentItem,
      surfaceHeight: parentItem.surfaceTopHeightMeters ?? parentItem.footprint.heightMeters,
      distance,
    });
  }

  // Prefer accessible tabletop surfaces (<= 1.2m) first, then nearest to box, tie-broken by instanceId.
  stackableParents.sort((a, b) => {
    const aTall = a.surfaceHeight > 1.2 ? 1 : 0;
    const bTall = b.surfaceHeight > 1.2 ? 1 : 0;
    if (aTall !== bTall) {
      return aTall - bTall;
    }
    if (a.distance !== b.distance) {
      return a.distance - b.distance;
    }
    return a.entity.instanceId < b.entity.instanceId ? -1 : 1;
  });

  const rotations: readonly RotationQuarter[] = item.rotatable ? [0, 90] : [0];

  for (const parent of stackableParents) {
    const parentFp = getEntityFootprintCells(parent.entity, parent.item);
    for (const rotation of rotations) {
      for (let z = parentFp.minZ; z <= parentFp.maxZ; z++) {
        for (let x = parentFp.minX; x <= parentFp.maxX; x++) {
          const candidate: RoomEntitySpawn = {
            instanceId,
            catalogItemId: item.id,
            mountType: 'surface_top',
            parentInstanceId: parent.entity.instanceId,
            gridX: x,
            gridZ: z,
            rotation,
          };
          const check = validateEntityPlacement(
            candidate,
            existingEntities,
            catalog as Record<string, CatalogItem>,
            room,
          );
          if (check.ok) {
            return candidate;
          }
        }
      }
    }
  }

  return null;
}

function buildCenterOutwardIndices(maxIndex: number): number[] {
  if (maxIndex < 0) {
    return [];
  }
  const center = Math.floor(maxIndex / 2);
  const indices: number[] = [center];
  for (let offset = 1; offset <= maxIndex; offset++) {
    if (center - offset >= 0) {
      indices.push(center - offset);
    }
    if (center + offset <= maxIndex) {
      indices.push(center + offset);
    }
  }
  return indices;
}

function findFirstAvailableWallSpot(
  item: CatalogItem,
  instanceId: string,
  existingEntities: readonly RoomEntitySpawn[],
  catalog: Readonly<Record<string, CatalogItem>>,
  room: RoomDefinition,
): RoomEntitySpawn | null {
  const surfaceById = new Map(room.surfaces.map((s) => [s.id, s]));
  const availableWalls = ALL_WALL_MOUNTS.filter((w) => surfaceById.has(w));
  const paintableWalls = availableWalls.filter(
    (w) => surfaceById.get(w)?.paintable === true,
  );
  const nonPaintableWalls = availableWalls.filter(
    (w) => surfaceById.get(w)?.paintable !== true,
  );

  // Prefer the item's native wall (if present in room.surfaces), then other primary paintable walls,
  // and only fall back to non-paintable cutaway walls if primary walls are completely full.
  const orderedWalls: WallMountType[] = [];
  const pushUnique = (wall: WallMountType) => {
    if (surfaceById.has(wall) && !orderedWalls.includes(wall)) {
      orderedWalls.push(wall);
    }
  };
  if (isWallMount(item.mountType)) {
    pushUnique(item.mountType);
  }
  for (const w of paintableWalls) {
    pushUnique(w);
  }
  for (const w of nonPaintableWalls) {
    pushUnique(w);
  }

  for (const wall of orderedWalls) {
    const isHorizontalX = wall === 'wall_north' || wall === 'wall_south';
    const maxSpanStart =
      (isHorizontalX ? room.gridWidth : room.gridDepth) - item.footprint.width;
    if (maxSpanStart < 0) {
      continue;
    }

    const spanIndices = buildCenterOutwardIndices(maxSpanStart);
    const wallOpeningsOnWall = room.wallOpenings.filter(
      (opening) => opening.wallId === wall,
    );

    // Two-pass preference: first keep a 1-cell visual breathing margin around windows/curtains,
    // then fall back to flush-adjacent cells only if the wall is too crowded.
    for (const openingMargin of [1, 0]) {
      for (const elevation of PREFERRED_WALL_ELEVATIONS_METERS) {
        if (elevation + item.footprint.heightMeters > room.wallHeightMeters + 1e-6) {
          continue;
        }

        for (const pos of spanIndices) {
          if (openingMargin > 0 && wallOpeningsOnWall.length > 0) {
            const spanStart = pos;
            const spanEnd = pos + item.footprint.width - 1;
            const elevTop = elevation + item.footprint.heightMeters;
            const nearOpening = wallOpeningsOnWall.some((op) => {
              const opStart = op.gridStart - openingMargin;
              const opEnd = op.gridStart + op.widthCells - 1 + openingMargin;
              const horizNear = spanStart <= opEnd && spanEnd >= opStart;
              const vertNear =
                elevation < op.elevationMeters + op.heightMeters + 0.15 &&
                elevTop > op.elevationMeters - 0.15;
              return horizNear && vertNear;
            });
            if (nearOpening) {
              continue;
            }
          }

          const gridX =
            wall === 'wall_west'
              ? 0
              : wall === 'wall_east'
                ? room.gridWidth - 1
                : pos;
          const gridZ =
            wall === 'wall_north'
              ? 0
              : wall === 'wall_south'
                ? room.gridDepth - 1
                : pos;

          const candidate: RoomEntitySpawn = {
            instanceId,
            catalogItemId: item.id,
            mountType: wall,
            gridX,
            gridZ,
            wallElevationMeters: elevation,
            rotation: 0,
          };

          const check = validateEntityPlacement(
            candidate,
            existingEntities,
            catalog as Record<string, CatalogItem>,
            room,
          );
          if (check.ok) {
            return candidate;
          }
        }
      }
    }
  }

  return null;
}

/**
 * Moves a movable entity (and translates all direct `surface_top` children atomically).
 */
export function moveEntity(
  state: RoomSessionState,
  instanceId: string,
  target: MoveEntityTarget,
): ActionResult {
  const settled = flushPendingStrokeIfAny(state);

  const entity = settled.entities.find((e) => e.instanceId === instanceId);
  if (!entity) {
    return {
      state: settled,
      changed: false,
      events: [],
      error: {
        code: 'ENTITY_NOT_FOUND',
        message: `Entity "${instanceId}" does not exist in room "${settled.room.id}".`,
      },
    };
  }

  const item = getCatalogItemSafe(settled.catalog, entity.catalogItemId);
  if (!item) {
    return {
      state: settled,
      changed: false,
      events: [],
      error: {
        code: 'CATALOG_ITEM_NOT_FOUND',
        message: `Catalog item "${entity.catalogItemId}" was not found.`,
      },
    };
  }

  if (!item.movable) {
    return {
      state: settled,
      changed: false,
      events: [],
      error: {
        code: 'NOT_MOVABLE',
        message: `Entity "${instanceId}" (${item.id}) is not movable.`,
      },
    };
  }

  const nextMountType = target.mountType ?? entity.mountType;
  const nextWallElevation =
    'wallElevationMeters' in target
      ? target.wallElevationMeters
      : entity.wallElevationMeters;
  const nextParentId =
    'parentInstanceId' in target
      ? target.parentInstanceId
      : entity.parentInstanceId;

  if (
    target.gridX === entity.gridX &&
    target.gridZ === entity.gridZ &&
    nextMountType === entity.mountType &&
    nextWallElevation === entity.wallElevationMeters &&
    nextParentId === entity.parentInstanceId
  ) {
    return { state: settled, changed: false, events: [] };
  }

  const movedParent: RoomEntitySpawn = {
    ...entity,
    mountType: nextMountType,
    gridX: target.gridX,
    gridZ: target.gridZ,
  };
  if (nextWallElevation !== undefined) {
    movedParent.wallElevationMeters = nextWallElevation;
  } else {
    delete movedParent.wallElevationMeters;
  }
  if (nextParentId !== undefined) {
    movedParent.parentInstanceId = nextParentId;
  } else {
    delete movedParent.parentInstanceId;
  }

  const deltaX = target.gridX - entity.gridX;
  const deltaZ = target.gridZ - entity.gridZ;
  const children = getDescendantEntities(instanceId, settled.entities);
  const childIdSet = new Set(children.map((c) => c.instanceId));
  const ignoreIds = [instanceId, ...children.map((c) => c.instanceId)];

  const parentValidation = validateEntityPlacement(
    movedParent,
    settled.entities,
    settled.catalog as Record<string, CatalogItem>,
    settled.room,
    { ignoreInstanceIds: ignoreIds },
  );
  if (!parentValidation.ok) {
    return {
      state: settled,
      changed: false,
      events: [],
      error: {
        code: 'INVALID_PLACEMENT',
        message: parentValidation.message,
        placementCode: parentValidation.code,
      },
    };
  }

  const movedChildrenMap = new Map<string, RoomEntitySpawn>();
  const movedChildIds: string[] = [];
  for (const child of children) {
    const movedChild: RoomEntitySpawn = {
      ...child,
      gridX: child.gridX + deltaX,
      gridZ: child.gridZ + deltaZ,
    };
    movedChildrenMap.set(child.instanceId, movedChild);
    movedChildIds.push(child.instanceId);
  }

  const provisionalEntities = settled.entities.map((existing) => {
    if (existing.instanceId === instanceId) {
      return movedParent;
    }
    if (childIdSet.has(existing.instanceId)) {
      return movedChildrenMap.get(existing.instanceId) ?? existing;
    }
    return existing;
  });

  // Atomically validate every translated child against the provisional world.
  for (const movedChild of movedChildrenMap.values()) {
    const childValidation = validateEntityPlacement(
      movedChild,
      provisionalEntities,
      settled.catalog as Record<string, CatalogItem>,
      settled.room,
    );
    if (!childValidation.ok) {
      return {
        state: settled,
        changed: false,
        events: [],
        error: {
          code: 'INVALID_PLACEMENT',
          message: childValidation.message,
          placementCode: childValidation.code,
        },
      };
    }
  }

  const snapshot = captureUndoSnapshot(settled);
  const nextState: RoomSessionState = {
    ...settled,
    entities: provisionalEntities,
    undoStack: pushUndoSnapshot(
      settled.undoStack,
      snapshot,
      settled.maxHistory,
    ),
    redoStack: [],
  };

  return {
    state: nextState,
    changed: true,
    events: [
      {
        type: 'entity_moved',
        instanceId,
        gridX: movedParent.gridX,
        gridZ: movedParent.gridZ,
        movedChildIds,
      },
    ],
  };
}

/**
 * Rotates a rotatable entity by 90 degrees around +Y (`'cw'` turns physically
 * clockwise top-down: `0 -> 270 -> 180 -> 90 -> 0`; `'ccw'` turns counter-clockwise:
 * `0 -> 90 -> 180 -> 270 -> 0`), atomically rotating all stacked `surface_top`
 * descendants within their parents' footprints.
 */
export function rotateEntity(
  state: RoomSessionState,
  instanceId: string,
  direction: 'cw' | 'ccw' = 'cw',
): ActionResult {
  const settled = flushPendingStrokeIfAny(state);

  const entity = settled.entities.find((e) => e.instanceId === instanceId);
  if (!entity) {
    return {
      state: settled,
      changed: false,
      events: [],
      error: {
        code: 'ENTITY_NOT_FOUND',
        message: `Entity "${instanceId}" does not exist in room "${settled.room.id}".`,
      },
    };
  }

  const item = getCatalogItemSafe(settled.catalog, entity.catalogItemId);
  if (!item) {
    return {
      state: settled,
      changed: false,
      events: [],
      error: {
        code: 'CATALOG_ITEM_NOT_FOUND',
        message: `Catalog item "${entity.catalogItemId}" was not found.`,
      },
    };
  }

  if (!item.rotatable) {
    return {
      state: settled,
      changed: false,
      events: [],
      error: {
        code: 'NOT_ROTATABLE',
        message: `Entity "${instanceId}" (${item.id}) is not rotatable.`,
      },
    };
  }

  const nextRotation = stepRotation(entity.rotation, direction);
  const rotatedParent: RoomEntitySpawn = {
    ...entity,
    rotation: nextRotation,
  };

  const children = getDescendantEntities(instanceId, settled.entities);
  const childIdSet = new Set(children.map((c) => c.instanceId));
  const ignoreIds = [instanceId, ...children.map((c) => c.instanceId)];

  const parentValidation = validateEntityPlacement(
    rotatedParent,
    settled.entities,
    settled.catalog as Record<string, CatalogItem>,
    settled.room,
    { ignoreInstanceIds: ignoreIds },
  );
  if (!parentValidation.ok) {
    return {
      state: settled,
      changed: false,
      events: [],
      error: {
        code: 'INVALID_PLACEMENT',
        message: parentValidation.message,
        placementCode: parentValidation.code,
      },
    };
  }

  const oldById = new Map<string, RoomEntitySpawn>();
  for (const existing of settled.entities) {
    oldById.set(existing.instanceId, existing);
  }
  const transformedById = new Map<string, RoomEntitySpawn>([
    [instanceId, rotatedParent],
  ]);
  const rotatedChildrenMap = new Map<string, RoomEntitySpawn>();
  const rotatedChildIds: string[] = [];

  for (const child of children) {
    const childItem = getCatalogItemSafe(settled.catalog, child.catalogItemId);
    if (!childItem) {
      return {
        state: settled,
        changed: false,
        events: [],
        error: {
          code: 'CATALOG_ITEM_NOT_FOUND',
          message: `Child catalog item "${child.catalogItemId}" was not found.`,
        },
      };
    }

    const parentId = child.parentInstanceId ?? instanceId;
    const oldParent = oldById.get(parentId) ?? entity;
    const newParent = transformedById.get(parentId) ?? rotatedParent;
    const parentItem = getCatalogItemSafe(
      settled.catalog,
      oldParent.catalogItemId,
    );
    if (!parentItem) {
      return {
        state: settled,
        changed: false,
        events: [],
        error: {
          code: 'CATALOG_ITEM_NOT_FOUND',
          message: `Parent catalog item "${oldParent.catalogItemId}" was not found.`,
        },
      };
    }

    const didParentRotate = newParent.rotation !== oldParent.rotation;
    let rotatedChild: RoomEntitySpawn;

    if (!didParentRotate) {
      rotatedChild = {
        ...child,
        gridX: child.gridX + (newParent.gridX - oldParent.gridX),
        gridZ: child.gridZ + (newParent.gridZ - oldParent.gridZ),
      };
    } else {
      const oldParentFp = getEntityFootprintCells(oldParent, parentItem);
      const newParentFp = getRotatedFootprint(
        parentItem.footprint,
        newParent.rotation,
      );
      const childFp = getEntityFootprintCells(child, childItem);
      const localX = child.gridX - oldParent.gridX;
      const localZ = child.gridZ - oldParent.gridZ;

      const nextChildRotation = childItem.rotatable
        ? stepRotation(child.rotation, direction)
        : child.rotation;
      const nextChildFp = getRotatedFootprint(
        childItem.footprint,
        nextChildRotation,
      );

      const relCenterX = localX + childFp.width * 0.5 - oldParentFp.width * 0.5;
      const relCenterZ =
        localZ + childFp.depth * 0.5 - oldParentFp.depth * 0.5;

      const rotCenterX = direction === 'cw' ? -relCenterZ : relCenterZ;
      const rotCenterZ = direction === 'cw' ? relCenterX : -relCenterX;

      const rawNextLocalX = Math.round(
        newParentFp.width * 0.5 + rotCenterX - nextChildFp.width * 0.5,
      );
      const rawNextLocalZ = Math.round(
        newParentFp.depth * 0.5 + rotCenterZ - nextChildFp.depth * 0.5,
      );

      const maxLocalX = Math.max(0, newParentFp.width - nextChildFp.width);
      const maxLocalZ = Math.max(0, newParentFp.depth - nextChildFp.depth);
      const nextLocalX = Math.max(0, Math.min(maxLocalX, rawNextLocalX));
      const nextLocalZ = Math.max(0, Math.min(maxLocalZ, rawNextLocalZ));

      rotatedChild = {
        ...child,
        gridX: newParent.gridX + nextLocalX,
        gridZ: newParent.gridZ + nextLocalZ,
        rotation: nextChildRotation,
      };
    }

    transformedById.set(child.instanceId, rotatedChild);
    rotatedChildrenMap.set(child.instanceId, rotatedChild);
    rotatedChildIds.push(child.instanceId);
  }

  const provisionalEntities = settled.entities.map((existing) => {
    if (existing.instanceId === instanceId) {
      return rotatedParent;
    }
    if (childIdSet.has(existing.instanceId)) {
      return rotatedChildrenMap.get(existing.instanceId) ?? existing;
    }
    return existing;
  });

  for (const rotatedChild of rotatedChildrenMap.values()) {
    const childValidation = validateEntityPlacement(
      rotatedChild,
      provisionalEntities,
      settled.catalog as Record<string, CatalogItem>,
      settled.room,
    );
    if (!childValidation.ok) {
      return {
        state: settled,
        changed: false,
        events: [],
        error: {
          code: 'INVALID_PLACEMENT',
          message: childValidation.message,
          placementCode: childValidation.code,
        },
      };
    }
  }

  const snapshot = captureUndoSnapshot(settled);
  const nextState: RoomSessionState = {
    ...settled,
    entities: provisionalEntities,
    undoStack: pushUndoSnapshot(
      settled.undoStack,
      snapshot,
      settled.maxHistory,
    ),
    redoStack: [],
  };

  return {
    state: nextState,
    changed: true,
    events: [
      {
        type: 'entity_rotated',
        instanceId,
        rotation: nextRotation,
        rotatedChildIds,
      },
    ],
  };
}

/**
 * Unpacks a sealed moving box, deterministically spawning every contained item
 * (floor, surface_top, or wall-mounted) onto valid open spots, removing the box,
 * updating progress, and unlocking associated secret notes.
 */
export function unpackBox(
  state: RoomSessionState,
  boxInstanceId: string,
): ActionResult {
  const settled = flushPendingStrokeIfAny(state);

  const box = settled.entities.find((e) => e.instanceId === boxInstanceId);
  if (!box) {
    return {
      state: settled,
      changed: false,
      events: [],
      error: {
        code: 'ENTITY_NOT_FOUND',
        message: `Box entity "${boxInstanceId}" does not exist in room "${settled.room.id}".`,
      },
    };
  }

  const boxItem = getCatalogItemSafe(settled.catalog, box.catalogItemId);
  if (!boxItem) {
    return {
      state: settled,
      changed: false,
      events: [],
      error: {
        code: 'CATALOG_ITEM_NOT_FOUND',
        message: `Catalog item "${box.catalogItemId}" was not found.`,
      },
    };
  }

  if (
    boxItem.category !== 'box' ||
    box.containsItemIds === undefined ||
    box.containsItemIds.length === 0
  ) {
    return {
      state: settled,
      changed: false,
      events: [],
      error: {
        code: 'NOT_UNPACKABLE_BOX',
        message: `Entity "${boxInstanceId}" is not an unpackable box.`,
      },
    };
  }

  // Remove the box first so its floor footprint becomes immediately available for unpacked floor items.
  const workingEntities: RoomEntitySpawn[] = settled.entities.filter(
    (e) => e.instanceId !== boxInstanceId,
  );
  const usedIds = new Set<string>([
    ...workingEntities.map((e) => e.instanceId),
    ...settled.removedEntityIds,
    ...settled.openedBoxIds,
    boxInstanceId,
  ]);
  const spawnedInstanceIds: string[] = [];
  const stashedOverflowCatalogIds: string[] = [];

  for (let index = 0; index < box.containsItemIds.length; index++) {
    const containedCatalogId = box.containsItemIds[index];
    if (containedCatalogId === undefined) {
      continue;
    }

    const item = getCatalogItemSafe(settled.catalog, containedCatalogId);
    if (!item) {
      return {
        state: settled,
        changed: false,
        events: [],
        error: {
          code: 'CATALOG_ITEM_NOT_FOUND',
          message: `Contained catalog item "${containedCatalogId}" in box "${boxInstanceId}" was not found.`,
        },
      };
    }

    let spawnId = `${boxInstanceId}__unpacked_${index}`;
    let disambiguator = 1;
    while (usedIds.has(spawnId)) {
      spawnId = `${boxInstanceId}__unpacked_${index}_${disambiguator++}`;
    }

    let spawned: RoomEntitySpawn | null = null;

    if (item.mountType === 'floor') {
      const rotations: readonly RotationQuarter[] = item.rotatable
        ? [0, 90]
        : [0];
      for (const rotation of rotations) {
        const spot = findFirstAvailableFloorSpot(
          item,
          rotation,
          workingEntities,
          settled.catalog as Record<string, CatalogItem>,
          settled.room,
          { x: box.gridX, z: box.gridZ },
        );
        if (spot !== null) {
          spawned = {
            instanceId: spawnId,
            catalogItemId: item.id,
            mountType: 'floor',
            gridX: spot.x,
            gridZ: spot.z,
            rotation,
          };
          break;
        }
      }
    } else if (item.mountType === 'surface_top') {
      spawned = findFirstAvailableSurfaceTopSpot(
        item,
        spawnId,
        workingEntities,
        settled.catalog,
        settled.room,
        { x: box.gridX, z: box.gridZ },
      );
    } else {
      spawned = findFirstAvailableWallSpot(
        item,
        spawnId,
        workingEntities,
        settled.catalog,
        settled.room,
      );
    }

    if (spawned === null) {
      // Zero-soft-lock fallback: tuck overflow items cleanly into the Decor Tray stash!
      stashedOverflowCatalogIds.push(item.id);
      continue;
    }

    usedIds.add(spawned.instanceId);
    workingEntities.push(spawned);
    spawnedInstanceIds.push(spawned.instanceId);
  }

  const nextOpenedBoxIds = settled.openedBoxIds.includes(boxInstanceId)
    ? [...settled.openedBoxIds]
    : [...settled.openedBoxIds, boxInstanceId];

  const nextStashedCatalogIds =
    stashedOverflowCatalogIds.length > 0
      ? [...settled.stashedCatalogIds, ...stashedOverflowCatalogIds]
      : settled.stashedCatalogIds;

  const nextProgress = calculateRoomProgress({
    room: settled.room,
    catalog: settled.catalog,
    removedEntityIds: settled.removedEntityIds,
    openedBoxIds: nextOpenedBoxIds,
    masks: settled.masks,
  });

  const roomJustCompleted =
    !settled.progress.isRoomComplete && nextProgress.isRoomComplete;

  const events: RoomDomainEvent[] = [
    {
      type: 'box_unpacked',
      boxInstanceId,
      spawnedInstanceIds,
      ...(stashedOverflowCatalogIds.length > 0
        ? { stashedOverflowCatalogIds }
        : {}),
    },
  ];

  const noteEval = evaluateSecretNoteUnlocks(
    settled.room,
    settled.unlockedNoteIds,
    {
      unpackedBoxId: boxInstanceId,
      ...(box.secretNoteId !== undefined
        ? { explicitNoteId: box.secretNoteId }
        : {}),
      roomJustCompleted,
    },
  );
  events.push(...noteEval.events);

  if (roomJustCompleted) {
    events.push({
      type: 'room_completed',
      roomId: settled.room.id,
    });
  }

  const snapshot = captureUndoSnapshot(settled);
  const nextState: RoomSessionState = {
    ...settled,
    entities: workingEntities,
    openedBoxIds: nextOpenedBoxIds,
    stashedCatalogIds: nextStashedCatalogIds,
    unlockedNoteIds: noteEval.nextUnlockedNoteIds,
    progress: nextProgress,
    undoStack: pushUndoSnapshot(
      settled.undoStack,
      snapshot,
      settled.maxHistory,
    ),
    redoStack: [],
  };

  return {
    state: nextState,
    changed: true,
    events,
  };
}

/**
 * Places a new catalog item instance into the room (for Sandbox or free decorating).
 */
export function placeCatalogItem(
  state: RoomSessionState,
  catalogItemId: string,
  placement: PlaceCatalogItemInput,
): ActionResult {
  const settled = flushPendingStrokeIfAny(state);

  const item = getCatalogItemSafe(settled.catalog, catalogItemId);
  if (!item) {
    return {
      state: settled,
      changed: false,
      events: [],
      error: {
        code: 'CATALOG_ITEM_NOT_FOUND',
        message: `Catalog item "${catalogItemId}" was not found.`,
      },
    };
  }

  const existingIds = new Set<string>([
    ...settled.entities.map((e) => e.instanceId),
    ...settled.removedEntityIds,
    ...settled.openedBoxIds,
  ]);
  let instanceId = placement.instanceId;
  if (instanceId !== undefined) {
    if (existingIds.has(instanceId)) {
      return {
        state: settled,
        changed: false,
        events: [],
        error: {
          code: 'DUPLICATE_INSTANCE_ID',
          message: `Entity instanceId "${instanceId}" already exists in room "${settled.room.id}".`,
        },
      };
    }
  } else {
    let seq = 1;
    do {
      instanceId = `${catalogItemId}__placed_${seq++}`;
    } while (existingIds.has(instanceId));
  }

  const newEntity: RoomEntitySpawn = {
    instanceId,
    catalogItemId,
    mountType: placement.mountType,
    gridX: placement.gridX,
    gridZ: placement.gridZ,
    rotation: placement.rotation,
    ...(placement.wallElevationMeters !== undefined
      ? { wallElevationMeters: placement.wallElevationMeters }
      : {}),
    ...(placement.parentInstanceId !== undefined
      ? { parentInstanceId: placement.parentInstanceId }
      : {}),
  };

  const validation = validateEntityPlacement(
    newEntity,
    settled.entities,
    settled.catalog as Record<string, CatalogItem>,
    settled.room,
  );
  if (!validation.ok) {
    return {
      state: settled,
      changed: false,
      events: [],
      error: {
        code: 'INVALID_PLACEMENT',
        message: validation.message,
        placementCode: validation.code,
      },
    };
  }

  const snapshot = captureUndoSnapshot(settled);
  const nextState: RoomSessionState = {
    ...settled,
    entities: [...settled.entities, newEntity],
    undoStack: pushUndoSnapshot(
      settled.undoStack,
      snapshot,
      settled.maxHistory,
    ),
    redoStack: [],
  };

  return {
    state: nextState,
    changed: true,
    events: [
      {
        type: 'entity_placed',
        instanceId: newEntity.instanceId,
        catalogItemId: newEntity.catalogItemId,
        mountType: newEntity.mountType,
      },
    ],
  };
}

/**
 * Stashes a movable furniture or decor entity (and returns any `surface_top` children
 * stacked on it) into `state.stashedCatalogIds`, with full Undo/Redo support.
 */
export function stashEntity(
  state: RoomSessionState,
  instanceId: string,
): ActionResult {
  const settled = flushPendingStrokeIfAny(state);

  const entity = settled.entities.find((e) => e.instanceId === instanceId);
  if (!entity) {
    return {
      state: settled,
      changed: false,
      events: [],
      error: {
        code: 'ENTITY_NOT_FOUND',
        message: `Entity "${instanceId}" does not exist in room "${settled.room.id}".`,
      },
    };
  }

  const item = getCatalogItemSafe(settled.catalog, entity.catalogItemId);
  if (!item) {
    return {
      state: settled,
      changed: false,
      events: [],
      error: {
        code: 'CATALOG_ITEM_NOT_FOUND',
        message: `Catalog item "${entity.catalogItemId}" was not found.`,
      },
    };
  }

  const isSealedBox =
    item.category === 'box' &&
    entity.containsItemIds !== undefined &&
    entity.containsItemIds.length > 0;

  if (!item.movable || isSealedBox || item.removableWith !== null) {
    return {
      state: settled,
      changed: false,
      events: [],
      error: {
        code: 'NOT_STASHABLE',
        message: `Entity "${instanceId}" (${item.id}) cannot be stashed into the tray.`,
      },
    };
  }

  const children = getDescendantEntities(instanceId, settled.entities);
  const removedIdSet = new Set<string>([
    instanceId,
    ...children.map((c) => c.instanceId),
  ]);
  const returnedChildIds = children.map((c) => c.instanceId);
  const nextEntities = settled.entities.filter(
    (e) => !removedIdSet.has(e.instanceId),
  );
  const nextStashed = [
    ...settled.stashedCatalogIds,
    entity.catalogItemId,
    ...children.map((c) => c.catalogItemId),
  ];

  const snapshot = captureUndoSnapshot(settled);
  const nextState: RoomSessionState = {
    ...settled,
    entities: nextEntities,
    stashedCatalogIds: nextStashed,
    undoStack: pushUndoSnapshot(
      settled.undoStack,
      snapshot,
      settled.maxHistory,
    ),
    redoStack: [],
  };

  return {
    state: nextState,
    changed: true,
    events: [
      {
        type: 'entity_stashed',
        instanceId,
        catalogItemId: entity.catalogItemId,
        returnedChildIds,
      },
    ],
  };
}

export interface AutoPlaceCatalogItemOptions {
  readonly consumeFromStash?: boolean;
  readonly preferredOrigin?: { readonly x: number; readonly z: number };
}

/**
 * Deterministically finds the first valid floor, surface_top, or wall spot for a
 * catalog item and places it into the room (optionally consuming 1 matching entry
 * from `stashedCatalogIds`).
 */
export function autoPlaceCatalogItem(
  state: RoomSessionState,
  catalogItemId: string,
  options?: AutoPlaceCatalogItemOptions,
): ActionResult {
  const settled = flushPendingStrokeIfAny(state);

  const item = getCatalogItemSafe(settled.catalog, catalogItemId);
  if (!item) {
    return {
      state: settled,
      changed: false,
      events: [],
      error: {
        code: 'CATALOG_ITEM_NOT_FOUND',
        message: `Catalog item "${catalogItemId}" was not found.`,
      },
    };
  }

  if (
    options?.consumeFromStash &&
    !settled.stashedCatalogIds.includes(catalogItemId)
  ) {
    return {
      state: settled,
      changed: false,
      events: [],
      error: {
        code: 'ITEM_NOT_IN_STASH',
        message: `Catalog item "${catalogItemId}" is not currently in the stash tray.`,
      },
    };
  }

  const existingIds = new Set<string>([
    ...settled.entities.map((e) => e.instanceId),
    ...settled.removedEntityIds,
    ...settled.openedBoxIds,
  ]);
  let seq = 1;
  let instanceId = `${catalogItemId}__placed_${seq}`;
  while (existingIds.has(instanceId)) {
    seq++;
    instanceId = `${catalogItemId}__placed_${seq}`;
  }

  const origin = options?.preferredOrigin ?? {
    x: Math.floor(settled.room.gridWidth / 2),
    z: Math.floor(settled.room.gridDepth / 2),
  };

  let candidate: RoomEntitySpawn | null = null;
  if (item.mountType === 'floor') {
    const rotations: readonly RotationQuarter[] = item.rotatable ? [0, 90] : [0];
    for (const rotation of rotations) {
      const spot = findFirstAvailableFloorSpot(
        item,
        rotation,
        settled.entities,
        settled.catalog as Record<string, CatalogItem>,
        settled.room,
        origin,
      );
      if (spot !== null) {
        candidate = {
          instanceId,
          catalogItemId: item.id,
          mountType: 'floor',
          gridX: spot.x,
          gridZ: spot.z,
          rotation,
        };
        break;
      }
    }
  } else if (item.mountType === 'surface_top') {
    candidate = findFirstAvailableSurfaceTopSpot(
      item,
      instanceId,
      settled.entities,
      settled.catalog,
      settled.room,
      origin,
    );
  } else {
    candidate = findFirstAvailableWallSpot(
      item,
      instanceId,
      settled.entities,
      settled.catalog,
      settled.room,
    );
  }

  if (candidate === null) {
    return {
      state: settled,
      changed: false,
      events: [],
      error: {
        code: 'NO_SPACE_FOR_PLACEMENT',
        message: `No valid "${item.mountType}" spot available for "${item.id}".`,
      },
    };
  }

  let nextStashed = settled.stashedCatalogIds;
  if (options?.consumeFromStash) {
    const stashIndex = settled.stashedCatalogIds.indexOf(catalogItemId);
    if (stashIndex >= 0) {
      nextStashed = [
        ...settled.stashedCatalogIds.slice(0, stashIndex),
        ...settled.stashedCatalogIds.slice(stashIndex + 1),
      ];
    }
  }

  const snapshot = captureUndoSnapshot(settled);
  const nextState: RoomSessionState = {
    ...settled,
    entities: [...settled.entities, candidate],
    stashedCatalogIds: nextStashed,
    undoStack: pushUndoSnapshot(
      settled.undoStack,
      snapshot,
      settled.maxHistory,
    ),
    redoStack: [],
  };

  return {
    state: nextState,
    changed: true,
    events: [
      {
        type: 'entity_placed',
        instanceId: candidate.instanceId,
        catalogItemId: candidate.catalogItemId,
        mountType: candidate.mountType,
      },
    ],
  };
}
