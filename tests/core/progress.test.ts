import { describe, expect, it } from 'vitest';
import { BASE_CATALOG, ROOM_01_ATTIC_NOOK } from '../../src/content';
import {
  CROWBAR_PRY_HITS_REQUIRED,
  RoomDefinitionSchema,
  calculateRoomProgress,
  createRoomSession,
  exportRoomSaveState,
  pryFixtureWithCrowbar,
  redo,
  restoreRoomSession,
  selectTool,
  undo,
} from '../../src/core';

describe('calculateRoomProgress & save reconciliation', () => {
  it('starts at 0% even when a room omits some task categories whose weights are non-zero', () => {
    const partialRoom = RoomDefinitionSchema.parse({
      ...ROOM_01_ATTIC_NOOK,
      id: 'room_partial_categories',
      mode: 'sandbox',
      // Only 1 box and 1 dirt stain — zero trash, zero fixtures, zero wall paint.
      cleanableZones: ROOM_01_ATTIC_NOOK.cleanableZones.filter(
        (z) => z.id === 'zone_floor_spill_center',
      ),
      initialEntities: ROOM_01_ATTIC_NOOK.initialEntities.filter(
        (e) => e.instanceId === 'box_decor_01' || e.instanceId === 'desk_main',
      ),
      secretNotes: [],
    });

    const session = createRoomSession(partialRoom, BASE_CATALOG);
    expect(session.progress.trash.total).toBe(0);
    expect(session.progress.trash.ratio).toBe(1);
    expect(session.progress.fixtures.total).toBe(0);
    expect(session.progress.fixtures.ratio).toBe(1);
    expect(session.progress.painting.total).toBe(0);
    expect(session.progress.painting.ratio).toBe(1);

    // Crucial: untouched room must start at 0% overall, NOT 60%!
    expect(session.progress.overallRatio).toBe(0);
    expect(session.progress.completionPercent).toBe(0);
    expect(session.progress.isRoomComplete).toBe(false);
  });

  it('caps completionPercent at 99% whenever rawOverall rounds to 100% but tasks remain incomplete', () => {
    const session = createRoomSession(ROOM_01_ATTIC_NOOK, BASE_CATALOG);
    const almostDoneMasks = Object.fromEntries(
      Object.entries(session.masks).map(([id, mask]) => [
        id,
        id === 'zone_wall_west_peel'
          ? { ...mask, coverageRatio: 0.99, isComplete: false }
          : { ...mask, coverageRatio: 1, isComplete: true },
      ]),
    );

    const allTrashAndFixtures = ROOM_01_ATTIC_NOOK.initialEntities
      .filter((e) => {
        const item = BASE_CATALOG[e.catalogItemId];
        return item && item.removableWith !== null;
      })
      .map((e) => e.instanceId);

    const allBoxes = ROOM_01_ATTIC_NOOK.initialEntities
      .filter((e) => BASE_CATALOG[e.catalogItemId]?.category === 'box')
      .map((e) => e.instanceId);

    const progress = calculateRoomProgress({
      room: ROOM_01_ATTIC_NOOK,
      catalog: BASE_CATALOG,
      removedEntityIds: allTrashAndFixtures,
      openedBoxIds: allBoxes,
      masks: almostDoneMasks,
    });

    expect(progress.isRoomComplete).toBe(false);
    expect(progress.overallRatio).toBeGreaterThan(0.995);
    expect(progress.completionPercent).toBe(99);
  });

  it('clamps NaN and out-of-range mask coverage ratios safely', () => {
    const session = createRoomSession(ROOM_01_ATTIC_NOOK, BASE_CATALOG);
    const badMasks = {
      ...session.masks,
      zone_floor_spill_center: {
        ...session.masks['zone_floor_spill_center']!,
        coverageRatio: Number.NaN,
      },
      zone_floor_dust_corners: {
        ...session.masks['zone_floor_dust_corners']!,
        coverageRatio: 1.8,
      },
    };

    const progress = calculateRoomProgress({
      room: ROOM_01_ATTIC_NOOK,
      catalog: BASE_CATALOG,
      removedEntityIds: [],
      openedBoxIds: [],
      masks: badMasks,
    });

    expect(Number.isFinite(progress.cleaning.ratio)).toBe(true);
    expect(progress.cleaning.ratio).toBeCloseTo(0.5, 6);
  });

  it('reconciles contradictory saved removedEntityIds and openedBoxIds against live entities on restore', () => {
    const fresh = createRoomSession(ROOM_01_ATTIC_NOOK, BASE_CATALOG);
    const exported = exportRoomSaveState(fresh, '2026-12-27T10:00:00.000Z');

    // Tamper save so removedEntityIds/openedBoxIds claim items are done even though they still exist in entities!
    const contradictorySave = {
      ...exported,
      removedEntityIds: ['trash_paper_01', 'fixture_window_planks'],
      openedBoxIds: ['box_decor_01'],
    };

    const restored = restoreRoomSession(
      ROOM_01_ATTIC_NOOK,
      BASE_CATALOG,
      contradictorySave,
    );

    expect(restored.removedEntityIds).toEqual([]);
    expect(restored.openedBoxIds).toEqual([]);
    expect(restored.progress.trash.completed).toBe(0);
    expect(restored.progress.fixtures.completed).toBe(0);
    expect(restored.progress.unpacking.completed).toBe(0);
  });
});

