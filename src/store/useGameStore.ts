import { create } from 'zustand';
import {
  BASE_CATALOG,
  MOOD_LIGHTING_PRESETS,
  ROOM_01_ATTIC_NOOK,
  ROOM_LIST,
  getRoomById,
} from '../content';
import {
  CROWBAR_PRY_HITS_REQUIRED,
  CURRENT_SAVE_SCHEMA_VERSION,
  applySurfaceToolStroke,
  autoPlaceCatalogItem,
  beginSurfaceStroke,
  commitSurfaceStroke,
  createRoomSession,
  exportRoomSaveState,
  getRotatedFootprint,
  getSupportElevationMeters,
  gridToWorldCenter,
  moveEntity as moveEntityCore,
  pryFixtureWithCrowbar,
  redo as redoCore,
  removeEntityWithTool,
  restoreRoomSession,
  rotateEntity as rotateEntityCore,
  selectTool as selectToolCore,
  setActivePaintColor as setActivePaintColorCore,
  setLightingMood as setLightingMoodCore,
  stashEntity as stashEntityCore,
  undo as undoCore,
  unpackBox as unpackBoxCore,
  type ActionResult,
  type CatalogItem,
  type HexColor,
  type LightingMood,
  type MoveEntityTarget,
  type PlayerSave,
  type RoomDefinition,
  type RoomDomainEvent,
  type RoomEntitySpawn,
  type RoomSaveState,
  type RoomSessionState,
  type SurfaceToolStrokeInput,
  type ToolId,
} from '../core';
import {
  INITIAL_PERF_METRICS,
  backupIncompatibleRoomSave,
  captureCozyPreviewDataUrl,
  captureCozySnapshot,
  clearPlayerSave,
  clearRoomBeforeSnapshot,
  getAudioMix,
  getCachedPlayerSave,
  hapticHeavy,
  hapticPop,
  hapticSelection,
  hapticSuccess,
  hapticTap,
  hapticWarning,
  hydrateAudioPreference,
  hydrateHapticsPreference,
  hydrateLocalePreference,
  hydrateNativePlayerSave,
  hydrateOnboardingDismissedPreference,
  hydratePerfHudPreference,
  hydrateQualityTierPreference,
  hydrateReducedMotionPreference,
  hydrateTextScalePreference,
  inferMaterialAudioFamily,
  isAudioMuted,
  isHapticsEnabled,
  loadPlayerSaveDetailed,
  playSfx,
  readLocalePreference,
  readOnboardingDismissedPreference,
  readPerfHudPreference,
  readPreferenceFlag,
  readQualityTierPreference,
  readReducedMotionPreference,
  readRoomBeforeSnapshot,
  readTextScalePreference,
  registerCanvasSnapshotCapturer,
  savePlayerSave,
  setAmbientMood,
  setAudioAppPaused,
  setAudioMix,
  setAudioMuted,
  setHapticsEnabled,
  setMusicProgressRatio,
  unlockCozyAudio,
  writeLocalePreference,
  writeOnboardingDismissedPreference,
  writePerfHudPreference,
  writePreferenceFlag,
  writeQualityTierPreference,
  writeReducedMotionPreference,
  writeRoomBeforeSnapshot,
  writeTextScalePreference,
  type AudioMixSettings,
  type LocaleCode,
  type PerfMetricsSnapshot,
  type PostcardFrameOptions,
  type QualityTier,
  type SaveWriteResult,
  type TextScale,
} from '../platform';

const TOOL_TIP_DISMISSED_KEY = 'cozy_room_tool_tip_dismissed_v1';

export { registerCanvasSnapshotCapturer };

const AUTOSAVE_DEBOUNCE_MS = 400;
const MAX_FX_QUEUE = 24;
export { CROWBAR_PRY_HITS_REQUIRED };
const SURFACE_HINT_DURATION_MS = 4500;
const RECENTLY_SPAWNED_TTL_MS = 2000;
const TRASH_HAPTIC_THROTTLE_MS = 75;
const BRUSH_HAPTIC_THROTTLE_MS = 120;
const TOAST_DURATION_MS = 2600;
const DOUBLE_BACK_EXIT_WINDOW_MS = 2000;

export interface HudToast {
  readonly id: number;
  readonly text: string;
  readonly tone: 'info' | 'warning';
}

export type FxBurstKind =
  | 'trash_pop'
  | 'broom_dust'
  | 'wood_pry'
  | 'box_unpack'
  | 'place_puff'
  | 'soap_suds'
  | 'paint_splatter'
  | 'zone_sparkle'
  | 'room_celebrate';

export interface FxBurst {
  readonly id: number;
  readonly kind: FxBurstKind;
  readonly position: readonly [number, number, number];
  readonly zoneId?: string;
  readonly colorHex?: string;
  readonly createdAtMs: number;
}

export interface StrokeFeedbackOptions {
  readonly speed?: number;
  readonly worldPoint?: readonly [number, number, number];
}

export type AppScreen = 'splash' | 'neighborhood' | 'playing';

export interface GameStoreState {
  session: RoomSessionState;
  roomDef: RoomDefinition;
  catalog: Readonly<Record<string, CatalogItem>>;
  unlockedCatalogIds: readonly string[];
  lastEvents: readonly RoomDomainEvent[];
  maskVersions: Readonly<Record<string, number>>;
  roomCompletionMap: Readonly<Record<string, number>>;

  // Screen navigation, localization, accessibility & Renovation Notebook state
  appScreen: AppScreen;
  locale: LocaleCode;
  textScale: TextScale;
  onboardingDismissed: boolean;
  beforeSnapshotByRoomId: Readonly<Record<string, string>>;
  afterSnapshotDataUrl: string | null;
  celebrationSweepNonce: number;

  // Lightweight UI, audio, performance & renderer interaction state
  selectedEntityId: string | null;
  inspectedEntityId: string | null;
  inspectAutoSpin: boolean;
  isOrbitLocked: boolean;
  activeNoteId: string | null;
  showCompletionBanner: boolean;
  pendingCompletionBanner: boolean;
  isChecklistOpen: boolean;
  isSettingsOpen: boolean;
  isDecorDrawerOpen: boolean;
  isRoomSwitcherOpen: boolean;
  isResetConfirmOpen: boolean;
  isShowcaseMode: boolean;
  toast: HudToast | null;
  audioMuted: boolean;
  audioMix: AudioMixSettings;
  hapticsEnabled: boolean;
  qualityTier: QualityTier;
  reducedMotion: boolean;
  showPerfHud: boolean;
  perfStats: PerfMetricsSnapshot;
  toolTipDismissed: boolean;
  storageWarning: string | null;
  isAppActive: boolean;
  fxQueue: readonly FxBurst[];
  recentlySpawnedIds: Readonly<Record<string, number>>;
  pryPulseAtMsByEntityId: Readonly<Record<string, number>>;
  hintActiveUntilMs: number;
  cameraResetNonce: number;

  // Core-backed dispatch & tool actions
  applyAction: (
    runner: (session: RoomSessionState) => ActionResult,
    strokeFeedback?: StrokeFeedbackOptions,
  ) => ActionResult;
  selectTool: (toolId: ToolId) => void;
  setMood: (mood: LightingMood) => void;
  setPaintColor: (color: HexColor) => void;
  removeEntity: (instanceId: string) => ActionResult;
  pryFixture: (instanceId: string) => void;
  unpackBox: (boxInstanceId: string) => ActionResult;
  moveEntity: (instanceId: string, target: MoveEntityTarget) => ActionResult;
  rotateSelectedEntity: (direction?: 'cw' | 'ccw') => ActionResult;
  stashSelectedEntity: () => ActionResult;
  placeFromCatalog: (
    catalogItemId: string,
    consumeFromStash?: boolean,
  ) => ActionResult;
  beginStroke: () => void;
  strokeSurface: (
    input: SurfaceToolStrokeInput,
    feedback?: StrokeFeedbackOptions,
  ) => ActionResult;
  commitStroke: () => void;
  undo: () => void;
  redo: () => void;
  resetRoom: () => void;
  switchRoom: (roomId: string) => void;

