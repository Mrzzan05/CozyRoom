import { describe, expect, it } from 'vitest';
import { BASE_CATALOG, ROOM_01_ATTIC_NOOK } from '../../src/content';
import {
  findFirstAvailableFloorSpot,
  getChildEntities,
  getEntityFootprintCells,
  gridToWorldCenter,
  validateEntityPlacement,
  worldToGridCell,
  type RoomEntitySpawn,
} from '../../src/core';

describe('Spatial Grid & Coordinate Helpers (corner-origin)', () => {
  it('round-trips gridToWorldCenter and worldToGridCell across corners and center cells', () => {
    const sampleCells = [
      { x: 0, z: 0 },
      { x: 15, z: 0 },
      { x: 0, z: 15 },
      { x: 15, z: 15 },
      { x: 7, z: 8 },
    ];

    for (const cell of sampleCells) {
      const world = gridToWorldCenter(cell.x, cell.z, 1, 1, ROOM_01_ATTIC_NOOK);
      expect(worldToGridCell(world.x, world.z, ROOM_01_ATTIC_NOOK)).toEqual(
        cell,
      );
    }

    // Room 01 is 16x16 * 0.25m = 4.0m x 4.0m with corner-origin at (0, 0).
    expect(gridToWorldCenter(0, 0, 1, 1, ROOM_01_ATTIC_NOOK)).toEqual({
      x: 0.125,
      z: 0.125,
    });
    expect(gridToWorldCenter(0, 0, 16, 16, ROOM_01_ATTIC_NOOK)).toEqual({
      x: 2.0,
      z: 2.0,
    });
    // desk_oak (5x3) at (1, 0) spans x:[0.25, 1.50] (center 0.875), z:[0.0, 0.75] (center 0.375).
    expect(gridToWorldCenter(1, 0, 5, 3, ROOM_01_ATTIC_NOOK)).toEqual({
      x: 0.875,
      z: 0.375,
    });
  });

  it('computes rotated inclusive footprint cells accurately', () => {
    const desk = BASE_CATALOG['desk_oak'];
    if (!desk) {
      throw new Error('Expected desk_oak in BASE_CATALOG');
    }

    const unrotated = getEntityFootprintCells(
      {
        instanceId: 'd0',
        catalogItemId: 'desk_oak',
        mountType: 'floor',
        gridX: 2,
        gridZ: 3,
        rotation: 0,
      },
      desk,
    );
    expect(unrotated).toEqual({
      width: 5,
      depth: 3,
      minX: 2,
      minZ: 3,
      maxX: 6,
      maxZ: 5,
    });

    const rotated90 = getEntityFootprintCells(
      {
        instanceId: 'd90',
        catalogItemId: 'desk_oak',
        mountType: 'floor',
        gridX: 2,
        gridZ: 3,
        rotation: 90,
      },
      desk,
    );
    expect(rotated90).toEqual({
      width: 3,
      depth: 5,
      minX: 2,
      minZ: 3,
      maxX: 4,
      maxZ: 7,
    });
  });
});

