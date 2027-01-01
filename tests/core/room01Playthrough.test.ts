import { describe, expect, it } from 'vitest';
import { BASE_CATALOG, ROOM_01_ATTIC_NOOK } from '../../src/content';
import {
  RoomSaveStateSchema,
  applySurfaceToolStroke,
  beginSurfaceStroke,
  commitSurfaceStroke,
  createRoomSession,
  exportRoomSaveState,
  moveEntity,
  removeEntityWithTool,
  restoreRoomSession,
  selectTool,
  setLightingMood,
  unpackBox,
  validateEntityPlacement,
  type CleanableZone,
  type RoomDomainEvent,
  type RoomSessionState,
} from '../../src/core';

/**
 * Simulates horizontal back-and-forth scrubbing/rolling passes across a zone's
 * normalized surface UV bounds until the zone completes.
 */
function sweepZoneToCompletion(
  initialState: RoomSessionState,
  zone: CleanableZone,
  tool: 'mop_sponge' | 'paint_roller',
): { state: RoomSessionState; events: RoomDomainEvent[] } {
  const { u0, v0, u1, v1 } = zone.bounds;
  const spanU = u1 - u0;
  const spanV = v1 - v0;
  const radiusUv = Math.min(spanU, spanV) * 0.14;
  const rows = 8;

  let state = beginSurfaceStroke(initialState);
  const events: RoomDomainEvent[] = [];

  for (let row = 0; row < rows; row++) {
    const v = v0 + ((row + 0.5) / rows) * spanV;
    const leftToRight = row % 2 === 0;
    const res = applySurfaceToolStroke(state, {
      tool,
      surfaceId: zone.surfaceId,
      fromU: leftToRight ? u0 : u1,
      fromV: v,
      toU: leftToRight ? u1 : u0,
      toV: v,
      radiusUv,
    });
    state = res.state;
    events.push(...res.events);
    if (state.masks[zone.id]?.isComplete) {
      break;
    }
  }

  state = commitSurfaceStroke(state);
  return { state, events };
}