  // UI, Navigation, Localization, Audio, Performance, Inspect & Lifecycle helpers
  enterRoom: (roomId?: string) => void;
  openNeighborhood: () => void;
  setLocale: (locale: LocaleCode) => void;
  toggleLocale: () => void;
  setTextScale: (scale: TextScale) => void;
  dismissOnboarding: () => void;
  resetOnboarding: () => void;
  captureBeforeSnapshotIfNeeded: () => void;
  captureAfterSnapshot: () => void;
  selectEntity: (instanceId: string | null) => void;
  openInspectMode: (instanceId: string) => void;
  closeInspectMode: () => void;
  toggleInspectAutoSpin: () => void;
  setOrbitLocked: (locked: boolean) => void;
  openNote: (noteId: string | null) => void;
  dismissCompletionBanner: () => void;
  setChecklistOpen: (open: boolean) => void;
  setSettingsOpen: (open: boolean) => void;
  setDecorDrawerOpen: (open: boolean) => void;
  setRoomSwitcherOpen: (open: boolean) => void;
  setResetConfirmOpen: (open: boolean) => void;
  setShowcaseMode: (enabled: boolean) => void;
  showToast: (text: string, tone?: 'info' | 'warning') => void;
  dismissToast: () => void;
  notifyInvalidAction: (message: string) => void;
  emitBroomSweepFeedback: (
    worldPoint: readonly [number, number, number],
    speed?: number,
  ) => void;
  triggerSurfaceHint: () => void;
  clearSurfaceHint: () => void;
  recenterCamera: () => void;
  capturePhotoSnapshot: (options?: {
    readonly postcardFrame?: PostcardFrameOptions;
  }) => Promise<boolean>;
  toggleAudioMuted: () => void;
  setAudioMixVolume: (channel: keyof AudioMixSettings, value: number) => void;
  toggleHapticsEnabled: () => void;
  setQualityTier: (tier: QualityTier) => void;
  toggleReducedMotion: () => void;
  togglePerfHud: () => void;
  updatePerfStats: (stats: PerfMetricsSnapshot) => void;
  dismissToolTip: () => void;
  dismissStorageWarning: () => void;
  hydrateNativeState: () => Promise<void>;
  setAppActive: (active: boolean) => void;
  handleAndroidBack: () => boolean;
  consumeFxBursts: (upToId: number) => void;
}

let nextFxId = 1;
let nextToastId = 1;

function createInitialMaskVersions(
  room: RoomDefinition,
  baseVersion = 0,
): Record<string, number> {
  const versions: Record<string, number> = {};
  for (const zone of room.cleanableZones) {
    versions[zone.id] = baseVersion;
  }
  return versions;
}

function bumpAllMaskVersions(
  prev: Readonly<Record<string, number>>,
  room: RoomDefinition,
): Record<string, number> {
  const next: Record<string, number> = { ...prev };
  for (const zone of room.cleanableZones) {
    next[zone.id] = (next[zone.id] ?? 0) + 1;
  }
  return next;
}

function bumpMaskVersionsFromEvents(
  prev: Readonly<Record<string, number>>,
  room: RoomDefinition,
  events: readonly RoomDomainEvent[],
): Readonly<Record<string, number>> {
  let bumpAll = false;
  const dirtyZones = new Set<string>();

  for (const event of events) {
    if (event.type === 'undo_applied' || event.type === 'redo_applied') {
      bumpAll = true;
      break;
    }
    if (event.type === 'mask_updated' || event.type === 'zone_completed') {
      dirtyZones.add(event.zoneId);
    }
    if (event.type === 'surface_repainted') {
      for (const zone of room.cleanableZones) {
        if (zone.surfaceId === event.surfaceId && zone.kind === 'wall_paint') {
          dirtyZones.add(zone.id);
        }
      }
    }
  }

  if (bumpAll) {
    return bumpAllMaskVersions(prev, room);
  }
  if (dirtyZones.size === 0) {
    return prev;
  }

  const next: Record<string, number> = { ...prev };
  for (const zoneId of dirtyZones) {
    next[zoneId] = (next[zoneId] ?? 0) + 1;
  }
  return next;
}

function isPersistentChange(events: readonly RoomDomainEvent[]): boolean {
  return events.some((event) => event.type !== 'tool_changed');
}

function getEntityWorldPosition(
  entity: RoomEntitySpawn,
  entities: readonly RoomEntitySpawn[],
  catalog: Readonly<Record<string, CatalogItem>>,
  room: RoomDefinition,
): readonly [number, number, number] {
  const item = Object.prototype.hasOwnProperty.call(
    catalog,
    entity.catalogItemId,
  )
    ? catalog[entity.catalogItemId]
    : undefined;
  if (!item) {
    return [
      room.gridWidth * room.cellSizeMeters * 0.5,
      0.5,
      room.gridDepth * room.cellSizeMeters * 0.5,
    ];
  }

  const roomWidth = room.gridWidth * room.cellSizeMeters;
  const roomDepth = room.gridDepth * room.cellSizeMeters;

  if (
    entity.mountType === 'wall_north' ||
    entity.mountType === 'wall_south' ||
    entity.mountType === 'wall_west' ||
    entity.mountType === 'wall_east'
  ) {
    const spanMeters = item.footprint.width * room.cellSizeMeters;
    const centerY =
      (entity.wallElevationMeters ?? 0) + item.footprint.heightMeters * 0.5;
    switch (entity.mountType) {
      case 'wall_north':
        return [
          entity.gridX * room.cellSizeMeters + spanMeters * 0.5,
          centerY,
          0.1,
        ];
      case 'wall_south':
        return [
          entity.gridX * room.cellSizeMeters + spanMeters * 0.5,
          centerY,
          roomDepth - 0.1,
        ];
      case 'wall_west':
        return [
          0.1,
          centerY,
          entity.gridZ * room.cellSizeMeters + spanMeters * 0.5,
        ];
      case 'wall_east':
        return [
          roomWidth - 0.1,
          centerY,
          entity.gridZ * room.cellSizeMeters + spanMeters * 0.5,
        ];
    }
  }

  const rotated = getRotatedFootprint(item.footprint, entity.rotation);
  const center = gridToWorldCenter(
    entity.gridX,
    entity.gridZ,
    rotated.width,
    rotated.depth,
    room,
  );
  const entitiesById = new Map<string, RoomEntitySpawn>();
  for (const existing of entities) {
    entitiesById.set(existing.instanceId, existing);
  }
  const baseY = getSupportElevationMeters(entity, entitiesById, catalog);

  return [center.x, baseY + item.footprint.heightMeters * 0.5, center.z];
}

function getZoneWorldCenter(
  zoneId: string,
  room: RoomDefinition,
): readonly [number, number, number] {
  const roomWidth = room.gridWidth * room.cellSizeMeters;
  const roomDepth = room.gridDepth * room.cellSizeMeters;
  const wallHeight = room.wallHeightMeters;
  const zone = room.cleanableZones.find((z) => z.id === zoneId);
  if (!zone) {
    return [roomWidth * 0.5, 0.8, roomDepth * 0.5];
  }

  const centerU = (zone.bounds.u0 + zone.bounds.u1) * 0.5;
  const centerV = (zone.bounds.v0 + zone.bounds.v1) * 0.5;

  switch (zone.surfaceId) {
    case 'floor':
      return [centerU * roomWidth, 0.12, centerV * roomDepth];
    case 'wall_north':
      return [centerU * roomWidth, centerV * wallHeight, 0.1];
    case 'wall_south':
      return [centerU * roomWidth, centerV * wallHeight, roomDepth - 0.1];
    case 'wall_west':
      return [0.1, centerV * wallHeight, centerU * roomDepth];
    case 'wall_east':
      return [roomWidth - 0.1, centerV * wallHeight, centerU * roomDepth];
  }
}

function buildRoomCompletionMap(
  save: PlayerSave | null,
  activeSession: RoomSessionState,
): Record<string, number> {
  const map: Record<string, number> = {};
  for (const room of ROOM_LIST) {
    map[room.id] = save?.rooms[room.id]?.completionPercent ?? 0;
  }
  map[activeSession.room.id] = activeSession.progress.completionPercent;
  return map;
}

