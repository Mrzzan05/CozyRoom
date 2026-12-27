import {
  calculateRoomProgress,
  captureUndoSnapshot,
  evaluateSecretNoteUnlocks,
  flushPendingStrokeIfAny,
  pushUndoSnapshot,
  type ActionResult,
  type RoomDomainEvent,
  type RoomSessionState,
} from '../engine';
import type { ToolId } from '../schemas';

export const CROWBAR_PRY_HITS_REQUIRED = 3;

function omitPryEntry(
  pryMap: Readonly<Record<string, number>>,
  instanceId: string,
): Readonly<Record<string, number>> {
  if (!Object.prototype.hasOwnProperty.call(pryMap, instanceId)) {
    return pryMap;
  }
  const next: Record<string, number> = { ...pryMap };
  delete next[instanceId];
  return next;
}

/**
 * Removes a trash item (`trash_bag`) or broken fixture (`crowbar`) from the room,
 * updates progress, records an Undo snapshot, and evaluates completion/secret notes.
 */
export function removeEntityWithTool(
  state: RoomSessionState,
  instanceId: string,
  activeTool?: ToolId,
): ActionResult {
  const requestedTool = activeTool ?? state.activeTool;
  // Preserve an active transaction when batch-sweeping trash with `trash_bag`
  // so an entire multi-item swipe collapses into ONE Undo step upon `commitSurfaceStroke`.
  const isBatchedTrashSweep =
    requestedTool === 'trash_bag' && state.pendingStroke !== null;
  const settled = isBatchedTrashSweep
    ? state
    : flushPendingStrokeIfAny(state);
  const tool = activeTool ?? settled.activeTool;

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

  const item = Object.prototype.hasOwnProperty.call(
    settled.catalog,
    entity.catalogItemId,
  )
    ? settled.catalog[entity.catalogItemId]
    : undefined;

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

  if (item.removableWith === null) {
    return {
      state: settled,
      changed: false,
      events: [],
      error: {
        code: 'NOT_REMOVABLE',
        message: `Entity "${instanceId}" (${item.id}) cannot be removed with a tool.`,
      },
    };
  }

  if (tool !== item.removableWith) {
    return {
      state: settled,
      changed: false,
      events: [],
      error: {
        code: 'TOOL_MISMATCH',
        message: `Entity "${instanceId}" requires "${item.removableWith}", but active tool is "${tool}".`,
      },
    };
  }

  const nextEntities = settled.entities.filter(
    (e) => e.instanceId !== instanceId,
  );
  const nextRemovedIds = settled.removedEntityIds.includes(instanceId)
    ? [...settled.removedEntityIds]
    : [...settled.removedEntityIds, instanceId];
  const nextPryProgress = omitPryEntry(
    settled.pryProgressByEntityId,
    instanceId,
  );

  const nextProgress = calculateRoomProgress({
    room: settled.room,
    catalog: settled.catalog,
    removedEntityIds: nextRemovedIds,
    openedBoxIds: settled.openedBoxIds,
    masks: settled.masks,
  });

  const roomJustCompleted =
    !settled.progress.isRoomComplete && nextProgress.isRoomComplete;

  const events: RoomDomainEvent[] = [
    {
      type: 'entity_removed',
      instanceId,
      catalogItemId: entity.catalogItemId,
      tool: item.removableWith,
    },
  ];

  const noteEval = evaluateSecretNoteUnlocks(
    settled.room,
    settled.unlockedNoteIds,
    { roomJustCompleted },
  );
  events.push(...noteEval.events);

  if (roomJustCompleted) {
    events.push({
      type: 'room_completed',
      roomId: settled.room.id,
    });
  }

  if (isBatchedTrashSweep && settled.pendingStroke !== null) {
    const nextState: RoomSessionState = {
      ...settled,
      entities: nextEntities,
      removedEntityIds: nextRemovedIds,
      pryProgressByEntityId: nextPryProgress,
      unlockedNoteIds: noteEval.nextUnlockedNoteIds,
      progress: nextProgress,
      pendingStroke: {
        ...settled.pendingStroke,
        hadChanges: true,
      },
      redoStack: [],
    };

    return {
      state: nextState,
      changed: true,
      events,
    };
  }

  const snapshot = captureUndoSnapshot(settled);
  const nextState: RoomSessionState = {
    ...settled,
    entities: nextEntities,
    removedEntityIds: nextRemovedIds,
    pryProgressByEntityId: nextPryProgress,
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
 * Applies a single deterministic crowbar pry step against a broken fixture.
 * Intermediate hits (1..required-1) record Undo snapshots and persist in save data;
 * the final hit detaches the fixture via `removeEntityWithTool`.
 */
export function pryFixtureWithCrowbar(
  state: RoomSessionState,
  instanceId: string,
  activeTool?: ToolId,
): ActionResult {
  const settled = flushPendingStrokeIfAny(state);
  const tool = activeTool ?? settled.activeTool;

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

  const item = Object.prototype.hasOwnProperty.call(
    settled.catalog,
    entity.catalogItemId,
  )
    ? settled.catalog[entity.catalogItemId]
    : undefined;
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

  if (item.removableWith !== 'crowbar') {
    return {
      state: settled,
      changed: false,
      events: [],
      error: {
        code: item.removableWith === null ? 'NOT_REMOVABLE' : 'TOOL_MISMATCH',
        message: `Entity "${instanceId}" cannot be pried with crowbar.`,
      },
    };
  }

  if (tool !== 'crowbar') {
    return {
      state: settled,
      changed: false,
      events: [],
      error: {
        code: 'TOOL_MISMATCH',
        message: `Entity "${instanceId}" requires "crowbar", but active tool is "${tool}".`,
      },
    };
  }

  const nextStage = (settled.pryProgressByEntityId[instanceId] ?? 0) + 1;
  if (nextStage >= CROWBAR_PRY_HITS_REQUIRED) {
    return removeEntityWithTool(settled, instanceId, 'crowbar');
  }

  const snapshot = captureUndoSnapshot(settled);
  const nextState: RoomSessionState = {
    ...settled,
    pryProgressByEntityId: {
      ...settled.pryProgressByEntityId,
      [instanceId]: nextStage,
    },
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
        type: 'fixture_pried',
        instanceId,
        catalogItemId: entity.catalogItemId,
        stage: nextStage,
        requiredHits: CROWBAR_PRY_HITS_REQUIRED,
      },
    ],
  };
}
