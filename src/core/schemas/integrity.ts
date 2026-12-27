import type { CatalogItem } from './catalog';
import { getRotatedFootprint, type SurfaceId } from './common';
import {
  PROGRESS_WEIGHT_SUM_TOLERANCE,
  type RoomDefinition,
  type RoomEntitySpawn,
  type SurfaceDefinition,
} from './room';

export type IntegrityIssueCode =
  | 'MISSING_CATALOG_ITEM'
  | 'MISSING_CONTAINED_CATALOG_ITEM'
  | 'DUPLICATE_INSTANCE_ID'
  | 'DUPLICATE_SURFACE_ID'
  | 'DUPLICATE_OPENING_ID'
  | 'DUPLICATE_ZONE_ID'
  | 'DUPLICATE_NOTE_ID'
  | 'MOUNT_MISMATCH'
  | 'OUT_OF_BOUNDS'
  | 'WALL_ELEVATION_OUT_OF_BOUNDS'
  | 'WALL_OPENING_MISSING_SURFACE'
  | 'WALL_OPENING_OUT_OF_BOUNDS'
  | 'WALL_OPENING_OVERLAP'
  | 'WALL_ENTITY_OVERLAPS_OPENING'
  | 'WALL_OVERLAP'
  | 'ZONE_OCCLUDED_BY_OPENING'
  | 'FLOOR_OVERLAP'
  | 'SURFACE_TOP_OVERLAP'
  | 'STAIN_OCCLUDED_BY_ENTITY'
  | 'MISSING_PARENT_ENTITY'
  | 'INVALID_PARENT_STACKING'
  | 'PARENT_FOOTPRINT_EXCEEDED'
  | 'SURFACE_TOP_MISSING_PARENT'
  | 'EMPTY_UNPACKABLE_BOX'
  | 'MISSING_ZONE_SURFACE'
  | 'INCOMPATIBLE_ZONE_SURFACE'
  | 'MISSING_SECRET_NOTE'
  | 'INVALID_SECRET_NOTE_TARGET'
  | 'INVALID_PROGRESS_WEIGHTS';

export interface IntegrityIssue {
  code: IntegrityIssueCode;
  message: string;
  entityId?: string;
  zoneId?: string;
  surfaceId?: SurfaceId;
}

export interface IntegrityReport {
  valid: boolean;
  errors: IntegrityIssue[];
}

/**
 * Performs deterministic referential, spatial, stacking, surface, and weight
 * integrity validation on a room definition against a catalog registry.
 */