function createSessionForRoom(
  room: RoomDefinition,
  save: PlayerSave | null,
): {
  readonly session: RoomSessionState;
  readonly hadIncompatibleSave: boolean;
} {
  const catalog = BASE_CATALOG as Record<string, CatalogItem>;
  const savedRoom = save?.rooms[room.id];
  if (savedRoom) {
    try {
      return {
        session: restoreRoomSession(room, catalog, savedRoom),
        hadIncompatibleSave: false,
      };
    } catch {
      // Back up unreadable/incompatible room save BEFORE falling back so data is never silently overwritten.
      backupIncompatibleRoomSave(room.id, savedRoom);
      return {
        session: createRoomSession(room, catalog),
        hadIncompatibleSave: true,
      };
    }
  }
  return {
    session: createRoomSession(room, catalog),
    hadIncompatibleSave: false,
  };
}

function pruneRecentlySpawned(
  map: Readonly<Record<string, number>>,
  nowMs: number,
): Record<string, number> {
  const pruned: Record<string, number> = {};
  for (const [id, ts] of Object.entries(map)) {
    if (nowMs - ts <= RECENTLY_SPAWNED_TTL_MS) {
      pruned[id] = ts;
    }
  }
  return pruned;
}

function loadInitialBootstrap(): {
  roomDef: RoomDefinition;
  session: RoomSessionState;
  completionMap: Record<string, number>;
  unlockedCatalogIds: readonly string[];
  storageWarning: string | null;
} {
  const loadResult = loadPlayerSaveDetailed();
  const existingSave = loadResult.save;
  const preferredRoom =
    (existingSave ? getRoomById(existingSave.activeRoomId) : undefined) ??
    ROOM_01_ATTIC_NOOK;
  const { session, hadIncompatibleSave } = createSessionForRoom(
    preferredRoom,
    existingSave,
  );
  setAmbientMood(session.activeMood);
  setMusicProgressRatio(session.progress.completionPercent / 100);

  const unlockedCatalogIds =
    existingSave && existingSave.unlockedCatalogIds.length > 0
      ? existingSave.unlockedCatalogIds
      : Object.keys(BASE_CATALOG);

  const storageWarning = hadIncompatibleSave
    ? 'A saved room could not be restored and was backed up before starting fresh.'
    : loadResult.hadCorruptPayload && loadResult.droppedCorruptRooms.length > 0
      ? 'Recovered your other rooms after a corrupted save entry.'
      : null;

  return {
    roomDef: preferredRoom,
    session,
    completionMap: buildRoomCompletionMap(existingSave, session),
    unlockedCatalogIds,
    storageWarning,
  };
}

function persistRoomMapNow(
  activeRoomId: string,
  roomOverrides: Readonly<Record<string, RoomSaveState>>,
): { payload: PlayerSave; writeResult: SaveWriteResult } {
  const existing = getCachedPlayerSave();
  const payload: PlayerSave = {
    schemaVersion: CURRENT_SAVE_SCHEMA_VERSION,
    activeRoomId,
    rooms: {
      ...(existing?.rooms ?? {}),
      ...roomOverrides,
    },
    unlockedCatalogIds: Object.keys(BASE_CATALOG),
  };

  const writeResult = savePlayerSave(payload);
  return { payload, writeResult };
}

function persistSessionNow(session: RoomSessionState): SaveWriteResult {
  const roomSave = exportRoomSaveState(session, new Date().toISOString());
  return persistRoomMapNow(session.room.id, {
    [session.room.id]: roomSave,
  }).writeResult;
}

function dispatchAudioAndHaptics(
  events: readonly RoomDomainEvent[],
  room: RoomDefinition,
  entitiesAfter: readonly RoomEntitySpawn[],
  catalog: Readonly<Record<string, CatalogItem>>,
  strokeSpeed?: number,
): void {
  for (const event of events) {
    switch (event.type) {
      case 'tool_changed':
        playSfx('tool_select');
        hapticTap();
        break;
      case 'paint_color_changed':
        playSfx('ui_tap');
        hapticTap();
        break;
      case 'mood_changed':
        setAmbientMood(event.to);
        playSfx('mood_switch');
        hapticTap();
        break;
      case 'fixture_pried':
        playSfx('wood_creak');
        hapticPop();
        break;
      case 'entity_removed':
        if (event.tool === 'trash_bag') {
          playSfx('trash_pop');
          hapticPop(TRASH_HAPTIC_THROTTLE_MS);
        } else {
          playSfx('wood_pry');
          hapticHeavy();
        }
        break;
      case 'box_unpacked':
        playSfx('box_unpack');
        hapticSuccess();
        break;
      case 'entity_moved':
      case 'entity_placed': {
        const entity = entitiesAfter.find(
          (e) => e.instanceId === event.instanceId,
        );
        const item = entity ? catalog[entity.catalogItemId] : undefined;
        const material = inferMaterialAudioFamily(
          item?.category,
          item?.visual.shape,
        );
        playSfx('place_thud', { material });
        hapticPop();
        break;
      }
      case 'entity_rotated':
        playSfx('rotate_click');
        hapticTap();
        break;
      case 'entity_stashed':
        playSfx('stash_whoosh');
        hapticPop();
        break;
      case 'mask_updated': {
        const zone = room.cleanableZones.find((z) => z.id === event.zoneId);
        if (zone?.kind === 'wall_paint') {
          playSfx('paint_roll', { speed: strokeSpeed });
        } else {
          playSfx('scrub_tick', { speed: strokeSpeed });
        }
        hapticSelection(BRUSH_HAPTIC_THROTTLE_MS);
        break;
      }
      case 'surface_repainted':
        playSfx('paint_roll', { speed: strokeSpeed });
        hapticSelection(BRUSH_HAPTIC_THROTTLE_MS);
        break;
      case 'zone_completed':
        playSfx('zone_complete');
        hapticSuccess();
        break;
      case 'note_unlocked':
        playSfx('note_open');
        break;
      case 'room_completed':
        playSfx('room_complete');
        hapticSuccess();
        break;
      case 'undo_applied':
      case 'redo_applied':
        playSfx('ui_tap');
        hapticTap();
        break;
    }
  }
}

/**
 * Factory creating an isolated Cozy Room Zustand store instance (enables clean,
 * deterministic unit tests without cross-test timer or storage leakage).
 */
