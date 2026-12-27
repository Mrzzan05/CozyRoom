import {
  CURRENT_SAVE_SCHEMA_VERSION,
  RoomSaveStateSchema,
  type CatalogItem,
  type CleanableZone,
  type HexColor,
  type LightingMood,
  type MountType,
  type RoomDefinition,
  type RoomEntitySpawn,
  type RoomSaveState,
  type RotationQuarter,
  type SurfaceId,
  type ToolId,
} from '../schemas';
import {
  applyMaskStroke,
  computeZoneExcludedUvRects,
  createZoneMask,
  decodeMaskSnapshot,
  doesStrokeHitMaskTarget,
  encodeMaskSnapshot,
  type MaskRect,
  type ZoneMask,
} from './mask';
import {
  findFirstAvailableFloorSpot,
  getEntityFootprintCells,
  validateEntityPlacement,
  type PlacementErrorCode,
} from './placement';
import { calculateRoomProgress, type ProgressBreakdown } from './progress';

export const DEFAULT_MAX_HISTORY = 50;

export type ActionErrorCode =
  | 'ENTITY_NOT_FOUND'
  | 'CATALOG_ITEM_NOT_FOUND'
  | 'TOOL_MISMATCH'
  | 'NOT_REMOVABLE'
  | 'NOT_MOVABLE'
  | 'NOT_ROTATABLE'
  | 'NOT_STASHABLE'
  | 'NOT_UNPACKABLE_BOX'
  | 'INVALID_PLACEMENT'
  | 'NO_SPACE_FOR_UNPACK'
  | 'NO_SPACE_FOR_PLACEMENT'
  | 'ITEM_NOT_IN_STASH'
  | 'DUPLICATE_INSTANCE_ID'
  | 'INVALID_STROKE_INPUT'
  | 'INVALID_PAINT_COLOR';

export interface ActionError {
  readonly code: ActionErrorCode;
  readonly message: string;
  readonly placementCode?: PlacementErrorCode;
}

export type RoomDomainEvent =
  | { readonly type: 'tool_changed'; readonly from: ToolId; readonly to: ToolId }
  | {
      readonly type: 'mood_changed';
      readonly from: LightingMood;
      readonly to: LightingMood;
    }
  | {
      readonly type: 'paint_color_changed';
      readonly from: HexColor;
      readonly to: HexColor;
    }
  | {
      readonly type: 'surface_repainted';
      readonly surfaceId: SurfaceId;
      readonly color: HexColor;
    }
  | {
      readonly type: 'entity_stashed';
      readonly instanceId: string;
      readonly catalogItemId: string;
      readonly returnedChildIds: readonly string[];
    }
  | {
      readonly type: 'fixture_pried';
      readonly instanceId: string;
      readonly catalogItemId: string;
      readonly stage: number;
      readonly requiredHits: number;
    }
  | {
      readonly type: 'entity_removed';
      readonly instanceId: string;
      readonly catalogItemId: string;
      readonly tool: 'trash_bag' | 'crowbar';
    }
  | {
      readonly type: 'entity_moved';
      readonly instanceId: string;
      readonly gridX: number;
      readonly gridZ: number;
      readonly movedChildIds: readonly string[];
    }
  | {
      readonly type: 'entity_rotated';
      readonly instanceId: string;
      readonly rotation: RotationQuarter;
      readonly rotatedChildIds: readonly string[];
    }
  | {
      readonly type: 'entity_placed';
      readonly instanceId: string;
      readonly catalogItemId: string;
      readonly mountType: MountType;
    }
  | {
      readonly type: 'box_unpacked';
      readonly boxInstanceId: string;
      readonly spawnedInstanceIds: readonly string[];
      readonly stashedOverflowCatalogIds?: readonly string[];
    }
  | {
      readonly type: 'mask_updated';
      readonly zoneId: string;
      readonly surfaceId: SurfaceId;
      readonly dirtyRect: MaskRect;
      readonly coverageRatio: number;
    }
  | {
      readonly type: 'zone_completed';
      readonly zoneId: string;
      readonly surfaceId: SurfaceId;
      readonly kind: CleanableZone['kind'];
    }
  | {
      readonly type: 'note_unlocked';
      readonly noteId: string;
      readonly title: string;
    }
  | { readonly type: 'room_completed'; readonly roomId: string }
  | {
      readonly type: 'undo_applied';
      readonly remainingUndo: number;
      readonly remainingRedo: number;
    }
  | {
      readonly type: 'redo_applied';
      readonly remainingUndo: number;
      readonly remainingRedo: number;
    };

export interface ActionResult {
  readonly state: RoomSessionState;
  readonly changed: boolean;
  readonly events: readonly RoomDomainEvent[];
  readonly error?: ActionError;
}

export interface RoomUndoSnapshot {
  readonly entities: readonly RoomEntitySpawn[];
  readonly removedEntityIds: readonly string[];
  readonly openedBoxIds: readonly string[];
  readonly unlockedNoteIds: readonly string[];
  readonly masks: Readonly<Record<string, ZoneMask>>;
  readonly surfacePaintColors: Readonly<Record<string, HexColor>>;
  readonly stashedCatalogIds: readonly string[];
  readonly pryProgressByEntityId: Readonly<Record<string, number>>;
}

export interface PendingSurfaceStroke {
  readonly preStrokeSnapshot: RoomUndoSnapshot;
  readonly hadChanges: boolean;
}