export function validateRoomIntegrity(
  room: RoomDefinition,
  catalog: Record<string, CatalogItem>,
): IntegrityReport {
  const errors: IntegrityIssue[] = [];

  // 1. Validate progress weights sum to 1.0 within tolerance.
  const weightSum =
    room.progressWeights.trash +
    room.progressWeights.fixtures +
    room.progressWeights.cleaning +
    room.progressWeights.painting +
    room.progressWeights.unpacking;
  if (Math.abs(weightSum - 1) > PROGRESS_WEIGHT_SUM_TOLERANCE) {
    errors.push({
      code: 'INVALID_PROGRESS_WEIGHTS',
      message: `Room "${room.id}" progressWeights must sum to 1.0 (got ${weightSum}).`,
    });
  }

  // 2. Index surfaces and detect duplicate surface IDs.
  const surfacesById = new Map<SurfaceId, SurfaceDefinition>();
  for (const surface of room.surfaces) {
    if (surfacesById.has(surface.id)) {
      errors.push({
        code: 'DUPLICATE_SURFACE_ID',
        surfaceId: surface.id,
        message: `Duplicate surface id "${surface.id}" in room "${room.id}".`,
      });
    } else {
      surfacesById.set(surface.id, surface);
    }
  }

  // 2b. Validate architectural wall openings (windows, doorways, archways).
  const seenOpeningIds = new Set<string>();
  for (let i = 0; i < room.wallOpenings.length; i++) {
    const opening = room.wallOpenings[i]!;
    if (seenOpeningIds.has(opening.id)) {
      errors.push({
        code: 'DUPLICATE_OPENING_ID',
        surfaceId: opening.wallId,
        message: `Duplicate wall opening id "${opening.id}" in room "${room.id}".`,
      });
    } else {
      seenOpeningIds.add(opening.id);
    }

    if (!surfacesById.has(opening.wallId)) {
      errors.push({
        code: 'WALL_OPENING_MISSING_SURFACE',
        surfaceId: opening.wallId,
        message: `Wall opening "${opening.id}" references missing surface "${opening.wallId}".`,
      });
    }

    const wallSpanCells =
      opening.wallId === 'wall_north' || opening.wallId === 'wall_south'
        ? room.gridWidth
        : room.gridDepth;
    if (
      opening.gridStart < 0 ||
      opening.gridStart + opening.widthCells > wallSpanCells ||
      opening.elevationMeters < 0 ||
      opening.elevationMeters + opening.heightMeters >
        room.wallHeightMeters + 1e-6
    ) {
      errors.push({
        code: 'WALL_OPENING_OUT_OF_BOUNDS',
        surfaceId: opening.wallId,
        message: `Wall opening "${opening.id}" on ${opening.wallId} exceeds wall bounds (${wallSpanCells} cells x ${room.wallHeightMeters}m).`,
      });
    }

    // Check pairwise overlap with earlier openings on the same wall.
    const aHMin = opening.gridStart;
    const aHMax = opening.gridStart + opening.widthCells - 1;
    const aVMin = opening.elevationMeters;
    const aVMax = opening.elevationMeters + opening.heightMeters;
    for (let j = 0; j < i; j++) {
      const other = room.wallOpenings[j]!;
      if (other.wallId !== opening.wallId) {
        continue;
      }
      const bHMin = other.gridStart;
      const bHMax = other.gridStart + other.widthCells - 1;
      const bVMin = other.elevationMeters;
      const bVMax = other.elevationMeters + other.heightMeters;
      if (
        aHMin <= bHMax &&
        aHMax >= bHMin &&
        aVMin < bVMax - 1e-6 &&
        aVMax > bVMin + 1e-6
      ) {
        errors.push({
          code: 'WALL_OPENING_OVERLAP',
          surfaceId: opening.wallId,
          message: `Wall opening "${opening.id}" overlaps opening "${other.id}" on ${opening.wallId}.`,
        });
      }
    }
  }

  // 3. Validate cleanable zones against room surfaces and capabilities.
  const seenZoneIds = new Set<string>();
  for (const zone of room.cleanableZones) {
    if (seenZoneIds.has(zone.id)) {
      errors.push({
        code: 'DUPLICATE_ZONE_ID',
        zoneId: zone.id,
        message: `Duplicate cleanable zone id "${zone.id}" in room "${room.id}".`,
      });
    } else {
      seenZoneIds.add(zone.id);
    }

    const surface = surfacesById.get(zone.surfaceId);
    if (!surface) {
      errors.push({
        code: 'MISSING_ZONE_SURFACE',
        zoneId: zone.id,
        surfaceId: zone.surfaceId,
        message: `Cleanable zone "${zone.id}" references missing surface "${zone.surfaceId}".`,
      });
      continue;
    }

    if (zone.kind === 'dirt_stain' && !surface.cleanable) {
      errors.push({
        code: 'INCOMPATIBLE_ZONE_SURFACE',
        zoneId: zone.id,
        surfaceId: zone.surfaceId,
        message: `Dirt stain zone "${zone.id}" targets surface "${zone.surfaceId}", which has cleanable=false.`,
      });
    }

    if (zone.kind === 'wall_paint' && !surface.paintable) {
      errors.push({
        code: 'INCOMPATIBLE_ZONE_SURFACE',
        zoneId: zone.id,
        surfaceId: zone.surfaceId,
        message: `Wall paint zone "${zone.id}" targets surface "${zone.surfaceId}", which has paintable=false.`,
      });
    }

    // Check if any architectural opening completely encloses a required wall paint zone.
    if (zone.required && zone.kind === 'wall_paint') {
      const wallSpanCells =
        zone.surfaceId === 'wall_north' || zone.surfaceId === 'wall_south'
          ? room.gridWidth
          : room.gridDepth;
      for (const opening of room.wallOpenings) {
        if (opening.wallId !== zone.surfaceId) {
          continue;
        }
        const openU0 = opening.gridStart / wallSpanCells;
        const openU1 = (opening.gridStart + opening.widthCells) / wallSpanCells;
        const openV0 = opening.elevationMeters / room.wallHeightMeters;
        const openV1 =
          (opening.elevationMeters + opening.heightMeters) /
          room.wallHeightMeters;
        if (
          openU0 <= zone.bounds.u0 + 1e-6 &&
          openU1 >= zone.bounds.u1 - 1e-6 &&
          openV0 <= zone.bounds.v0 + 1e-6 &&
          openV1 >= zone.bounds.v1 - 1e-6
        ) {
          errors.push({
            code: 'ZONE_OCCLUDED_BY_OPENING',
            zoneId: zone.id,
            surfaceId: zone.surfaceId,
            message: `Required wall paint zone "${zone.id}" is completely enclosed by opening "${opening.id}".`,
          });
        }
      }
    }
  }

  // 4. Index secret notes and detect duplicate note IDs.
  const noteIds = new Set<string>();
  for (const note of room.secretNotes) {
    if (noteIds.has(note.id)) {
      errors.push({
        code: 'DUPLICATE_NOTE_ID',
        message: `Duplicate secret note id "${note.id}" in room "${room.id}".`,
      });
    } else {
      noteIds.add(note.id);
    }
  }

  // 5. Pass 1 over entities: unique instanceIds, catalog references, mount compatibility, bounds, floor/wall occupancy.
  const entitiesById = new Map<string, RoomEntitySpawn>();
  const occupiedFloorCells = new Map<string, string>();
  const occupiedRugCells = new Map<string, string>();
  const reportedOverlapPairs = new Set<string>();
  const placedWallRecords: Array<{
    entity: RoomEntitySpawn;
    item: CatalogItem;
    hMin: number;
    hMax: number;
    vMin: number;
    vMax: number;
    isRemovableBlocker: boolean;
  }> = [];

  const isWallMountType = (
    mount: RoomEntitySpawn['mountType'],
  ): mount is 'wall_north' | 'wall_west' | 'wall_east' | 'wall_south' =>
    mount === 'wall_north' ||
    mount === 'wall_west' ||
    mount === 'wall_east' ||
    mount === 'wall_south';

  for (const entity of room.initialEntities) {
    if (entitiesById.has(entity.instanceId)) {
      errors.push({
        code: 'DUPLICATE_INSTANCE_ID',
        entityId: entity.instanceId,
        message: `Duplicate entity instanceId "${entity.instanceId}" in room "${room.id}".`,
      });
    } else {
      entitiesById.set(entity.instanceId, entity);
    }

    if (entity.secretNoteId !== undefined && !noteIds.has(entity.secretNoteId)) {
      errors.push({
        code: 'MISSING_SECRET_NOTE',
        entityId: entity.instanceId,
        message: `Entity "${entity.instanceId}" references missing secret note "${entity.secretNoteId}".`,
      });
    }

    const catalogItem = catalog[entity.catalogItemId];
    if (!catalogItem) {
      errors.push({
        code: 'MISSING_CATALOG_ITEM',
        entityId: entity.instanceId,
        message: `Entity "${entity.instanceId}" references missing catalog item "${entity.catalogItemId}".`,
      });
    }

    if (entity.containsItemIds !== undefined) {
      for (const containedId of entity.containsItemIds) {
        if (!catalog[containedId]) {
          errors.push({
            code: 'MISSING_CONTAINED_CATALOG_ITEM',
            entityId: entity.instanceId,
            message: `Entity "${entity.instanceId}" contains unknown catalog item "${containedId}".`,
          });
        }
      }
    }

    if (!catalogItem) {
      continue;
    }

    // Mount compatibility check
    const mountCompatible = isWallMountType(catalogItem.mountType)
      ? isWallMountType(entity.mountType)
      : entity.mountType === catalogItem.mountType;
    if (!mountCompatible) {
      errors.push({
        code: 'MOUNT_MISMATCH',
        entityId: entity.instanceId,
        message: `Entity "${entity.instanceId}" (${catalogItem.id}, ${catalogItem.mountType}) cannot be mounted on "${entity.mountType}".`,
      });
    }

    // Starter moving boxes must contain at least one item
    if (
      catalogItem.category === 'box' &&
      (entity.containsItemIds === undefined ||
        entity.containsItemIds.length === 0)
    ) {
      errors.push({
        code: 'EMPTY_UNPACKABLE_BOX',
        entityId: entity.instanceId,
        message: `Starter box "${entity.instanceId}" must declare a non-empty containsItemIds list.`,
      });
    }

    const isRemovableBlocker =
      catalogItem.category === 'broken_fixture' &&
      catalogItem.removableWith === 'crowbar';

    if (isWallMountType(entity.mountType)) {
      const wallMount = entity.mountType;
      const isNorthSouth =
        wallMount === 'wall_north' || wallMount === 'wall_south';
      const wallSpanCells = isNorthSouth ? room.gridWidth : room.gridDepth;
      const expectedOrtho =
        wallMount === 'wall_north' || wallMount === 'wall_west'
          ? 0
          : wallMount === 'wall_south'
            ? room.gridDepth - 1
            : room.gridWidth - 1;
      const hMin = isNorthSouth ? entity.gridX : entity.gridZ;
      const hMax = hMin + catalogItem.footprint.width - 1;
      const orthoCoord = isNorthSouth ? entity.gridZ : entity.gridX;

      if (
        !surfacesById.has(wallMount) ||
        hMin < 0 ||
        hMax >= wallSpanCells ||
        orthoCoord !== expectedOrtho
      ) {
        errors.push({
          code: 'OUT_OF_BOUNDS',
          entityId: entity.instanceId,
          surfaceId: wallMount,
          message: `Wall entity "${entity.instanceId}" (width ${catalogItem.footprint.width} at [${entity.gridX}, ${entity.gridZ}]) exceeds bounds or is misaligned on ${wallMount}.`,
        });
      }

      const vMin = entity.wallElevationMeters ?? 0;
      const vMax = vMin + catalogItem.footprint.heightMeters;
      if (vMin < 0 || vMax > room.wallHeightMeters + 1e-6) {
        errors.push({
          code: 'WALL_ELEVATION_OUT_OF_BOUNDS',
          entityId: entity.instanceId,
          surfaceId: wallMount,
          message: `Entity "${entity.instanceId}" wall elevation (${vMin}m + ${catalogItem.footprint.heightMeters}m) exceeds wallHeightMeters (${room.wallHeightMeters}m).`,
        });
      }

      if (!isRemovableBlocker) {
        for (const opening of room.wallOpenings) {
          if (opening.wallId !== wallMount) {
            continue;
          }
          const openHMin = opening.gridStart;
          const openHMax = opening.gridStart + opening.widthCells - 1;
          const openVMin = opening.elevationMeters;
          const openVMax = opening.elevationMeters + opening.heightMeters;
          if (
            hMin <= openHMax &&
            hMax >= openHMin &&
            vMin < openVMax - 1e-6 &&
            vMax > openVMin + 1e-6
          ) {
            errors.push({
              code: 'WALL_ENTITY_OVERLAPS_OPENING',
              entityId: entity.instanceId,
              surfaceId: opening.wallId,
              message: `Wall entity "${entity.instanceId}" overlaps architectural opening "${opening.id}" on ${opening.wallId}.`,
            });
          }
        }
      }

      // Same-wall overlap detection with previously scanned wall entities
      for (const prev of placedWallRecords) {
        if (prev.entity.mountType !== wallMount) {
          continue;
        }
        if (
          hMin <= prev.hMax &&
          hMax >= prev.hMin &&
          vMin < prev.vMax - 1e-6 &&
          vMax > prev.vMin + 1e-6
        ) {
          errors.push({
            code: 'WALL_OVERLAP',
            entityId: entity.instanceId,
            surfaceId: wallMount,
            message: `Wall entity "${entity.instanceId}" overlaps "${prev.entity.instanceId}" on ${wallMount}.`,
          });
        }
      }

      placedWallRecords.push({
        entity,
        item: catalogItem,
        hMin,
        hMax,
        vMin,
        vMax,
        isRemovableBlocker,
      });
    } else {
      const rotated = getRotatedFootprint(catalogItem.footprint, entity.rotation);
      const maxX = entity.gridX + rotated.width;
      const maxZ = entity.gridZ + rotated.depth;

      if (
        entity.gridX < 0 ||
        entity.gridZ < 0 ||
        maxX > room.gridWidth ||
        maxZ > room.gridDepth
      ) {
        errors.push({
          code: 'OUT_OF_BOUNDS',
          entityId: entity.instanceId,
          message: `Entity "${entity.instanceId}" (${rotated.width}x${rotated.depth} at [${entity.gridX}, ${entity.gridZ}], rot ${entity.rotation}deg) exceeds room grid bounds [0, ${room.gridWidth}) x [0, ${room.gridDepth}).`,
        });
      }

      if (
        entity.wallElevationMeters !== undefined &&
        (entity.wallElevationMeters < 0 ||
          entity.wallElevationMeters + catalogItem.footprint.heightMeters >
            room.wallHeightMeters + 1e-6)
      ) {
        errors.push({
          code: 'WALL_ELEVATION_OUT_OF_BOUNDS',
          entityId: entity.instanceId,
          message: `Entity "${entity.instanceId}" wall elevation (${entity.wallElevationMeters}m + ${catalogItem.footprint.heightMeters}m) exceeds wallHeightMeters (${room.wallHeightMeters}m).`,
        });
      }

      // Floor overlap checks apply to blocking entities against blocking entities AND rugs against rugs.
      if (
        entity.mountType === 'floor' &&
        (catalogItem.blocksPlacement || catalogItem.category === 'rug')
      ) {
        const cellMap =
          catalogItem.category === 'rug'
            ? occupiedRugCells
            : occupiedFloorCells;
        for (let x = entity.gridX; x < maxX; x++) {
          for (let z = entity.gridZ; z < maxZ; z++) {
            if (x < 0 || z < 0 || x >= room.gridWidth || z >= room.gridDepth) {
              continue;
            }
            const cellKey = `${x},${z}`;
            const existingId = cellMap.get(cellKey);
            if (existingId !== undefined && existingId !== entity.instanceId) {
              const pairKey =
                existingId < entity.instanceId
                  ? `${existingId}|${entity.instanceId}`
                  : `${entity.instanceId}|${existingId}`;
              if (!reportedOverlapPairs.has(pairKey)) {
                reportedOverlapPairs.add(pairKey);
                errors.push({
                  code: 'FLOOR_OVERLAP',
                  entityId: entity.instanceId,
                  message: `Floor entity "${entity.instanceId}" overlaps with "${existingId}" at grid cell (${x}, ${z}).`,
                });
              }
            } else {
              cellMap.set(cellKey, entity.instanceId);
            }
          }
        }
      }
    }
  }

  // 5b. Validate SecretNote targetId referential integrity.
  for (const note of room.secretNotes) {
    if (note.unlockCondition === 'on_unpack') {
      const targetEntity =
        note.targetId !== undefined ? entitiesById.get(note.targetId) : undefined;
      const targetItem = targetEntity
        ? catalog[targetEntity.catalogItemId]
        : undefined;
      if (!targetEntity || targetItem?.category !== 'box') {
        errors.push({
          code: 'INVALID_SECRET_NOTE_TARGET',
          message: `Secret note "${note.id}" (on_unpack) references invalid box targetId "${note.targetId ?? ''}".`,
        });
      }
    } else if (note.unlockCondition === 'on_clean_zone') {
      if (note.targetId === undefined || !seenZoneIds.has(note.targetId)) {
        errors.push({
          code: 'INVALID_SECRET_NOTE_TARGET',
          message: `Secret note "${note.id}" (on_clean_zone) references missing cleanable zone "${note.targetId ?? ''}".`,
        });
      }
    }
  }

  // 5c. Validate vertical clearance between non-blocker wall items and tall adjacent floor furniture.
  for (const wallRec of placedWallRecords) {
    if (wallRec.isRemovableBlocker) {
      continue;
    }
    const wallMount = wallRec.entity.mountType;
    for (const floorEntity of room.initialEntities) {
      if (floorEntity.mountType !== 'floor') {
        continue;
      }
      const floorItem = catalog[floorEntity.catalogItemId];
      if (!floorItem || !floorItem.blocksPlacement) {
        continue;
      }
      const rot = getRotatedFootprint(floorItem.footprint, floorEntity.rotation);
      const minX = floorEntity.gridX;
      const maxX = floorEntity.gridX + rot.width - 1;
      const minZ = floorEntity.gridZ;
      const maxZ = floorEntity.gridZ + rot.depth - 1;
      let edgeHMin = -1;
      let edgeHMax = -2;
      if (wallMount === 'wall_north' && minZ === 0) {
        edgeHMin = minX;
        edgeHMax = maxX;
      } else if (wallMount === 'wall_south' && maxZ === room.gridDepth - 1) {
        edgeHMin = minX;
        edgeHMax = maxX;
      } else if (wallMount === 'wall_west' && minX === 0) {
        edgeHMin = minZ;
        edgeHMax = maxZ;
      } else if (wallMount === 'wall_east' && maxX === room.gridWidth - 1) {
        edgeHMin = minZ;
        edgeHMax = maxZ;
      }
      if (
        edgeHMin <= edgeHMax &&
        wallRec.hMin <= edgeHMax &&
        wallRec.hMax >= edgeHMin &&
        wallRec.vMin < floorItem.footprint.heightMeters - 1e-6 &&
        wallRec.vMax > 1e-6
      ) {
        errors.push({
          code: 'WALL_OVERLAP',
          entityId: wallRec.entity.instanceId,
          surfaceId: wallMount as SurfaceId,
          message: `Wall entity "${wallRec.entity.instanceId}" conflicts vertically with tall floor entity "${floorEntity.instanceId}".`,
        });
      }
    }
  }

  // 6. Pass 2 over entities: validate parentInstanceId stacking, cycles, containment, and sibling overlap.
  const occupiedSurfaceTopByParent = new Map<string, Map<string, string>>();
  const reportedSurfaceTopPairs = new Set<string>();

  for (const entity of room.initialEntities) {
    if (entity.mountType === 'surface_top' && entity.parentInstanceId === undefined) {
      errors.push({
        code: 'SURFACE_TOP_MISSING_PARENT',
        entityId: entity.instanceId,
        message: `Surface-top entity "${entity.instanceId}" must declare a parentInstanceId.`,
      });
      continue;
    }

    if (entity.parentInstanceId === undefined) {
      continue;
    }

    if (entity.parentInstanceId === entity.instanceId) {
      errors.push({
        code: 'INVALID_PARENT_STACKING',
        entityId: entity.instanceId,
        message: `Entity "${entity.instanceId}" cannot reference itself as parentInstanceId.`,
      });
      continue;
    }

    const parent = entitiesById.get(entity.parentInstanceId);
    if (!parent) {
      errors.push({
        code: 'MISSING_PARENT_ENTITY',
        entityId: entity.instanceId,
        message: `Entity "${entity.instanceId}" references missing parent entity "${entity.parentInstanceId}".`,
      });
      continue;
    }

    // Cycle detection (A -> B -> ... -> A)
    const visitedAncestors = new Set<string>([entity.instanceId]);
    let cursor: RoomEntitySpawn | undefined = parent;
    let hasCycle = false;
    while (cursor !== undefined) {
      if (visitedAncestors.has(cursor.instanceId)) {
        hasCycle = true;
        break;
      }
      visitedAncestors.add(cursor.instanceId);
      cursor =
        cursor.parentInstanceId !== undefined
          ? entitiesById.get(cursor.parentInstanceId)
          : undefined;
    }
    if (hasCycle) {
      errors.push({
        code: 'INVALID_PARENT_STACKING',
        entityId: entity.instanceId,
        message: `Entity "${entity.instanceId}" participates in a cyclic parentInstanceId hierarchy.`,
      });
      continue;
    }

    const parentCatalog = catalog[parent.catalogItemId];
    if (parentCatalog && !parentCatalog.canStackOnTop) {
      errors.push({
        code: 'INVALID_PARENT_STACKING',
        entityId: entity.instanceId,
        message: `Entity "${entity.instanceId}" cannot stack on "${parent.instanceId}" because catalog item "${parent.catalogItemId}" has canStackOnTop=false.`,
      });
    }

    const entityCatalog = catalog[entity.catalogItemId];
    if (parentCatalog && entityCatalog && !isWallMountType(parent.mountType)) {
      const parentRot = getRotatedFootprint(
        parentCatalog.footprint,
        parent.rotation,
      );
      const childRot = getRotatedFootprint(
        entityCatalog.footprint,
        entity.rotation,
      );
      const parentMinX = parent.gridX;
      const parentMaxX = parent.gridX + parentRot.width - 1;
      const parentMinZ = parent.gridZ;
      const parentMaxZ = parent.gridZ + parentRot.depth - 1;
      const childMinX = entity.gridX;
      const childMaxX = entity.gridX + childRot.width - 1;
      const childMinZ = entity.gridZ;
      const childMaxZ = entity.gridZ + childRot.depth - 1;

      if (
        childMinX < parentMinX ||
        childMaxX > parentMaxX ||
        childMinZ < parentMinZ ||
        childMaxZ > parentMaxZ
      ) {
        errors.push({
          code: 'PARENT_FOOTPRINT_EXCEEDED',
          entityId: entity.instanceId,
          message: `Surface-top entity "${entity.instanceId}" extends outside parent "${parent.instanceId}" footprint.`,
        });
      }

      if (entityCatalog.blocksPlacement) {
        let parentCells = occupiedSurfaceTopByParent.get(parent.instanceId);
        if (!parentCells) {
          parentCells = new Map<string, string>();
          occupiedSurfaceTopByParent.set(parent.instanceId, parentCells);
        }
        for (let x = childMinX; x <= childMaxX; x++) {
          for (let z = childMinZ; z <= childMaxZ; z++) {
            const key = `${x},${z}`;
            const otherId = parentCells.get(key);
            if (otherId !== undefined && otherId !== entity.instanceId) {
              const pairKey =
                otherId < entity.instanceId
                  ? `${parent.instanceId}|${otherId}|${entity.instanceId}`
                  : `${parent.instanceId}|${entity.instanceId}|${otherId}`;
              if (!reportedSurfaceTopPairs.has(pairKey)) {
                reportedSurfaceTopPairs.add(pairKey);
                errors.push({
                  code: 'SURFACE_TOP_OVERLAP',
                  entityId: entity.instanceId,
                  message: `Surface-top entity "${entity.instanceId}" overlaps sibling "${otherId}" on "${parent.instanceId}".`,
                });
              }
            } else {
              parentCells.set(key, entity.instanceId);
            }
          }
        }
      }
    }
  }

  // 6b. Validate progressWeights consistency with actual required task categories.
  const taskCounts = {
    trash: room.initialEntities.filter(
      (e) => catalog[e.catalogItemId]?.removableWith === 'trash_bag',
    ).length,
    fixtures: room.initialEntities.filter(
      (e) => catalog[e.catalogItemId]?.removableWith === 'crowbar',
    ).length,
    cleaning: room.cleanableZones.filter(
      (z) => z.required && z.kind === 'dirt_stain',
    ).length,
    painting: room.cleanableZones.filter(
      (z) => z.required && z.kind === 'wall_paint',
    ).length,
    unpacking: room.initialEntities.filter(
      (e) =>
        catalog[e.catalogItemId]?.category === 'box' &&
        (e.containsItemIds?.length ?? 0) > 0,
    ).length,
  };
  for (const key of [
    'trash',
    'fixtures',
    'cleaning',
    'painting',
    'unpacking',
  ] as const) {
    const count = taskCounts[key];
    const weight = room.progressWeights[key];
    if (count > 0 && weight <= 0) {
      errors.push({
        code: 'INVALID_PROGRESS_WEIGHTS',
        message: `Room "${room.id}" has ${count} required "${key}" task(s) but progressWeights.${key} is 0.`,
      });
    } else if (count === 0 && weight > 0) {
      errors.push({
        code: 'INVALID_PROGRESS_WEIGHTS',
        message: `Room "${room.id}" has 0 required "${key}" tasks but progressWeights.${key} is ${weight}.`,
      });
    }
  }

  // 7. Validate required floor dirt stains are not buried under permanent starter furniture or rugs.
  const permanentFloorEntities: Array<{
    entity: RoomEntitySpawn;
    u0: number;
    v0: number;
    u1: number;
    v1: number;
  }> = [];
  for (const entity of room.initialEntities) {
    if (entity.mountType !== 'floor') {
      continue;
    }
    const item = catalog[entity.catalogItemId];
    if (!item || item.removableWith !== null || item.category === 'box') {
      continue;
    }
    const rotated = getRotatedFootprint(item.footprint, entity.rotation);
    permanentFloorEntities.push({
      entity,
      u0: entity.gridX / room.gridWidth,
      v0: entity.gridZ / room.gridDepth,
      u1: (entity.gridX + rotated.width) / room.gridWidth,
      v1: (entity.gridZ + rotated.depth) / room.gridDepth,
    });
  }

  for (const zone of room.cleanableZones) {
    if (
      !zone.required ||
      zone.surfaceId !== 'floor' ||
      zone.kind !== 'dirt_stain'
    ) {
      continue;
    }
    const zoneArea =
      (zone.bounds.u1 - zone.bounds.u0) * (zone.bounds.v1 - zone.bounds.v0);
    if (zoneArea <= 0) {
      continue;
    }
    for (const floorEnt of permanentFloorEntities) {
      const overlapU =
        Math.min(zone.bounds.u1, floorEnt.u1) -
        Math.max(zone.bounds.u0, floorEnt.u0);
      const overlapV =
        Math.min(zone.bounds.v1, floorEnt.v1) -
        Math.max(zone.bounds.v0, floorEnt.v0);
      if (overlapU <= 0 || overlapV <= 0) {
        continue;
      }
      const overlapRatio = (overlapU * overlapV) / zoneArea;
      if (overlapRatio > 0.1) {
        errors.push({
          code: 'STAIN_OCCLUDED_BY_ENTITY',
          zoneId: zone.id,
          entityId: floorEnt.entity.instanceId,
          surfaceId: 'floor',
          message: `Required floor stain "${zone.id}" is ${Math.round(overlapRatio * 100)}% occluded underneath starter entity "${floorEnt.entity.instanceId}".`,
        });
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}
