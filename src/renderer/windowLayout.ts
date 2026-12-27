import type {
  CatalogItem,
  RoomDefinition,
  WallOpeningKind,
  WallSurfaceId,
} from '../core';

export type { WallOpeningKind, WallSurfaceId };

export interface WallOpeningLayout {
  readonly id: string;
  readonly wallId: WallSurfaceId;
  readonly kind: WallOpeningKind;
  readonly minAlong: number;
  readonly maxAlong: number;
  readonly minY: number;
  readonly maxY: number;
  readonly width: number;
  readonly height: number;
  readonly centerAlong: number;
  readonly centerY: number;
}

/**
 * Backward-compatible alias for architectural openings (primarily windows).
 */
export type WindowOpening = WallOpeningLayout;

function isWallSurfaceId(value: string): value is WallSurfaceId {
  return (
    value === 'wall_north' ||
    value === 'wall_west' ||
    value === 'wall_east' ||
    value === 'wall_south'
  );
}

/**
 * Derives ALL architectural wall opening bounds (`window`, `doorway`, `archway`)
 * in meters directly from the room's `wallOpenings` schema (falling back to legacy
 * window-plank inference only if a custom room declares no explicit openings).
 */
export function getRoomWallOpenings(
  room: RoomDefinition,
  catalog: Readonly<Record<string, CatalogItem>>,
): readonly WallOpeningLayout[] {
  if (room.wallOpenings.length > 0) {
    return room.wallOpenings.map((opening) => {
      const minAlong = opening.gridStart * room.cellSizeMeters;
      const width = opening.widthCells * room.cellSizeMeters;
      const maxAlong = minAlong + width;
      const minY = opening.elevationMeters;
      const height = opening.heightMeters;
      const maxY = minY + height;
      return {
        id: opening.id,
        wallId: opening.wallId,
        kind: opening.kind,
        minAlong,
        maxAlong,
        minY,
        maxY,
        width,
        height,
        centerAlong: (minAlong + maxAlong) * 0.5,
        centerY: (minY + maxY) * 0.5,
      };
    });
  }

  const openings: WallOpeningLayout[] = [];

  for (const entity of room.initialEntities) {
    if (!isWallSurfaceId(entity.mountType)) {
      continue;
    }

    const item = Object.prototype.hasOwnProperty.call(
      catalog,
      entity.catalogItemId,
    )
      ? catalog[entity.catalogItemId]
      : undefined;
    if (!item || item.category !== 'broken_fixture') {
      continue;
    }

    const alongCell =
      entity.mountType === 'wall_north' || entity.mountType === 'wall_south'
        ? entity.gridX
        : entity.gridZ;
    const minAlong = alongCell * room.cellSizeMeters;
    const width = item.footprint.width * room.cellSizeMeters;
    const maxAlong = minAlong + width;
    const minY = entity.wallElevationMeters ?? 1.1;
    const height = item.footprint.heightMeters;
    const maxY = minY + height;

    openings.push({
      id: `inferred_${entity.instanceId}`,
      wallId: entity.mountType,
      kind: 'window',
      minAlong,
      maxAlong,
      minY,
      maxY,
      width,
      height,
      centerAlong: (minAlong + maxAlong) * 0.5,
      centerY: (minY + maxY) * 0.5,
    });
  }

  return openings;
}

/**
 * Derives window-only architectural opening bounds for glass panes, curtains,
 * vistas, and sunbeam cones.
 */
export function getRoomWindowOpenings(
  room: RoomDefinition,
  catalog: Readonly<Record<string, CatalogItem>>,
): readonly WindowOpening[] {
  return getRoomWallOpenings(room, catalog).filter(
    (opening) => opening.kind === 'window',
  );
}