describe('pryFixtureWithCrowbar (deterministic multi-step core prying)', () => {
  it('requires 3 hits to detach a fixture, supports Undo/Redo on partial hits, and persists across save/restore', () => {
    expect(CROWBAR_PRY_HITS_REQUIRED).toBe(3);

    let state = createRoomSession(ROOM_01_ATTIC_NOOK, BASE_CATALOG);
    state = selectTool(state, 'crowbar').state;

    // Hit 1 -> stage 1/3, fixture stays in room
    const hit1 = pryFixtureWithCrowbar(state, 'fixture_window_planks');
    expect(hit1.changed).toBe(true);
    expect(hit1.events).toEqual([
      {
        type: 'fixture_pried',
        instanceId: 'fixture_window_planks',
        catalogItemId: 'broken_window_planks',
        stage: 1,
        requiredHits: 3,
      },
    ]);
    expect(hit1.state.pryProgressByEntityId['fixture_window_planks']).toBe(1);
    expect(
      hit1.state.entities.some((e) => e.instanceId === 'fixture_window_planks'),
    ).toBe(true);

    // Hit 2 -> stage 2/3
    const hit2 = pryFixtureWithCrowbar(hit1.state, 'fixture_window_planks');
    expect(hit2.changed).toBe(true);
    expect(hit2.state.pryProgressByEntityId['fixture_window_planks']).toBe(2);

    // Save & restore preserves partial pry stage 2/3!
    const saved = exportRoomSaveState(hit2.state, '2026-12-27T10:00:00+03:30');
    const restored = restoreRoomSession(ROOM_01_ATTIC_NOOK, BASE_CATALOG, saved);
    expect(restored.pryProgressByEntityId['fixture_window_planks']).toBe(2);

    // Undo reverts stage 2 -> stage 1; Redo restores stage 2!
    const undone = undo(hit2.state);
    expect(undone.changed).toBe(true);
    expect(undone.state.pryProgressByEntityId['fixture_window_planks']).toBe(1);
    const redone = redo(undone.state);
    expect(redone.changed).toBe(true);
    expect(redone.state.pryProgressByEntityId['fixture_window_planks']).toBe(2);

    // Hit 3 -> detaches fixture completely, emits entity_removed, clears pryProgress!
    const hit3 = pryFixtureWithCrowbar(redone.state, 'fixture_window_planks');
    expect(hit3.changed).toBe(true);
    expect(hit3.events).toContainEqual({
      type: 'entity_removed',
      instanceId: 'fixture_window_planks',
      catalogItemId: 'broken_window_planks',
      tool: 'crowbar',
    });
    expect(
      hit3.state.entities.some((e) => e.instanceId === 'fixture_window_planks'),
    ).toBe(false);
    expect(
      hit3.state.pryProgressByEntityId['fixture_window_planks'],
    ).toBeUndefined();
    expect(hit3.state.progress.fixtures.completed).toBe(1);

    // Undo after removal brings fixture back at stage 2/3!
    const undoDetach = undo(hit3.state);
    expect(
      undoDetach.state.entities.some(
        (e) => e.instanceId === 'fixture_window_planks',
      ),
    ).toBe(true);
    expect(
      undoDetach.state.pryProgressByEntityId['fixture_window_planks'],
    ).toBe(2);
  });
});