describe('validateEntityPlacement', () => {
  it('validates every initial starter entity in room_01_attic_nook cleanly', () => {
    for (const entity of ROOM_01_ATTIC_NOOK.initialEntities) {
      const result = validateEntityPlacement(
        entity,
        ROOM_01_ATTIC_NOOK.initialEntities,
        BASE_CATALOG,
        ROOM_01_ATTIC_NOOK,
      );
      expect(result, `Entity "${entity.instanceId}" failed placement`).toEqual({
        ok: true,
      });
    }
  });

  it('rejects unknown catalog items, mount mismatches, and out-of-bounds rotated footprints', () => {
    const unknown = validateEntityPlacement(
      {
        instanceId: 'bad_cat',
        catalogItemId: 'missing_item',
        mountType: 'floor',
        gridX: 0,
        gridZ: 0,
        rotation: 0,
      },
      [],
      BASE_CATALOG,
      ROOM_01_ATTIC_NOOK,
    );
    expect(unknown).toMatchObject({ ok: false, code: 'UNKNOWN_CATALOG_ITEM' });

    const mountMismatch = validateEntityPlacement(
      {
        instanceId: 'mug_on_floor',
        catalogItemId: 'mug_ceramic',
        mountType: 'floor',
        gridX: 5,
        gridZ: 5,
        rotation: 0,
      },
      [],
      BASE_CATALOG,
      ROOM_01_ATTIC_NOOK,
    );
    expect(mountMismatch).toMatchObject({ ok: false, code: 'MOUNT_MISMATCH' });

    // desk_oak is 5x3; rotated 270deg -> 3x5. At gridZ=12 -> z:[12..16] out of [0..15].
    const rotatedOob = validateEntityPlacement(
      {
        instanceId: 'desk_oob',
        catalogItemId: 'desk_oak',
        mountType: 'floor',
        gridX: 5,
        gridZ: 12,
        rotation: 270,
      },
      [],
      BASE_CATALOG,
      ROOM_01_ATTIC_NOOK,
    );
    expect(rotatedOob).toMatchObject({ ok: false, code: 'OUT_OF_BOUNDS' });
  });

  it('rejects blocking floor collisions while allowing furniture over rugs and rugs under furniture', () => {
    const existing: RoomEntitySpawn[] = [
      {
        instanceId: 'rug_1',
        catalogItemId: 'rug_woven_warm', // blocksPlacement = false, 7x5 at (4..10, 6..10)
        mountType: 'floor',
        gridX: 4,
        gridZ: 6,
        rotation: 0,
      },
      {
        instanceId: 'desk_1',
        catalogItemId: 'desk_oak', // blocksPlacement = true, 5x3 at (1..5, 0..2)
        mountType: 'floor',
        gridX: 1,
        gridZ: 0,
        rotation: 0,
      },
    ];

    // Chair placed on top of non-blocking rug -> allowed.
    const chairOnRug = validateEntityPlacement(
      {
        instanceId: 'chair_on_rug',
        catalogItemId: 'armchair_mustard',
        mountType: 'floor',
        gridX: 5,
        gridZ: 7,
        rotation: 0,
      },
      existing,
      BASE_CATALOG,
      ROOM_01_ATTIC_NOOK,
    );
    expect(chairOnRug).toEqual({ ok: true });

    // Rug placed underneath existing blocking desk -> allowed.
    const rugUnderDesk = validateEntityPlacement(
      {
        instanceId: 'rug_under_desk',
        catalogItemId: 'rug_woven_warm',
        mountType: 'floor',
        gridX: 0,
        gridZ: 0,
        rotation: 0,
      },
      existing,
      BASE_CATALOG,
      ROOM_01_ATTIC_NOOK,
    );
    expect(rugUnderDesk).toEqual({ ok: true });

    // Chair overlapping blocking desk -> rejected.
    const chairOnDesk = validateEntityPlacement(
      {
        instanceId: 'chair_on_desk',
        catalogItemId: 'armchair_mustard',
        mountType: 'floor',
        gridX: 3,
        gridZ: 1,
        rotation: 0,
      },
      existing,
      BASE_CATALOG,
      ROOM_01_ATTIC_NOOK,
    );
    expect(chairOnDesk).toMatchObject({ ok: false, code: 'CELL_OCCUPIED' });
  });

  it('allows moving an entity onto an overlapping part of its own previous footprint', () => {
    const deskMove: RoomEntitySpawn = {
      instanceId: 'desk_main',
      catalogItemId: 'desk_oak',
      mountType: 'floor',
      gridX: 2, // shifted +1 X from (1, 0), overlapping its own old footprint [2..5]
      gridZ: 0,
      rotation: 0,
    };

    const result = validateEntityPlacement(
      deskMove,
      ROOM_01_ATTIC_NOOK.initialEntities,
      BASE_CATALOG,
      ROOM_01_ATTIC_NOOK,
    );
    expect(result).toEqual({ ok: true });
  });

  it('enforces wall elevation bounds and same-wall 2D overlap rules', () => {
    const existing: RoomEntitySpawn[] = [
      {
        instanceId: 'frame_1',
        catalogItemId: 'frame_art_large', // width 3, heightMeters 0.75
        mountType: 'wall_west',
        gridX: 0,
        gridZ: 4,
        wallElevationMeters: 1.0, // spans z:[4..6], y:[1.0..1.75]
        rotation: 0,
      },
    ];

    // Exceeding ceiling height (2.2 + 0.75 = 2.95 > 2.8) -> rejected.
    const tooHigh = validateEntityPlacement(
      {
        instanceId: 'frame_high',
        catalogItemId: 'frame_art_large',
        mountType: 'wall_west',
        gridX: 0,
        gridZ: 9,
        wallElevationMeters: 2.2,
        rotation: 0,
      },
      existing,
      BASE_CATALOG,
      ROOM_01_ATTIC_NOOK,
    );
    expect(tooHigh).toMatchObject({
      ok: false,
      code: 'WALL_ELEVATION_OUT_OF_BOUNDS',
    });

    // Overlapping both horizontally and vertically on wall_west -> rejected.
    const overlapping = validateEntityPlacement(
      {
        instanceId: 'frame_overlap',
        catalogItemId: 'frame_photo_small', // width 2, heightMeters 0.45
        mountType: 'wall_west',
        gridX: 0,
        gridZ: 5,
        wallElevationMeters: 1.5, // overlaps y:[1.0..1.75] and z:[4..6]
        rotation: 0,
      },
      existing,
      BASE_CATALOG,
      ROOM_01_ATTIC_NOOK,
    );
    expect(overlapping).toMatchObject({ ok: false, code: 'WALL_OVERLAP' });

    // Same horizontal span but stacked cleanly above existing frame (y:[1.8..2.25]) -> allowed.
    const stackedAbove = validateEntityPlacement(
      {
        instanceId: 'frame_above',
        catalogItemId: 'frame_photo_small',
        mountType: 'wall_west',
        gridX: 0,
        gridZ: 5,
        wallElevationMeters: 1.8,
        rotation: 0,
      },
      existing,
      BASE_CATALOG,
      ROOM_01_ATTIC_NOOK,
    );
    expect(stackedAbove).toEqual({ ok: true });
  });

  it('forbids mounting wall art or shelves over architectural window openings while allowing window boards', () => {
    // Remove window planks so the glass opening at wall_north gridX:[7..10], y:[1.1..2.1] is exposed.
    const entitiesWithoutPlanks = ROOM_01_ATTIC_NOOK.initialEntities.filter(
      (e) => e.instanceId !== 'fixture_window_planks',
    );

    // Photo frame centered inside the North window glass -> must be rejected.
    const frameOnGlass = validateEntityPlacement(
      {
        instanceId: 'frame_over_window',
        catalogItemId: 'frame_photo_small', // width 2, height 0.45
        mountType: 'wall_north',
        gridX: 8,
        gridZ: 0,
        wallElevationMeters: 1.4,
        rotation: 0,
      },
      entitiesWithoutPlanks,
      BASE_CATALOG,
      ROOM_01_ATTIC_NOOK,
    );
    expect(frameOnGlass).toMatchObject({
      ok: false,
      code: 'WALL_OPENING_OVERLAP',
    });

    // Shelf partially clipping the left edge of the window opening -> must be rejected.
    const shelfClippingWindow = validateEntityPlacement(
      {
        instanceId: 'shelf_clipping_window',
        catalogItemId: 'shelf_wall_oak', // width 4 -> gridX:4..7 overlaps gridStart 7
        mountType: 'wall_north',
        gridX: 4,
        gridZ: 0,
        wallElevationMeters: 1.3,
        rotation: 0,
      },
      entitiesWithoutPlanks,
      BASE_CATALOG,
      ROOM_01_ATTIC_NOOK,
    );
    expect(shelfClippingWindow).toMatchObject({
      ok: false,
      code: 'WALL_OPENING_OVERLAP',
    });

    // Frame mounted cleanly beside the window on solid wall plaster (gridX: 3..4) -> allowed.
    const frameBesideWindow = validateEntityPlacement(
      {
        instanceId: 'frame_beside_window',
        catalogItemId: 'frame_photo_small',
        mountType: 'wall_north',
        gridX: 3,
        gridZ: 0,
        wallElevationMeters: 1.4,
        rotation: 0,
      },
      entitiesWithoutPlanks,
      BASE_CATALOG,
      ROOM_01_ATTIC_NOOK,
    );
    expect(frameBesideWindow).toEqual({ ok: true });

    // Frame mounted cleanly below the window sill (y: 0.4..0.85 < 1.1) -> allowed.
    const frameBelowWindow = validateEntityPlacement(
      {
        instanceId: 'frame_below_window',
        catalogItemId: 'frame_photo_small',
        mountType: 'wall_north',
        gridX: 8,
        gridZ: 0,
        wallElevationMeters: 0.4,
        rotation: 0,
      },
      entitiesWithoutPlanks,
      BASE_CATALOG,
      ROOM_01_ATTIC_NOOK,
    );
    expect(frameBelowWindow).toEqual({ ok: true });
  });

  it('validates surface_top parent stacking, footprint containment, and child queries', () => {
    const deskChildren = getChildEntities(
      'desk_main',
      ROOM_01_ATTIC_NOOK.initialEntities,
    );
    expect(deskChildren.map((c) => c.instanceId).sort()).toEqual([
      'lamp_desk_starter',
      'mug_desk_starter',
    ]);

    // Valid new decor placed on open cells of desk_main (x:[1..5], z:[0..2]).
    const validVinyl = validateEntityPlacement(
      {
        instanceId: 'vinyl_on_desk',
        catalogItemId: 'vinyl_player_retro', // 2x2
        mountType: 'surface_top',
        parentInstanceId: 'desk_main',
        gridX: 2,
        gridZ: 0,
        rotation: 0,
      },
      ROOM_01_ATTIC_NOOK.initialEntities,
      BASE_CATALOG,
      ROOM_01_ATTIC_NOOK,
    );
    expect(validVinyl).toEqual({ ok: true });

    // Missing parent -> INVALID_PARENT.
    const missingParent = validateEntityPlacement(
      {
        instanceId: 'mug_orphan',
        catalogItemId: 'mug_ceramic',
        mountType: 'surface_top',
        parentInstanceId: 'does_not_exist',
        gridX: 2,
        gridZ: 1,
        rotation: 0,
      },
      ROOM_01_ATTIC_NOOK.initialEntities,
      BASE_CATALOG,
      ROOM_01_ATTIC_NOOK,
    );
    expect(missingParent).toMatchObject({ ok: false, code: 'INVALID_PARENT' });

    // Non-stackable parent (armchair_reading) -> PARENT_NOT_STACKABLE.
    const onChair = validateEntityPlacement(
      {
        instanceId: 'mug_chair',
        catalogItemId: 'mug_ceramic',
        mountType: 'surface_top',
        parentInstanceId: 'armchair_reading',
        gridX: 3,
        gridZ: 9,
        rotation: 0,
      },
      ROOM_01_ATTIC_NOOK.initialEntities,
      BASE_CATALOG,
      ROOM_01_ATTIC_NOOK,
    );
    expect(onChair).toMatchObject({
      ok: false,
      code: 'PARENT_NOT_STACKABLE',
    });

    // Extending outside desk_main bounds -> PARENT_FOOTPRINT_EXCEEDED.
    const hangingOff = validateEntityPlacement(
      {
        instanceId: 'vinyl_overhang',
        catalogItemId: 'vinyl_player_retro', // 2x2 at (5, 1) -> x:[5..6] exceeds desk maxX=5
        mountType: 'surface_top',
        parentInstanceId: 'desk_main',
        gridX: 5,
        gridZ: 1,
        rotation: 0,
      },
      ROOM_01_ATTIC_NOOK.initialEntities,
      BASE_CATALOG,
      ROOM_01_ATTIC_NOOK,
    );
    expect(hangingOff).toMatchObject({
      ok: false,
      code: 'PARENT_FOOTPRINT_EXCEEDED',
    });

    // Overlapping sibling lamp_desk_starter at (1, 0) -> CELL_OCCUPIED.
    const onLamp = validateEntityPlacement(
      {
        instanceId: 'books_on_lamp',
        catalogItemId: 'books_stack',
        mountType: 'surface_top',
        parentInstanceId: 'desk_main',
        gridX: 1,
        gridZ: 0,
        rotation: 0,
      },
      ROOM_01_ATTIC_NOOK.initialEntities,
      BASE_CATALOG,
      ROOM_01_ATTIC_NOOK,
    );
    expect(onLamp).toMatchObject({ ok: false, code: 'CELL_OCCUPIED' });
  });

  it('rejects NaN, Infinity, non-integer grid coordinates, missing wall surfaces, and misaligned wall orthogonal coords', () => {
    expect(
      validateEntityPlacement(
        {
          instanceId: 'nan_x',
          catalogItemId: 'plant_monstera',
          mountType: 'floor',
          gridX: Number.NaN,
          gridZ: 4,
          rotation: 0,
        },
        [],
        BASE_CATALOG,
        ROOM_01_ATTIC_NOOK,
      ),
    ).toMatchObject({ ok: false, code: 'OUT_OF_BOUNDS' });

    expect(
      validateEntityPlacement(
        {
          instanceId: 'float_z',
          catalogItemId: 'plant_monstera',
          mountType: 'floor',
          gridX: 4,
          gridZ: 4.5,
          rotation: 0,
        },
        [],
        BASE_CATALOG,
        ROOM_01_ATTIC_NOOK,
      ),
    ).toMatchObject({ ok: false, code: 'OUT_OF_BOUNDS' });

    expect(
      validateEntityPlacement(
        {
          instanceId: 'nan_elev',
          catalogItemId: 'frame_photo_small',
          mountType: 'wall_north',
          gridX: 2,
          gridZ: 0,
          wallElevationMeters: Number.NaN,
          rotation: 0,
        },
        [],
        BASE_CATALOG,
        ROOM_01_ATTIC_NOOK,
      ),
    ).toMatchObject({ ok: false, code: 'WALL_ELEVATION_OUT_OF_BOUNDS' });

    // wall_north requires gridZ === 0 (gridZ: 6 is floating in the middle of the room!)
    expect(
      validateEntityPlacement(
        {
          instanceId: 'misaligned_north',
          catalogItemId: 'frame_photo_small',
          mountType: 'wall_north',
          gridX: 2,
          gridZ: 6,
          wallElevationMeters: 1.4,
          rotation: 0,
        },
        [],
        BASE_CATALOG,
        ROOM_01_ATTIC_NOOK,
      ),
    ).toMatchObject({ ok: false, code: 'OUT_OF_BOUNDS' });

    // wall_west requires gridX === 0
    expect(
      validateEntityPlacement(
        {
          instanceId: 'misaligned_west',
          catalogItemId: 'frame_photo_small',
          mountType: 'wall_west',
          gridX: 3,
          gridZ: 2,
          wallElevationMeters: 1.4,
          rotation: 0,
        },
        [],
        BASE_CATALOG,
        ROOM_01_ATTIC_NOOK,
      ),
    ).toMatchObject({ ok: false, code: 'OUT_OF_BOUNDS' });

    // Mounting onto a wall surface that does not exist in room.surfaces is rejected.
    const noEastWallRoom = {
      ...ROOM_01_ATTIC_NOOK,
      surfaces: ROOM_01_ATTIC_NOOK.surfaces.filter((s) => s.id !== 'wall_east'),
    };
    expect(
      validateEntityPlacement(
        {
          instanceId: 'missing_wall',
          catalogItemId: 'frame_photo_small',
          mountType: 'wall_east',
          gridX: 15,
          gridZ: 4,
          wallElevationMeters: 1.4,
          rotation: 0,
        },
        [],
        BASE_CATALOG,
        noEastWallRoom,
      ),
    ).toMatchObject({ ok: false, code: 'OUT_OF_BOUNDS' });
  });

  it('enforces vertical clearance between wall-mounted decor and adjacent tall floor furniture', () => {
    // bookshelf_west in Room 01 sits flush against wall_west at x:[0..1], z:[4..7], height 1.85m.
    // Hanging frame_art_large at z:[6..8], y:[1.40..2.15m] clips through the bookshelf -> must be rejected!
    const clippingBookshelf = validateEntityPlacement(
      {
        instanceId: 'frame_into_bookshelf',
        catalogItemId: 'frame_art_large',
        mountType: 'wall_west',
        gridX: 0,
        gridZ: 6,
        wallElevationMeters: 1.4,
        rotation: 0,
      },
      ROOM_01_ATTIC_NOOK.initialEntities,
      BASE_CATALOG,
      ROOM_01_ATTIC_NOOK,
    );
    expect(clippingBookshelf).toMatchObject({ ok: false, code: 'WALL_OVERLAP' });

    // Hanging above the 1.85m bookshelf at y:[1.95..2.70m] -> allowed!
    const aboveBookshelf = validateEntityPlacement(
      {
        instanceId: 'frame_above_bookshelf',
        catalogItemId: 'frame_art_large',
        mountType: 'wall_west',
        gridX: 0,
        gridZ: 6,
        wallElevationMeters: 1.95,
        rotation: 0,
      },
      ROOM_01_ATTIC_NOOK.initialEntities,
      BASE_CATALOG,
      ROOM_01_ATTIC_NOOK,
    );
    expect(aboveBookshelf).toEqual({ ok: true });

    // Symmetrically: moving a tall bookshelf directly onto a wall section holding low wall art -> rejected!
    const existingLowFrame: RoomEntitySpawn[] = [
      {
        instanceId: 'low_art',
        catalogItemId: 'frame_art_large',
        mountType: 'wall_west',
        gridX: 0,
        gridZ: 10,
        wallElevationMeters: 1.2,
        rotation: 0,
      },
    ];
    const tallShelfIntoArt = validateEntityPlacement(
      {
        instanceId: 'tall_shelf',
        catalogItemId: 'bookshelf_tall', // rot 90 -> 2x4, height 1.85m
        mountType: 'floor',
        gridX: 0,
        gridZ: 9,
        rotation: 90,
      },
      existingLowFrame,
      BASE_CATALOG,
      ROOM_01_ATTIC_NOOK,
    );
    expect(tallShelfIntoArt).toMatchObject({ ok: false, code: 'WALL_OVERLAP' });
  });
});

