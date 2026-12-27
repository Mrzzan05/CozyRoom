import { describe, expect, it } from 'vitest';
import {
  BASE_CATALOG,
  PAINT_SWATCHES,
  ROOM_01_ATTIC_NOOK,
  ROOM_02_SUNROOM_STUDIO,
  ROOM_LIST,
} from '../../src/content';
import {
  RoomSaveStateSchema,
  applySurfaceToolStroke,
  autoPlaceCatalogItem,
  beginSurfaceStroke,
  commitSurfaceStroke,
  createRoomSession,
  exportRoomSaveState,
  placeCatalogItem,
  redo,
  removeEntityWithTool,
  restoreRoomSession,
  selectTool,
  setActivePaintColor,
  stashEntity,
  undo,
  unpackBox,
  validateEntityPlacement,
  validateRoomIntegrity,
  type CleanableZone,
  type RoomSessionState,
} from '../../src/core';

function sweepZone(
  initialState: RoomSessionState,
  zone: CleanableZone,
  tool: 'mop_sponge' | 'paint_roller',
): RoomSessionState {
  const { u0, v0, u1, v1 } = zone.bounds;
  const spanU = u1 - u0;
  const spanV = v1 - v0;
  const radiusUv = Math.min(spanU, spanV) * 0.14;
  const rows = 8;

  let state = beginSurfaceStroke(initialState);
  for (let row = 0; row < rows; row++) {
    const v = v0 + ((row + 0.5) / rows) * spanV;
    const ltr = row % 2 === 0;
    const res = applySurfaceToolStroke(state, {
      tool,
      surfaceId: zone.surfaceId,
      fromU: ltr ? u0 : u1,
      fromV: v,
      toU: ltr ? u1 : u0,
      toV: v,
      radiusUv,
    });
    state = res.state;
    if (state.masks[zone.id]?.isComplete) {
      break;
    }
  }
  return commitSurfaceStroke(state);
}