export interface RoomSessionState {
  readonly room: RoomDefinition;
  readonly catalog: Readonly<Record<string, CatalogItem>>;
  readonly seed?: string;
  readonly activeTool: ToolId;
  readonly activeMood: LightingMood;
  readonly activePaintColor: HexColor;
  readonly surfacePaintColors: Readonly<Record<string, HexColor>>;
  readonly stashedCatalogIds: readonly string[];
  readonly pryProgressByEntityId: Readonly<Record<string, number>>;
  readonly entities: readonly RoomEntitySpawn[];
  readonly removedEntityIds: readonly string[];
  readonly openedBoxIds: readonly string[];
  readonly unlockedNoteIds: readonly string[];
  readonly knownInitialEntityIds: readonly string[];
  readonly masks: Readonly<Record<string, ZoneMask>>;
  readonly progress: ProgressBreakdown;
  readonly undoStack: readonly RoomUndoSnapshot[];
  readonly redoStack: readonly RoomUndoSnapshot[];
  readonly maxHistory: number;
  readonly pendingStroke: PendingSurfaceStroke | null;
}

export interface CreateRoomSessionOptions {
  readonly seed?: string;
  readonly maxHistory?: number;
  readonly initialTool?: ToolId;
}

export interface SurfaceStrokeSegmentInput {
  readonly tool?: 'mop_sponge' | 'paint_roller';
  readonly surfaceId: SurfaceId;
  readonly fromU: number;
  readonly fromV: number;
  readonly toU: number;
  readonly toV: number;
  readonly radiusUv: number;
  /**
   * Optional physical brush radius in world meters. When supplied, takes precedence
   * over `radiusUv` so brushes stamp exact circles regardless of surface/zone aspect ratio.
   */
  readonly radiusMeters?: number;
}

export interface SurfaceTargetQueryInput {
  readonly tool: 'mop_sponge' | 'paint_roller';
  readonly surfaceId: SurfaceId;
  readonly u: number;
  readonly v: number;
  readonly radiusUv?: number;
  readonly radiusMeters?: number;
}

function getSurfaceDimensionsMeters(
  surfaceId: SurfaceId,
  room: RoomDefinition,
): { readonly widthMeters: number; readonly heightMeters: number } {
  const roomWidth = room.gridWidth * room.cellSizeMeters;
  const roomDepth = room.gridDepth * room.cellSizeMeters;
  switch (surfaceId) {
    case 'floor':
      return { widthMeters: roomWidth, heightMeters: roomDepth };
    case 'wall_north':
    case 'wall_south':
      return { widthMeters: roomWidth, heightMeters: room.wallHeightMeters };
    case 'wall_west':
    case 'wall_east':
      return { widthMeters: roomDepth, heightMeters: room.wallHeightMeters };
  }
}

function resolveSurfaceBrushRadiiUv(
  surfaceId: SurfaceId,
  room: RoomDefinition,
  radiusUv: number | undefined,
  radiusMeters: number | undefined,
): { readonly surfaceRadiusU: number; readonly surfaceRadiusV: number } | null {
  const { widthMeters, heightMeters } = getSurfaceDimensionsMeters(
    surfaceId,
    room,
  );
  if (widthMeters <= 0 || heightMeters <= 0) {
    return null;
  }

  let physicalRadius: number;
  if (radiusMeters !== undefined) {
    if (!Number.isFinite(radiusMeters) || radiusMeters <= 0) {
      return null;
    }
    physicalRadius = radiusMeters;
  } else if (radiusUv !== undefined) {
    if (!Number.isFinite(radiusUv) || radiusUv <= 0) {
      return null;
    }
    physicalRadius = radiusUv * Math.max(widthMeters, heightMeters);
  } else {
    return null;
  }

  return {
    surfaceRadiusU: physicalRadius / widthMeters,
    surfaceRadiusV: physicalRadius / heightMeters,
  };
}

function cloneEntity(entity: RoomEntitySpawn): RoomEntitySpawn {
  return entity.containsItemIds !== undefined
    ? { ...entity, containsItemIds: [...entity.containsItemIds] }
    : { ...entity };
}

function buildDefaultSurfacePaintColors(
  room: RoomDefinition,
): Record<string, HexColor> {
  const colors: Record<string, HexColor> = {};
  for (const surface of room.surfaces) {
    if (surface.paintable) {
      colors[surface.id] = surface.targetPaintColor ?? '#F3EAE0';
    }
  }
  return colors;
}

function getDefaultActivePaintColor(
  surfacePaintColors: Readonly<Record<string, HexColor>>,
): HexColor {
  const first = Object.values(surfacePaintColors)[0];
  return first ?? '#F3EAE0';
}

/**
 * Captures a zero-clone immutable undo snapshot via structural sharing
 * (all state slices in RoomSessionState are replaced immutably on mutation).
 */
export function captureUndoSnapshot(state: RoomSessionState): RoomUndoSnapshot {
  return {
    entities: state.entities,
    removedEntityIds: state.removedEntityIds,
    openedBoxIds: state.openedBoxIds,
    unlockedNoteIds: state.unlockedNoteIds,
    masks: state.masks,
    surfacePaintColors: state.surfacePaintColors,
    stashedCatalogIds: state.stashedCatalogIds,
    pryProgressByEntityId: state.pryProgressByEntityId,
  };
}

/**
 * Pushes an undo snapshot onto the bounded undo stack and clears redo history.
 */
