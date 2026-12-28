import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ROOM_01_ATTIC_NOOK,
  ROOM_02_SUNROOM_STUDIO,
} from '../../src/content';
import {
  STORAGE_KEY,
  resetAudioForTesting,
  resetHapticsForTesting,
  resetStorageCacheForTesting,
} from '../../src/platform';
import {
  CROWBAR_PRY_HITS_REQUIRED,
  createGameStore,
} from '../../src/store/useGameStore';

function installMockLocalStorage(options?: {
  throwQuotaOnSet?: boolean;
}): {
  getItemSpy: ReturnType<typeof vi.fn>;
  setItemSpy: ReturnType<typeof vi.fn>;
  store: Map<string, string>;
  restore: () => void;
} {
  const prevWindow = globalThis.window;
  const store = new Map<string, string>();
  const getItemSpy = vi.fn((key: string) => store.get(key) ?? null);
  const setItemSpy = vi.fn((key: string, value: string) => {
    if (options?.throwQuotaOnSet && key === STORAGE_KEY) {
      const err = new Error('QuotaExceededError');
      err.name = 'QuotaExceededError';
      throw err;
    }
    store.set(key, value);
  });
  const removeItemSpy = vi.fn((key: string) => {
    store.delete(key);
  });

  Object.defineProperty(globalThis, 'window', {
    value: {
      localStorage: {
        getItem: getItemSpy,
        setItem: setItemSpy,
        removeItem: removeItemSpy,
      },
    },
    configurable: true,
    writable: true,
  });

  return {
    getItemSpy,
    setItemSpy,
    store,
    restore: () => {
      Object.defineProperty(globalThis, 'window', {
        value: prevWindow,
        configurable: true,
        writable: true,
      });
    },
  };
}

