import { describe, expect, it } from 'vitest';
import { BASE_CATALOG, ROOM_01_ATTIC_NOOK } from '../../src/content';
import {
  RoomDefinitionSchema,
  applySurfaceStrokeSegment,
  applySurfaceToolStroke,
  autoPlaceCatalogItem,
  beginSurfaceStroke,
  commitSurfaceStroke,
  createRoomSession,
  exportRoomSaveState,
  getChildEntities,
  hasActionableSurfaceTargetAt,
  moveEntity,
  placeCatalogItem,
  redo,
  removeEntityWithTool,
  restoreRoomSession,
  rotateEntity,
  selectTool,
  setActivePaintColor,
  setLightingMood,
  snapMaskComplete,
  stashEntity,
  undo,
  unpackBox,
  validateEntityPlacement,
  type RoomDomainEvent,
} from '../../src/core';

describe('Room Session Engine & Tools', () => {
  it('switches tools and lighting moods without polluting Undo/Redo history', () => {
    let state = createRoomSession(ROOM_01_ATTIC_NOOK, BASE_CATALOG);
    expect(state.activeTool).toBe('hand');
    expect(state.activeMood).toBe('morning');

    const sameTool = selectTool(state, 'hand');
    expect(sameTool.changed).toBe(false);
    expect(sameTool.events).toEqual([]);

    const switchTool = selectTool(state, 'mop_sponge');
    expect(switchTool.changed).toBe(true);
    expect(switchTool.events).toEqual([
      { type: 'tool_changed', from: 'hand', to: 'mop_sponge' },
    ]);
    state = switchTool.state;
    expect(state.undoStack.length).toBe(0); // Tool switches do not pollute undo history.

    // Apply a real room edit, undo it to populate redoStack, then switch lighting mood:
    // lighting mood must NOT enter Undo and must NOT wipe redoStack!
    state = removeEntityWithTool(state, 'trash_paper_01', 'trash_bag').state;
    state = undo(state).state;
    expect(state.undoStack.length).toBe(0);
    expect(state.redoStack.length).toBe(1);

    const moodRes = setLightingMood(state, 'rainy_night');
    expect(moodRes.changed).toBe(true);
    expect(moodRes.events).toEqual([
      { type: 'mood_changed', from: 'morning', to: 'rainy_night' },
    ]);
    state = moodRes.state;
    expect(state.activeMood).toBe('rainy_night');
    expect(state.undoStack.length).toBe(0);
    expect(state.redoStack.length).toBe(1);

    // Redo & Undo of room edits must preserve the player's chosen lighting mood.
    const redone = redo(state);
    expect(redone.changed).toBe(true);
    expect(redone.state.activeMood).toBe('rainy_night');

    const undone = undo(redone.state);
    expect(undone.changed).toBe(true);
    expect(undone.state.activeMood).toBe('rainy_night');
  });

  it('rejects wrong tools and non-removable/non-movable/non-rotatable interactions cleanly', () => {
    const state = createRoomSession(ROOM_01_ATTIC_NOOK, BASE_CATALOG);

    // Crowbar on trash -> TOOL_MISMATCH
    const crowbarOnTrash = removeEntityWithTool(
      state,
      'trash_paper_01',
      'crowbar',
    );
    expect(crowbarOnTrash.changed).toBe(false);
    expect(crowbarOnTrash.error?.code).toBe('TOOL_MISMATCH');

    // Trash bag on boarded planks -> TOOL_MISMATCH
    const bagOnPlanks = removeEntityWithTool(
      state,
      'fixture_window_planks',
      'trash_bag',
    );
    expect(bagOnPlanks.changed).toBe(false);
    expect(bagOnPlanks.error?.code).toBe('TOOL_MISMATCH');

    // Trash bag on permanent desk -> NOT_REMOVABLE
    const bagOnDesk = removeEntityWithTool(state, 'desk_main', 'trash_bag');
    expect(bagOnDesk.changed).toBe(false);
    expect(bagOnDesk.error?.code).toBe('NOT_REMOVABLE');

    // Mop sponge on wall_paint surface (wall_north) -> TOOL_MISMATCH
    const mopOnWall = applySurfaceToolStroke(state, {
      tool: 'mop_sponge',
      surfaceId: 'wall_north',
      fromU: 0.2,
      fromV: 0.2,
      toU: 0.5,
      toV: 0.5,
      radiusUv: 0.1,
    });
    expect(mopOnWall.changed).toBe(false);
    expect(mopOnWall.error?.code).toBe('TOOL_MISMATCH');

    // Paint roller on floor -> TOOL_MISMATCH
    const paintOnFloor = applySurfaceToolStroke(state, {
      tool: 'paint_roller',
      surfaceId: 'floor',
      fromU: 0.3,
      fromV: 0.3,
      toU: 0.6,
      toV: 0.6,
      radiusUv: 0.1,
    });
    expect(paintOnFloor.changed).toBe(false);
    expect(paintOnFloor.error?.code).toBe('TOOL_MISMATCH');

    // Moving a non-movable trash item -> NOT_MOVABLE
    const moveTrash = moveEntity(state, 'trash_paper_01', {
      gridX: 5,
      gridZ: 5,
    });
    expect(moveTrash.changed).toBe(false);
    expect(moveTrash.error?.code).toBe('NOT_MOVABLE');

    // Rotating a non-rotatable plank -> NOT_ROTATABLE
    const rotatePlank = rotateEntity(state, 'fixture_window_planks');
    expect(rotatePlank.changed).toBe(false);
    expect(rotatePlank.error?.code).toBe('NOT_ROTATABLE');

    expect(state.undoStack.length).toBe(0);
  });

  it('moves and rotates a stackable desk together with its surface_top children atomically', () => {
    const initial = createRoomSession(ROOM_01_ATTIC_NOOK, BASE_CATALOG);

    // Move desk_main (5x3 at (1,0)) to open spot (2, 0) -> delta (+1, 0).
    const moved = moveEntity(initial, 'desk_main', { gridX: 2, gridZ: 0 });
    expect(moved.changed).toBe(true);
    expect(moved.events).toEqual([
      {
        type: 'entity_moved',
        instanceId: 'desk_main',
        gridX: 2,
        gridZ: 0,
        movedChildIds: ['lamp_desk_starter', 'mug_desk_starter'],
      },
    ]);

    const movedChildren = getChildEntities('desk_main', moved.state.entities);
    expect(
      movedChildren.find((c) => c.instanceId === 'lamp_desk_starter'),
    ).toMatchObject({ gridX: 2, gridZ: 0 });
    expect(
      movedChildren.find((c) => c.instanceId === 'mug_desk_starter'),
    ).toMatchObject({ gridX: 5, gridZ: 1 });

    // Every entity in the room remains valid after the move.
    for (const entity of moved.state.entities) {
      expect(
        validateEntityPlacement(
          entity,
          moved.state.entities,
          BASE_CATALOG,
          ROOM_01_ATTIC_NOOK,
        ),
      ).toEqual({ ok: true });
    }

    // Invalid move into bookshelf_west at (0, 4) rejects atomically without mutating parent or children.
    const invalidMove = moveEntity(moved.state, 'desk_main', {
      gridX: 0,
      gridZ: 4,
    });
    expect(invalidMove.changed).toBe(false);
    expect(invalidMove.error?.code).toBe('INVALID_PLACEMENT');
    expect(invalidMove.state).toBe(moved.state);

    // Move desk_main to open middle-left spot (2, 3) where 5x3 and 3x5 both fit cleanly (clear of bookshelf_west x:0..1, z:4..7).
    const toCenter = moveEntity(moved.state, 'desk_main', {
      gridX: 2,
      gridZ: 3,
    });
    expect(toCenter.changed).toBe(true);

    // Rotate 4 times CW (physically clockwise top-down -> CCW +Y angles 270 -> 180 -> 90 -> 0)
    // and verify exact child grid coordinates at every single 90-degree turn!
    let rotatingState = toCenter.state;
    const expectedCwSteps = [
      {
        rot: 270 as const,
        lamp: { gridX: 4, gridZ: 3, rotation: 270 },
        mug: { gridX: 3, gridZ: 6, rotation: 270 },
      },
      {
        rot: 180 as const,
        lamp: { gridX: 6, gridZ: 5, rotation: 180 },
        mug: { gridX: 3, gridZ: 4, rotation: 180 },
      },
      {
        rot: 90 as const,
        lamp: { gridX: 2, gridZ: 7, rotation: 90 },
        mug: { gridX: 3, gridZ: 4, rotation: 90 },
      },
      {
        rot: 0 as const,
        lamp: { gridX: 2, gridZ: 3, rotation: 0 },
        mug: { gridX: 5, gridZ: 4, rotation: 0 },
      },
    ];

    for (const step of expectedCwSteps) {
      const rotRes = rotateEntity(rotatingState, 'desk_main', 'cw');
      expect(rotRes.changed).toBe(true);
      expect(rotRes.events[0]).toMatchObject({
        type: 'entity_rotated',
        instanceId: 'desk_main',
        rotation: step.rot,
        rotatedChildIds: ['lamp_desk_starter', 'mug_desk_starter'],
      });
      rotatingState = rotRes.state;

      expect(
        rotatingState.entities.find((e) => e.instanceId === 'lamp_desk_starter'),
      ).toMatchObject(step.lamp);
      expect(
        rotatingState.entities.find((e) => e.instanceId === 'mug_desk_starter'),
      ).toMatchObject(step.mug);

      for (const entity of rotatingState.entities) {
        expect(
          validateEntityPlacement(
            entity,
            rotatingState.entities,
            BASE_CATALOG,
            ROOM_01_ATTIC_NOOK,
          ),
        ).toEqual({ ok: true });
      }
    }

    // Single CCW turn (0 -> 90, physically counter-clockwise around +Y) puts NW lamp at SW (2, 7) and mug at (3, 4).
    const ccwRes = rotateEntity(toCenter.state, 'desk_main', 'ccw');
    expect(ccwRes.changed).toBe(true);
    expect(ccwRes.events[0]).toMatchObject({
      type: 'entity_rotated',
      instanceId: 'desk_main',
      rotation: 90,
    });
    expect(
      ccwRes.state.entities.find((e) => e.instanceId === 'lamp_desk_starter'),
    ).toMatchObject({ gridX: 2, gridZ: 7, rotation: 90 });
    expect(
      ccwRes.state.entities.find((e) => e.instanceId === 'mug_desk_starter'),
    ).toMatchObject({ gridX: 3, gridZ: 4, rotation: 90 });

    // Rotating desk_main right against the bottom wall (gridZ=13, 5x3 -> rotated 3x5 would exceed z=15) fails atomically.
    const nearSouth = moveEntity(initial, 'desk_main', {
      gridX: 2,
      gridZ: 13,
    });
    expect(nearSouth.changed).toBe(true);
    const oobRotate = rotateEntity(nearSouth.state, 'desk_main', 'cw');
    expect(oobRotate.changed).toBe(false);
    expect(oobRotate.error?.code).toBe('INVALID_PLACEMENT');
    expect(oobRotate.error?.placementCode).toBe('OUT_OF_BOUNDS');
    expect(oobRotate.state).toBe(nearSouth.state);
  });

  it('collapses a multi-segment scrub stroke into 1 Undo/Redo entry and ignores no-op strokes', () => {
    let state = createRoomSession(ROOM_01_ATTIC_NOOK, BASE_CATALOG);
    state = selectTool(state, 'mop_sponge').state;

    // 1. No-op stroke strictly outside all floor stain zones (e.g., bottom-right corner u=0.92, v=0.92).
    state = beginSurfaceStroke(state);
    const missRes = applySurfaceStrokeSegment(state, {
      surfaceId: 'floor',
      fromU: 0.9,
      fromV: 0.9,
      toU: 0.96,
      toV: 0.96,
      radiusUv: 0.02,
    });
    expect(missRes.changed).toBe(false);
    expect(missRes.events).toEqual([]);
    state = commitSurfaceStroke(missRes.state);
    expect(state.undoStack.length).toBe(0);
    expect(state.pendingStroke).toBeNull();

    // 2. Multi-segment scrubbing stroke across the spill zone bounds.
    const spillZone = ROOM_01_ATTIC_NOOK.cleanableZones.find(
      (z) => z.id === 'zone_floor_spill_center',
    );
    expect(spillZone).toBeDefined();
    if (!spillZone) {
      return;
    }
    const { u0, v0, u1, v1 } = spillZone.bounds;
    const spanU = u1 - u0;
    const spanV = v1 - v0;

    state = beginSurfaceStroke(state);
    const segments = [
      {
        fromU: u0 + spanU * 0.25,
        fromV: v0 + spanV * 0.42,
        toU: u0 + spanU * 0.36,
        toV: v0 + spanV * 0.45,
      },
      {
        fromU: u0 + spanU * 0.36,
        fromV: v0 + spanV * 0.45,
        toU: u0 + spanU * 0.48,
        toV: v0 + spanV * 0.49,
      },
      {
        fromU: u0 + spanU * 0.48,
        fromV: v0 + spanV * 0.49,
        toU: u0 + spanU * 0.6,
        toV: v0 + spanV * 0.53,
      },
      {
        fromU: u0 + spanU * 0.6,
        fromV: v0 + spanV * 0.53,
        toU: u0 + spanU * 0.72,
        toV: v0 + spanV * 0.57,
      },
      {
        fromU: u0 + spanU * 0.72,
        fromV: v0 + spanV * 0.57,
        toU: u0 + spanU * 0.82,
        toV: v0 + spanV * 0.6,
      },
    ];

    let maskUpdateCount = 0;
    for (const seg of segments) {
      const res = applySurfaceStrokeSegment(state, {
        surfaceId: 'floor',
        ...seg,
        radiusUv: 0.04,
      });
      state = res.state;
      maskUpdateCount += res.events.filter(
        (e) => e.type === 'mask_updated',
      ).length;
    }

    expect(maskUpdateCount).toBeGreaterThan(0);
    // Still inside pending stroke transaction -> undoStack must NOT have been pushed yet!
    expect(state.undoStack.length).toBe(0);

    state = commitSurfaceStroke(state);
    expect(state.pendingStroke).toBeNull();
    expect(state.undoStack.length).toBe(1);

    const scrubbedCoverage =
      state.masks['zone_floor_spill_center']?.coverageRatio ?? 0;
    expect(scrubbedCoverage).toBeGreaterThan(0);

    // 1 single Undo reverts the entire 5-segment stroke back to 0!
    const undone = undo(state);
    expect(undone.changed).toBe(true);
    expect(undone.events).toEqual([
      { type: 'undo_applied', remainingUndo: 0, remainingRedo: 1 },
    ]);
    expect(
      undone.state.masks['zone_floor_spill_center']?.coverageRatio,
    ).toBe(0);

    // 1 single Redo restores the entire 5-segment stroke!
    const redone = redo(undone.state);
    expect(redone.changed).toBe(true);
    expect(redone.events).toEqual([
      { type: 'redo_applied', remainingUndo: 1, remainingRedo: 0 },
    ]);
    expect(
      redone.state.masks['zone_floor_spill_center']?.coverageRatio,
    ).toBeCloseTo(scrubbedCoverage, 10);
  });

  it('enforces maxHistory cap and clears redoStack on a new action after Undo', () => {
    let state = createRoomSession(ROOM_01_ATTIC_NOOK, BASE_CATALOG, {
      maxHistory: 3,
    });

    // Perform 5 real room edits (rotations) to exceed maxHistory=3.
    for (let i = 0; i < 5; i++) {
      state = rotateEntity(state, 'armchair_reading', 'cw').state;
    }

    expect(state.undoStack.length).toBe(3);

    // Undo once, then apply a brand-new action -> redoStack must clear.
    state = undo(state).state;
    expect(state.redoStack.length).toBe(1);

    state = removeEntityWithTool(state, 'trash_paper_01', 'trash_bag').state;
    expect(state.redoStack.length).toBe(0);
    expect(state.undoStack.length).toBe(3);

    // Only 3 undos are possible due to maxHistory=3.
    let undoCount = 0;
    while (true) {
      const res = undo(state);
      if (!res.changed) {
        break;
      }
      state = res.state;
      undoCount++;
    }
    expect(undoCount).toBe(3);
  });

  it('evaluates on_unpack, on_clean_zone, and on_room_complete notes without duplicates and handles 0-item categories', () => {
    const customRoom = RoomDefinitionSchema.parse({
      id: 'room_notes_test',
      version: 1,
      name: 'Notes Test Room',
      subtitle: 'Verifies secret notes and zero-task categories',
      mode: 'procedural',
      roomSeed: 'seed-notes-42',
      gridWidth: 8,
      gridDepth: 8,
      wallHeightMeters: 2.8,
      cellSizeMeters: 0.25,
      defaultMood: 'morning',
      surfaces: [
        {
          id: 'floor',
          cleanable: true,
          paintable: false,
          baseColor: '#C89F74',
          dirtyColor: '#6E5A47',
        },
      ],
      cleanableZones: [
        {
          id: 'zone_req_clean',
          surfaceId: 'floor',
          kind: 'dirt_stain',
          bounds: { u0: 0.1, v0: 0.1, u1: 0.5, v1: 0.5 },
          maskResolution: 32,
          pattern: 'full_wall',
          completionThreshold: 0.95,
          required: true,
        },
        {
          id: 'zone_opt_clean',
          surfaceId: 'floor',
          kind: 'dirt_stain',
          bounds: { u0: 0.6, v0: 0.6, u1: 0.9, v1: 0.9 },
          maskResolution: 32,
          pattern: 'full_wall',
          completionThreshold: 0.95,
          required: false, // Optional zone must NOT block 100% completion.
        },
      ],
      initialEntities: [
        {
          instanceId: 'box_only',
          catalogItemId: 'box_decor_small',
          mountType: 'floor',
          gridX: 2,
          gridZ: 2,
          rotation: 0,
          containsItemIds: ['plant_monstera'],
        },
      ],
      secretNotes: [
        {
          id: 'note_unpack',
          title: 'Unpacked!',
          body: 'Found inside the box.',
          unlockCondition: 'on_unpack',
          targetId: 'box_only',
        },
        {
          id: 'note_clean',
          title: 'Sparkling!',
          body: 'Found under the grime.',
          unlockCondition: 'on_clean_zone',
          targetId: 'zone_req_clean',
        },
        {
          id: 'note_complete',
          title: 'All Done!',
          body: 'Room complete.',
          unlockCondition: 'on_room_complete',
        },
      ],
      progressWeights: {
        trash: 0.2,
        fixtures: 0.15,
        cleaning: 0.3,
        painting: 0.25,
        unpacking: 0.1,
      },
    });

    let state = createRoomSession(customRoom, BASE_CATALOG);

    // Categories with 0 required tasks evaluate to ratio 1.0 immediately.
    expect(state.progress.trash.ratio).toBe(1);
    expect(state.progress.fixtures.ratio).toBe(1);
    expect(state.progress.painting.ratio).toBe(1);
    expect(state.progress.isRoomComplete).toBe(false);

    const allEvents: RoomDomainEvent[] = [];

    // 1. Unpack box -> unlocks note_unpack only.
    const unpackRes = unpackBox(state, 'box_only');
    expect(unpackRes.changed).toBe(true);
    allEvents.push(...unpackRes.events);
    state = unpackRes.state;
    expect(state.unlockedNoteIds).toEqual(['note_unpack']);

    // 2. Scrub required zone to completion -> unlocks note_clean AND note_complete + room_completed!
    const cleanRes = applySurfaceToolStroke(state, {
      tool: 'mop_sponge',
      surfaceId: 'floor',
      fromU: 0.1,
      fromV: 0.3,
      toU: 0.5,
      toV: 0.3,
      radiusUv: 0.35,
    });
    expect(cleanRes.changed).toBe(true);
    allEvents.push(...cleanRes.events);
    state = cleanRes.state;

    expect(state.progress.isRoomComplete).toBe(true);
    expect(state.progress.completionPercent).toBe(100);
    expect(state.unlockedNoteIds).toEqual([
      'note_unpack',
      'note_clean',
      'note_complete',
    ]);

    // 3. Scrub optional zone afterwards -> zero duplicate note_unlocked or room_completed events!
    const optRes = applySurfaceToolStroke(state, {
      tool: 'mop_sponge',
      surfaceId: 'floor',
      fromU: 0.6,
      fromV: 0.75,
      toU: 0.9,
      toV: 0.75,
      radiusUv: 0.3,
    });
    expect(optRes.changed).toBe(true);
    allEvents.push(...optRes.events);

    const noteEvents = allEvents.filter((e) => e.type === 'note_unlocked');
    const completeEvents = allEvents.filter((e) => e.type === 'room_completed');
    expect(noteEvents).toHaveLength(3);
    expect(completeEvents).toHaveLength(1);
  });

  it('places new catalog items on valid spots and rejects collisions and duplicate IDs', () => {
    const initial = createRoomSession(ROOM_01_ATTIC_NOOK, BASE_CATALOG);

    const placed = placeCatalogItem(initial, 'plant_monstera', {
      mountType: 'floor',
      gridX: 6,
      gridZ: 12,
      rotation: 0,
      instanceId: 'custom_plant_01',
    });
    expect(placed.changed).toBe(true);
    expect(placed.events).toEqual([
      {
        type: 'entity_placed',
        instanceId: 'custom_plant_01',
        catalogItemId: 'plant_monstera',
        mountType: 'floor',
      },
    ]);

    // Duplicate instanceId rejected.
    const dupId = placeCatalogItem(placed.state, 'plant_monstera', {
      mountType: 'floor',
      gridX: 14,
      gridZ: 4,
      rotation: 0,
      instanceId: 'custom_plant_01',
    });
    expect(dupId.changed).toBe(false);
    expect(dupId.error?.code).toBe('DUPLICATE_INSTANCE_ID');

    // Collision with desk_main at (1, 0) rejected.
    const collision = placeCatalogItem(placed.state, 'armchair_mustard', {
      mountType: 'floor',
      gridX: 1,
      gridZ: 0,
      rotation: 0,
    });
    expect(collision.changed).toBe(false);
    expect(collision.error?.code).toBe('INVALID_PLACEMENT');
    expect(collision.error?.placementCode).toBe('CELL_OCCUPIED');
  });

  it('moves wall-mounted art and shelves across different walls while still enforcing window exclusion and undo', () => {
    let state = createRoomSession(ROOM_01_ATTIC_NOOK, BASE_CATALOG);

    // Place a photo frame on wall_north beside the window (gridX: 2, elevation: 1.4).
    const placed = placeCatalogItem(state, 'frame_photo_small', {
      mountType: 'wall_north',
      gridX: 2,
      gridZ: 0,
      wallElevationMeters: 1.4,
      rotation: 0,
      instanceId: 'movable_frame_01',
    });
    expect(placed.changed).toBe(true);
    state = placed.state;

    // Move the frame across the corner from wall_north onto wall_west (gridX: 0, gridZ: 8, elevation: 1.5).
    const movedToWest = moveEntity(state, 'movable_frame_01', {
      mountType: 'wall_west',
      gridX: 0,
      gridZ: 8,
      wallElevationMeters: 1.5,
    });
    expect(movedToWest.changed).toBe(true);
    const onWest = movedToWest.state.entities.find(
      (e) => e.instanceId === 'movable_frame_01',
    );
    expect(onWest).toMatchObject({
      mountType: 'wall_west',
      gridX: 0,
      gridZ: 8,
      wallElevationMeters: 1.5,
    });

    // Attempting to move the wall frame onto the floor must be rejected cleanly.
    const badFloorMove = moveEntity(movedToWest.state, 'movable_frame_01', {
      mountType: 'floor',
      gridX: 5,
      gridZ: 5,
    });
    expect(badFloorMove.changed).toBe(false);
    expect(badFloorMove.error?.placementCode).toBe('MOUNT_MISMATCH');

    // Attempting to move it back onto wall_north over the window opening must be rejected.
    const onWindowMove = moveEntity(movedToWest.state, 'movable_frame_01', {
      mountType: 'wall_north',
      gridX: 8,
      gridZ: 0,
      wallElevationMeters: 1.4,
    });
    expect(onWindowMove.changed).toBe(false);
    expect(onWindowMove.error?.placementCode).toBe('WALL_OPENING_OVERLAP');

    // Undo cleanly returns the frame back to wall_north.
    const undone = undo(movedToWest.state);
    expect(undone.changed).toBe(true);
    expect(
      undone.state.entities.find((e) => e.instanceId === 'movable_frame_01'),
    ).toMatchObject({
      mountType: 'wall_north',
      gridX: 2,
      gridZ: 0,
      wallElevationMeters: 1.4,
    });
  });

  it('handles non-square non-rotatable children on rotate and multi-level surface_top descendants on move/rotate/stash', () => {
    const extendedCatalog = {
      ...BASE_CATALOG,
      tray_stackable: {
        ...BASE_CATALOG['books_stack']!,
        id: 'tray_stackable',
        name: 'Wooden Serving Tray',
        mountType: 'surface_top' as const,
        footprint: { width: 2, depth: 2, heightMeters: 0.08 },
        canStackOnTop: true,
        surfaceTopHeightMeters: 0.08,
        rotatable: true,
      },
      fixed_keyboard: {
        ...BASE_CATALOG['books_stack']!,
        id: 'fixed_keyboard',
        name: 'Non-Rotatable Desk Pad',
        mountType: 'surface_top' as const,
        footprint: { width: 2, depth: 1, heightMeters: 0.04 },
        canStackOnTop: false,
        rotatable: false,
      },
    };

    const room = RoomDefinitionSchema.parse({
      ...ROOM_01_ATTIC_NOOK,
      id: 'room_multilevel_test',
      initialEntities: [
        {
          instanceId: 'desk_test',
          catalogItemId: 'desk_oak',
          mountType: 'floor',
          gridX: 4,
          gridZ: 4,
          rotation: 0,
        },
        {
          instanceId: 'tray_01',
          catalogItemId: 'tray_stackable',
          mountType: 'surface_top',
          parentInstanceId: 'desk_test',
          gridX: 4,
          gridZ: 4,
          rotation: 0,
        },
        {
          instanceId: 'mug_on_tray',
          catalogItemId: 'mug_ceramic',
          mountType: 'surface_top',
          parentInstanceId: 'tray_01',
          gridX: 4,
          gridZ: 4,
          rotation: 0,
        },
        {
          instanceId: 'pad_fixed',
          catalogItemId: 'fixed_keyboard',
          mountType: 'surface_top',
          parentInstanceId: 'desk_test',
          gridX: 7,
          gridZ: 6,
          rotation: 0,
        },
      ],
    });

    let state = createRoomSession(room, extendedCatalog);

    // 1. Moving desk_test translates both tray_01 (depth 1) AND mug_on_tray (depth 2).
    const moved = moveEntity(state, 'desk_test', { gridX: 6, gridZ: 5 });
    expect(moved.changed).toBe(true);
    expect(
      moved.state.entities.find((e) => e.instanceId === 'tray_01'),
    ).toMatchObject({ gridX: 6, gridZ: 5 });
    expect(
      moved.state.entities.find((e) => e.instanceId === 'mug_on_tray'),
    ).toMatchObject({ gridX: 6, gridZ: 5 });
    expect(
      moved.state.entities.find((e) => e.instanceId === 'pad_fixed'),
    ).toMatchObject({ gridX: 9, gridZ: 7 });
    state = moved.state;

    // 2. Rotating desk_test CW keeps depth-2 mug_on_tray inside tray_01 AND keeps non-rotatable pad_fixed inside desk_test.
    const rotated = rotateEntity(state, 'desk_test', 'cw');
    expect(rotated.changed).toBe(true);
    for (const entity of rotated.state.entities) {
      expect(
        validateEntityPlacement(entity, rotated.state.entities, extendedCatalog, room),
      ).toEqual({ ok: true });
    }
    const rotTray = rotated.state.entities.find((e) => e.instanceId === 'tray_01');
    const rotMug = rotated.state.entities.find((e) => e.instanceId === 'mug_on_tray');
    const rotPad = rotated.state.entities.find((e) => e.instanceId === 'pad_fixed');
    expect(rotTray).toMatchObject({ gridX: 7, gridZ: 5, rotation: 270 });
    expect(rotMug).toMatchObject({ gridX: 8, gridZ: 5, rotation: 270 });
    expect(rotPad?.rotation).toBe(0);
    state = rotated.state;

    // 3. Stashing desk_test returns desk_test, tray_01, mug_on_tray, and pad_fixed with zero orphans left!
    const stashed = stashEntity(state, 'desk_test');
    expect(stashed.changed).toBe(true);
    expect(stashed.state.entities).toHaveLength(0);
    expect(stashed.state.stashedCatalogIds).toEqual(
      expect.arrayContaining([
        'desk_oak',
        'tray_stackable',
        'mug_ceramic',
        'fixed_keyboard',
      ]),
    );
  });

  it('stamps true physical circular brush radii on non-square zones and walls without oval distortion', () => {
    // 1. Non-square wall_north (4.0m x 2.8m, zone v0=0.035..1 -> 4.0m x 2.702m) with radiusMeters = 0.28m.
    let state = createRoomSession(ROOM_01_ATTIC_NOOK, BASE_CATALOG);
    state = selectTool(state, 'paint_roller').state;

    const wallDab = applySurfaceToolStroke(state, {
      tool: 'paint_roller',
      surfaceId: 'wall_north',
      fromU: 0.22,
      fromV: 0.5,
      toU: 0.22,
      toV: 0.5,
      radiusUv: 0.07,
      radiusMeters: 0.28,
    });
    expect(wallDab.changed).toBe(true);
    const wallMask = wallDab.state.masks['zone_wall_north_peel']!;
    const wallDirty = wallMask.lastDirtyRect!;
    expect(wallDirty).not.toBeNull();
    const zoneWall = ROOM_01_ATTIC_NOOK.cleanableZones.find(
      (z) => z.id === 'zone_wall_north_peel',
    )!;
    const wallZoneW = (zoneWall.bounds.u1 - zoneWall.bounds.u0) * 4.0;
    const wallZoneH = (zoneWall.bounds.v1 - zoneWall.bounds.v0) * 2.8;
    const stampedMetersW =
      ((wallDirty.maxX - wallDirty.minX + 1) / wallMask.resolution) * wallZoneW;
    const stampedMetersH =
      ((wallDirty.maxY - wallDirty.minY + 1) / wallMask.resolution) * wallZoneH;
    // Expected diameter = 0.56m in BOTH horizontal and vertical directions (ratio ~ 1.0, NOT 1.48!).
    expect(stampedMetersW / stampedMetersH).toBeGreaterThan(0.85);
    expect(stampedMetersW / stampedMetersH).toBeLessThan(1.15);
    expect(stampedMetersW).toBeGreaterThan(0.45);
    expect(stampedMetersW).toBeLessThan(0.66);

    // 2. Non-square floor zone (1.82:1 aspect ratio, 1.6m x 0.88m): dabbing must be circular in meters!
    const rectFloorRoom = RoomDefinitionSchema.parse({
      ...ROOM_01_ATTIC_NOOK,
      id: 'room_aspect_floor_test',
      cleanableZones: [
        {
          id: 'zone_rect_floor',
          surfaceId: 'floor',
          kind: 'dirt_stain',
          bounds: { u0: 0.3, v0: 0.1, u1: 0.7, v1: 0.32 }, // 1.60m x 0.88m (1.82:1)
          maskResolution: 64,
          pattern: 'full_wall',
          completionThreshold: 0.95,
          required: true,
        },
      ],
    });
    let floorState = createRoomSession(rectFloorRoom, BASE_CATALOG);
    floorState = selectTool(floorState, 'mop_sponge').state;
    const floorDab = applySurfaceToolStroke(floorState, {
      tool: 'mop_sponge',
      surfaceId: 'floor',
      fromU: 0.5,
      fromV: 0.21,
      toU: 0.5,
      toV: 0.21,
      radiusUv: 0.05,
      radiusMeters: 0.2,
    });
    expect(floorDab.changed).toBe(true);
    const floorMask = floorDab.state.masks['zone_rect_floor']!;
    const floorDirty = floorMask.lastDirtyRect!;
    const floorMetersW =
      ((floorDirty.maxX - floorDirty.minX + 1) / floorMask.resolution) * 1.6;
    const floorMetersH =
      ((floorDirty.maxY - floorDirty.minY + 1) / floorMask.resolution) * 0.88;
    expect(floorMetersW / floorMetersH).toBeGreaterThan(0.85);
    expect(floorMetersW / floorMetersH).toBeLessThan(1.15);
  });

  it('prevents repainting completed walls via window glass, supports mid-paint swatch switches, and reports actionable targets accurately', () => {
    let state = createRoomSession(ROOM_01_ATTIC_NOOK, BASE_CATALOG);
    state = selectTool(state, 'paint_roller').state;
    state = setActivePaintColor(state, '#CFD9C8').state;

    // 1. Paint a small patch on the left side of wall_north (partial wall).
    const firstPaint = applySurfaceToolStroke(state, {
      tool: 'paint_roller',
      surfaceId: 'wall_north',
      fromU: 0.15,
      fromV: 0.5,
      toU: 0.15,
      toV: 0.5,
      radiusUv: 0.06,
      radiusMeters: 0.24,
    });
    expect(firstPaint.changed).toBe(true);
    state = firstPaint.state;
    expect(state.surfacePaintColors['wall_north']).toBe('#CFD9C8');
    expect(state.masks['zone_wall_north_peel']?.isComplete).toBe(false);

    // 2. Switch swatch mid-paint and roll strictly over ALREADY-painted spot -> color updates cleanly!
    state = setActivePaintColor(state, '#DFB39E').state;
    const midSwitchOnGlass = applySurfaceToolStroke(state, {
      tool: 'paint_roller',
      surfaceId: 'wall_north',
      fromU: 0.56, // Center of Room 01 North window (u: 0.4375..0.6875, v: 0.393..0.75)
      fromV: 0.57,
      toU: 0.56,
      toV: 0.57,
      radiusUv: 0.03,
      radiusMeters: 0.12,
    });
    expect(midSwitchOnGlass.changed).toBe(false);
    expect(state.surfacePaintColors['wall_north']).toBe('#CFD9C8');

    const midSwitchOnPainted = applySurfaceToolStroke(state, {
      tool: 'paint_roller',
      surfaceId: 'wall_north',
      fromU: 0.15,
      fromV: 0.5,
      toU: 0.15,
      toV: 0.5,
      radiusUv: 0.03,
      radiusMeters: 0.12,
    });
    expect(midSwitchOnPainted.changed).toBe(true);
    expect(midSwitchOnPainted.events).toContainEqual({
      type: 'surface_repainted',
      surfaceId: 'wall_north',
      color: '#DFB39E',
    });
    expect(midSwitchOnPainted.state.surfacePaintColors['wall_north']).toBe(
      '#DFB39E',
    );
    state = midSwitchOnPainted.state;

    // 3. Complete wall_north and switch swatch again -> tapping strictly inside window glass MUST NOT repaint!
    state = {
      ...state,
      masks: {
        ...state.masks,
        zone_wall_north_peel: snapMaskComplete(
          state.masks['zone_wall_north_peel']!,
        ),
      },
    };
    state = setActivePaintColor(state, '#C8D4DE').state;

    const completedGlassTap = applySurfaceToolStroke(state, {
      tool: 'paint_roller',
      surfaceId: 'wall_north',
      fromU: 0.56,
      fromV: 0.57,
      toU: 0.56,
      toV: 0.57,
      radiusUv: 0.03,
      radiusMeters: 0.12,
    });
    expect(completedGlassTap.changed).toBe(false);
    expect(completedGlassTap.state.surfacePaintColors['wall_north']).toBe(
      '#DFB39E',
    );

    // 4. hasActionableSurfaceTargetAt returns false on window glass and clean floor, true on solid wall & stains.
    expect(
      hasActionableSurfaceTargetAt(state, {
        tool: 'paint_roller',
        surfaceId: 'wall_north',
        u: 0.56,
        v: 0.57,
        radiusMeters: 0.12,
      }),
    ).toBe(false);
    expect(
      hasActionableSurfaceTargetAt(state, {
        tool: 'paint_roller',
        surfaceId: 'wall_north',
        u: 0.15,
        v: 0.5,
        radiusMeters: 0.12,
      }),
    ).toBe(true);

    // Same color on a completed wall -> NOT actionable (falls through to camera orbit!).
    const sameColorState = setActivePaintColor(state, '#DFB39E').state;
    expect(
      hasActionableSurfaceTargetAt(sameColorState, {
        tool: 'paint_roller',
        surfaceId: 'wall_north',
        u: 0.15,
        v: 0.5,
        radiusMeters: 0.12,
      }),
    ).toBe(false);

    // Clean corner of floor (u=0.08, v=0.92) -> NOT actionable for mop_sponge; center of spill -> actionable!
    expect(
      hasActionableSurfaceTargetAt(state, {
        tool: 'mop_sponge',
        surfaceId: 'floor',
        u: 0.08,
        v: 0.92,
        radiusMeters: 0.26,
      }),
    ).toBe(false);
    expect(
      hasActionableSurfaceTargetAt(state, {
        tool: 'mop_sponge',
        surfaceId: 'floor',
        u: 0.82,
        v: 0.34,
        radiusMeters: 0.26,
      }),
    ).toBe(true);
  });

  it('collapses a multi-item trash_bag swipe inside beginSurfaceStroke..commitSurfaceStroke into a single Undo/Redo step', () => {
    let state = createRoomSession(ROOM_01_ATTIC_NOOK, BASE_CATALOG);
    state = selectTool(state, 'trash_bag').state;
    const trashIds = state.entities
      .filter((e) => BASE_CATALOG[e.catalogItemId]?.removableWith === 'trash_bag')
      .slice(0, 3)
      .map((e) => e.instanceId);
    expect(trashIds).toHaveLength(3);

    // Begin swipe transaction and collect 3 debris items
    state = beginSurfaceStroke(state);
    for (const id of trashIds) {
      const res = removeEntityWithTool(state, id);
      expect(res.changed).toBe(true);
      state = res.state;
    }
    expect(state.undoStack).toHaveLength(0);
    state = commitSurfaceStroke(state);

    // All 3 items collapsed into ONE single Undo snapshot!
    expect(state.undoStack).toHaveLength(1);
    for (const id of trashIds) {
      expect(state.entities.some((e) => e.instanceId === id)).toBe(false);
    }

    // One single Undo restores ALL 3 items at once
    const undone = undo(state);
    expect(undone.changed).toBe(true);
    for (const id of trashIds) {
      expect(undone.state.entities.some((e) => e.instanceId === id)).toBe(true);
    }

    // One single Redo removes ALL 3 items again
    const redone = redo(undone.state);
    expect(redone.changed).toBe(true);
    for (const id of trashIds) {
      expect(redone.state.entities.some((e) => e.instanceId === id)).toBe(false);
    }
  });

  it('persists partial dirt scrubbing and active paint roller color across save/restore', () => {
    let state = createRoomSession(ROOM_01_ATTIC_NOOK, BASE_CATALOG);
    // Select custom roller color WITHOUT painting any wall yet
    state = setActivePaintColor(state, '#123456').state;

    // Light single-pass dirt scrub leaving partial 1..127 cells
    state = applySurfaceToolStroke(state, {
      tool: 'mop_sponge',
      surfaceId: 'floor',
      fromU: 0.72,
      fromV: 0.34,
      toU: 0.88,
      toV: 0.34,
      radiusUv: 0.08,
    }).state;

    const beforeMask = state.masks['zone_floor_spill_center']!;
    const partialBefore = Array.from(beforeMask.progress).filter(
      (v, idx) => beforeMask.target[idx] === 1 && v > 0 && v < 128,
    ).length;
    expect(partialBefore).toBeGreaterThan(0);

    const saved = exportRoomSaveState(state, '2026-12-28T00:00:00.000Z');
    const restored = restoreRoomSession(ROOM_01_ATTIC_NOOK, BASE_CATALOG, saved);

    expect(restored.activePaintColor).toBe('#123456');
    const afterMask = restored.masks['zone_floor_spill_center']!;
    expect(Array.from(afterMask.progress)).toEqual(
      Array.from(beforeMask.progress),
    );
  });

  it('merges newly added room-definition entities into older room saves on room version bump without resurrecting stashed items on the same version', () => {
    // 1. Player plays Room v1 and stashes armchair_reading intentionally.
    let v1State = createRoomSession(ROOM_01_ATTIC_NOOK, BASE_CATALOG);
    v1State = stashEntity(v1State, 'armchair_reading').state;
    // Also move side table onto (12, 12) where a future v2 entity might want to spawn.
    v1State = moveEntity(v1State, 'side_table_01', { gridX: 12, gridZ: 12 }).state;
    const savedV1 = exportRoomSaveState(v1State, '2026-12-28T00:00:00.000Z');

    // Same version restore must NOT resurrect stashed armchair_reading.
    const restoredSameVersion = restoreRoomSession(
      ROOM_01_ATTIC_NOOK,
      BASE_CATALOG,
      savedV1,
    );
    expect(
      restoredSameVersion.entities.some(
        (e) => e.instanceId === 'armchair_reading',
      ),
    ).toBe(false);
    expect(restoredSameVersion.stashedCatalogIds).toContain('armchair_mustard');

    // 2. Room content update bumps version 1 -> 2 and adds two new entities:
    //    - one in a free spot (14, 12)
    //    - one colliding with the player's moved side_table_01 at (12, 12)
    const roomNext = RoomDefinitionSchema.parse({
      ...ROOM_01_ATTIC_NOOK,
      version: ROOM_01_ATTIC_NOOK.version + 1,
      initialEntities: [
        ...ROOM_01_ATTIC_NOOK.initialEntities,
        {
          instanceId: 'plant_v2_bonus',
          catalogItemId: 'plant_monstera',
          mountType: 'floor',
          gridX: 14,
          gridZ: 12,
          rotation: 0,
        },
        {
          instanceId: 'lamp_v2_colliding',
          catalogItemId: 'lamp_floor_arc',
          mountType: 'floor',
          gridX: 12,
          gridZ: 12,
          rotation: 0,
        },
      ],
    });

    const merged = restoreRoomSession(roomNext, BASE_CATALOG, savedV1);

    // Both new version-bumped entities MUST appear in the restored room (colliding one relocated cleanly)!
    const bonusPlant = merged.entities.find(
      (e) => e.instanceId === 'plant_v2_bonus',
    );
    expect(bonusPlant).toBeDefined();
    expect(bonusPlant?.gridX).toBe(14);
    expect(bonusPlant?.gridZ).toBe(12);

    const relocatedLamp = merged.entities.find(
      (e) => e.instanceId === 'lamp_v2_colliding',
    );
    expect(relocatedLamp).toBeDefined();
    // Must not overlap side_table_01 at (12, 12)
    expect(
      validateEntityPlacement(
        relocatedLamp!,
        merged.entities.filter((e) => e.instanceId !== relocatedLamp!.instanceId),
        BASE_CATALOG,
        roomNext,
      ),
    ).toEqual({ ok: true });

    // Player's previously stashed armchair_reading from v1 stays stashed (not resurrected!).
    expect(
      merged.entities.some((e) => e.instanceId === 'armchair_reading'),
    ).toBe(false);
  });

  it('auto-places multiple rugs in distinct non-overlapping spots via autoPlaceCatalogItem', () => {
    let state = createRoomSession(ROOM_01_ATTIC_NOOK, BASE_CATALOG);
    const placements: Array<{ x: number; z: number }> = [];
    for (let i = 0; i < 3; i++) {
      const res = autoPlaceCatalogItem(state, 'rug_woven_warm');
      expect(res.changed).toBe(true);
      state = res.state;
      const placed = state.entities[state.entities.length - 1]!;
      placements.push({ x: placed.gridX, z: placed.gridZ });
    }
    const unique = new Set(placements.map((p) => `${p.x},${p.z}`));
    expect(unique.size).toBe(3);
  });

  it('safely upgrades a legacy Room 01 v1 save payload into Room 01 v2, preserving player work and merging box_memories_01', () => {
    // Reconstruct the exact legacy Room 01 v1 definition (before box_memories_01 & note_attic_heirloom).
    const legacyRoom01V1 = RoomDefinitionSchema.parse({
      ...ROOM_01_ATTIC_NOOK,
      version: 1,
      initialEntities: ROOM_01_ATTIC_NOOK.initialEntities.filter(
        (e) => e.instanceId !== 'box_memories_01',
      ),
      secretNotes: ROOM_01_ATTIC_NOOK.secretNotes.filter(
        (n) => n.id !== 'note_attic_heirloom',
      ),
    });

    let v1 = createRoomSession(legacyRoom01V1, BASE_CATALOG);
    v1 = setActivePaintColor(v1, '#D7A98C').state;
    v1 = unpackBox(v1, 'box_decor_01').state;
    // Move armchair right onto (8, 10) overlapping (9, 10) where v2's box_memories_01 wants to spawn!
    v1 = moveEntity(v1, 'armchair_reading', { gridX: 8, gridZ: 10 }).state;
    const savedV1 = exportRoomSaveState(v1, '2026-12-30T10:00:00.000Z');
    expect(savedV1.roomVersion).toBe(1);

    // Restore that legacy v1 save into live ROOM_01_ATTIC_NOOK (version 2)!
    const upgraded = restoreRoomSession(ROOM_01_ATTIC_NOOK, BASE_CATALOG, savedV1);

    expect(upgraded.room.version).toBe(2);
    expect(upgraded.activePaintColor).toBe('#D7A98C');
    expect(upgraded.openedBoxIds).toContain('box_decor_01');
    expect(upgraded.unlockedNoteIds).toContain('note_attic_welcome');

    // New v2 box_memories_01 MUST be merged safely without overlapping the moved armchair!
    const mergedBox = upgraded.entities.find(
      (e) => e.instanceId === 'box_memories_01',
    );
    expect(mergedBox).toBeDefined();
    for (const entity of upgraded.entities) {
      expect(
        validateEntityPlacement(
          entity,
          upgraded.entities,
          BASE_CATALOG,
          ROOM_01_ATTIC_NOOK,
        ),
      ).toEqual({ ok: true });
    }

    // Unpacking the newly merged box unlocks note_attic_heirloom cleanly!
    const afterUnpack = unpackBox(upgraded, 'box_memories_01');
    expect(afterUnpack.changed).toBe(true);
    expect(afterUnpack.state.unlockedNoteIds).toContain('note_attic_heirloom');
  });
});