export function pushUndoSnapshot(
  undoStack: readonly RoomUndoSnapshot[],
  snapshot: RoomUndoSnapshot,
  maxHistory: number,
): readonly RoomUndoSnapshot[] {
  if (maxHistory <= 0) {
    return [];
  }
  const next = [...undoStack, snapshot];
  if (next.length > maxHistory) {
    return next.slice(next.length - maxHistory);
  }
  return next;
}

/**
 * Evaluates secret note unlocks for explicit trigger conditions without duplicating
 * already-unlocked note IDs.
 */
export function evaluateSecretNoteUnlocks(
  room: RoomDefinition,
  unlockedNoteIds: readonly string[],
  trigger: {
    readonly unpackedBoxId?: string;
    readonly explicitNoteId?: string;
    readonly completedZoneIds?: readonly string[];
    readonly roomJustCompleted?: boolean;
  },
): {
  readonly nextUnlockedNoteIds: readonly string[];
  readonly events: RoomDomainEvent[];
} {
  const unlockedSet = new Set(unlockedNoteIds);
  const nextUnlocked = [...unlockedNoteIds];
  const events: RoomDomainEvent[] = [];
  const completedZones = new Set(trigger.completedZoneIds ?? []);

  for (const note of room.secretNotes) {
    if (unlockedSet.has(note.id)) {
      continue;
    }

    let shouldUnlock = false;
    if (
      trigger.explicitNoteId !== undefined &&
      note.id === trigger.explicitNoteId
    ) {
      shouldUnlock = true;
    } else if (
      note.unlockCondition === 'on_unpack' &&
      trigger.unpackedBoxId !== undefined &&
      (note.targetId === undefined || note.targetId === trigger.unpackedBoxId)
    ) {
      shouldUnlock = true;
    } else if (
      note.unlockCondition === 'on_clean_zone' &&
      completedZones.size > 0 &&
      (note.targetId === undefined || completedZones.has(note.targetId))
    ) {
      shouldUnlock = true;
    } else if (
      note.unlockCondition === 'on_room_complete' &&
      trigger.roomJustCompleted === true
    ) {
      shouldUnlock = true;
    }

    if (shouldUnlock) {
      unlockedSet.add(note.id);
      nextUnlocked.push(note.id);
      events.push({
        type: 'note_unlocked',
        noteId: note.id,
        title: note.title,
      });
    }
  }

  return { nextUnlockedNoteIds: nextUnlocked, events };
}

/**
 * Finalizes an open pending stroke transaction cleanly if another discrete action or
 * undo/redo interrupts it.
 */
export function flushPendingStrokeIfAny(
  state: RoomSessionState,
): RoomSessionState {
  if (state.pendingStroke === null) {
    return state;
  }
  return commitSurfaceStroke(state);
}

/**
 * Initializes a brand-new deterministic RoomSessionState from a RoomDefinition and Catalog.
 */
export function createRoomSession(
  room: RoomDefinition,
  catalog: Record<string, CatalogItem>,
  options?: CreateRoomSessionOptions,
): RoomSessionState {
  const seed = options?.seed ?? room.roomSeed;
  const maxHistory = Math.max(0, options?.maxHistory ?? DEFAULT_MAX_HISTORY);
  const activeTool: ToolId = options?.initialTool ?? 'hand';

  const masks: Record<string, ZoneMask> = {};
  for (const zone of room.cleanableZones) {
    masks[zone.id] = createZoneMask(
      zone,
      seed,
      computeZoneExcludedUvRects(zone, room),
    );
  }

  const entities = room.initialEntities.map(cloneEntity);
  const removedEntityIds: string[] = [];
  const openedBoxIds: string[] = [];
  const unlockedNoteIds: string[] = [];
  const surfacePaintColors = buildDefaultSurfacePaintColors(room);
  const activePaintColor = getDefaultActivePaintColor(surfacePaintColors);
  const stashedCatalogIds: string[] = [];

  const progress = calculateRoomProgress({
    room,
    catalog,
    removedEntityIds,
    openedBoxIds,
    masks,
  });

  return {
    room,
    catalog,
    ...(seed !== undefined ? { seed } : {}),
    activeTool,
    activeMood: room.defaultMood,
    activePaintColor,
    surfacePaintColors,
    stashedCatalogIds,
    pryProgressByEntityId: {},
    entities,
    removedEntityIds,
    openedBoxIds,
    unlockedNoteIds,
    knownInitialEntityIds: room.initialEntities.map((e) => e.instanceId),
    masks,
    progress,
    undoStack: [],
    redoStack: [],
    maxHistory,
    pendingStroke: null,
  };
}

/**
 * Begins a continuous touch scrubbing/painting transaction so multiple stroke segments
 * collapse into ONE single Undo entry upon `commitSurfaceStroke`.
 */
export function beginSurfaceStroke(state: RoomSessionState): RoomSessionState {
  if (state.pendingStroke !== null) {
    return state;
  }
  return {
    ...state,
    pendingStroke: {
      preStrokeSnapshot: captureUndoSnapshot(state),
      hadChanges: false,
    },
  };
}

/**
 * Pure hit query answering whether touching `(u, v)` on `surfaceId` with `tool`
 * hits an actionable dirty/paintable region (not clean floor or window glass),
 * enabling Touch Control Protocol Priority 3 vs Priority 4 (camera orbit fallback).
 */