describe('useGameStore — Persistence, Lifecycle, Crowbar, Back Stack & Undo (Task 14-16)', () => {
  let mockStorage: ReturnType<typeof installMockLocalStorage>;

  beforeEach(() => {
    vi.useFakeTimers();
    mockStorage = installMockLocalStorage();
    resetStorageCacheForTesting();
    resetAudioForTesting(false);
    resetHapticsForTesting(true);
  });

  afterEach(() => {
    resetStorageCacheForTesting();
    resetAudioForTesting(false);
    resetHapticsForTesting(true);
    mockStorage.restore();
    vi.useRealTimers();
  });

  it('executes deterministic 3-step crowbar prying with Undo/Redo and FX bursts', () => {
    const store = createGameStore();
    const state = store.getState();
    const plank = state.session.entities.find(
      (e) => state.catalog[e.catalogItemId]?.removableWith === 'crowbar',
    );
    expect(plank).toBeDefined();

    store.getState().selectTool('crowbar');

    // First 2 hits loosen the plank without removing it
    store.getState().pryFixture(plank!.instanceId);
    expect(
      store.getState().session.pryProgressByEntityId[plank!.instanceId],
    ).toBe(1);
    expect(
      store
        .getState()
        .session.entities.some((e) => e.instanceId === plank!.instanceId),
    ).toBe(true);

    store.getState().pryFixture(plank!.instanceId);
    expect(
      store.getState().session.pryProgressByEntityId[plank!.instanceId],
    ).toBe(2);

    // 3rd hit removes the plank cleanly
    expect(CROWBAR_PRY_HITS_REQUIRED).toBe(3);
    store.getState().pryFixture(plank!.instanceId);
    expect(
      store
        .getState()
        .session.entities.some((e) => e.instanceId === plank!.instanceId),
    ).toBe(false);

    // Undo brings back the loosened plank at stage 2
    store.getState().undo();
    expect(
      store
        .getState()
        .session.entities.some((e) => e.instanceId === plank!.instanceId),
    ).toBe(true);
    expect(
      store.getState().session.pryProgressByEntityId[plank!.instanceId],
    ).toBe(2);

    // Redo removes it again
    store.getState().redo();
    expect(
      store
        .getState()
        .session.entities.some((e) => e.instanceId === plank!.instanceId),
    ).toBe(false);
  });

  it('never autosaves mid-stroke; backgrounding commits pendingStroke into store, unlocks orbit, and saves ONCE', () => {
    const store = createGameStore();
    store.getState().selectTool('mop_sponge');
    store.getState().setOrbitLocked(true);
    store.getState().beginStroke();

    const floorZone = ROOM_01_ATTIC_NOOK.cleanableZones.find(
      (z) => z.surfaceId === 'floor',
    )!;
    const centerU = (floorZone.bounds.u0 + floorZone.bounds.u1) * 0.5;
    const centerV = (floorZone.bounds.v0 + floorZone.bounds.v1) * 0.5;

    mockStorage.setItemSpy.mockClear();

    store.getState().strokeSurface({
      tool: 'mop_sponge',
      surfaceId: 'floor',
      fromU: centerU,
      fromV: centerV,
      toU: centerU + 0.02,
      toV: centerV,
      radiusUv: 0.06,
      radiusMeters: 0.26,
    });

    // Mid-stroke pause past 400ms debounce MUST NOT write synchronously mid-drag!
    vi.advanceTimersByTime(600);
    expect(
      mockStorage.setItemSpy.mock.calls.filter((c) => c[0] === STORAGE_KEY),
    ).toHaveLength(0);
    expect(store.getState().session.pendingStroke).not.toBeNull();

    // Backgrounding commits pendingStroke BACK into store, unlocks orbit, and writes ONCE!
    store.getState().setAppActive(false);
    expect(store.getState().isAppActive).toBe(false);
    expect(store.getState().isOrbitLocked).toBe(false);
    expect(store.getState().session.pendingStroke).toBeNull();
    expect(
      mockStorage.setItemSpy.mock.calls.filter((c) => c[0] === STORAGE_KEY),
    ).toHaveLength(1);

    // Duplicate setAppActive(false) is deduplicated (zero second write!)
    store.getState().setAppActive(false);
    expect(
      mockStorage.setItemSpy.mock.calls.filter((c) => c[0] === STORAGE_KEY),
    ).toHaveLength(1);
  });

  it('switches rooms in a single write without re-parsing localStorage and preserves both rooms', () => {
    const store = createGameStore();
    store.getState().selectTool('trash_bag');
    const trash = store
      .getState()
      .session.entities.find(
        (e) =>
          store.getState().catalog[e.catalogItemId]?.removableWith ===
          'trash_bag',
      )!;
    store.getState().removeEntity(trash.instanceId);

    mockStorage.getItemSpy.mockClear();
    mockStorage.setItemSpy.mockClear();

    // Switch Room 01 -> Room 02: 0 localStorage reads (served from cache), 1 single save write!
    store.getState().switchRoom(ROOM_02_SUNROOM_STUDIO.id);

    expect(store.getState().roomDef.id).toBe(ROOM_02_SUNROOM_STUDIO.id);
    expect(
      mockStorage.getItemSpy.mock.calls.filter((c) => c[0] === STORAGE_KEY),
    ).toHaveLength(0);
    expect(
      mockStorage.setItemSpy.mock.calls.filter((c) => c[0] === STORAGE_KEY),
    ).toHaveLength(1);

    // Switch back Room 02 -> Room 01: Room 01's removed trash stays removed!
    store.getState().switchRoom(ROOM_01_ATTIC_NOOK.id);
    expect(store.getState().roomDef.id).toBe(ROOM_01_ATTIC_NOOK.id);
    expect(
      store
        .getState()
        .session.entities.some((e) => e.instanceId === trash.instanceId),
    ).toBe(false);
  });

  it('places catalog items atomically, switches to Hand without overwriting lastEvents, and prunes stale recentlySpawnedIds', () => {
    const store = createGameStore();
    store.getState().selectTool('mop_sponge');
    store.getState().setDecorDrawerOpen(true);

    const res1 = store.getState().placeFromCatalog('plant_pothos_small', false);
    expect(res1.changed).toBe(true);
    expect(store.getState().session.activeTool).toBe('hand');
    expect(store.getState().isDecorDrawerOpen).toBe(false);
    expect(
      store.getState().lastEvents.some((e) => e.type === 'entity_placed'),
    ).toBe(true);

    const firstId = store.getState().selectedEntityId!;
    expect(store.getState().recentlySpawnedIds[firstId]).toBeDefined();

    // Advance time > 2000ms and place another item -> stale firstId gets pruned!
    vi.advanceTimersByTime(2500);
    const res2 = store.getState().placeFromCatalog('candle_cluster_amber', false);
    expect(res2.changed).toBe(true);
    const secondId = store.getState().selectedEntityId!;
    expect(store.getState().recentlySpawnedIds[firstId]).toBeUndefined();
    expect(store.getState().recentlySpawnedIds[secondId]).toBeDefined();
  });

  it('dismisses stale completion banners and undone secret notes when Undo is triggered', () => {
    const store = createGameStore();
    // Simulate unpacking a box that unlocks a secret note, then undoing it.
    store.getState().selectTool('hand');
    const boxWithNote = store.getState().session.entities.find((e) =>
      ROOM_01_ATTIC_NOOK.secretNotes.some((n) => n.targetId === e.instanceId),
    );
    expect(boxWithNote).toBeDefined();

    const unpackRes = store.getState().unpackBox(boxWithNote!.instanceId);
    expect(unpackRes.changed).toBe(true);
    expect(store.getState().activeNoteId).not.toBeNull();

    // Also simulate completion banner being visible when undoing back below 100%
    store.setState({ showCompletionBanner: true });
    store.getState().undo();

    expect(store.getState().activeNoteId).toBeNull();
    expect(store.getState().showCompletionBanner).toBe(false);
  });

  it('unwinds overlays in strict priority order on handleAndroidBack, guards active gestures & double-back exit, and toggles settings', () => {
    const store = createGameStore();
    store.setState({
      isResetConfirmOpen: true,
      activeNoteId: 'note_attic_01',
      showCompletionBanner: true,
      isDecorDrawerOpen: true,
      isRoomSwitcherOpen: true,
      isChecklistOpen: true,
      isSettingsOpen: true,
      isShowcaseMode: true,
      selectedEntityId: 'bookshelf_west',
    });

    // Active touch stroke/orbit lock consumes accidental edge-back gesture without dismissing anything
    store.setState({ isOrbitLocked: true });
    expect(store.getState().handleAndroidBack()).toBe(true);
    expect(store.getState().isResetConfirmOpen).toBe(true);
    store.setState({ isOrbitLocked: false });

    expect(store.getState().handleAndroidBack()).toBe(true);
    expect(store.getState().isResetConfirmOpen).toBe(false);

    expect(store.getState().handleAndroidBack()).toBe(true);
    expect(store.getState().activeNoteId).toBeNull();

    expect(store.getState().handleAndroidBack()).toBe(true);
    expect(store.getState().showCompletionBanner).toBe(false);

    expect(store.getState().handleAndroidBack()).toBe(true);
    expect(store.getState().isDecorDrawerOpen).toBe(false);

    expect(store.getState().handleAndroidBack()).toBe(true);
    expect(store.getState().isRoomSwitcherOpen).toBe(false);

    expect(store.getState().handleAndroidBack()).toBe(true);
    expect(store.getState().isChecklistOpen).toBe(false);

    expect(store.getState().handleAndroidBack()).toBe(true);
    expect(store.getState().isSettingsOpen).toBe(false);

    expect(store.getState().handleAndroidBack()).toBe(true);
    expect(store.getState().isShowcaseMode).toBe(false);

    expect(store.getState().handleAndroidBack()).toBe(true);
    expect(store.getState().selectedEntityId).toBeNull();

    // First root Back triggers double-back confirmation toast (returns true)
    expect(store.getState().handleAndroidBack()).toBe(true);
    expect(store.getState().toast?.text).toMatch(/press back again/i);

    // Second root Back within 2s allows OS minimize (returns false)
    expect(store.getState().handleAndroidBack()).toBe(false);

    // Toggles, tooltip dismissal & camera recenter
    expect(store.getState().audioMuted).toBe(false);
    store.getState().toggleAudioMuted();
    expect(store.getState().audioMuted).toBe(true);

    expect(store.getState().hapticsEnabled).toBe(true);
    store.getState().toggleHapticsEnabled();
    expect(store.getState().hapticsEnabled).toBe(false);

    expect(store.getState().toolTipDismissed).toBe(false);
    store.getState().dismissToolTip();
    expect(store.getState().toolTipDismissed).toBe(true);

    const beforeNonce = store.getState().cameraResetNonce;
    store.getState().recenterCamera();
    expect(store.getState().cameraResetNonce).toBe(beforeNonce + 1);
  });

  it('enforces strict modal exclusivity, queues completion banner after secret note, and auto-expires warning toasts', () => {
    const store = createGameStore();

    // Strict overlay exclusivity
    store.getState().setChecklistOpen(true);
    expect(store.getState().isChecklistOpen).toBe(true);

    store.getState().setSettingsOpen(true);
    expect(store.getState().isSettingsOpen).toBe(true);
    expect(store.getState().isChecklistOpen).toBe(false);

    store.getState().setDecorDrawerOpen(true);
    expect(store.getState().isDecorDrawerOpen).toBe(true);
    expect(store.getState().isSettingsOpen).toBe(false);

    store.getState().setShowcaseMode(true);
    expect(store.getState().isShowcaseMode).toBe(true);
    expect(store.getState().isDecorDrawerOpen).toBe(false);
    store.getState().setShowcaseMode(false);

    // Sequenced note -> completion banner (never stacked simultaneously!)
    store.setState({
      activeNoteId: 'note_sunroom_done',
      pendingCompletionBanner: true,
      showCompletionBanner: false,
    });
    store.getState().openNote(null);
    expect(store.getState().activeNoteId).toBeNull();
    expect(store.getState().pendingCompletionBanner).toBe(false);
    expect(store.getState().showCompletionBanner).toBe(true);

    // Tactile warning toast auto-dismisses after 2.6s
    store.getState().notifyInvalidAction('That spot is blocked.');
    expect(store.getState().toast?.tone).toBe('warning');
    expect(store.getState().toast?.text).toBe('That spot is blocked.');
    vi.advanceTimersByTime(2700);
    expect(store.getState().toast).toBeNull();
  });

  it('batches multi-trash sweeps through the store into a single Undo step', () => {
    const store = createGameStore();
    store.getState().selectTool('trash_bag');
    const trashIds = store
      .getState()
      .session.entities.filter(
        (e) =>
          store.getState().catalog[e.catalogItemId]?.removableWith ===
          'trash_bag',
      )
      .slice(0, 3)
      .map((e) => e.instanceId);
    expect(trashIds).toHaveLength(3);

    store.getState().beginStroke();
    for (const id of trashIds) {
      store.getState().removeEntity(id);
    }
    store.getState().commitStroke();

    expect(store.getState().session.undoStack).toHaveLength(1);
    store.getState().undo();
    for (const id of trashIds) {
      expect(
        store.getState().session.entities.some((e) => e.instanceId === id),
      ).toBe(true);
    }
  });

  it('surfaces storageWarning when QuotaExceededError occurs during background persistence', () => {
    mockStorage.restore();
    mockStorage = installMockLocalStorage({ throwQuotaOnSet: true });
    resetStorageCacheForTesting();

    const store = createGameStore();
    expect(store.getState().storageWarning).toBeNull();

    store.getState().setAppActive(false);
    expect(store.getState().storageWarning).toMatch(/storage is full/i);

    store.getState().dismissStorageWarning();
    expect(store.getState().storageWarning).toBeNull();
  });

  it('persists activePaintColor via autosave and does not pollute Undo when switching lighting mood', () => {
    const store = createGameStore();
    store.getState().setMood('rainy_night');
    expect(store.getState().session.activeMood).toBe('rainy_night');
    expect(store.getState().session.undoStack).toHaveLength(0);

    store.getState().setPaintColor('#7F9A83');
    vi.advanceTimersByTime(500);

    resetStorageCacheForTesting();
    const reloaded = createGameStore();
    expect(reloaded.getState().session.activeMood).toBe('rainy_night');
    expect(reloaded.getState().session.activePaintColor).toBe('#7F9A83');
  });

  it('backs up incompatible saved room data before falling back to a fresh session', () => {
    const store = createGameStore();
    store.getState().setAppActive(false);
    const raw = window.localStorage.getItem(STORAGE_KEY)!;
    const parsed = JSON.parse(raw) as {
      rooms: Record<string, { masks: Array<{ resolution: number; data: string }> }>;
    };
    // Change mask resolution from 64 to 32 (valid schema, but incompatible with Room 01's 64x64 zone!)
    parsed.rooms[ROOM_01_ATTIC_NOOK.id]!.masks[0]!.resolution = 32;
    parsed.rooms[ROOM_01_ATTIC_NOOK.id]!.masks[0]!.data = '00:400';
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(parsed));
    resetStorageCacheForTesting();

    const recoveredStore = createGameStore();
    expect(recoveredStore.getState().storageWarning).toMatch(/backed up/i);
    const backup = window.localStorage.getItem('cozy_room_save_corrupt_backup_v1');
    expect(backup).not.toBeNull();
    expect(backup).toContain('incompatible_room_save');
  });

  it('persists quality tier, reduced motion, Perf HUD, audio mix, and manages Hero Inspect Mode + Android Back cleanly', () => {
    const store = createGameStore();

    store.getState().setQualityTier('low');
    store.getState().toggleReducedMotion();
    store.getState().togglePerfHud();
    store.getState().setAudioMixVolume('musicVolume', 0.3);
    store.getState().setAudioMixVolume('sfxVolume', 0.7);
    store.getState().setAudioMixVolume('ambienceVolume', 0.5);

    expect(store.getState().qualityTier).toBe('low');
    expect(store.getState().reducedMotion).toBe(true);
    expect(store.getState().showPerfHud).toBe(true);
    expect(store.getState().audioMix).toEqual({
      musicVolume: 0.3,
      sfxVolume: 0.7,
      ambienceVolume: 0.5,
    });

    // Reloading a fresh store instance preserves all preferences cleanly
    const reloaded = createGameStore();
    expect(reloaded.getState().qualityTier).toBe('low');
    expect(reloaded.getState().reducedMotion).toBe(true);
    expect(reloaded.getState().showPerfHud).toBe(true);

    // Hero Close-Up Inspect Mode lifecycle & Android Back exit
    reloaded.getState().openInspectMode('desk_main');
    expect(reloaded.getState().inspectedEntityId).toBe('desk_main');
    reloaded.getState().toggleInspectAutoSpin();
    expect(reloaded.getState().inspectAutoSpin).toBe(true);

    // Pressing Android Back exits Inspect Mode instead of minimizing app
    expect(reloaded.getState().handleAndroidBack()).toBe(true);
    expect(reloaded.getState().inspectedEntityId).toBeNull();
    expect(reloaded.getState().inspectAutoSpin).toBe(false);

    // Active mop stroke with worldPoint emits tactile soap_suds FX burst
    reloaded.getState().selectTool('mop_sponge');
    reloaded.getState().beginStroke();
    const res = reloaded.getState().strokeSurface(
      {
        tool: 'mop_sponge',
        surfaceId: 'floor',
        fromU: 0.82,
        fromV: 0.34,
        toU: 0.84,
        toV: 0.35,
        radiusUv: 0.065,
        radiusMeters: 0.26,
      },
      { speed: 0.72, worldPoint: [3.3, 0.01, 1.4] },
    );
    reloaded.getState().commitStroke();
    expect(res.changed).toBe(true);
    expect(
      reloaded.getState().fxQueue.some((burst) => burst.kind === 'soap_suds'),
    ).toBe(true);
  });

  it('persists Phase 3 locale (EN/FA), textScale, onboarding dismissal, and handles playing -> neighborhood -> double-back exit', () => {
    const store = createGameStore();
    expect(store.getState().appScreen).toBe('splash');
    expect(store.getState().locale).toBe('en');
    expect(store.getState().textScale).toBe('normal');

    store.getState().setLocale('fa');
    store.getState().setTextScale('xlarge');
    store.getState().dismissOnboarding();

    expect(store.getState().locale).toBe('fa');
    expect(store.getState().textScale).toBe('xlarge');
    expect(store.getState().onboardingDismissed).toBe(true);

    // Reloading fresh store preserves all Phase 3 preferences cleanly
    const reloaded = createGameStore();
    expect(reloaded.getState().locale).toBe('fa');
    expect(reloaded.getState().textScale).toBe('xlarge');
    expect(reloaded.getState().onboardingDismissed).toBe(true);

    reloaded.getState().resetOnboarding();
    expect(reloaded.getState().onboardingDismissed).toBe(false);

    // Enter Room 02 -> Playing screen -> Back returns cleanly to Neighborhood -> double-back exits
    reloaded.getState().enterRoom(ROOM_02_SUNROOM_STUDIO.id);
    expect(reloaded.getState().appScreen).toBe('playing');
    expect(reloaded.getState().roomDef.id).toBe(ROOM_02_SUNROOM_STUDIO.id);

    expect(reloaded.getState().handleAndroidBack()).toBe(true);
    expect(reloaded.getState().appScreen).toBe('neighborhood');

    // Root Back in Neighborhood shows Persian double-back warning toast
    expect(reloaded.getState().handleAndroidBack()).toBe(true);
    expect(reloaded.getState().toast?.text).toContain('بازگشت');

    // Second Back within 2s allows OS exit
    expect(reloaded.getState().handleAndroidBack()).toBe(false);
  });
});
