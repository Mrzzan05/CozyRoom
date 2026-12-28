import { Capacitor } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';
import {
  CURRENT_SAVE_SCHEMA_VERSION,
  PlayerSaveSchema,
  migrateSave,
  type PlayerSave,
  type RoomSaveState,
} from '../core';

export const STORAGE_KEY = 'cozy_room_save_v1';
export const CORRUPT_BACKUP_KEY = 'cozy_room_save_corrupt_backup_v1';

export interface SaveLoadResult {
  readonly save: PlayerSave | null;
  readonly recoveredRooms: readonly string[];
  readonly droppedCorruptRooms: readonly string[];
  readonly hadCorruptPayload: boolean;
}

export interface SaveWriteResult {
  readonly ok: boolean;
  readonly quotaExceeded: boolean;
  readonly errorMessage?: string;
}

let cachedSave: PlayerSave | null = null;
let hasCachedSave = false;

function getSafeLocalStorage(): Storage | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return null;
    }
    return window.localStorage;
  } catch {
    return null;
  }
}

function hasNativePreferences(): boolean {
  try {
    return (
      Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('Preferences')
    );
  } catch {
    return false;
  }
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isQuotaExceededError(error: unknown): boolean {
  if (!error || typeof error !== 'object') {
    return false;
  }
  const err = error as { name?: unknown; code?: unknown };
  return (
    err.name === 'QuotaExceededError' ||
    err.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    err.code === 22 ||
    err.code === 1014
  );
}

function backupCorruptRawPayload(
  raw: string,
  storage: Storage | null,
): void {
  if (storage) {
    try {
      storage.setItem(CORRUPT_BACKUP_KEY, raw);
    } catch {
      // Ignore quota failures when backing up corrupted payloads.
    }
  }
  if (hasNativePreferences()) {
    void Preferences.set({ key: CORRUPT_BACKUP_KEY, value: raw }).catch(
      () => undefined,
    );
  }
}

/**
 * Persists an incompatible room save snapshot under `CORRUPT_BACKUP_KEY` before
 * falling back to a fresh room session so player data is never silently discarded.
 */
export function backupIncompatibleRoomSave(
  roomId: string,
  roomSave: unknown,
  storageOverride?: Storage | null,
): void {
  const storage =
    storageOverride !== undefined ? storageOverride : getSafeLocalStorage();
  try {
    const serialized = JSON.stringify({
      reason: 'incompatible_room_save',
      roomId,
      roomSave,
    });
    backupCorruptRawPayload(serialized, storage);
  } catch {
    backupCorruptRawPayload(
      JSON.stringify({ reason: 'incompatible_room_save', roomId }),
      storage,
    );
  }
}

/**
 * Pure, fault-tolerant per-room save deserializer and recovery path.
 *
 * 1. Attempts fast full-document migration via `migrateSave`.
 * 2. If full validation fails (e.g. a single room has corrupted masks or truncated
 *    fields), validates and migrates each room independently so healthy rooms are
 *    NEVER wiped by one damaged room.
 */
export function parseAndRecoverPlayerSave(raw: string): SaveLoadResult {
  if (raw.trim().length === 0) {
    return {
      save: null,
      recoveredRooms: [],
      droppedCorruptRooms: [],
      hadCorruptPayload: false,
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {
      save: null,
      recoveredRooms: [],
      droppedCorruptRooms: [],
      hadCorruptPayload: true,
    };
  }

  // Fast path: healthy save migrates and validates cleanly in one pass.
  try {
    const healthy = migrateSave(parsed);
    return {
      save: healthy,
      recoveredRooms: Object.keys(healthy.rooms),
      droppedCorruptRooms: [],
      hadCorruptPayload: false,
    };
  } catch {
    // Fall through to per-room isolation recovery.
  }

  if (!isPlainRecord(parsed)) {
    return {
      save: null,
      recoveredRooms: [],
      droppedCorruptRooms: [],
      hadCorruptPayload: true,
    };
  }

  const rawRooms = parsed['rooms'];
  if (!isPlainRecord(rawRooms)) {
    return {
      save: null,
      recoveredRooms: [],
      droppedCorruptRooms: [],
      hadCorruptPayload: true,
    };
  }

  const rawSchemaVersion =
    parsed['schemaVersion'] === 1 ? 1 : CURRENT_SAVE_SCHEMA_VERSION;
  const rawActiveRoomId =
    typeof parsed['activeRoomId'] === 'string' &&
    parsed['activeRoomId'].trim().length > 0
      ? parsed['activeRoomId']
      : null;

  const rawUnlocked = Array.isArray(parsed['unlockedCatalogIds'])
    ? parsed['unlockedCatalogIds'].filter(
        (id): id is string => typeof id === 'string' && id.length > 0,
      )
    : [];

  const recoveredRoomMap: Record<string, RoomSaveState> = {};
  const recoveredRooms: string[] = [];
  const droppedCorruptRooms: string[] = [];

  for (const [roomKey, rawRoomValue] of Object.entries(rawRooms)) {
    if (roomKey.trim().length === 0) {
      continue;
    }
    try {
      const singleProbe = migrateSave({
        schemaVersion: rawSchemaVersion,
        activeRoomId: roomKey,
        rooms: { [roomKey]: rawRoomValue },
        unlockedCatalogIds: [],
      });
      const recovered = singleProbe.rooms[roomKey];
      if (recovered) {
        recoveredRoomMap[roomKey] = recovered;
        recoveredRooms.push(roomKey);
      } else {
        droppedCorruptRooms.push(roomKey);
      }
    } catch {
      droppedCorruptRooms.push(roomKey);
    }
  }

  if (recoveredRooms.length === 0) {
    return {
      save: null,
      recoveredRooms: [],
      droppedCorruptRooms,
      hadCorruptPayload: true,
    };
  }

  const safeActiveRoomId =
    rawActiveRoomId &&
    Object.prototype.hasOwnProperty.call(recoveredRoomMap, rawActiveRoomId)
      ? rawActiveRoomId
      : recoveredRooms[0]!;

  try {
    const recoveredSave = PlayerSaveSchema.parse({
      schemaVersion: CURRENT_SAVE_SCHEMA_VERSION,
      activeRoomId: safeActiveRoomId,
      rooms: recoveredRoomMap,
      unlockedCatalogIds: rawUnlocked,
    });
    return {
      save: recoveredSave,
      recoveredRooms,
      droppedCorruptRooms,
      hadCorruptPayload: true,
    };
  } catch {
    return {
      save: null,
      recoveredRooms: [],
      droppedCorruptRooms: [...droppedCorruptRooms, ...recoveredRooms],
      hadCorruptPayload: true,
    };
  }
}

/**
 * Loads and recovers a persisted PlayerSave from localStorage, backing up any
 * corrupted raw JSON payload and caching the result in memory to avoid repeated
 * main-thread parsing.
 */
export function loadPlayerSaveDetailed(
  storageOverride?: Storage | null,
): SaveLoadResult {
  const storage =
    storageOverride !== undefined ? storageOverride : getSafeLocalStorage();
  if (!storage) {
    return {
      save: hasCachedSave ? cachedSave : null,
      recoveredRooms: cachedSave ? Object.keys(cachedSave.rooms) : [],
      droppedCorruptRooms: [],
      hadCorruptPayload: false,
    };
  }

  let raw: string | null = null;
  try {
    raw = storage.getItem(STORAGE_KEY);
  } catch {
    return {
      save: hasCachedSave ? cachedSave : null,
      recoveredRooms: cachedSave ? Object.keys(cachedSave.rooms) : [],
      droppedCorruptRooms: [],
      hadCorruptPayload: false,
    };
  }

  if (raw === null || raw.trim().length === 0) {
    cachedSave = null;
    hasCachedSave = true;
    return {
      save: null,
      recoveredRooms: [],
      droppedCorruptRooms: [],
      hadCorruptPayload: false,
    };
  }

  const result = parseAndRecoverPlayerSave(raw);
  if (result.hadCorruptPayload) {
    backupCorruptRawPayload(raw, storage);
  }
  cachedSave = result.save;
  hasCachedSave = true;
  return result;
}

/**
 * Synchronous load wrapper returning the recovered PlayerSave (or null).
 */
export function loadPlayerSave(storageOverride?: Storage | null): PlayerSave | null {
  return loadPlayerSaveDetailed(storageOverride).save;
}

/**
 * Returns the cached in-memory PlayerSave without triggering synchronous JSON.parse
 * or Zod re-validation on the UI thread (loads once if cache is cold).
 */
export function getCachedPlayerSave(
  storageOverride?: Storage | null,
): PlayerSave | null {
  if (hasCachedSave && storageOverride === undefined) {
    return cachedSave;
  }
  return loadPlayerSave(storageOverride);
}

function parseRoomTimestampMs(room: RoomSaveState): number {
  const parsed = Date.parse(room.updatedAtIso);
  return Number.isFinite(parsed) ? parsed : 0;
}

function getLatestSaveTimestampMs(save: PlayerSave): number {
  let latest = 0;
  for (const room of Object.values(save.rooms)) {
    const parsed = parseRoomTimestampMs(room);
    if (parsed > latest) {
      latest = parsed;
    }
  }
  return latest;
}

export interface ReconcileSavesResult {
  readonly merged: PlayerSave;
  readonly adoptOverLocal: boolean;
  readonly mirrorToNative: boolean;
}

/**
 * Pure, per-room timestamp-based reconciliation between local WebView storage
 * and durable native Android `@capacitor/preferences`.
 *
 * - For each room present in both saves, the room with the strictly newer
 *   `updatedAtIso` wins (ties favor local). Room count is NEVER used to
 *   overwrite a newer room with an older one.
 * - Rooms present on only one side are preserved so switching/reinstalling
 *   never silently drops another room's progress.
 * - `unlockedCatalogIds` is the deduplicated union of both saves.
 */
export function reconcilePlayerSaves(
  localSave: PlayerSave | null,
  nativeSave: PlayerSave,
): ReconcileSavesResult {
  if (localSave === null) {
    return {
      merged: nativeSave,
      adoptOverLocal: true,
      mirrorToNative: false,
    };
  }

  const allRoomIds = new Set<string>([
    ...Object.keys(localSave.rooms),
    ...Object.keys(nativeSave.rooms),
  ]);

  const mergedRooms: Record<string, RoomSaveState> = {};
  let adoptOverLocal = false;
  let mirrorToNative = false;

  for (const roomId of allRoomIds) {
    const localRoom = localSave.rooms[roomId];
    const nativeRoom = nativeSave.rooms[roomId];

    if (localRoom && nativeRoom) {
      const localTs = parseRoomTimestampMs(localRoom);
      const nativeTs = parseRoomTimestampMs(nativeRoom);
      if (nativeTs > localTs) {
        mergedRooms[roomId] = nativeRoom;
        adoptOverLocal = true;
      } else {
        mergedRooms[roomId] = localRoom;
        if (localTs > nativeTs) {
          mirrorToNative = true;
        }
      }
    } else if (nativeRoom) {
      mergedRooms[roomId] = nativeRoom;
      adoptOverLocal = true;
    } else if (localRoom) {
      mergedRooms[roomId] = localRoom;
      mirrorToNative = true;
    }
  }

  const mergedUnlockedSet = new Set<string>([
    ...localSave.unlockedCatalogIds,
    ...nativeSave.unlockedCatalogIds,
  ]);
  const mergedUnlocked = [...mergedUnlockedSet];
  if (mergedUnlocked.length > localSave.unlockedCatalogIds.length) {
    adoptOverLocal = true;
  }
  if (mergedUnlocked.length > nativeSave.unlockedCatalogIds.length) {
    mirrorToNative = true;
  }

  const localLatest = getLatestSaveTimestampMs(localSave);
  const nativeLatest = getLatestSaveTimestampMs(nativeSave);
  const preferredActive =
    nativeLatest > localLatest ? nativeSave.activeRoomId : localSave.activeRoomId;
  const safeActiveRoomId = Object.prototype.hasOwnProperty.call(
    mergedRooms,
    preferredActive,
  )
    ? preferredActive
    : Object.keys(mergedRooms)[0] ?? localSave.activeRoomId;

  if (safeActiveRoomId !== localSave.activeRoomId) {
    adoptOverLocal = true;
  }
  if (safeActiveRoomId !== nativeSave.activeRoomId) {
    mirrorToNative = true;
  }

  const merged: PlayerSave = {
    schemaVersion: CURRENT_SAVE_SCHEMA_VERSION,
    activeRoomId: safeActiveRoomId,
    rooms: mergedRooms,
    unlockedCatalogIds: mergedUnlocked,
  };

  return { merged, adoptOverLocal, mirrorToNative };
}

/**
 * Reconciles durable native Android `@capacitor/preferences` storage with the
 * WebView `localStorage` mirror on startup using per-room `updatedAtIso` timestamps:
 * - If Android evicted `localStorage`, restores progress from native Preferences.
 * - If both exist, merges per room so newer progress ALWAYS wins regardless of room count.
 * - Mirrors any fresher local rooms back up to native Preferences.
 * Returns a non-null `SaveLoadResult` only when the store should adopt updated state.
 */
export async function hydrateNativePlayerSave(): Promise<SaveLoadResult | null> {
  if (!hasNativePreferences()) {
    return null;
  }

  const localSave = getCachedPlayerSave();
  let nativeRaw: string | null = null;
  try {
    const res = await Preferences.get({ key: STORAGE_KEY });
    nativeRaw = res.value;
  } catch {
    return null;
  }

  if (!nativeRaw || nativeRaw.trim().length === 0) {
    // First upgrade to native Preferences: mirror existing localStorage save upward.
    if (localSave) {
      void Preferences.set({
        key: STORAGE_KEY,
        value: JSON.stringify(localSave),
      }).catch(() => undefined);
    }
    return null;
  }

  const nativeResult = parseAndRecoverPlayerSave(nativeRaw);
  if (nativeResult.hadCorruptPayload) {
    backupCorruptRawPayload(nativeRaw, getSafeLocalStorage());
  }
  if (!nativeResult.save) {
    return null;
  }

  const reconciled = reconcilePlayerSaves(localSave, nativeResult.save);

  if (reconciled.mirrorToNative) {
    void Preferences.set({
      key: STORAGE_KEY,
      value: JSON.stringify(reconciled.merged),
    }).catch(() => undefined);
  }

  if (!reconciled.adoptOverLocal) {
    return null;
  }

  cachedSave = reconciled.merged;
  hasCachedSave = true;
  const storage = getSafeLocalStorage();
  if (storage) {
    try {
      storage.setItem(STORAGE_KEY, JSON.stringify(reconciled.merged));
    } catch {
      // Native copy remains intact even if WebView localStorage is restricted.
    }
  }
  return {
    save: reconciled.merged,
    recoveredRooms: Object.keys(reconciled.merged.rooms),
    droppedCorruptRooms: nativeResult.droppedCorruptRooms,
    hadCorruptPayload: nativeResult.hadCorruptPayload,
  };
}

/**
 * Writes a PlayerSave payload to the in-memory cache, localStorage mirror, and
 * durable native `@capacitor/preferences` (when running on Android/iOS).
 * Surfaces quota errors cleanly instead of swallowing silent data loss.
 */
export function savePlayerSave(
  save: PlayerSave,
  storageOverride?: Storage | null,
): SaveWriteResult {
  cachedSave = save;
  hasCachedSave = true;

  let serialized: string;
  try {
    serialized = JSON.stringify(save);
  } catch {
    return {
      ok: false,
      quotaExceeded: false,
      errorMessage: 'Could not save your room right now.',
    };
  }

  if (hasNativePreferences()) {
    void Preferences.set({ key: STORAGE_KEY, value: serialized }).catch(
      () => undefined,
    );
  }

  const storage =
    storageOverride !== undefined ? storageOverride : getSafeLocalStorage();
  if (!storage) {
    return { ok: true, quotaExceeded: false };
  }

  try {
    storage.setItem(STORAGE_KEY, serialized);
    return { ok: true, quotaExceeded: false };
  } catch (error) {
    const quotaExceeded = isQuotaExceededError(error);
    return {
      ok: false,
      quotaExceeded,
      errorMessage: quotaExceeded
        ? 'Device storage is full — recent changes may not persist.'
        : 'Could not save room progress to local storage.',
    };
  }
}

/**
 * Removes saved player progress from memory, localStorage, and native Preferences.
 */
export function clearPlayerSave(storageOverride?: Storage | null): void {
  cachedSave = null;
  hasCachedSave = true;

  const storage =
    storageOverride !== undefined ? storageOverride : getSafeLocalStorage();
  if (storage) {
    try {
      storage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage errors.
    }
  }
  if (hasNativePreferences()) {
    void Preferences.remove({ key: STORAGE_KEY }).catch(() => undefined);
  }
}

/**
 * Lightweight persisted boolean preference helper shared by audio mute & haptics toggles,
 * mirrored seamlessly between localStorage and native `@capacitor/preferences`.
 */
export function readPreferenceFlag(
  key: string,
  defaultValue: boolean,
  storageOverride?: Storage | null,
): boolean {
  const storage =
    storageOverride !== undefined ? storageOverride : getSafeLocalStorage();
  if (!storage) {
    return defaultValue;
  }
  try {
    const val = storage.getItem(key);
    if (val === '1') return true;
    if (val === '0') return false;
    return defaultValue;
  } catch {
    return defaultValue;
  }
}

export function writePreferenceFlag(
  key: string,
  value: boolean,
  storageOverride?: Storage | null,
): void {
  const serialized = value ? '1' : '0';
  const storage =
    storageOverride !== undefined ? storageOverride : getSafeLocalStorage();
  if (storage) {
    try {
      storage.setItem(key, serialized);
    } catch {
      // Ignore storage errors in restricted environments.
    }
  }
  if (hasNativePreferences()) {
    void Preferences.set({ key, value: serialized }).catch(() => undefined);
  }
}

export async function readNativePreferenceFlag(
  key: string,
): Promise<boolean | null> {
  if (!hasNativePreferences()) {
    return null;
  }
  try {
    const { value } = await Preferences.get({ key });
    if (value === '1') return true;
    if (value === '0') return false;
    return null;
  } catch {
    return null;
  }
}

/**
 * Lightweight persisted string preference helper (used by quality tier & audio mix),
 * mirrored seamlessly between localStorage and native `@capacitor/preferences`.
 */
export function readPreferenceString(
  key: string,
  defaultValue: string,
  storageOverride?: Storage | null,
): string {
  const storage =
    storageOverride !== undefined ? storageOverride : getSafeLocalStorage();
  if (!storage) {
    return defaultValue;
  }
  try {
    const val = storage.getItem(key);
    return val !== null && val.length > 0 ? val : defaultValue;
  } catch {
    return defaultValue;
  }
}

export function writePreferenceString(
  key: string,
  value: string,
  storageOverride?: Storage | null,
): void {
  const storage =
    storageOverride !== undefined ? storageOverride : getSafeLocalStorage();
  if (storage) {
    try {
      storage.setItem(key, value);
    } catch {
      // Ignore storage errors in restricted environments.
    }
  }
  if (hasNativePreferences()) {
    void Preferences.set({ key, value }).catch(() => undefined);
  }
}

export async function readNativePreferenceString(
  key: string,
): Promise<string | null> {
  if (!hasNativePreferences()) {
    return null;
  }
  try {
    const { value } = await Preferences.get({ key });
    return value !== null && value.length > 0 ? value : null;
  } catch {
    return null;
  }
}

/**
 * Resets module-level storage cache so unit tests run with full isolation.
 */
export function resetStorageCacheForTesting(): void {
  cachedSave = null;
  hasCachedSave = false;
}