export function hasActionableSurfaceTargetAt(
  state: RoomSessionState,
  input: SurfaceTargetQueryInput,
): boolean {
  if (!Number.isFinite(input.u) || !Number.isFinite(input.v)) {
    return false;
  }

  const surface = state.room.surfaces.find((s) => s.id === input.surfaceId);
  if (!surface) {
    return false;
  }
  if (input.tool === 'mop_sponge' && !surface.cleanable) {
    return false;
  }
  if (input.tool === 'paint_roller' && !surface.paintable) {
    return false;
  }

  const radii = resolveSurfaceBrushRadiiUv(
    input.surfaceId,
    state.room,
    input.radiusUv,
    input.radiusMeters,
  );
  if (radii === null) {
    return false;
  }

  // Slight forgiveness margin on dirt stains so starting a swipe right beside a stain engages smoothly.
  const margin = input.tool === 'mop_sponge' ? 1.2 : 1.0;
  const queryRadiusU = radii.surfaceRadiusU * margin;
  const queryRadiusV = radii.surfaceRadiusV * margin;
  const targetKind: CleanableZone['kind'] =
    input.tool === 'mop_sponge' ? 'dirt_stain' : 'wall_paint';

  for (const zone of state.room.cleanableZones) {
    if (zone.surfaceId !== input.surfaceId || zone.kind !== targetKind) {
      continue;
    }

    const { u0, v0, u1, v1 } = zone.bounds;
    if (
      input.u + queryRadiusU < u0 ||
      input.u - queryRadiusU > u1 ||
      input.v + queryRadiusV < v0 ||
      input.v - queryRadiusV > v1
    ) {
      continue;
    }

    const currentMask = Object.prototype.hasOwnProperty.call(
      state.masks,
      zone.id,
    )
      ? state.masks[zone.id]
      : undefined;
    if (!currentMask) {
      continue;
    }

    const spanU = u1 - u0;
    const spanV = v1 - v0;
    const localU = (input.u - u0) / spanU;
    const localV = (input.v - v0) / spanV;
    const localRadiusU = queryRadiusU / spanU;
    const localRadiusV = queryRadiusV / spanV;

    if (currentMask.isComplete) {
      if (
        input.tool === 'paint_roller' &&
        state.surfacePaintColors[zone.surfaceId] !== state.activePaintColor &&
        doesStrokeHitMaskTarget(
          currentMask,
          localU,
          localV,
          localU,
          localV,
          localRadiusU,
          localRadiusV,
          false,
        )
      ) {
        return true;
      }
      continue;
    }

    const onlyUnfinished = input.tool === 'mop_sponge';
    if (
      doesStrokeHitMaskTarget(
        currentMask,
        localU,
        localV,
        localU,
        localV,
        localRadiusU,
        localRadiusV,
        onlyUnfinished,
      )
    ) {
      return true;
    }
  }

  return false;
}

/**
 * Applies a surface-space UV stroke segment for `mop_sponge` or `paint_roller`.
 * When invoked inside `beginSurfaceStroke`..`commitSurfaceStroke`, mask mutations
 * accumulate into the pending stroke transaction; when called standalone, a single
 * Undo entry is recorded immediately if any cells changed.
 */