describe('Headless Room 01 (Cozy Attic Nook) Full Playthrough', () => {
  it('completes Room 01 deterministically from 0% to 100% and round-trips save/restore identically', () => {
    let state = createRoomSession(ROOM_01_ATTIC_NOOK, BASE_CATALOG, {
      seed: 'playthrough-room01-seed',
    });

    const allEvents: RoomDomainEvent[] = [];

    // 1. Verify initial untouched state.
    expect(state.progress.completionPercent).toBe(0);
    expect(state.progress.isRoomComplete).toBe(false);
    expect(state.unlockedNoteIds).toEqual([]);

    // 2. Remove all scattered trash with `trash_bag`.
    const selectBag = selectTool(state, 'trash_bag');
    state = selectBag.state;
    allEvents.push(...selectBag.events);

    const trashEntities = state.entities.filter(
      (e) => BASE_CATALOG[e.catalogItemId]?.removableWith === 'trash_bag',
    );
    expect(trashEntities.length).toBe(6);

    for (const trash of trashEntities) {
      const res = removeEntityWithTool(state, trash.instanceId);
      expect(res.changed).toBe(true);
      state = res.state;
      allEvents.push(...res.events);
    }
    expect(state.progress.trash.ratio).toBe(1);

    // 3. Remove all broken fixtures with `crowbar`.
    const selectCrowbar = selectTool(state, 'crowbar');
    state = selectCrowbar.state;
    allEvents.push(...selectCrowbar.events);

    const fixtureEntities = state.entities.filter(
      (e) => BASE_CATALOG[e.catalogItemId]?.removableWith === 'crowbar',
    );
    expect(fixtureEntities.length).toBe(2);

    for (const fixture of fixtureEntities) {
      const res = removeEntityWithTool(state, fixture.instanceId);
      expect(res.changed).toBe(true);
      state = res.state;
      allEvents.push(...res.events);
    }
    expect(state.progress.fixtures.ratio).toBe(1);

    // 4. Unpack all moving boxes with `hand` and validate every spawned item.
    const selectHand = selectTool(state, 'hand');
    state = selectHand.state;
    allEvents.push(...selectHand.events);

    const boxIds = ['box_decor_01', 'box_books_01', 'box_memories_01'];
    const unpackedSpawnIds: string[] = [];

    for (const boxId of boxIds) {
      const res = unpackBox(state, boxId);
      expect(res.changed, `Failed to unpack ${boxId}: ${res.error?.message}`).toBe(
        true,
      );
      state = res.state;
      allEvents.push(...res.events);

      const unpackEvent = res.events.find((e) => e.type === 'box_unpacked');
      expect(unpackEvent).toBeDefined();
      if (unpackEvent && unpackEvent.type === 'box_unpacked') {
        unpackedSpawnIds.push(...unpackEvent.spawnedInstanceIds);
      }
    }

    expect(state.openedBoxIds).toEqual(boxIds);
    expect(state.progress.unpacking.ratio).toBe(1);
    expect(unpackedSpawnIds).toHaveLength(8);

    // Every entity currently in the room (starter + all 6 unpacked surface_top & wall items) must pass placement validation.
    for (const entity of state.entities) {
      expect(
        validateEntityPlacement(
          entity,
          state.entities,
          BASE_CATALOG,
          ROOM_01_ATTIC_NOOK,
        ),
        `Entity "${entity.instanceId}" failed placement after unpacking`,
      ).toEqual({ ok: true });
    }

    // Unpacked North wall postcard frame must NOT land on the unboarded window opening (gridX: 7..10)
    // AND keeps a 1-cell breathing margin clear of the sheer curtains (gridX: 6 and 11)!
    const unpackedPhoto = state.entities.find(
      (e) => e.catalogItemId === 'frame_photo_small',
    );
    expect(unpackedPhoto).toBeDefined();
    if (unpackedPhoto && unpackedPhoto.mountType === 'wall_north') {
      const overlapsWindowOrCurtainX =
        unpackedPhoto.gridX <= 11 && unpackedPhoto.gridX + 1 >= 6;
      const elev = unpackedPhoto.wallElevationMeters ?? 0;
      const overlapsWindowY = elev < 2.1 && elev + 0.45 > 1.1;
      expect(overlapsWindowOrCurtainX && overlapsWindowY).toBe(false);
    }

    // Both hidden Room 01 secret notes must have unlocked on unpacking box_decor_01 and box_memories_01.
    expect(state.unlockedNoteIds).toEqual([
      'note_attic_welcome',
      'note_attic_heirloom',
    ]);
    expect(
      allEvents.filter(
        (e) =>
          e.type === 'note_unlocked' && e.noteId === 'note_attic_welcome',
      ),
    ).toHaveLength(1);
    expect(
      allEvents.filter(
        (e) =>
          e.type === 'note_unlocked' && e.noteId === 'note_attic_heirloom',
      ),
    ).toHaveLength(1);

    // 5. Scrub all floor `dirt_stain` zones with `mop_sponge`.
    const selectMop = selectTool(state, 'mop_sponge');
    state = selectMop.state;
    allEvents.push(...selectMop.events);

    const dirtZones = ROOM_01_ATTIC_NOOK.cleanableZones.filter(
      (z) => z.kind === 'dirt_stain',
    );
    expect(dirtZones.length).toBe(2);

    for (const zone of dirtZones) {
      const swept = sweepZoneToCompletion(state, zone, 'mop_sponge');
      state = swept.state;
      allEvents.push(...swept.events);
      expect(state.masks[zone.id]?.isComplete).toBe(true);
      expect(state.masks[zone.id]?.coverageRatio).toBe(1);
    }
    expect(state.progress.cleaning.ratio).toBe(1);

    // 6. Paint all wall `wall_paint` zones with `paint_roller`.
    const selectRoller = selectTool(state, 'paint_roller');
    state = selectRoller.state;
    allEvents.push(...selectRoller.events);

    const paintZones = ROOM_01_ATTIC_NOOK.cleanableZones.filter(
      (z) => z.kind === 'wall_paint',
    );
    expect(paintZones.length).toBe(2);

    for (const zone of paintZones) {
      const swept = sweepZoneToCompletion(state, zone, 'paint_roller');
      state = swept.state;
      allEvents.push(...swept.events);
      expect(state.masks[zone.id]?.isComplete).toBe(true);
      expect(state.masks[zone.id]?.coverageRatio).toBe(1);
    }
    expect(state.progress.painting.ratio).toBe(1);

    // 7. Assert 100% completion and single `room_completed` domain event.
    expect(state.progress.overallRatio).toBe(1);
    expect(state.progress.completionPercent).toBe(100);
    expect(state.progress.isRoomComplete).toBe(true);
    expect(allEvents.filter((e) => e.type === 'room_completed')).toEqual([
      { type: 'room_completed', roomId: 'room_01_attic_nook' },
    ]);

    // Post-completion cozy decorating & mood switch should keep 100% and NOT re-emit `room_completed`.
    const moodSwitch = setLightingMood(state, 'golden_hour');
    state = moodSwitch.state;
    allEvents.push(...moodSwitch.events);

    const chairMove = moveEntity(state, 'armchair_reading', {
      gridX: 6,
      gridZ: 9,
    });
    expect(chairMove.changed).toBe(true);
    state = chairMove.state;
    allEvents.push(...chairMove.events);

    expect(allEvents.filter((e) => e.type === 'room_completed')).toHaveLength(
      1,
    );

    // 8. Export save -> JSON round-trip -> Zod parse -> restoreRoomSession -> verify exact parity.
    const exported = exportRoomSaveState(state, '2026-12-24T12:00:00.000Z');
    const serialized = JSON.stringify(exported);
    const parsedSave = RoomSaveStateSchema.parse(JSON.parse(serialized));

    const restored = restoreRoomSession(
      ROOM_01_ATTIC_NOOK,
      BASE_CATALOG,
      parsedSave,
    );

    expect(restored.progress.completionPercent).toBe(100);
    expect(restored.progress.isRoomComplete).toBe(true);
    expect(restored.activeMood).toBe('golden_hour');
    expect(restored.entities).toEqual(state.entities);
    expect(restored.removedEntityIds).toEqual(state.removedEntityIds);
    expect(restored.openedBoxIds).toEqual(state.openedBoxIds);
    expect(restored.unlockedNoteIds).toEqual(state.unlockedNoteIds);
    expect(restored.undoStack).toEqual([]);
    expect(restored.redoStack).toEqual([]);

    for (const zone of ROOM_01_ATTIC_NOOK.cleanableZones) {
      const originalMask = state.masks[zone.id];
      const restoredMask = restored.masks[zone.id];
      expect(restoredMask).toBeDefined();
      expect(restoredMask?.isComplete).toBe(true);
      expect(restoredMask?.coverageRatio).toBe(1);
      expect(restoredMask?.progress).toEqual(originalMask?.progress);
      expect(restoredMask?.target).toEqual(originalMask?.target);
    }
  });
});