export function createGameStore() {
  const bootstrap = loadInitialBootstrap();
  let autosaveTimer: ReturnType<typeof setTimeout> | null = null;
  let hintExpirationTimer: ReturnType<typeof setTimeout> | null = null;
  let toastExpirationTimer: ReturnType<typeof setTimeout> | null = null;
  let lastRootBackMs = 0;
  let lastStrokeFxMs = 0;

  const cancelPendingAutosave = (): void => {
    if (autosaveTimer !== null) {
      clearTimeout(autosaveTimer);
      autosaveTimer = null;
    }
  };

  const cancelHintExpirationTimer = (): void => {
    if (hintExpirationTimer !== null) {
      clearTimeout(hintExpirationTimer);
      hintExpirationTimer = null;
    }
  };

  const cancelToastTimer = (): void => {
    if (toastExpirationTimer !== null) {
      clearTimeout(toastExpirationTimer);
      toastExpirationTimer = null;
    }
  };

  return create<GameStoreState>((set, get) => {
    const pushToast = (
      text: string,
      tone: 'info' | 'warning' = 'info',
    ): void => {
      cancelToastTimer();
      const id = nextToastId++;
      set({ toast: { id, text, tone } });
      toastExpirationTimer = setTimeout(() => {
        toastExpirationTimer = null;
        if (get().toast?.id === id) {
          set({ toast: null });
        }
      }, TOAST_DURATION_MS);
    };

    const recordWriteResult = (result: SaveWriteResult): void => {
      if (!result.ok && result.errorMessage) {
        set({ storageWarning: result.errorMessage });
      }
    };

    const scheduleAutosave = (): void => {
      cancelPendingAutosave();
      autosaveTimer = setTimeout(() => {
        autosaveTimer = null;
        const currentSession = get().session;
        // Never run heavy synchronous save serialization mid-drag; commitStroke handles end-of-stroke.
        if (currentSession.pendingStroke !== null) {
          return;
        }
        recordWriteResult(persistSessionNow(currentSession));
      }, AUTOSAVE_DEBOUNCE_MS);
    };

    return {
      session: bootstrap.session,
      roomDef: bootstrap.roomDef,
      catalog: BASE_CATALOG,
      unlockedCatalogIds: bootstrap.unlockedCatalogIds,
      lastEvents: [],
      maskVersions: createInitialMaskVersions(bootstrap.roomDef, 0),
      roomCompletionMap: bootstrap.completionMap,

      appScreen: 'splash',
      locale: readLocalePreference(),
      textScale: readTextScalePreference(),
      onboardingDismissed: readOnboardingDismissedPreference(),
      beforeSnapshotByRoomId: (() => {
        const map: Record<string, string> = {};
        for (const room of ROOM_LIST) {
          const snap = readRoomBeforeSnapshot(room.id);
          if (snap) {
            map[room.id] = snap;
          }
        }
        return map;
      })(),
      afterSnapshotDataUrl: null,
      celebrationSweepNonce: 0,

      selectedEntityId: null,
      inspectedEntityId: null,
      inspectAutoSpin: false,
      isOrbitLocked: false,
      activeNoteId: null,
      showCompletionBanner: false,
      pendingCompletionBanner: false,
      isChecklistOpen: false,
      isSettingsOpen: false,
      isDecorDrawerOpen: false,
      isRoomSwitcherOpen: false,
      isResetConfirmOpen: false,
      isShowcaseMode: false,
      toast: null,
      audioMuted: isAudioMuted(),
      audioMix: getAudioMix(),
      hapticsEnabled: isHapticsEnabled(),
      qualityTier: readQualityTierPreference(),
      reducedMotion: readReducedMotionPreference(),
      showPerfHud: readPerfHudPreference(),
      perfStats: INITIAL_PERF_METRICS,
      toolTipDismissed: readPreferenceFlag(TOOL_TIP_DISMISSED_KEY, false),
      storageWarning: bootstrap.storageWarning,
      isAppActive: true,
      fxQueue: [],
      recentlySpawnedIds: {},
      pryPulseAtMsByEntityId: {},
      hintActiveUntilMs: 0,
      cameraResetNonce: 0,

      applyAction: (runner, strokeFeedback) => {
        unlockCozyAudio();
        const current = get();
        const prevEntities = current.session.entities;
        const result = runner(current.session);

        if (!result.changed) {
          if (
            result.error?.code === 'INVALID_PLACEMENT' ||
            result.error?.code === 'NO_SPACE_FOR_PLACEMENT' ||
            result.error?.code === 'NO_SPACE_FOR_UNPACK'
          ) {
            playSfx('invalid_bump');
            hapticWarning();
            pushToast(
              result.error.code === 'NO_SPACE_FOR_UNPACK'
                ? 'No space to unpack — try clearing or stashing an item first.'
                : 'No open space available for that item.',
              'warning',
            );
          }
          return result;
        }

        const nextMaskVersions = bumpMaskVersionsFromEvents(
          current.maskVersions,
          current.roomDef,
          result.events,
        );

        dispatchAudioAndHaptics(
          result.events,
          current.roomDef,
          result.state.entities,
          current.catalog,
          strokeFeedback?.speed,
        );
        setMusicProgressRatio(result.state.progress.completionPercent / 100);

        const nowMs = Date.now();
        const newBursts: FxBurst[] = [];
        let nextActiveNoteId = current.activeNoteId;
        let nextShowCompletionBanner = current.showCompletionBanner;
        let nextPendingCompletionBanner = current.pendingCompletionBanner;
        let nextSelectedEntityId = current.selectedEntityId;
        let nextRecentlySpawned = current.recentlySpawnedIds;
        let nextPryPulseMap = current.pryPulseAtMsByEntityId;
        let noteUnlockedInAction = false;
        let roomCompletedInAction = false;
        let overflowStashCount = 0;

        for (const event of result.events) {
          switch (event.type) {
            case 'fixture_pried': {
              const pried = result.state.entities.find(
                (e) => e.instanceId === event.instanceId,
              );
              if (pried) {
                newBursts.push({
                  id: nextFxId++,
                  kind: 'wood_pry',
                  position: getEntityWorldPosition(
                    pried,
                    result.state.entities,
                    current.catalog,
                    current.roomDef,
                  ),
                  createdAtMs: nowMs,
                });
              }
              nextPryPulseMap = {
                ...nextPryPulseMap,
                [event.instanceId]: nowMs,
              };
              break;
            }
            case 'entity_removed': {
              const removed = prevEntities.find(
                (e) => e.instanceId === event.instanceId,
              );
              if (removed) {
                newBursts.push({
                  id: nextFxId++,
                  kind: event.tool === 'trash_bag' ? 'trash_pop' : 'wood_pry',
                  position: getEntityWorldPosition(
                    removed,
                    prevEntities,
                    current.catalog,
                    current.roomDef,
                  ),
                  createdAtMs: nowMs,
                });
              }
              if (
                Object.prototype.hasOwnProperty.call(
                  nextPryPulseMap,
                  event.instanceId,
                )
              ) {
                const cleaned = { ...nextPryPulseMap };
                delete cleaned[event.instanceId];
                nextPryPulseMap = cleaned;
              }
              if (nextSelectedEntityId === event.instanceId) {
                nextSelectedEntityId = null;
              }
              break;
            }
            case 'entity_stashed': {
              const stashed = prevEntities.find(
                (e) => e.instanceId === event.instanceId,
              );
              if (stashed) {
                newBursts.push({
                  id: nextFxId++,
                  kind: 'place_puff',
                  position: getEntityWorldPosition(
                    stashed,
                    prevEntities,
                    current.catalog,
                    current.roomDef,
                  ),
                  createdAtMs: nowMs,
                });
              }
              if (
                nextSelectedEntityId === event.instanceId ||
                (nextSelectedEntityId !== null &&
                  event.returnedChildIds.includes(nextSelectedEntityId))
              ) {
                nextSelectedEntityId = null;
              }
              break;
            }
            case 'entity_placed': {
              const placed = result.state.entities.find(
                (e) => e.instanceId === event.instanceId,
              );
              if (placed) {
                newBursts.push({
                  id: nextFxId++,
                  kind: 'place_puff',
                  position: getEntityWorldPosition(
                    placed,
                    result.state.entities,
                    current.catalog,
                    current.roomDef,
                  ),
                  createdAtMs: nowMs,
                });
              }
              nextRecentlySpawned = {
                ...pruneRecentlySpawned(nextRecentlySpawned, nowMs),
                [event.instanceId]: nowMs,
              };
              break;
            }
            case 'entity_moved': {
              const moved = result.state.entities.find(
                (e) => e.instanceId === event.instanceId,
              );
              if (moved) {
                newBursts.push({
                  id: nextFxId++,
                  kind: 'place_puff',
                  position: getEntityWorldPosition(
                    moved,
                    result.state.entities,
                    current.catalog,
                    current.roomDef,
                  ),
                  createdAtMs: nowMs,
                });
              }
              break;
            }
            case 'box_unpacked': {
              const box = prevEntities.find(
                (e) => e.instanceId === event.boxInstanceId,
              );
              if (box) {
                newBursts.push({
                  id: nextFxId++,
                  kind: 'box_unpack',
                  position: getEntityWorldPosition(
                    box,
                    prevEntities,
                    current.catalog,
                    current.roomDef,
                  ),
                  createdAtMs: nowMs,
                });
              }
              if (event.spawnedInstanceIds.length > 0) {
                const spawnedMap = pruneRecentlySpawned(
                  nextRecentlySpawned,
                  nowMs,
                );
                for (const spawnedId of event.spawnedInstanceIds) {
                  spawnedMap[spawnedId] = nowMs;
                }
                nextRecentlySpawned = spawnedMap;
              }
              const stashDelta =
                result.state.stashedCatalogIds.length -
                current.session.stashedCatalogIds.length;
              if (stashDelta > 0) {
                overflowStashCount += stashDelta;
              }
              if (nextSelectedEntityId === event.boxInstanceId) {
                nextSelectedEntityId = null;
              }
              break;
            }
            case 'zone_completed': {
              newBursts.push({
                id: nextFxId++,
                kind: 'zone_sparkle',
                zoneId: event.zoneId,
                position: getZoneWorldCenter(event.zoneId, current.roomDef),
                createdAtMs: nowMs,
              });
              break;
            }
            case 'mask_updated': {
              if (
                strokeFeedback?.worldPoint &&
                nowMs - lastStrokeFxMs >= 115
              ) {
                const zone = current.roomDef.cleanableZones.find(
                  (z) => z.id === event.zoneId,
                );
                if (zone) {
                  lastStrokeFxMs = nowMs;
                  newBursts.push({
                    id: nextFxId++,
                    kind:
                      zone.kind === 'wall_paint'
                        ? 'paint_splatter'
                        : 'soap_suds',
                    position: [
                      strokeFeedback.worldPoint[0],
                      strokeFeedback.worldPoint[1] + 0.03,
                      strokeFeedback.worldPoint[2],
                    ],
                    colorHex:
                      zone.kind === 'wall_paint'
                        ? result.state.activePaintColor
                        : undefined,
                    createdAtMs: nowMs,
                  });
                }
              }
              break;
            }
            case 'note_unlocked': {
              nextActiveNoteId = event.noteId;
              noteUnlockedInAction = true;
              break;
            }
            case 'room_completed': {
              roomCompletedInAction = true;
              const roomWidth =
                current.roomDef.gridWidth * current.roomDef.cellSizeMeters;
              const roomDepth =
                current.roomDef.gridDepth * current.roomDef.cellSizeMeters;
              newBursts.push({
                id: nextFxId++,
                kind: 'room_celebrate',
                position: [roomWidth * 0.5, 1.35, roomDepth * 0.5],
                createdAtMs: nowMs,
              });
              break;
            }
            case 'tool_changed': {
              if (event.to !== 'hand') {
                nextSelectedEntityId = null;
              }
              break;
            }
            case 'undo_applied':
            case 'redo_applied': {
              nextSelectedEntityId = null;
              if (!result.state.progress.isRoomComplete) {
                nextShowCompletionBanner = false;
                nextPendingCompletionBanner = false;
              }
              if (
                nextActiveNoteId !== null &&
                !result.state.unlockedNoteIds.includes(nextActiveNoteId)
              ) {
                nextActiveNoteId = null;
              }
              setAmbientMood(result.state.activeMood);
              break;
            }
            default:
              break;
          }
        }

        // Strict modal sequencing: if a secret note unlocks on room completion (e.g. Room 02),
        // present the note first and automatically show the 100% banner when the note closes!
        if (roomCompletedInAction) {
          // Capture live "After" photo preview for the Renovation Celebration Before/After card
          const preset = MOOD_LIGHTING_PRESETS[result.state.activeMood];
          const afterSnap = captureCozyPreviewDataUrl({
            backdropGradient: preset.backdropGradient,
            maxDimension: 480,
          });
          if (afterSnap) {
            set({ afterSnapshotDataUrl: afterSnap });
          }
          set((prev) => ({
            celebrationSweepNonce: prev.celebrationSweepNonce + 1,
          }));
          if (nextActiveNoteId !== null || noteUnlockedInAction) {
            nextPendingCompletionBanner = true;
            nextShowCompletionBanner = false;
          } else {
            nextShowCompletionBanner = true;
            nextPendingCompletionBanner = false;
          }
        }

        if (
          nextSelectedEntityId !== null &&
          !result.state.entities.some(
            (e) => e.instanceId === nextSelectedEntityId,
          )
        ) {
          nextSelectedEntityId = null;
        }

        const nextFxQueue =
          newBursts.length > 0
            ? [...current.fxQueue, ...newBursts].slice(-MAX_FX_QUEUE)
            : current.fxQueue;

        const nextCompletionMap =
          current.roomCompletionMap[current.roomDef.id] ===
          result.state.progress.completionPercent
            ? current.roomCompletionMap
            : {
                ...current.roomCompletionMap,
                [current.roomDef.id]: result.state.progress.completionPercent,
              };

        const closesOverlays =
          noteUnlockedInAction || roomCompletedInAction;

        set({
          session: result.state,
          lastEvents: result.events,
          maskVersions: nextMaskVersions,
          roomCompletionMap: nextCompletionMap,
          selectedEntityId: nextSelectedEntityId,
          activeNoteId: nextActiveNoteId,
          showCompletionBanner: nextShowCompletionBanner,
          pendingCompletionBanner: nextPendingCompletionBanner,
          ...(closesOverlays
            ? {
                isChecklistOpen: false,
                isSettingsOpen: false,
                isDecorDrawerOpen: false,
                isRoomSwitcherOpen: false,
                isResetConfirmOpen: false,
              }
            : {}),
          fxQueue: nextFxQueue,
          recentlySpawnedIds: nextRecentlySpawned,
          pryPulseAtMsByEntityId: nextPryPulseMap,
        });

        if (overflowStashCount > 0) {
          pushToast(
            overflowStashCount === 1
              ? '1 extra item moved to your Decor Tray.'
              : `${overflowStashCount} extra items moved to your Decor Tray.`,
            'info',
          );
        }

        // Only schedule autosave outside active continuous strokes (commitStroke saves on lift).
        if (
          isPersistentChange(result.events) &&
          result.state.pendingStroke === null
        ) {
          scheduleAutosave();
        }

        return result;
      },

      selectTool: (toolId) => {
        const result = get().applyAction((session) =>
          selectToolCore(session, toolId),
        );
        const s = get();
        if (
          s.isChecklistOpen ||
          s.isSettingsOpen ||
          (!result.changed && toolId !== 'hand' && s.selectedEntityId !== null)
        ) {
          set({
            isChecklistOpen: false,
            isSettingsOpen: false,
            ...(!result.changed && toolId !== 'hand'
              ? { selectedEntityId: null }
              : {}),
          });
        }
      },

      setMood: (mood) => {
        get().applyAction((session) => setLightingMoodCore(session, mood));
      },

      setPaintColor: (color) => {
        get().applyAction((session) => setActivePaintColorCore(session, color));
      },

      removeEntity: (instanceId) =>
        get().applyAction((session) =>
          removeEntityWithTool(session, instanceId),
        ),

      pryFixture: (instanceId) => {
        get().applyAction((session) =>
          pryFixtureWithCrowbar(session, instanceId),
        );
      },

      unpackBox: (boxInstanceId) =>
        get().applyAction((session) => unpackBoxCore(session, boxInstanceId)),

      moveEntity: (instanceId, target) =>
        get().applyAction((session) =>
          moveEntityCore(session, instanceId, target),
        ),

      rotateSelectedEntity: (direction = 'cw') => {
        const selectedId = get().selectedEntityId;
        if (selectedId === null) {
          return { state: get().session, changed: false, events: [] };
        }
        return get().applyAction((session) =>
          rotateEntityCore(session, selectedId, direction),
        );
      },

      stashSelectedEntity: () => {
        const selectedId = get().selectedEntityId;
        if (selectedId === null) {
          return { state: get().session, changed: false, events: [] };
        }
        return get().applyAction((session) =>
          stashEntityCore(session, selectedId),
        );
      },

      placeFromCatalog: (catalogItemId, consumeFromStash = false) => {
        // Coalesce placement + Hand tool switch atomically so lastEvents & SFX never collide.
        const result = get().applyAction((session) => {
          const placed = autoPlaceCatalogItem(session, catalogItemId, {
            consumeFromStash,
          });
          if (!placed.changed || placed.state.activeTool === 'hand') {
            return placed;
          }
          const switched = selectToolCore(placed.state, 'hand');
          return {
            state: switched.state,
            changed: true,
            events: placed.events,
          };
        });
        if (result.changed) {
          const placedEvent = result.events.find(
            (e) => e.type === 'entity_placed',
          );
          if (placedEvent && placedEvent.type === 'entity_placed') {
            set({
              selectedEntityId: placedEvent.instanceId,
              isDecorDrawerOpen: false,
            });
          }
        }
        return result;
      },

      beginStroke: () => {
        unlockCozyAudio();
        const current = get().session;
        const next = beginSurfaceStroke(current);
        if (next !== current) {
          cancelPendingAutosave();
          set({ session: next });
        }
      },

      strokeSurface: (input, feedback) =>
        get().applyAction(
          (session) => applySurfaceToolStroke(session, input),
          feedback,
        ),

      commitStroke: () => {
        const current = get().session;
        if (current.pendingStroke === null) {
          return;
        }
        const hadChanges = current.pendingStroke.hadChanges;
        const committed = commitSurfaceStroke(current);
        set({ session: committed });
        if (hadChanges) {
          scheduleAutosave();
        }
      },

      undo: () => {
        const res = get().applyAction((session) => undoCore(session));
        if (res.changed) {
          set({ pryPulseAtMsByEntityId: {} });
        }
      },

      redo: () => {
        const res = get().applyAction((session) => redoCore(session));
        if (res.changed) {
          set({ pryPulseAtMsByEntityId: {} });
        }
      },

      resetRoom: () => {
        unlockCozyAudio();
        cancelPendingAutosave();
        cancelHintExpirationTimer();

        const current = get();
        const freshSession = createRoomSession(
          current.roomDef,
          current.catalog as Record<string, CatalogItem>,
        );

        // Reset only the active room while preserving other rooms' saves from cache.
        const existing = getCachedPlayerSave();
        if (existing) {
          const remainingRooms = { ...existing.rooms };
          delete remainingRooms[current.roomDef.id];
          if (Object.keys(remainingRooms).length === 0) {
            clearPlayerSave();
          } else {
            recordWriteResult(
              savePlayerSave({
                ...existing,
                activeRoomId: current.roomDef.id,
                rooms: remainingRooms,
              }),
            );
          }
        } else {
          clearPlayerSave();
        }

        setAmbientMood(freshSession.activeMood);
        setMusicProgressRatio(0);
        clearRoomBeforeSnapshot(current.roomDef.id);
        playSfx('ui_tap');
        hapticPop();

        const nextBeforeMap = { ...current.beforeSnapshotByRoomId };
        delete nextBeforeMap[current.roomDef.id];

        set({
          session: freshSession,
          lastEvents: [],
          maskVersions: bumpAllMaskVersions(
            current.maskVersions,
            current.roomDef,
          ),
          roomCompletionMap: {
            ...current.roomCompletionMap,
            [current.roomDef.id]: 0,
          },
          beforeSnapshotByRoomId: nextBeforeMap,
          afterSnapshotDataUrl: null,
          selectedEntityId: null,
          inspectedEntityId: null,
          inspectAutoSpin: false,
          isOrbitLocked: false,
          activeNoteId: null,
          showCompletionBanner: false,
          pendingCompletionBanner: false,
          isChecklistOpen: false,
          isSettingsOpen: false,
          isDecorDrawerOpen: false,
          isResetConfirmOpen: false,
          fxQueue: [],
          recentlySpawnedIds: {},
          pryPulseAtMsByEntityId: {},
          hintActiveUntilMs: 0,
        });
      },

      switchRoom: (roomId) => {
        unlockCozyAudio();
        const current = get();
        if (roomId === current.roomDef.id) {
          set({ isRoomSwitcherOpen: false });
          return;
        }
        const nextRoom = getRoomById(roomId);
        if (!nextRoom) {
          return;
        }

        // Flush outgoing room once and write BOTH outgoing progress + next activeRoomId
        // in a SINGLE save pass (0 re-parses, 1 write)!
        cancelPendingAutosave();
        cancelHintExpirationTimer();
        const settled =
          current.session.pendingStroke !== null
            ? commitSurfaceStroke(current.session)
            : current.session;

        const nowIso = new Date().toISOString();
        const outgoingSave = exportRoomSaveState(settled, nowIso);
        const cachedBefore = getCachedPlayerSave();
        const { session: nextSession, hadIncompatibleSave } =
          createSessionForRoom(nextRoom, cachedBefore);

        const roomOverrides: Record<string, RoomSaveState> = {
          [settled.room.id]: outgoingSave,
        };
        if (!cachedBefore?.rooms[nextRoom.id]) {
          roomOverrides[nextRoom.id] = exportRoomSaveState(nextSession, nowIso);
        }
        const { payload: latestSave, writeResult } = persistRoomMapNow(
          nextRoom.id,
          roomOverrides,
        );
        recordWriteResult(writeResult);

        setAmbientMood(nextSession.activeMood);
        setMusicProgressRatio(nextSession.progress.completionPercent / 100);
        playSfx('mood_switch');
        hapticTap();

        set({
          roomDef: nextRoom,
          session: nextSession,
          lastEvents: [],
          maskVersions: createInitialMaskVersions(nextRoom, 1),
          roomCompletionMap: buildRoomCompletionMap(latestSave, nextSession),
          selectedEntityId: null,
          inspectedEntityId: null,
          inspectAutoSpin: false,
          isOrbitLocked: false,
          activeNoteId: null,
          showCompletionBanner: false,
          pendingCompletionBanner: false,
          isChecklistOpen: false,
          isSettingsOpen: false,
          isDecorDrawerOpen: false,
          isRoomSwitcherOpen: false,
          isResetConfirmOpen: false,
          isShowcaseMode: false,
          fxQueue: [],
          recentlySpawnedIds: {},
          pryPulseAtMsByEntityId: {},
          hintActiveUntilMs: 0,
          ...(hadIncompatibleSave
            ? {
                storageWarning:
                  'A saved room could not be restored and was backed up before starting fresh.',
              }
            : {}),
        });
      },

      enterRoom: (roomId) => {
        unlockCozyAudio();
        const current = get();
        if (roomId && roomId !== current.roomDef.id) {
          current.switchRoom(roomId);
        } else {
          playSfx('ui_tap');
          hapticTap();
        }
        set({
          appScreen: 'playing',
          isRoomSwitcherOpen: false,
          isChecklistOpen: false,
          isSettingsOpen: false,
          isDecorDrawerOpen: false,
          isResetConfirmOpen: false,
        });
      },

      openNeighborhood: () => {
        unlockCozyAudio();
        playSfx('ui_tap');
        hapticTap();
        set({
          appScreen: 'neighborhood',
          selectedEntityId: null,
          inspectedEntityId: null,
          inspectAutoSpin: false,
          isChecklistOpen: false,
          isSettingsOpen: false,
          isDecorDrawerOpen: false,
          isRoomSwitcherOpen: false,
          isResetConfirmOpen: false,
          isShowcaseMode: false,
          showCompletionBanner: false,
          pendingCompletionBanner: false,
        });
      },

      setLocale: (locale) => {
        writeLocalePreference(locale);
        unlockCozyAudio();
        playSfx('ui_tap');
        hapticTap();
        set({ locale });
      },

      toggleLocale: () => {
        const nextLocale: LocaleCode = get().locale === 'fa' ? 'en' : 'fa';
        get().setLocale(nextLocale);
      },

      setTextScale: (scale) => {
        writeTextScalePreference(scale);
        unlockCozyAudio();
        playSfx('ui_tap');
        hapticTap();
        set({ textScale: scale });
      },

      dismissOnboarding: () => {
        writeOnboardingDismissedPreference(true);
        playSfx('ui_tap');
        set({ onboardingDismissed: true });
      },

      resetOnboarding: () => {
        writeOnboardingDismissedPreference(false);
        unlockCozyAudio();
        playSfx('ui_tap');
        hapticTap();
        set({ onboardingDismissed: false, toolTipDismissed: false });
      },

      captureBeforeSnapshotIfNeeded: () => {
        const current = get();
        const roomId = current.roomDef.id;
        if (current.beforeSnapshotByRoomId[roomId]) {
          return;
        }
        if (current.session.progress.completionPercent >= 20) {
          return;
        }
        const preset = MOOD_LIGHTING_PRESETS[current.session.activeMood];
        const snap = captureCozyPreviewDataUrl({
          backdropGradient: preset.backdropGradient,
          maxDimension: 420,
          quality: 0.76,
        });
        if (!snap) {
          return;
        }
        writeRoomBeforeSnapshot(roomId, snap);
        set((state) => ({
          beforeSnapshotByRoomId: {
            ...state.beforeSnapshotByRoomId,
            [roomId]: snap,
          },
        }));
      },

      captureAfterSnapshot: () => {
        const current = get();
        const preset = MOOD_LIGHTING_PRESETS[current.session.activeMood];
        const snap = captureCozyPreviewDataUrl({
          backdropGradient: preset.backdropGradient,
          maxDimension: 480,
          quality: 0.82,
        });
        if (snap) {
          set({ afterSnapshotDataUrl: snap });
        }
      },

      selectEntity: (instanceId) => {
        if (instanceId !== null) {
          unlockCozyAudio();
          playSfx('ui_tap');
          hapticTap();
        }
        set({ selectedEntityId: instanceId });
      },

      openInspectMode: (instanceId) => {
        const exists = get().session.entities.some(
          (e) => e.instanceId === instanceId,
        );
        if (!exists) {
          return;
        }
        unlockCozyAudio();
        playSfx('ui_tap');
        hapticTap();
        set({
          inspectedEntityId: instanceId,
          inspectAutoSpin: false,
          isChecklistOpen: false,
          isSettingsOpen: false,
          isDecorDrawerOpen: false,
          isRoomSwitcherOpen: false,
          isResetConfirmOpen: false,
          isShowcaseMode: false,
        });
      },

      closeInspectMode: () => {
        if (get().inspectedEntityId === null) {
          return;
        }
        playSfx('ui_tap');
        hapticTap();
        set({ inspectedEntityId: null, inspectAutoSpin: false });
      },

      toggleInspectAutoSpin: () => {
        playSfx('ui_tap');
        hapticTap();
        set((state) => ({ inspectAutoSpin: !state.inspectAutoSpin }));
      },

      setOrbitLocked: (locked) => {
        if (get().isOrbitLocked !== locked) {
          set({ isOrbitLocked: locked });
        }
      },

      openNote: (noteId) => {
        if (noteId !== null) {
          unlockCozyAudio();
          playSfx('note_open');
          set({
            activeNoteId: noteId,
            isChecklistOpen: false,
            isSettingsOpen: false,
            isDecorDrawerOpen: false,
            isRoomSwitcherOpen: false,
            isResetConfirmOpen: false,
          });
          return;
        }
        const shouldShowBanner = get().pendingCompletionBanner;
        set({
          activeNoteId: null,
          pendingCompletionBanner: false,
          ...(shouldShowBanner ? { showCompletionBanner: true } : {}),
        });
      },

      dismissCompletionBanner: () => {
        playSfx('ui_tap');
        set({ showCompletionBanner: false, pendingCompletionBanner: false });
      },

      setChecklistOpen: (open) => {
        unlockCozyAudio();
        playSfx('ui_tap');
        hapticTap();
        set({
          isChecklistOpen: open,
          ...(open
            ? {
                isSettingsOpen: false,
                isDecorDrawerOpen: false,
                isRoomSwitcherOpen: false,
                isResetConfirmOpen: false,
              }
            : {}),
        });
      },

      setSettingsOpen: (open) => {
        unlockCozyAudio();
        playSfx('ui_tap');
        hapticTap();
        set({
          isSettingsOpen: open,
          ...(open
            ? {
                isChecklistOpen: false,
                isDecorDrawerOpen: false,
                isRoomSwitcherOpen: false,
                isResetConfirmOpen: false,
              }
            : {}),
        });
      },

      setDecorDrawerOpen: (open) => {
        unlockCozyAudio();
        playSfx('ui_tap');
        hapticTap();
        set({
          isDecorDrawerOpen: open,
          ...(open
            ? {
                isChecklistOpen: false,
                isSettingsOpen: false,
                isRoomSwitcherOpen: false,
                isResetConfirmOpen: false,
                activeNoteId: null,
              }
            : {}),
        });
      },

      setRoomSwitcherOpen: (open) => {
        unlockCozyAudio();
        playSfx('ui_tap');
        hapticTap();
        set({
          isRoomSwitcherOpen: open,
          ...(open
            ? {
                isChecklistOpen: false,
                isSettingsOpen: false,
                isDecorDrawerOpen: false,
                isResetConfirmOpen: false,
                activeNoteId: null,
              }
            : {}),
        });
      },

      setResetConfirmOpen: (open) => {
        unlockCozyAudio();
        playSfx('ui_tap');
        hapticTap();
        set({
          isResetConfirmOpen: open,
          ...(open
            ? {
                isChecklistOpen: false,
                isSettingsOpen: false,
                isDecorDrawerOpen: false,
                isRoomSwitcherOpen: false,
                activeNoteId: null,
              }
            : {}),
        });
      },

      setShowcaseMode: (enabled) => {
        unlockCozyAudio();
        playSfx('ui_tap');
        hapticTap();
        if (enabled) {
          cancelHintExpirationTimer();
        }
        set({
          isShowcaseMode: enabled,
          selectedEntityId: enabled ? null : get().selectedEntityId,
          activeNoteId: enabled ? null : get().activeNoteId,
          isChecklistOpen: false,
          isSettingsOpen: false,
          isDecorDrawerOpen: false,
          isRoomSwitcherOpen: false,
          isResetConfirmOpen: false,
          showCompletionBanner: false,
          pendingCompletionBanner: false,
          hintActiveUntilMs: enabled ? 0 : get().hintActiveUntilMs,
        });
      },

      showToast: (text, tone = 'info') => {
        pushToast(text, tone);
      },

      dismissToast: () => {
        cancelToastTimer();
        if (get().toast !== null) {
          set({ toast: null });
        }
      },

      notifyInvalidAction: (message) => {
        unlockCozyAudio();
        playSfx('invalid_bump');
        hapticWarning();
        pushToast(message, 'warning');
      },

      emitBroomSweepFeedback: (worldPoint, speed = 0.55) => {
        unlockCozyAudio();
        playSfx('broom_swish', { speed });
        hapticSelection(135);
        const nowMs = Date.now();
        set((state) => ({
          fxQueue: [
            ...state.fxQueue,
            {
              id: nextFxId++,
              kind: 'broom_dust' as const,
              position: [worldPoint[0], worldPoint[1], worldPoint[2]] as const,
              createdAtMs: nowMs,
            },
          ].slice(-MAX_FX_QUEUE),
        }));
      },

      triggerSurfaceHint: () => {
        unlockCozyAudio();
        playSfx('hint_chime');
        hapticTap();
        cancelHintExpirationTimer();
        const expiresAt = Date.now() + SURFACE_HINT_DURATION_MS;
        set({ hintActiveUntilMs: expiresAt });
        hintExpirationTimer = setTimeout(() => {
          hintExpirationTimer = null;
          const currentUntil = get().hintActiveUntilMs;
          if (currentUntil > 0 && currentUntil <= Date.now()) {
            set({ hintActiveUntilMs: 0 });
          }
        }, SURFACE_HINT_DURATION_MS + 40);
      },

      clearSurfaceHint: () => {
        cancelHintExpirationTimer();
        if (get().hintActiveUntilMs !== 0) {
          set({ hintActiveUntilMs: 0 });
        }
      },

      recenterCamera: () => {
        unlockCozyAudio();
        playSfx('ui_tap');
        hapticTap();
        set((state) => ({ cameraResetNonce: state.cameraResetNonce + 1 }));
      },

      capturePhotoSnapshot: async (options) => {
        unlockCozyAudio();
        const current = get();
        const preset = MOOD_LIGHTING_PRESETS[current.session.activeMood];
        const res = await captureCozySnapshot({
          roomName: current.roomDef.name,
          backdropGradient: preset.backdropGradient,
          ...(options?.postcardFrame
            ? { postcardFrame: options.postcardFrame }
            : {}),
        });
        const isFa = current.locale === 'fa';
        if (res.ok) {
          playSfx('ui_tap');
          hapticSuccess();
          pushToast(
            res.mode === 'native_share'
              ? isFa
                ? 'کارت‌پستال به اشتراک گذاشته شد!'
                : 'Photo shared!'
              : isFa
                ? 'کارت‌پستال ذخیره شد!'
                : 'Photo downloaded!',
            'info',
          );
          return true;
        }
        if (res.cancelled) {
          return false;
        }
        playSfx('invalid_bump');
        hapticWarning();
        pushToast(
          isFa
            ? 'ذخیره‌ی عکس فعلاً ممکن نیست.'
            : 'Unable to save photo right now.',
          'warning',
        );
        return false;
      },

      toggleAudioMuted: () => {
        const nextMuted = !get().audioMuted;
        setAudioMuted(nextMuted);
        if (!nextMuted) {
          unlockCozyAudio();
          playSfx('ui_tap');
        }
        hapticTap();
        set({ audioMuted: nextMuted });
      },

      setAudioMixVolume: (channel, value) => {
        const nextMix = setAudioMix({ [channel]: value });
        if (!get().audioMuted && value > 0) {
          unlockCozyAudio();
        }
        set({ audioMix: nextMix });
      },

      toggleHapticsEnabled: () => {
        const nextEnabled = !get().hapticsEnabled;
        setHapticsEnabled(nextEnabled);
        unlockCozyAudio();
        playSfx('ui_tap');
        if (nextEnabled) {
          hapticTap();
        }
        set({ hapticsEnabled: nextEnabled });
      },

      setQualityTier: (tier) => {
        writeQualityTierPreference(tier);
        unlockCozyAudio();
        playSfx('ui_tap');
        hapticTap();
        set({ qualityTier: tier });
      },

      toggleReducedMotion: () => {
        const next = !get().reducedMotion;
        writeReducedMotionPreference(next);
        unlockCozyAudio();
        playSfx('ui_tap');
        hapticTap();
        set({ reducedMotion: next });
      },

      togglePerfHud: () => {
        const next = !get().showPerfHud;
        writePerfHudPreference(next);
        unlockCozyAudio();
        playSfx('ui_tap');
        hapticTap();
        set({ showPerfHud: next });
      },

      updatePerfStats: (stats) => {
        set({ perfStats: stats });
      },

      dismissToolTip: () => {
        writePreferenceFlag(TOOL_TIP_DISMISSED_KEY, true);
        set({ toolTipDismissed: true });
      },

      dismissStorageWarning: () => {
        set({ storageWarning: null });
      },

      hydrateNativeState: async () => {
        const [
          nativeSaveResult,
          nativeMuted,
          nativeHaptics,
          nativeQuality,
          nativeReducedMotion,
          nativePerfHud,
          nativeLocale,
          nativeTextScale,
          nativeOnboarding,
        ] = await Promise.all([
          hydrateNativePlayerSave(),
          hydrateAudioPreference(),
          hydrateHapticsPreference(),
          hydrateQualityTierPreference(),
          hydrateReducedMotionPreference(),
          hydratePerfHudPreference(),
          hydrateLocalePreference(),
          hydrateTextScalePreference(),
          hydrateOnboardingDismissedPreference(),
        ]);

        const latestMix = getAudioMix();
        set({
          audioMix: latestMix,
          ...(nativeMuted !== null && nativeMuted !== get().audioMuted
            ? { audioMuted: nativeMuted }
            : {}),
          ...(nativeHaptics !== null && nativeHaptics !== get().hapticsEnabled
            ? { hapticsEnabled: nativeHaptics }
            : {}),
          ...(nativeQuality !== null && nativeQuality !== get().qualityTier
            ? { qualityTier: nativeQuality }
            : {}),
          ...(nativeReducedMotion !== null &&
          nativeReducedMotion !== get().reducedMotion
            ? { reducedMotion: nativeReducedMotion }
            : {}),
          ...(nativePerfHud !== null && nativePerfHud !== get().showPerfHud
            ? { showPerfHud: nativePerfHud }
            : {}),
          ...(nativeLocale !== null && nativeLocale !== get().locale
            ? { locale: nativeLocale }
            : {}),
          ...(nativeTextScale !== null && nativeTextScale !== get().textScale
            ? { textScale: nativeTextScale }
            : {}),
          ...(nativeOnboarding !== null &&
          nativeOnboarding !== get().onboardingDismissed
            ? { onboardingDismissed: nativeOnboarding }
            : {}),
        });

        if (nativeSaveResult?.save) {
          const save = nativeSaveResult.save;
          const targetRoom =
            getRoomById(save.activeRoomId) ?? ROOM_01_ATTIC_NOOK;
          const { session: restored, hadIncompatibleSave } =
            createSessionForRoom(targetRoom, save);
          setAmbientMood(restored.activeMood);
          setMusicProgressRatio(restored.progress.completionPercent / 100);
          set({
            roomDef: targetRoom,
            session: restored,
            unlockedCatalogIds:
              save.unlockedCatalogIds.length > 0
                ? save.unlockedCatalogIds
                : Object.keys(BASE_CATALOG),
            maskVersions: createInitialMaskVersions(targetRoom, 1),
            roomCompletionMap: buildRoomCompletionMap(save, restored),
            selectedEntityId: null,
            inspectedEntityId: null,
            inspectAutoSpin: false,
            isOrbitLocked: false,
            storageWarning: hadIncompatibleSave
              ? 'A saved room could not be restored and was backed up before starting fresh.'
              : nativeSaveResult.hadCorruptPayload &&
                  nativeSaveResult.droppedCorruptRooms.length > 0
                ? 'Recovered your other rooms after a corrupted save entry.'
                : get().storageWarning,
          });
        }
      },

      setAppActive: (active) => {
        const current = get();
        if (current.isAppActive === active) {
          return;
        }
        setAudioAppPaused(!active);
        if (!active) {
          // Commit any in-flight stroke BACK into store, unlock orbit, and persist once.
          cancelPendingAutosave();
          const settled =
            current.session.pendingStroke !== null
              ? commitSurfaceStroke(current.session)
              : current.session;
          const writeResult = persistSessionNow(settled);
          set({
            session: settled,
            isOrbitLocked: false,
            isAppActive: false,
            ...(!writeResult.ok && writeResult.errorMessage
              ? { storageWarning: writeResult.errorMessage }
              : {}),
          });
          return;
        }
        set({ isAppActive: true });
      },

      handleAndroidBack: () => {
        const s = get();
        // Guard against accidental Android edge-swipe Back while actively scrubbing/dragging!
        if (s.isOrbitLocked || s.session.pendingStroke !== null) {
          return true;
        }
        if (s.isResetConfirmOpen) {
          set({ isResetConfirmOpen: false });
          return true;
        }
        if (s.activeNoteId !== null) {
          get().openNote(null);
          return true;
        }
        if (s.showCompletionBanner) {
          set({ showCompletionBanner: false, pendingCompletionBanner: false });
          return true;
        }
        if (s.isDecorDrawerOpen) {
          set({ isDecorDrawerOpen: false });
          return true;
        }
        if (s.isRoomSwitcherOpen) {
          set({ isRoomSwitcherOpen: false });
          return true;
        }
        if (s.isChecklistOpen) {
          set({ isChecklistOpen: false });
          return true;
        }
        if (s.isSettingsOpen) {
          set({ isSettingsOpen: false });
          return true;
        }
        if (s.isShowcaseMode) {
          set({ isShowcaseMode: false });
          return true;
        }
        if (s.inspectedEntityId !== null) {
          set({ inspectedEntityId: null, inspectAutoSpin: false });
          return true;
        }
        if (s.selectedEntityId !== null) {
          set({ selectedEntityId: null });
          return true;
        }
        if (s.appScreen === 'playing') {
          set({ appScreen: 'neighborhood' });
          return true;
        }

        // Double-back exit confirmation guard so a stray edge swipe never kills gameplay.
        const now = Date.now();
        if (now - lastRootBackMs > DOUBLE_BACK_EXIT_WINDOW_MS) {
          lastRootBackMs = now;
          pushToast(
            s.locale === 'fa'
              ? 'برای خروج از اتاق دنج دوباره دکمه‌ی بازگشت را بزنید.'
              : 'Press Back again to exit Cozy Room.',
            'info',
          );
          return true;
        }
        lastRootBackMs = 0;
        return false;
      },

      consumeFxBursts: (upToId) => {
        const current = get().fxQueue;
        if (current.length === 0) {
          return;
        }
        const remaining = current.filter((burst) => burst.id > upToId);
        if (remaining.length !== current.length) {
          set({ fxQueue: remaining });
        }
      },
    };
  });
}

export const useGameStore = createGameStore();