export function applySurfaceStrokeSegment(
  state: RoomSessionState,
  input: SurfaceStrokeSegmentInput,
): ActionResult {
  const resolvedTool =
    input.tool ??
    (state.activeTool === 'mop_sponge' || state.activeTool === 'paint_roller'
      ? state.activeTool
      : null);

  if (resolvedTool === null) {
    return {
      state,
      changed: false,
      events: [],
      error: {
        code: 'TOOL_MISMATCH',
        message: `Active tool "${state.activeTool}" cannot scrub or paint surfaces.`,
      },
    };
  }

  if (
    !Number.isFinite(input.fromU) ||
    !Number.isFinite(input.fromV) ||
    !Number.isFinite(input.toU) ||
    !Number.isFinite(input.toV)
  ) {
    return {
      state,
      changed: false,
      events: [],
      error: {
        code: 'INVALID_STROKE_INPUT',
        message:
          'Surface stroke coordinates and positive radius must be finite numbers.',
      },
    };
  }

  const radii = resolveSurfaceBrushRadiiUv(
    input.surfaceId,
    state.room,
    input.radiusUv,
    input.radiusMeters,
  );
  if (radii === null) {
    return {
      state,
      changed: false,
      events: [],
      error: {
        code: 'INVALID_STROKE_INPUT',
        message:
          'Surface stroke coordinates and positive radius must be finite numbers.',
      },
    };
  }

  const surface = state.room.surfaces.find((s) => s.id === input.surfaceId);
  if (!surface) {
    return {
      state,
      changed: false,
      events: [],
      error: {
        code: 'TOOL_MISMATCH',
        message: `Surface "${input.surfaceId}" does not exist in room "${state.room.id}".`,
      },
    };
  }

  if (resolvedTool === 'mop_sponge' && !surface.cleanable) {
    return {
      state,
      changed: false,
      events: [],
      error: {
        code: 'TOOL_MISMATCH',
        message: `Tool "mop_sponge" cannot be used on non-cleanable surface "${input.surfaceId}".`,
      },
    };
  }

  if (resolvedTool === 'paint_roller' && !surface.paintable) {
    return {
      state,
      changed: false,
      events: [],
      error: {
        code: 'TOOL_MISMATCH',
        message: `Tool "paint_roller" cannot be used on non-paintable surface "${input.surfaceId}".`,
      },
    };
  }

  const targetKind: CleanableZone['kind'] =
    resolvedTool === 'mop_sponge' ? 'dirt_stain' : 'wall_paint';

  const { surfaceRadiusU, surfaceRadiusV } = radii;
  const strokeMinU = Math.min(input.fromU, input.toU) - surfaceRadiusU;
  const strokeMaxU = Math.max(input.fromU, input.toU) + surfaceRadiusU;
  const strokeMinV = Math.min(input.fromV, input.toV) - surfaceRadiusV;
  const strokeMaxV = Math.max(input.fromV, input.toV) + surfaceRadiusV;

  const events: RoomDomainEvent[] = [];
  const completedZoneIds: string[] = [];
  let nextMasks: Record<string, ZoneMask> | null = null;
  let nextSurfacePaintColors: Record<string, HexColor> | null = null;
  let repaintedSurface = false;

  for (const zone of state.room.cleanableZones) {
    if (zone.surfaceId !== input.surfaceId || zone.kind !== targetKind) {
      continue;
    }

    const { u0, v0, u1, v1 } = zone.bounds;
    if (
      strokeMaxU < u0 ||
      strokeMinU > u1 ||
      strokeMaxV < v0 ||
      strokeMinV > v1
    ) {
      continue;
    }

    const currentMask = Object.prototype.hasOwnProperty.call(
      state.masks,
      zone.id,
    )
      ? state.masks[zone.id]
      : undefined;
    if (!currentMask) {
      continue;
    }

    const spanU = u1 - u0;
    const spanV = v1 - v0;
    const localFromU = (input.fromU - u0) / spanU;
    const localFromV = (input.fromV - v0) / spanV;
    const localToU = (input.toU - u0) / spanU;
    const localToV = (input.toV - v0) / spanV;
    const localRadiusU = surfaceRadiusU / spanU;
    const localRadiusV = surfaceRadiusV / spanV;

    if (currentMask.isComplete) {
      // Allow cozy free repainting of completed walls ONLY when the stroke actually hits valid wall target cells (not window glass).
      if (
        resolvedTool === 'paint_roller' &&
        !repaintedSurface &&
        state.surfacePaintColors[zone.surfaceId] !== state.activePaintColor &&
        doesStrokeHitMaskTarget(
          currentMask,
          localFromU,
          localFromV,
          localToU,
          localToV,
          localRadiusU,
          localRadiusV,
          false,
        )
      ) {
        nextSurfacePaintColors = {
          ...state.surfacePaintColors,
          [zone.surfaceId]: state.activePaintColor,
        };
        repaintedSurface = true;
        events.push({
          type: 'surface_repainted',
          surfaceId: zone.surfaceId,
          color: state.activePaintColor,
        });
      }
      continue;
    }

    const mutation = applyMaskStroke(
      currentMask,
      localFromU,
      localFromV,
      localToU,
      localToV,
      localRadiusU,
      localRadiusV,
    );

    if (mutation.changedCells === 0 || mutation.dirtyRect === null) {
      // Support smooth mid-paint swatch switches even when rolling over already-painted wall cells (never over window glass).
      if (
        resolvedTool === 'paint_roller' &&
        !repaintedSurface &&
        state.surfacePaintColors[zone.surfaceId] !== state.activePaintColor &&
        doesStrokeHitMaskTarget(
          currentMask,
          localFromU,
          localFromV,
          localToU,
          localToV,
          localRadiusU,
          localRadiusV,
          false,
        )
      ) {
        nextSurfacePaintColors = {
          ...state.surfacePaintColors,
          [zone.surfaceId]: state.activePaintColor,
        };
        repaintedSurface = true;
        events.push({
          type: 'surface_repainted',
          surfaceId: zone.surfaceId,
          color: state.activePaintColor,
        });
      }
      continue;
    }

    if (nextMasks === null) {
      nextMasks = { ...state.masks };
    }
    nextMasks[zone.id] = mutation.mask;

    if (
      resolvedTool === 'paint_roller' &&
      !repaintedSurface &&
      state.surfacePaintColors[zone.surfaceId] !== state.activePaintColor
    ) {
      nextSurfacePaintColors = {
        ...state.surfacePaintColors,
        [zone.surfaceId]: state.activePaintColor,
      };
      repaintedSurface = true;
      events.push({
        type: 'surface_repainted',
        surfaceId: zone.surfaceId,
        color: state.activePaintColor,
      });
    }

    events.push({
      type: 'mask_updated',
      zoneId: zone.id,
      surfaceId: zone.surfaceId,
      dirtyRect: mutation.dirtyRect,
      coverageRatio: mutation.mask.coverageRatio,
    });

    if (mutation.justCompleted) {
      completedZoneIds.push(zone.id);
      events.push({
        type: 'zone_completed',
        zoneId: zone.id,
        surfaceId: zone.surfaceId,
        kind: zone.kind,
      });
    }
  }

  if (nextMasks === null && nextSurfacePaintColors === null) {
    return { state, changed: false, events: [] };
  }

  const effectiveMasks = nextMasks ?? state.masks;
  const effectivePaintColors =
    nextSurfacePaintColors ?? state.surfacePaintColors;

  const nextProgress = calculateRoomProgress({
    room: state.room,
    catalog: state.catalog,
    removedEntityIds: state.removedEntityIds,
    openedBoxIds: state.openedBoxIds,
    masks: effectiveMasks,
  });

  const roomJustCompleted =
    !state.progress.isRoomComplete && nextProgress.isRoomComplete;

  const noteEvaluation = evaluateSecretNoteUnlocks(
    state.room,
    state.unlockedNoteIds,
    {
      completedZoneIds,
      roomJustCompleted,
    },
  );
  events.push(...noteEvaluation.events);

  if (roomJustCompleted) {
    events.push({
      type: 'room_completed',
      roomId: state.room.id,
    });
  }

  if (state.pendingStroke !== null) {
    const nextState: RoomSessionState = {
      ...state,
      masks: effectiveMasks,
      surfacePaintColors: effectivePaintColors,
      unlockedNoteIds: noteEvaluation.nextUnlockedNoteIds,
      progress: nextProgress,
      pendingStroke: {
        ...state.pendingStroke,
        hadChanges: true,
      },
    };
    return { state: nextState, changed: true, events };
  }

  const preSnapshot = captureUndoSnapshot(state);
  const nextState: RoomSessionState = {
    ...state,
    masks: effectiveMasks,
    surfacePaintColors: effectivePaintColors,
    unlockedNoteIds: noteEvaluation.nextUnlockedNoteIds,
    progress: nextProgress,
    undoStack: pushUndoSnapshot(state.undoStack, preSnapshot, state.maxHistory),
    redoStack: [],
  };
  return { state: nextState, changed: true, events };
}

