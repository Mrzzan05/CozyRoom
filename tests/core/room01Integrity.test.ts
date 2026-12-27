import { describe, expect, it } from 'vitest';
import {
  BASE_CATALOG,
  BASE_CATALOG_ITEMS,
  PAINT_SWATCHES,
  ROOM_01_ATTIC_NOOK,
  ROOM_02_SUNROOM_STUDIO,
  ROOM_REGISTRY,
  getCatalogItemById,
  getRoomById,
} from '../../src/content';
import { validateRoomIntegrity, type RoomDefinition } from '../../src/core';

function cloneRoom(room: RoomDefinition): RoomDefinition {
  return structuredClone(room);
}

describe('Room 01 (Cozy Attic Nook) content & referential integrity', () => {
  it('passes validateRoomIntegrity with zero errors against BASE_CATALOG', () => {
    const report = validateRoomIntegrity(ROOM_01_ATTIC_NOOK, BASE_CATALOG);
    expect(report.errors).toEqual([]);
    expect(report.valid).toBe(true);
  });

  it('matches Room 01 specification dimensions, registry helpers, and content richness', () => {
    expect(BASE_CATALOG_ITEMS.length).toBeGreaterThanOrEqual(20);
    expect(ROOM_01_ATTIC_NOOK.id).toBe('room_01_attic_nook');
    expect(ROOM_01_ATTIC_NOOK.gridWidth).toBe(16);
    expect(ROOM_01_ATTIC_NOOK.gridDepth).toBe(16);
    expect(ROOM_01_ATTIC_NOOK.wallHeightMeters).toBe(2.8);
    expect(ROOM_01_ATTIC_NOOK.cellSizeMeters).toBe(0.25);

    expect(getRoomById('room_01_attic_nook')).toBe(ROOM_01_ATTIC_NOOK);
    expect(ROOM_REGISTRY['room_01_attic_nook']).toBe(ROOM_01_ATTIC_NOOK);
    expect(getRoomById('nonexistent_room')).toBeUndefined();
    expect(getRoomById('toString')).toBeUndefined();

    expect(getCatalogItemById('desk_oak')?.canStackOnTop).toBe(true);
    expect(getCatalogItemById('rug_woven_warm')?.blocksPlacement).toBe(false);
    expect(getCatalogItemById('unknown_item')).toBeUndefined();
    expect(getCatalogItemById('constructor')).toBeUndefined();

    const dirtZones = ROOM_01_ATTIC_NOOK.cleanableZones.filter(
      (z) => z.kind === 'dirt_stain',
    );
    const paintZones = ROOM_01_ATTIC_NOOK.cleanableZones.filter(
      (z) => z.kind === 'wall_paint',
    );
    expect(dirtZones.length).toBeGreaterThanOrEqual(2);
    expect(paintZones.length).toBeGreaterThanOrEqual(2);
    expect(ROOM_01_ATTIC_NOOK.secretNotes.length).toBeGreaterThanOrEqual(1);

    // Wall paint zones must cover the full visible wall above the baseboard using full_wall pattern.
    for (const paintZone of paintZones) {
      expect(paintZone.pattern).toBe('full_wall');
      expect(paintZone.bounds.u0).toBe(0);
      expect(paintZone.bounds.u1).toBe(1);
      expect(paintZone.bounds.v1).toBe(1);
      expect(paintZone.bounds.v0).toBeLessThanOrEqual(0.05);
    }

    // Room 01 declares its North attic window opening explicitly.
    expect(ROOM_01_ATTIC_NOOK.wallOpenings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          wallId: 'wall_north',
          gridStart: 7,
          widthCells: 4,
        }),
      ]),
    );
  });
});