describe('findFirstAvailableFloorSpot', () => {
  it('picks nearest adjacent free cell near preferred spot and returns null on a packed room', () => {
    const plant = BASE_CATALOG['plant_monstera']; // 2x2 floor blocking
    const trash = BASE_CATALOG['trash_paper_pile']; // 1x1 floor blocking
    if (!plant || !trash) {
      throw new Error('Expected plant_monstera and trash_paper_pile in catalog');
    }

    // Preferred spot (1, 0) is occupied by desk_main -> should pick nearest valid spot around it.
    const spot = findFirstAvailableFloorSpot(
      plant,
      0,
      ROOM_01_ATTIC_NOOK.initialEntities,
      BASE_CATALOG,
      ROOM_01_ATTIC_NOOK,
      { x: 1, z: 0 },
    );
    expect(spot).not.toBeNull();
    if (!spot) {
      return;
    }

    // Must be deterministic on repeated calls and pass validateEntityPlacement.
    const spotAgain = findFirstAvailableFloorSpot(
      plant,
      0,
      ROOM_01_ATTIC_NOOK.initialEntities,
      BASE_CATALOG,
      ROOM_01_ATTIC_NOOK,
      { x: 1, z: 0 },
    );
    expect(spotAgain).toEqual(spot);

    const validation = validateEntityPlacement(
      {
        instanceId: 'placed_plant_test',
        catalogItemId: plant.id,
        mountType: 'floor',
        gridX: spot.x,
        gridZ: spot.z,
        rotation: 0,
      },
      ROOM_01_ATTIC_NOOK.initialEntities,
      BASE_CATALOG,
      ROOM_01_ATTIC_NOOK,
    );
    expect(validation).toEqual({ ok: true });

    // Completely pack all 16x16 floor cells with 1x1 blocking items -> must return null.
    const packedEntities: RoomEntitySpawn[] = [];
    for (let x = 0; x < ROOM_01_ATTIC_NOOK.gridWidth; x++) {
      for (let z = 0; z < ROOM_01_ATTIC_NOOK.gridDepth; z++) {
        packedEntities.push({
          instanceId: `blocker_${x}_${z}`,
          catalogItemId: trash.id,
          mountType: 'floor',
          gridX: x,
          gridZ: z,
          rotation: 0,
        });
      }
    }

    const noSpot = findFirstAvailableFloorSpot(
      plant,
      0,
      packedEntities,
      BASE_CATALOG,
      ROOM_01_ATTIC_NOOK,
      { x: 8, z: 8 },
    );
    expect(noSpot).toBeNull();
  });

  it('prevents rugs from stacking on top of other rugs while still allowing furniture on top of rugs', () => {
    const rug = BASE_CATALOG['rug_woven_warm'];
    const chair = BASE_CATALOG['armchair_mustard'];
    if (!rug || !chair) {
      throw new Error('Expected rug_woven_warm and armchair_mustard in catalog');
    }

    const firstRug: RoomEntitySpawn = {
      instanceId: 'rug_a',
      catalogItemId: rug.id,
      mountType: 'floor',
      gridX: 6,
      gridZ: 6,
      rotation: 0,
    };

    // Overlapping second rug at the same or overlapping footprint MUST be rejected.
    expect(
      validateEntityPlacement(
        {
          instanceId: 'rug_b',
          catalogItemId: rug.id,
          mountType: 'floor',
          gridX: 6,
          gridZ: 6,
          rotation: 0,
        },
        [firstRug],
        BASE_CATALOG,
        ROOM_01_ATTIC_NOOK,
      ),
    ).toMatchObject({ ok: false, code: 'CELL_OCCUPIED' });

    expect(
      validateEntityPlacement(
        {
          instanceId: 'rug_partial_overlap',
          catalogItemId: rug.id,
          mountType: 'floor',
          gridX: 7,
          gridZ: 7,
          rotation: 0,
        },
        [firstRug],
        BASE_CATALOG,
        ROOM_01_ATTIC_NOOK,
      ),
    ).toMatchObject({ ok: false, code: 'CELL_OCCUPIED' });

    // Furniture (blocksPlacement=true) CAN still be placed directly on top of a rug.
    expect(
      validateEntityPlacement(
        {
          instanceId: 'chair_on_rug',
          catalogItemId: chair.id,
          mountType: 'floor',
          gridX: 6,
          gridZ: 6,
          rotation: 0,
        },
        [firstRug],
        BASE_CATALOG,
        ROOM_01_ATTIC_NOOK,
      ),
    ).toEqual({ ok: true });

    // Auto-placing 3 rugs sequentially must pick 3 distinct non-overlapping positions!
    const placedRugs: RoomEntitySpawn[] = [];
    for (let i = 0; i < 3; i++) {
      const spot = findFirstAvailableFloorSpot(
        rug,
        0,
        placedRugs,
        BASE_CATALOG,
        ROOM_01_ATTIC_NOOK,
        { x: 8, z: 8 },
      );
      expect(spot).not.toBeNull();
      const nextRug: RoomEntitySpawn = {
        instanceId: `auto_rug_${i}`,
        catalogItemId: rug.id,
        mountType: 'floor',
        gridX: spot!.x,
        gridZ: spot!.z,
        rotation: 0,
      };
      expect(
        validateEntityPlacement(
          nextRug,
          placedRugs,
          BASE_CATALOG,
          ROOM_01_ATTIC_NOOK,
        ),
      ).toEqual({ ok: true });
      placedRugs.push(nextRug);
    }

    // Verify all 3 rug anchors are strictly distinct.
    const uniqueAnchors = new Set(placedRugs.map((r) => `${r.gridX},${r.gridZ}`));
    expect(uniqueAnchors.size).toBe(3);
  });
});