/**
 * Commits an active surface stroke transaction into a single Undo entry if any cells
 * changed, or discards it cleanly without polluting history if nothing changed.
 */
export function commitSurfaceStroke(state: RoomSessionState): RoomSessionState {
  if (state.pendingStroke === null) {
    return state;
  }

  if (!state.pendingStroke.hadChanges) {
    return {
      ...state,
      pendingStroke: null,
    };
  }

  return {
    ...state,
    undoStack: pushUndoSnapshot(
      state.undoStack,
      state.pendingStroke.preStrokeSnapshot,
      state.maxHistory,
    ),
    redoStack: [],
    pendingStroke: null,
  };
}

/**
 * Reverts the most recent undoable room action and emits `undo_applied`.
 */
export function undo(state: RoomSessionState): ActionResult {
  const settled = flushPendingStrokeIfAny(state);
  if (settled.undoStack.length === 0) {
    return { state: settled, changed: false, events: [] };
  }

  const previousSnapshot = settled.undoStack[settled.undoStack.length - 1];
  if (!previousSnapshot) {
    return { state: settled, changed: false, events: [] };
  }

  const nextUndoStack = settled.undoStack.slice(0, -1);
  const currentSnapshot = captureUndoSnapshot(settled);
  const nextRedoStack = pushUndoSnapshot(
    settled.redoStack,
    currentSnapshot,
    settled.maxHistory,
  );

  const nextProgress = calculateRoomProgress({
    room: settled.room,
    catalog: settled.catalog,
    removedEntityIds: previousSnapshot.removedEntityIds,
    openedBoxIds: previousSnapshot.openedBoxIds,
    masks: previousSnapshot.masks,
  });

  const nextState: RoomSessionState = {
    ...settled,
    entities: previousSnapshot.entities,
    removedEntityIds: previousSnapshot.removedEntityIds,
    openedBoxIds: previousSnapshot.openedBoxIds,
    unlockedNoteIds: previousSnapshot.unlockedNoteIds,
    masks: previousSnapshot.masks,
    surfacePaintColors: previousSnapshot.surfacePaintColors,
    stashedCatalogIds: previousSnapshot.stashedCatalogIds,
    pryProgressByEntityId: previousSnapshot.pryProgressByEntityId,
    progress: nextProgress,
    undoStack: nextUndoStack,
    redoStack: nextRedoStack,
    pendingStroke: null,
  };

  return {
    state: nextState,
    changed: true,
    events: [
      {
        type: 'undo_applied',
        remainingUndo: nextUndoStack.length,
        remainingRedo: nextRedoStack.length,
      },
    ],
  };
}

/**
 * Re-applies the most recently undone room action and emits `redo_applied`.
 */
export function redo(state: RoomSessionState): ActionResult {
  const settled = flushPendingStrokeIfAny(state);
  if (settled.redoStack.length === 0) {
    return { state: settled, changed: false, events: [] };
  }

  const nextSnapshot = settled.redoStack[settled.redoStack.length - 1];
  if (!nextSnapshot) {
    return { state: settled, changed: false, events: [] };
  }

  const nextRedoStack = settled.redoStack.slice(0, -1);
  const currentSnapshot = captureUndoSnapshot(settled);
  const nextUndoStack = pushUndoSnapshot(
    settled.undoStack,
    currentSnapshot,
    settled.maxHistory,
  );

  const nextProgress = calculateRoomProgress({
    room: settled.room,
    catalog: settled.catalog,
    removedEntityIds: nextSnapshot.removedEntityIds,
    openedBoxIds: nextSnapshot.openedBoxIds,
    masks: nextSnapshot.masks,
  });

  const nextState: RoomSessionState = {
    ...settled,
    entities: nextSnapshot.entities,
    removedEntityIds: nextSnapshot.removedEntityIds,
    openedBoxIds: nextSnapshot.openedBoxIds,
    unlockedNoteIds: nextSnapshot.unlockedNoteIds,
    masks: nextSnapshot.masks,
    surfacePaintColors: nextSnapshot.surfacePaintColors,
    stashedCatalogIds: nextSnapshot.stashedCatalogIds,
    pryProgressByEntityId: nextSnapshot.pryProgressByEntityId,
    progress: nextProgress,
    undoStack: nextUndoStack,
    redoStack: nextRedoStack,
    pendingStroke: null,
  };

  return {
    state: nextState,
    changed: true,
    events: [
      {
        type: 'redo_applied',
        remainingUndo: nextUndoStack.length,
        remainingRedo: nextRedoStack.length,
      },
    ],
  };
}