describe('Paint swatches, stashing, auto-placement, and Room 02', () => {
  it('supports switching paint swatches, repainting completed walls, and Undo/Redo + save parity', () => {
    expect(PAINT_SWATCHES.length).toBeGreaterThanOrEqual(6);

    let state = createRoomSession(ROOM_01_ATTIC_NOOK, BASE_CATALOG);
    state = selectTool(state, 'paint_roller').state;

    // Invalid hex color rejected cleanly.
    const invalidColor = setActivePaintColor(state, 'not-hex');
    expect(invalidColor.changed).toBe(false);
    expect(invalidColor.error?.code).toBe('INVALID_PAINT_COLOR');

    // Switch to Sage Mist and paint North wall to completion.
    const sage = setActivePaintColor(state, '#CFD9C8');
    expect(sage.changed).toBe(true);
    expect(sage.state.activePaintColor).toBe('#CFD9C8');
    state = sage.state;

    const northZone = ROOM_01_ATTIC_NOOK.cleanableZones.find(
      (z) => z.surfaceId === 'wall_north',
    );
    expect(northZone).toBeDefined();
    if (!northZone) {
      return;
    }

    state = sweepZone(state, northZone, 'paint_roller');
    expect(state.masks[northZone.id]?.isComplete).toBe(true);
    expect(state.surfacePaintColors['wall_north']).toBe('#CFD9C8');

    // Repaint already-completed North wall with Terracotta Blush without losing completion!
    state = setActivePaintColor(state, '#DFB39E').state;
    const repaint = applySurfaceToolStroke(state, {
      tool: 'paint_roller',
      surfaceId: 'wall_north',
      fromU: 0.4,
      fromV: 0.5,
      toU: 0.6,
      toV: 0.5,
      radiusUv: 0.08,
    });
    expect(repaint.changed).toBe(true);
    expect(repaint.events).toContainEqual({
      type: 'surface_repainted',
      surfaceId: 'wall_north',
      color: '#DFB39E',
    });
    state = repaint.state;
    expect(state.surfacePaintColors['wall_north']).toBe('#DFB39E');
    expect(state.masks[northZone.id]?.isComplete).toBe(true);

    // Undo restores previous Sage Mist color; Redo restores Terracotta Blush.
    const undone = undo(state);
    expect(undone.changed).toBe(true);
    expect(undone.state.surfacePaintColors['wall_north']).toBe('#CFD9C8');

    const redone = redo(undone.state);
    expect(redone.changed).toBe(true);
    expect(redone.state.surfacePaintColors['wall_north']).toBe('#DFB39E');

    // Save/restore retains custom wall paint colors.
    const saved = RoomSaveStateSchema.parse(
      exportRoomSaveState(redone.state, '2026-12-26T00:00:00.000Z'),
    );
    const restored = restoreRoomSession(ROOM_01_ATTIC_NOOK, BASE_CATALOG, saved);
    expect(restored.surfacePaintColors['wall_north']).toBe('#DFB39E');
  });

  it('stashes a furniture host together with stacked children and auto-places from stash cleanly', () => {
    let state = createRoomSession(ROOM_01_ATTIC_NOOK, BASE_CATALOG);

    // Non-stashable items (trash, broken fixtures, moving boxes) are rejected.
    expect(stashEntity(state, 'trash_paper_01').error?.code).toBe(
      'NOT_STASHABLE',
    );
    expect(stashEntity(state, 'fixture_window_planks').error?.code).toBe(
      'NOT_STASHABLE',
    );
    expect(stashEntity(state, 'box_decor_01').error?.code).toBe('NOT_STASHABLE');

    // Stashing desk_main also returns lamp_desk_starter and mug_desk_starter to tray!
    const stashed = stashEntity(state, 'desk_main');
    expect(stashed.changed).toBe(true);
    expect(stashed.events).toEqual([
      {
        type: 'entity_stashed',
        instanceId: 'desk_main',
        catalogItemId: 'desk_oak',
        returnedChildIds: ['lamp_desk_starter', 'mug_desk_starter'],
      },
    ]);
    state = stashed.state;
    expect(state.entities.some((e) => e.instanceId === 'desk_main')).toBe(false);
    expect(
      state.entities.some((e) => e.instanceId === 'lamp_desk_starter'),
    ).toBe(false);
    expect(state.stashedCatalogIds).toEqual([
      'desk_oak',
      'lamp_desk_warm',
      'mug_ceramic',
    ]);

    // Auto-place desk_oak back from stash -> consumes from stash and validates cleanly.
    const placed = autoPlaceCatalogItem(state, 'desk_oak', {
      consumeFromStash: true,
    });
    expect(placed.changed).toBe(true);
    expect(placed.state.stashedCatalogIds).toEqual([
      'lamp_desk_warm',
      'mug_ceramic',
    ]);
    state = placed.state;

    // Auto-place surface_top & wall decor items from catalog directly.
    const placedTeapot = autoPlaceCatalogItem(state, 'teapot_ceramic_set');
    expect(placedTeapot.changed).toBe(true);
    const placedShelf = autoPlaceCatalogItem(
      placedTeapot.state,
      'shelf_wall_oak',
    );
    expect(placedShelf.changed).toBe(true);

    for (const entity of placedShelf.state.entities) {
      expect(
        validateEntityPlacement(
          entity,
          placedShelf.state.entities,
          BASE_CATALOG,
          ROOM_01_ATTIC_NOOK,
        ),
      ).toEqual({ ok: true });
    }

    // Undo/Redo works symmetrically on auto-place and stash.
    const undonePlace = undo(placedShelf.state);
    expect(undonePlace.state.entities.length).toBe(
      placedTeapot.state.entities.length,
    );
  });

  it('validates Room 02 integrity and completes a full deterministic 0% to 100% playthrough', () => {
    expect(ROOM_LIST.map((r) => r.id)).toContain('room_02_sunroom_studio');
    expect(ROOM_01_ATTIC_NOOK.architectureStyle).toBe('attic_eaves');
    expect(ROOM_02_SUNROOM_STUDIO.architectureStyle).toBe(
      'sunroom_conservatory',
    );
    const report = validateRoomIntegrity(ROOM_02_SUNROOM_STUDIO, BASE_CATALOG);
    expect(report).toEqual({ valid: true, errors: [] });

    let state = createRoomSession(ROOM_02_SUNROOM_STUDIO, BASE_CATALOG, {
      seed: 'room02-playthrough',
    });
    expect(state.progress.completionPercent).toBe(0);
    expect(state.activeMood).toBe('golden_hour');

    // 1. Trash
    state = selectTool(state, 'trash_bag').state;
    const trash = state.entities.filter(
      (e) => BASE_CATALOG[e.catalogItemId]?.removableWith === 'trash_bag',
    );
    expect(trash.length).toBe(5);
    for (const t of trash) {
      const res = removeEntityWithTool(state, t.instanceId);
      expect(res.changed).toBe(true);
      state = res.state;
    }

    // 2. Broken fixtures
    state = selectTool(state, 'crowbar').state;
    const fixtures = state.entities.filter(
      (e) => BASE_CATALOG[e.catalogItemId]?.removableWith === 'crowbar',
    );
    expect(fixtures.length).toBe(2);
    for (const f of fixtures) {
      const res = removeEntityWithTool(state, f.instanceId);
      expect(res.changed).toBe(true);
      state = res.state;
    }

    // 3. Unpack both boxes
    state = selectTool(state, 'hand').state;
    for (const boxId of ['sunroom_box_01', 'sunroom_box_02']) {
      const res = unpackBox(state, boxId);
      expect(res.changed, res.error?.message).toBe(true);
      state = res.state;
    }
    expect(state.unlockedNoteIds).toContain('note_sunroom_tea');

    // Verify all entities remain spatially valid after unpacking.
    for (const entity of state.entities) {
      expect(
        validateEntityPlacement(
          entity,
          state.entities,
          BASE_CATALOG,
          ROOM_02_SUNROOM_STUDIO,
        ),
        `Entity ${entity.instanceId} failed placement`,
      ).toEqual({ ok: true });
    }

    // 4. Scrub floor + paint walls
    state = selectTool(state, 'mop_sponge').state;
    for (const zone of ROOM_02_SUNROOM_STUDIO.cleanableZones.filter(
      (z) => z.kind === 'dirt_stain',
    )) {
      state = sweepZone(state, zone, 'mop_sponge');
    }

    state = selectTool(state, 'paint_roller').state;
    for (const zone of ROOM_02_SUNROOM_STUDIO.cleanableZones.filter(
      (z) => z.kind === 'wall_paint',
    )) {
      state = sweepZone(state, zone, 'paint_roller');
    }

    expect(state.progress.completionPercent).toBe(100);
    expect(state.progress.isRoomComplete).toBe(true);
    expect(state.unlockedNoteIds).toEqual([
      'note_sunroom_tea',
      'note_sunroom_complete',
    ]);

    // 5. Save & restore parity
    const saved = exportRoomSaveState(state, '2026-12-26T00:00:00.000Z');
    const restored = restoreRoomSession(
      ROOM_02_SUNROOM_STUDIO,
      BASE_CATALOG,
      saved,
    );
    expect(restored.progress.completionPercent).toBe(100);
    expect(restored.entities).toEqual(state.entities);
  });

  it('completes Room 01 North wall painting without ever rolling over the window glass', () => {
    let state = createRoomSession(ROOM_01_ATTIC_NOOK, BASE_CATALOG, {
      seed: 'window-exclusion-e2e',
    });
    state = selectTool(state, 'paint_roller').state;

    const northZone = ROOM_01_ATTIC_NOOK.cleanableZones.find(
      (z) => z.surfaceId === 'wall_north' && z.kind === 'wall_paint',
    );
    expect(northZone).toBeDefined();
    if (!northZone) {
      return;
    }

    // Confirm initial mask excludes window glass cells (room UV u:[0.4375..0.6875], v:[1.1/2.8..2.1/2.8]).
    const initialMask = state.masks[northZone.id];
    expect(initialMask).toBeDefined();
    expect(initialMask!.totalTargetCells).toBeLessThan(
      northZone.maskResolution ** 2,
    );

    // Paint ONLY the 4 solid wall strips around the window opening:
    // Left strip (u: 0..0.41), Right strip (u: 0.71..1.0), Below sill (v: 0.04..0.37), Above header (v: 0.77..1.0).
    state = beginSurfaceStroke(state);
    const r = 0.08;
    // Left strip
    for (const u of [0.07, 0.21, 0.35]) {
      state = applySurfaceToolStroke(state, {
        tool: 'paint_roller',
        surfaceId: 'wall_north',
        fromU: u,
        fromV: 0.04,
        toU: u,
        toV: 1.0,
        radiusUv: r,
      }).state;
    }
    // Right strip
    for (const u of [0.75, 0.88, 0.96]) {
      state = applySurfaceToolStroke(state, {
        tool: 'paint_roller',
        surfaceId: 'wall_north',
        fromU: u,
        fromV: 0.04,
        toU: u,
        toV: 1.0,
        radiusUv: r,
      }).state;
    }
    // Below window sill
    for (const v of [0.1, 0.24, 0.34]) {
      state = applySurfaceToolStroke(state, {
        tool: 'paint_roller',
        surfaceId: 'wall_north',
        fromU: 0.4,
        fromV: v,
        toU: 0.72,
        toV: v,
        radiusUv: r,
      }).state;
    }
    // Above window header
    for (const v of [0.81, 0.93]) {
      state = applySurfaceToolStroke(state, {
        tool: 'paint_roller',
        surfaceId: 'wall_north',
        fromU: 0.4,
        fromV: v,
        toU: 0.72,
        toV: v,
        radiusUv: r,
      }).state;
    }
    state = commitSurfaceStroke(state);

    expect(state.masks[northZone.id]?.isComplete).toBe(true);
    expect(state.masks[northZone.id]?.coverageRatio).toBe(1);
  });

  it('prevents wall/bookshelf clipping on box unpack, avoids soft-lock via stash overflow, and enforces strict stash & ID checks', () => {
    // 1. Unpack Room 01 boxes: frame_art_large must NOT clip into bookshelf_west (x:0..1, z:4..7, h:1.85m).
    let r1 = createRoomSession(ROOM_01_ATTIC_NOOK, BASE_CATALOG);
    r1 = unpackBox(r1, 'box_decor_01').state;
    const unpackR1Box2 = unpackBox(r1, 'box_books_01');
    expect(unpackR1Box2.changed).toBe(true);
    const r1Art = unpackR1Box2.state.entities.find(
      (e) => e.catalogItemId === 'frame_art_large',
    );
    expect(r1Art).toBeDefined();
    if (r1Art && r1Art.mountType === 'wall_west') {
      const overlapsBookshelfZ = r1Art.gridZ <= 7 && r1Art.gridZ + 2 >= 4;
      const overlapsBookshelfY = (r1Art.wallElevationMeters ?? 0) < 1.85;
      expect(overlapsBookshelfZ && overlapsBookshelfY).toBe(false);
    }

    // 2. Stash all stackable furniture in Room 01 -> unpacking box_decor_01 must NOT soft-lock!
    // Overflow surface_top items go cleanly into stashedCatalogIds.
    let stripped = createRoomSession(ROOM_01_ATTIC_NOOK, BASE_CATALOG);
    for (const hostId of ['desk_main', 'bookshelf_west', 'side_table_nook']) {
      stripped = stashEntity(stripped, hostId).state;
    }
    const unpackNoTables = unpackBox(stripped, 'box_decor_01');
    expect(unpackNoTables.changed).toBe(true);
    expect(unpackNoTables.state.openedBoxIds).toContain('box_decor_01');
    expect(unpackNoTables.state.stashedCatalogIds).toContain('vinyl_player_retro');
    expect(unpackNoTables.state.stashedCatalogIds).toContain('plant_pothos_small');

    // 3. consumeFromStash: true when item is NOT in stash must fail cleanly instead of spawning free item.
    const notInStash = autoPlaceCatalogItem(r1, 'sofa_boucle', {
      consumeFromStash: true,
    });
    expect(notInStash.changed).toBe(false);
    expect(notInStash.error?.code).toBe('ITEM_NOT_IN_STASH');

    // 4. Floor auto-placement tries 90-degree fallback when only a rotated gap fits (desk_oak is 5x3 -> fits 3x5).
    const narrowGapEntities = [];
    for (let x = 0; x < 16; x++) {
      for (let z = 0; z < 16; z++) {
        // Leave ONLY a 3-wide x 5-deep vertical corridor at x:[6..8], z:[5..9].
        if (x >= 6 && x <= 8 && z >= 5 && z <= 9) {
          continue;
        }
        narrowGapEntities.push({
          instanceId: `blk_${x}_${z}`,
          catalogItemId: 'trash_paper_pile',
          mountType: 'floor' as const,
          gridX: x,
          gridZ: z,
          rotation: 0 as const,
        });
      }
    }
    const narrowState: RoomSessionState = {
      ...createRoomSession(ROOM_01_ATTIC_NOOK, BASE_CATALOG),
      entities: narrowGapEntities,
    };
    const rotatedDesk = autoPlaceCatalogItem(narrowState, 'desk_oak');
    expect(rotatedDesk.changed).toBe(true);
    const placedDesk = rotatedDesk.state.entities.find(
      (e) => e.catalogItemId === 'desk_oak',
    );
    expect(placedDesk).toMatchObject({ gridX: 6, gridZ: 5, rotation: 90 });

    // 5. Removing trash_paper_01 then calling placeCatalogItem with the same instanceId must fail (no ID reuse).
    let afterTrash = createRoomSession(ROOM_01_ATTIC_NOOK, BASE_CATALOG);
    afterTrash = selectTool(afterTrash, 'trash_bag').state;
    afterTrash = removeEntityWithTool(afterTrash, 'trash_paper_01').state;
    const reuseRemoved = placeCatalogItem(afterTrash, 'plant_monstera', {
      mountType: 'floor',
      gridX: 6,
      gridZ: 12,
      rotation: 0,
      instanceId: 'trash_paper_01',
    });
    expect(reuseRemoved.changed).toBe(false);
    expect(reuseRemoved.error?.code).toBe('DUPLICATE_INSTANCE_ID');

    // 6. An empty box spawned via placeCatalogItem (no containsItemIds) can be stashed cleanly.
    const placedEmptyBox = placeCatalogItem(afterTrash, 'box_decor_small', {
      mountType: 'floor',
      gridX: 6,
      gridZ: 12,
      rotation: 0,
      instanceId: 'empty_box_test',
    });
    expect(placedEmptyBox.changed).toBe(true);
    const stashedEmptyBox = stashEntity(placedEmptyBox.state, 'empty_box_test');
    expect(stashedEmptyBox.changed).toBe(true);
  });
});