describe('validateRoomIntegrity negative cases', () => {
  it('detects required floor stains occluded underneath permanent starter furniture or rugs', () => {
    const room = cloneRoom(ROOM_01_ATTIC_NOOK);
    // Deliberately bury a stain directly under rug_center (gridX: 4..10, gridZ: 6..10 => u: 0.25..0.6875, v: 0.375..0.6875).
    room.cleanableZones.push({
      id: 'zone_buried_under_rug',
      surfaceId: 'floor',
      kind: 'dirt_stain',
      bounds: { u0: 0.3, v0: 0.4, u1: 0.65, v1: 0.65 },
      maskResolution: 64,
      pattern: 'spill',
      completionThreshold: 0.95,
      required: true,
    });

    const report = validateRoomIntegrity(room, BASE_CATALOG);
    expect(report.valid).toBe(false);
    expect(
      report.errors.some(
        (e) =>
          e.code === 'STAIN_OCCLUDED_BY_ENTITY' &&
          e.zoneId === 'zone_buried_under_rug',
      ),
    ).toBe(true);
  });

  it('detects out-of-bounds wall openings and wall art spawned over a window opening', () => {
    const room = cloneRoom(ROOM_01_ATTIC_NOOK);
    room.wallOpenings.push({
      id: 'bad_window_oob',
      wallId: 'wall_west',
      kind: 'window',
      gridStart: 14,
      widthCells: 5, // exceeds gridDepth 16
      elevationMeters: 1.0,
      heightMeters: 1.0,
    });
    room.initialEntities.push({
      instanceId: 'art_on_window',
      catalogItemId: 'frame_photo_small',
      mountType: 'wall_north',
      gridX: 8,
      gridZ: 0,
      wallElevationMeters: 1.3,
      rotation: 0,
    });

    const report = validateRoomIntegrity(room, BASE_CATALOG);
    expect(report.valid).toBe(false);
    expect(
      report.errors.some((e) => e.code === 'WALL_OPENING_OUT_OF_BOUNDS'),
    ).toBe(true);
    expect(
      report.errors.some(
        (e) =>
          e.code === 'WALL_ENTITY_OVERLAPS_OPENING' &&
          e.entityId === 'art_on_window',
      ),
    ).toBe(true);
  });
  it('detects overlapping blocking floor entities', () => {
    const room = cloneRoom(ROOM_01_ATTIC_NOOK);
    room.initialEntities.push({
      instanceId: 'overlapping_chair',
      catalogItemId: 'armchair_mustard',
      mountType: 'floor',
      gridX: 2,
      gridZ: 1, // overlaps desk_main at x:[1..5], z:[0..2]
      rotation: 0,
    });

    const report = validateRoomIntegrity(room, BASE_CATALOG);
    expect(report.valid).toBe(false);
    expect(report.errors.some((e) => e.code === 'FLOOR_OVERLAP')).toBe(true);
  });

  it('detects out-of-bounds rotated furniture footprints', () => {
    const room = cloneRoom(ROOM_01_ATTIC_NOOK);
    // desk_oak is 5x3; rotated 90deg -> width=3, depth=5.
    // At gridX=13, gridZ=12 -> x:[13..15] OK, z:[12..16] OUT OF BOUNDS (17 > 16).
    room.initialEntities.push({
      instanceId: 'desk_out_of_bounds_rot',
      catalogItemId: 'desk_oak',
      mountType: 'floor',
      gridX: 13,
      gridZ: 12,
      rotation: 90,
    });

    const report = validateRoomIntegrity(room, BASE_CATALOG);
    expect(report.valid).toBe(false);
    expect(
      report.errors.some(
        (e) =>
          e.code === 'OUT_OF_BOUNDS' &&
          e.entityId === 'desk_out_of_bounds_rot',
      ),
    ).toBe(true);
  });

  it('detects missing catalogItemId and missing containsItemIds references', () => {
    const room = cloneRoom(ROOM_01_ATTIC_NOOK);
    room.initialEntities.push(
      {
        instanceId: 'ghost_entity',
        catalogItemId: 'does_not_exist_item',
        mountType: 'floor',
        gridX: 15,
        gridZ: 15,
        rotation: 0,
      },
      {
        instanceId: 'bad_box',
        catalogItemId: 'box_decor_small',
        mountType: 'floor',
        gridX: 14,
        gridZ: 11,
        rotation: 0,
        containsItemIds: ['mug_ceramic', 'phantom_decor'],
      },
    );

    const report = validateRoomIntegrity(room, BASE_CATALOG);
    expect(report.valid).toBe(false);
    expect(
      report.errors.some(
        (e) =>
          e.code === 'MISSING_CATALOG_ITEM' && e.entityId === 'ghost_entity',
      ),
    ).toBe(true);
    expect(
      report.errors.some(
        (e) =>
          e.code === 'MISSING_CONTAINED_CATALOG_ITEM' &&
          e.entityId === 'bad_box',
      ),
    ).toBe(true);
  });

  it('detects duplicate instanceIds', () => {
    const room = cloneRoom(ROOM_01_ATTIC_NOOK);
    room.initialEntities.push({
      instanceId: 'desk_main',
      catalogItemId: 'mug_ceramic',
      mountType: 'surface_top',
      parentInstanceId: 'side_table_nook',
      gridX: 1,
      gridZ: 10,
      rotation: 0,
    });

    const report = validateRoomIntegrity(room, BASE_CATALOG);
    expect(report.valid).toBe(false);
    expect(report.errors.some((e) => e.code === 'DUPLICATE_INSTANCE_ID')).toBe(
      true,
    );
  });

  it('detects invalid parentInstanceId (missing parent and non-stackable parent)', () => {
    const room = cloneRoom(ROOM_01_ATTIC_NOOK);
    room.initialEntities.push(
      {
        instanceId: 'lamp_orphan',
        catalogItemId: 'lamp_desk_warm',
        mountType: 'surface_top',
        parentInstanceId: 'no_such_table',
        gridX: 0,
        gridZ: 0,
        rotation: 0,
      },
      {
        instanceId: 'mug_on_chair',
        catalogItemId: 'mug_ceramic',
        mountType: 'surface_top',
        parentInstanceId: 'armchair_reading', // armchair_mustard has canStackOnTop=false
        gridX: 3,
        gridZ: 9,
        rotation: 0,
      },
      {
        instanceId: 'mug_floating',
        catalogItemId: 'mug_ceramic',
        mountType: 'surface_top',
        gridX: 5,
        gridZ: 5,
        rotation: 0,
      },
    );

    const report = validateRoomIntegrity(room, BASE_CATALOG);
    expect(report.valid).toBe(false);
    expect(
      report.errors.some(
        (e) =>
          e.code === 'MISSING_PARENT_ENTITY' && e.entityId === 'lamp_orphan',
      ),
    ).toBe(true);
    expect(
      report.errors.some(
        (e) =>
          e.code === 'INVALID_PARENT_STACKING' && e.entityId === 'mug_on_chair',
      ),
    ).toBe(true);
    expect(
      report.errors.some(
        (e) =>
          e.code === 'SURFACE_TOP_MISSING_PARENT' &&
          e.entityId === 'mug_floating',
      ),
    ).toBe(true);
  });

  it('detects cleanable zone surface mismatches, missing surfaces, and invalid weights', () => {
    const room = cloneRoom(ROOM_01_ATTIC_NOOK);
    room.surfaces = room.surfaces.filter((s) => s.id !== 'wall_south');
    room.cleanableZones.push(
      {
        id: 'zone_missing_surface',
        surfaceId: 'wall_south',
        kind: 'wall_paint',
        bounds: { u0: 0.1, v0: 0.1, u1: 0.5, v1: 0.5 },
        maskResolution: 64,
        pattern: 'full_wall',
        completionThreshold: 0.95,
        required: true,
      },
      {
        id: 'zone_paint_on_floor',
        surfaceId: 'floor', // paintable=false
        kind: 'wall_paint',
        bounds: { u0: 0.1, v0: 0.1, u1: 0.4, v1: 0.4 },
        maskResolution: 64,
        pattern: 'wall_peel',
        completionThreshold: 0.95,
        required: true,
      },
    );
    room.progressWeights.trash = 0.5; // sum becomes 1.3

    const report = validateRoomIntegrity(room, BASE_CATALOG);
    expect(report.valid).toBe(false);
    expect(
      report.errors.some(
        (e) =>
          e.code === 'MISSING_ZONE_SURFACE' &&
          e.zoneId === 'zone_missing_surface',
      ),
    ).toBe(true);
    expect(
      report.errors.some(
        (e) =>
          e.code === 'INCOMPATIBLE_ZONE_SURFACE' &&
          e.zoneId === 'zone_paint_on_floor',
      ),
    ).toBe(true);
    expect(
      report.errors.some((e) => e.code === 'INVALID_PROGRESS_WEIGHTS'),
    ).toBe(true);
  });

  it('validates wall_west / wall_east axes accurately and rejects misaligned wall orthogonal coordinates', () => {
    // Out-of-bounds wall_west frame (width 3 at gridZ=14 -> spans z:14..16, exceeding gridDepth 16).
    const roomWestOob = cloneRoom(ROOM_01_ATTIC_NOOK);
    roomWestOob.initialEntities.push({
      instanceId: 'west_frame_oob',
      catalogItemId: 'frame_art_large',
      mountType: 'wall_west',
      gridX: 0,
      gridZ: 14,
      wallElevationMeters: 1.2,
      rotation: 0,
    });
    const westReport = validateRoomIntegrity(roomWestOob, BASE_CATALOG);
    expect(westReport.valid).toBe(false);
    expect(
      westReport.errors.some(
        (e) => e.code === 'OUT_OF_BOUNDS' && e.entityId === 'west_frame_oob',
      ),
    ).toBe(true);

    // Valid wall_east frame (width 3 at gridX=15, gridZ=4 -> spans z:4..6 inside 16) MUST pass!
    const roomEastValid = cloneRoom(ROOM_01_ATTIC_NOOK);
    roomEastValid.initialEntities.push({
      instanceId: 'east_frame_ok',
      catalogItemId: 'frame_art_large',
      mountType: 'wall_east',
      gridX: 15,
      gridZ: 4,
      wallElevationMeters: 1.4,
      rotation: 0,
    });
    const eastReport = validateRoomIntegrity(roomEastValid, BASE_CATALOG);
    expect(eastReport).toEqual({ valid: true, errors: [] });

    // Misaligned wall_north frame at gridZ=5 must fail OUT_OF_BOUNDS.
    const roomMisaligned = cloneRoom(ROOM_01_ATTIC_NOOK);
    roomMisaligned.initialEntities.push({
      instanceId: 'north_misaligned',
      catalogItemId: 'frame_photo_small',
      mountType: 'wall_north',
      gridX: 2,
      gridZ: 5,
      wallElevationMeters: 1.4,
      rotation: 0,
    });
    const misalignedReport = validateRoomIntegrity(roomMisaligned, BASE_CATALOG);
    expect(misalignedReport.valid).toBe(false);
    expect(
      misalignedReport.errors.some(
        (e) => e.code === 'OUT_OF_BOUNDS' && e.entityId === 'north_misaligned',
      ),
    ).toBe(true);
  });

  it('catches mount mismatches, wall overlaps, surface_top bounds/sibling overlaps, parenting cycles, note targets, opening overlaps, empty boxes, and weight/task mismatches', () => {
    const room = cloneRoom(ROOM_01_ATTIC_NOOK);

    // 1. Mount mismatch: floor desk placed on wall_north
    room.initialEntities.push({
      instanceId: 'desk_on_wall',
      catalogItemId: 'desk_oak',
      mountType: 'wall_north',
      gridX: 1,
      gridZ: 0,
      wallElevationMeters: 1.0,
      rotation: 0,
    });

    // 2. Wall-to-wall overlap on wall_west
    room.initialEntities.push(
      {
        instanceId: 'wall_art_a',
        catalogItemId: 'frame_art_large',
        mountType: 'wall_west',
        gridX: 0,
        gridZ: 10,
        wallElevationMeters: 1.2,
        rotation: 0,
      },
      {
        instanceId: 'wall_art_b',
        catalogItemId: 'frame_photo_small',
        mountType: 'wall_west',
        gridX: 0,
        gridZ: 11,
        wallElevationMeters: 1.4,
        rotation: 0,
      },
    );

    // 3. Surface-top child exceeding parent footprint + colliding with sibling lamp_desk_starter at (1, 0)
    room.initialEntities.push(
      {
        instanceId: 'mug_overhang',
        catalogItemId: 'mug_ceramic',
        mountType: 'surface_top',
        parentInstanceId: 'desk_main',
        gridX: 7,
        gridZ: 0,
        rotation: 0,
      },
      {
        instanceId: 'mug_on_lamp',
        catalogItemId: 'mug_ceramic',
        mountType: 'surface_top',
        parentInstanceId: 'desk_main',
        gridX: 1,
        gridZ: 0,
        rotation: 0,
      },
    );

    // 4. Parenting cycle A -> B -> A
    const cycleCatalog = {
      ...BASE_CATALOG,
      stackable_box: {
        ...BASE_CATALOG['books_stack']!,
        id: 'stackable_box',
        canStackOnTop: true,
        surfaceTopHeightMeters: 0.1,
      },
    };
    room.initialEntities.push(
      {
        instanceId: 'cycle_a',
        catalogItemId: 'stackable_box',
        mountType: 'surface_top',
        parentInstanceId: 'cycle_b',
        gridX: 2,
        gridZ: 1,
        rotation: 0,
      },
      {
        instanceId: 'cycle_b',
        catalogItemId: 'stackable_box',
        mountType: 'surface_top',
        parentInstanceId: 'cycle_a',
        gridX: 2,
        gridZ: 1,
        rotation: 0,
      },
    );

    // 5. Invalid SecretNote targetId
    room.secretNotes.push({
      id: 'note_broken_target',
      title: 'Broken',
      body: 'Points nowhere.',
      unlockCondition: 'on_clean_zone',
      targetId: 'nonexistent_zone_id',
    });

    // 6. Overlapping wall openings
    room.wallOpenings.push({
      id: 'window_overlap_north',
      wallId: 'wall_north',
      kind: 'window',
      gridStart: 9,
      widthCells: 3,
      elevationMeters: 1.2,
      heightMeters: 0.8,
    });

    // 7. Empty unpackable box
    room.initialEntities.push({
      instanceId: 'box_empty_bad',
      catalogItemId: 'box_decor_small',
      mountType: 'floor',
      gridX: 14,
      gridZ: 11,
      rotation: 0,
      containsItemIds: [],
    });

    // 8. Active category with weight 0
    room.progressWeights = {
      trash: 0,
      fixtures: 0.35,
      cleaning: 0.3,
      painting: 0.25,
      unpacking: 0.1,
    };

    const report = validateRoomIntegrity(room, cycleCatalog);
    expect(report.valid).toBe(false);
    const codes = new Set(report.errors.map((e) => e.code));
    expect(codes.has('MOUNT_MISMATCH')).toBe(true);
    expect(codes.has('WALL_OVERLAP')).toBe(true);
    expect(codes.has('PARENT_FOOTPRINT_EXCEEDED')).toBe(true);
    expect(codes.has('SURFACE_TOP_OVERLAP')).toBe(true);
    expect(codes.has('INVALID_PARENT_STACKING')).toBe(true);
    expect(codes.has('INVALID_SECRET_NOTE_TARGET')).toBe(true);
    expect(codes.has('WALL_OPENING_OVERLAP')).toBe(true);
    expect(codes.has('EMPTY_UNPACKABLE_BOX')).toBe(true);
    expect(codes.has('INVALID_PROGRESS_WEIGHTS')).toBe(true);
  });

  it('deep-freezes static content definitions and enforces blocking dust bunnies', () => {
    expect(Object.isFrozen(ROOM_01_ATTIC_NOOK)).toBe(true);
    expect(Object.isFrozen(ROOM_01_ATTIC_NOOK.initialEntities)).toBe(true);
    expect(Object.isFrozen(ROOM_01_ATTIC_NOOK.initialEntities[0])).toBe(true);
    expect(Object.isFrozen(ROOM_02_SUNROOM_STUDIO)).toBe(true);
    expect(Object.isFrozen(BASE_CATALOG['desk_oak']?.footprint)).toBe(true);
    expect(Object.isFrozen(PAINT_SWATCHES[0])).toBe(true);
    expect(BASE_CATALOG['trash_dust_bunny']?.blocksPlacement).toBe(true);
  });
});