/**
 * Exports a deterministic, Zod-validated RoomSaveState snapshot using an injected timestamp.
 */
export function exportRoomSaveState(
  state: RoomSessionState,
  nowIso: string,
): RoomSaveState {
  const masks = state.room.cleanableZones.map((zone) => {
    const mask = Object.prototype.hasOwnProperty.call(state.masks, zone.id)
      ? state.masks[zone.id]
      : undefined;
    const resolved =
      mask ??
      createZoneMask(
        zone,
        state.seed,
        computeZoneExcludedUvRects(zone, state.room),
      );
    return encodeMaskSnapshot(resolved);
  });

  return RoomSaveStateSchema.parse({
    schemaVersion: CURRENT_SAVE_SCHEMA_VERSION,
    roomId: state.room.id,
    roomVersion: state.room.version,
    ...(state.seed !== undefined ? { roomSeed: state.seed } : {}),
    updatedAtIso: nowIso,
    activeMood: state.activeMood,
    activePaintColor: state.activePaintColor,
    entities: state.entities.map(cloneEntity),
    removedEntityIds: [...state.removedEntityIds],
    openedBoxIds: [...state.openedBoxIds],
    unlockedNoteIds: [...state.unlockedNoteIds],
    knownInitialEntityIds: [...state.knownInitialEntityIds],
    masks,
    surfacePaintColors: { ...state.surfacePaintColors },
    stashedCatalogIds: [...state.stashedCatalogIds],
    pryProgressByEntityId: { ...state.pryProgressByEntityId },
    completionPercent: state.progress.completionPercent,
  });
}

function findFallbackMergePlacement(
  candidate: RoomEntitySpawn,
  item: CatalogItem,
  existingEntities: readonly RoomEntitySpawn[],
  catalog: Record<string, CatalogItem>,
  room: RoomDefinition,
): RoomEntitySpawn | null {
  if (validateEntityPlacement(candidate, existingEntities, catalog, room).ok) {
    return cloneEntity(candidate);
  }

  if (candidate.mountType === 'floor') {
    const rotations: readonly RotationQuarter[] = item.rotatable
      ? [candidate.rotation, 0, 90]
      : [candidate.rotation];
    const seenRot = new Set<RotationQuarter>();
    for (const rotation of rotations) {
      if (seenRot.has(rotation)) continue;
      seenRot.add(rotation);
      const spot = findFirstAvailableFloorSpot(
        item,
        rotation,
        existingEntities,
        catalog,
        room,
        { x: candidate.gridX, z: candidate.gridZ },
      );
      if (spot !== null) {
        return {
          ...cloneEntity(candidate),
          gridX: spot.x,
          gridZ: spot.z,
          rotation,
        };
      }
    }
    return null;
  }

  if (candidate.mountType === 'surface_top') {
    for (const parent of existingEntities) {
      const parentItem = Object.prototype.hasOwnProperty.call(
        catalog,
        parent.catalogItemId,
      )
        ? catalog[parent.catalogItemId]
        : undefined;
      if (!parentItem || !parentItem.canStackOnTop) continue;
      const parentFp = getEntityFootprintCells(parent, parentItem);
      for (let z = parentFp.minZ; z <= parentFp.maxZ; z++) {
        for (let x = parentFp.minX; x <= parentFp.maxX; x++) {
          const probe: RoomEntitySpawn = {
            ...cloneEntity(candidate),
            parentInstanceId: parent.instanceId,
            gridX: x,
            gridZ: z,
          };
          if (
            validateEntityPlacement(probe, existingEntities, catalog, room).ok
          ) {
            return probe;
          }
        }
      }
    }
    return null;
  }

  // Wall-mounted entity: try preferred wall first, then other existing walls.
  const wallOrder = [
    candidate.mountType,
    ...room.surfaces
      .map((s) => s.id)
      .filter(
        (id): id is 'wall_north' | 'wall_west' | 'wall_east' | 'wall_south' =>
          id !== 'floor' && id !== candidate.mountType,
      ),
  ];
  const elevations = [
    candidate.wallElevationMeters ?? 1.4,
    1.4,
    1.1,
    1.7,
    0.8,
  ];
  for (const wall of wallOrder) {
    const isNS = wall === 'wall_north' || wall === 'wall_south';
    const maxSpan = isNS ? room.gridWidth : room.gridDepth;
    const ortho =
      wall === 'wall_north' || wall === 'wall_west'
        ? 0
        : wall === 'wall_south'
          ? room.gridDepth - 1
          : room.gridWidth - 1;
    for (const elev of elevations) {
      for (let pos = 0; pos <= maxSpan - item.footprint.width; pos++) {
        const probe: RoomEntitySpawn = {
          ...cloneEntity(candidate),
          mountType: wall,
          gridX: isNS ? pos : ortho,
          gridZ: isNS ? ortho : pos,
          wallElevationMeters: elev,
        };
        if (
          validateEntityPlacement(probe, existingEntities, catalog, room).ok
        ) {
          return probe;
        }
      }
    }
  }

  return null;
}

/**
 * Restores a validated RoomSaveState into a fresh RoomSessionState with clean Undo/Redo history.
 * When `room.version` is newer than the saved `roomVersion`, merges newly added `room.initialEntities`
 * safely (relocating colliding items or moving overflow decor to the tray) without resurrecting
 * items the player previously removed, unpacked, or stashed.
 */
export function restoreRoomSession(
  room: RoomDefinition,
  catalog: Record<string, CatalogItem>,
  save: RoomSaveState,
  options?: Pick<CreateRoomSessionOptions, 'maxHistory' | 'initialTool'>,
): RoomSessionState {
  const validated = RoomSaveStateSchema.parse(save);
  if (validated.roomId !== room.id) {
    throw new Error(
      `Save roomId "${validated.roomId}" does not match room definition "${room.id}".`,
    );
  }

  const seed = validated.roomSeed ?? room.roomSeed;
  const maxHistory = Math.max(0, options?.maxHistory ?? DEFAULT_MAX_HISTORY);
  const activeTool: ToolId = options?.initialTool ?? 'hand';

  const snapshotByZoneId = new Map(
    validated.masks.map((snapshot) => [snapshot.zoneId, snapshot]),
  );

  const masks: Record<string, ZoneMask> = {};
  for (const zone of room.cleanableZones) {
    const snapshot = snapshotByZoneId.get(zone.id);
    const excludedRects = computeZoneExcludedUvRects(zone, room);
    masks[zone.id] = snapshot
      ? decodeMaskSnapshot(zone, snapshot, seed, excludedRects)
      : createZoneMask(zone, seed, excludedRects);
  }

  const entities = validated.entities.map(cloneEntity);
  const liveEntityIds = new Set(entities.map((e) => e.instanceId));
  // Reconcile persisted completion lists against live entities so contradictory saves cannot grant false progress.
  const removedEntityIds = validated.removedEntityIds.filter(
    (id) => !liveEntityIds.has(id),
  );
  const openedBoxIds = validated.openedBoxIds.filter(
    (id) => !liveEntityIds.has(id),
  );
  const removedSet = new Set(removedEntityIds);
  const openedSet = new Set(openedBoxIds);
  const stashedCatalogIds = [...validated.stashedCatalogIds];

  // Merge newly introduced initialEntities whenever the room definition version advanced.
  const knownSet = new Set<string>(validated.knownInitialEntityIds ?? []);
  if (validated.roomVersion < room.version) {
    const legacyStashBudget = new Map<string, number>();
    if (validated.knownInitialEntityIds === undefined) {
      for (const catId of stashedCatalogIds) {
        legacyStashBudget.set(catId, (legacyStashBudget.get(catId) ?? 0) + 1);
      }
    }

    // Merge floor/wall parents before surface_top children so child stacking resolves cleanly.
    const orderedInitials = [...room.initialEntities].sort((a, b) => {
      const aChild = a.mountType === 'surface_top' ? 1 : 0;
      const bChild = b.mountType === 'surface_top' ? 1 : 0;
      return aChild - bChild;
    });

    for (const initial of orderedInitials) {
      if (
        liveEntityIds.has(initial.instanceId) ||
        removedSet.has(initial.instanceId) ||
        openedSet.has(initial.instanceId) ||
        knownSet.has(initial.instanceId)
      ) {
        continue;
      }

      const item = Object.prototype.hasOwnProperty.call(
        catalog,
        initial.catalogItemId,
      )
        ? catalog[initial.catalogItemId]
        : undefined;
      if (!item) {
        continue;
      }

      if (validated.knownInitialEntityIds === undefined) {
        const stashedRemaining =
          legacyStashBudget.get(initial.catalogItemId) ?? 0;
        if (
          stashedRemaining > 0 &&
          item.movable &&
          item.category !== 'box' &&
          item.removableWith === null
        ) {
          legacyStashBudget.set(initial.catalogItemId, stashedRemaining - 1);
          continue;
        }
      }

      const placed = findFallbackMergePlacement(
        initial,
        item,
        entities,
        catalog,
        room,
      );
      if (placed !== null) {
        entities.push(placed);
        liveEntityIds.add(placed.instanceId);
      } else if (
        item.movable &&
        item.category !== 'box' &&
        item.removableWith === null
      ) {
        stashedCatalogIds.push(initial.catalogItemId);
      } else {
        entities.push(cloneEntity(initial));
        liveEntityIds.add(initial.instanceId);
      }
    }
  }

  for (const initial of room.initialEntities) {
    knownSet.add(initial.instanceId);
  }
  const knownInitialEntityIds = [...knownSet];

  const pryProgressByEntityId: Record<string, number> = {};
  for (const [entityId, stage] of Object.entries(
    validated.pryProgressByEntityId,
  )) {
    if (liveEntityIds.has(entityId) && stage >= 1) {
      pryProgressByEntityId[entityId] = stage;
    }
  }
  const unlockedNoteIds = [...validated.unlockedNoteIds];
  const defaultPaintColors = buildDefaultSurfacePaintColors(room);
  const surfacePaintColors: Record<string, HexColor> = {
    ...defaultPaintColors,
    ...validated.surfacePaintColors,
  };
  const activePaintColor =
    validated.activePaintColor ??
    getDefaultActivePaintColor(surfacePaintColors);

  const progress = calculateRoomProgress({
    room,
    catalog,
    removedEntityIds,
    openedBoxIds,
    masks,
  });

  return {
    room,
    catalog,
    ...(seed !== undefined ? { seed } : {}),
    activeTool,
    activeMood: validated.activeMood,
    activePaintColor,
    surfacePaintColors,
    stashedCatalogIds,
    pryProgressByEntityId,
    entities,
    removedEntityIds,
    openedBoxIds,
    unlockedNoteIds,
    knownInitialEntityIds,
    masks,
    progress,
    undoStack: [],
    redoStack: [],
    maxHistory,
    pendingStroke: null,
  };
}
