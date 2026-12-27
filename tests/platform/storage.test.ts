import { beforeEach, describe, expect, it } from 'vitest';
import {
  BASE_CATALOG,
  ROOM_01_ATTIC_NOOK,
  ROOM_02_SUNROOM_STUDIO,
} from '../../src/content';
import {
  CURRENT_SAVE_SCHEMA_VERSION,
  createRoomSession,
  exportRoomSaveState,
  removeEntityWithTool,
  selectTool,
  type CatalogItem,
  type PlayerSave,
} from '../../src/core';
import {
  CORRUPT_BACKUP_KEY,
  STORAGE_KEY,
  backupIncompatibleRoomSave,
  clearPlayerSave,
  loadPlayerSave,
  loadPlayerSaveDetailed,
  parseAndRecoverPlayerSave,
  readPreferenceFlag,
  reconcilePlayerSaves,
  resetStorageCacheForTesting,
  savePlayerSave,
  writePreferenceFlag,
} from '../../src/platform/storage';

function createMemoryStorage(options?: {
  throwQuotaOnSet?: boolean;
}): Storage & { readonly store: Map<string, string> } {
  const store = new Map<string, string>();
  return {
    store,
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      if (options?.throwQuotaOnSet && key === STORAGE_KEY) {
        const err = new Error('Storage quota exceeded');
        err.name = 'QuotaExceededError';
        throw err;
      }
      store.set(key, value);
    },
  };
}

function buildValidTwoRoomSave(): PlayerSave {
  const catalog = BASE_CATALOG as Record<string, CatalogItem>;
  const r1 = createRoomSession(ROOM_01_ATTIC_NOOK, catalog);
  const r1WithTrash = selectTool(r1, 'trash_bag').state;
  const firstTrash = r1WithTrash.entities.find(
    (e) => catalog[e.catalogItemId]?.removableWith === 'trash_bag',
  );
  const r1Progressed = firstTrash
    ? removeEntityWithTool(r1WithTrash, firstTrash.instanceId).state
    : r1WithTrash;

  const r2 = createRoomSession(ROOM_02_SUNROOM_STUDIO, catalog);

  return {
    schemaVersion: CURRENT_SAVE_SCHEMA_VERSION,
    activeRoomId: ROOM_01_ATTIC_NOOK.id,
    rooms: {
      [ROOM_01_ATTIC_NOOK.id]: exportRoomSaveState(
        r1Progressed,
        '2026-12-27T12:00:00.000Z',
      ),
      [ROOM_02_SUNROOM_STUDIO.id]: exportRoomSaveState(
        r2,
        '2026-12-27T12:05:00.000Z',
      ),
    },
    unlockedCatalogIds: Object.keys(BASE_CATALOG),
  };
}

describe('Platform Storage — Fault-Tolerant Per-Room Persistence (Task 14 & 16)', () => {
  beforeEach(() => {
    resetStorageCacheForTesting();
  });

  it('round-trips a healthy multi-room save cleanly', () => {
    const mem = createMemoryStorage();
    const save = buildValidTwoRoomSave();

    const write = savePlayerSave(save, mem);
    expect(write).toEqual({ ok: true, quotaExceeded: false });

    resetStorageCacheForTesting();
    const loaded = loadPlayerSaveDetailed(mem);
    expect(loaded.hadCorruptPayload).toBe(false);
    expect(loaded.droppedCorruptRooms).toEqual([]);
    expect(loaded.recoveredRooms).toEqual([
      ROOM_01_ATTIC_NOOK.id,
      ROOM_02_SUNROOM_STUDIO.id,
    ]);
    expect(loaded.save).toEqual(save);
  });

  it('isolates corruption per room: corrupting Room 01 NEVER wipes Room 02 and preserves a raw backup', () => {
    const mem = createMemoryStorage();
    const save = buildValidTwoRoomSave();

    // Corrupt Room 01's mask payload while keeping Room 02 100% healthy.
    const corruptedObj = structuredClone(save) as unknown as {
      schemaVersion: number;
      activeRoomId: string;
      rooms: Record<string, Record<string, unknown>>;
      unlockedCatalogIds: string[];
    };
    const r1 = corruptedObj.rooms[ROOM_01_ATTIC_NOOK.id]!;
    r1['masks'] = {
      zone_floor_spill_center: {
        width: 64,
        height: 64,
        encoding: 'rle_hex',
        data: 'NOT_VALID_RLE_HEX!!!',
      },
    };
    const rawCorrupt = JSON.stringify(corruptedObj);
    mem.setItem(STORAGE_KEY, rawCorrupt);

    const result = loadPlayerSaveDetailed(mem);

    expect(result.hadCorruptPayload).toBe(true);
    expect(result.droppedCorruptRooms).toEqual([ROOM_01_ATTIC_NOOK.id]);
    expect(result.recoveredRooms).toEqual([ROOM_02_SUNROOM_STUDIO.id]);
    expect(result.save).not.toBeNull();
    expect(result.save!.rooms[ROOM_02_SUNROOM_STUDIO.id]).toEqual(
      save.rooms[ROOM_02_SUNROOM_STUDIO.id],
    );
    // Active room falls back safely to the recovered healthy room.
    expect(result.save!.activeRoomId).toBe(ROOM_02_SUNROOM_STUDIO.id);
    // Raw corrupted string is preserved in CORRUPT_BACKUP_KEY for safety.
    expect(mem.getItem(CORRUPT_BACKUP_KEY)).toBe(rawCorrupt);
  });

  it('recovers healthy v1 rooms even when another v1 room is malformed', () => {
    const valid = buildValidTwoRoomSave();
    const v1Payload = {
      schemaVersion: 1,
      activeRoomId: ROOM_02_SUNROOM_STUDIO.id,
      rooms: {
        [ROOM_01_ATTIC_NOOK.id]: { broken: true },
        [ROOM_02_SUNROOM_STUDIO.id]: valid.rooms[ROOM_02_SUNROOM_STUDIO.id],
      },
      unlockedCatalogIds: ['armchair_mustard'],
    };

    const recovered = parseAndRecoverPlayerSave(JSON.stringify(v1Payload));
    expect(recovered.hadCorruptPayload).toBe(true);
    expect(recovered.recoveredRooms).toEqual([ROOM_02_SUNROOM_STUDIO.id]);
    expect(recovered.droppedCorruptRooms).toEqual([ROOM_01_ATTIC_NOOK.id]);
    expect(recovered.save?.schemaVersion).toBe(CURRENT_SAVE_SCHEMA_VERSION);
    expect(recovered.save?.activeRoomId).toBe(ROOM_02_SUNROOM_STUDIO.id);
  });

  it('backs up completely unparseable JSON and returns null without throwing', () => {
    const mem = createMemoryStorage();
    mem.setItem(STORAGE_KEY, '{truncated-json');

    const result = loadPlayerSaveDetailed(mem);
    expect(result.save).toBeNull();
    expect(result.hadCorruptPayload).toBe(true);
    expect(mem.getItem(CORRUPT_BACKUP_KEY)).toBe('{truncated-json');
  });

  it('surfaces QuotaExceededError cleanly instead of silently swallowing write failure', () => {
    const fullStorage = createMemoryStorage({ throwQuotaOnSet: true });
    const save = buildValidTwoRoomSave();

    const write = savePlayerSave(save, fullStorage);
    expect(write.ok).toBe(false);
    expect(write.quotaExceeded).toBe(true);
    expect(write.errorMessage).toMatch(/storage is full/i);
  });

  it('persists boolean preference flags and clears save cleanly', () => {
    const mem = createMemoryStorage();
    expect(readPreferenceFlag('test_pref', true, mem)).toBe(true);

    writePreferenceFlag('test_pref', false, mem);
    expect(readPreferenceFlag('test_pref', true, mem)).toBe(false);

    writePreferenceFlag('test_pref', true, mem);
    expect(readPreferenceFlag('test_pref', false, mem)).toBe(true);

    savePlayerSave(buildValidTwoRoomSave(), mem);
    clearPlayerSave(mem);
    expect(loadPlayerSave(mem)).toBeNull();
  });

  it('reconciles native vs local saves per room by updatedAtIso (never overwriting a newer room just because the other store has more rooms)', () => {
    const base = buildValidTwoRoomSave();
    const atticBase = base.rooms[ROOM_01_ATTIC_NOOK.id]!;
    const sunroomBase = base.rooms[ROOM_02_SUNROOM_STUDIO.id]!;

    // Local has ONLY Room 01, but it is NEWER (14:00, 80% complete).
    const localSave: PlayerSave = {
      schemaVersion: CURRENT_SAVE_SCHEMA_VERSION,
      activeRoomId: ROOM_01_ATTIC_NOOK.id,
      rooms: {
        [ROOM_01_ATTIC_NOOK.id]: {
          ...atticBase,
          updatedAtIso: '2026-12-28T14:00:00.000Z',
          completionPercent: 80,
        },
      },
      unlockedCatalogIds: ['desk_oak'],
    };

    // Native has BOTH rooms (more rooms!), but Room 01 is OLDER (10:00, 20%) and Room 02 is 11:00 (50%).
    const nativeSave: PlayerSave = {
      schemaVersion: CURRENT_SAVE_SCHEMA_VERSION,
      activeRoomId: ROOM_02_SUNROOM_STUDIO.id,
      rooms: {
        [ROOM_01_ATTIC_NOOK.id]: {
          ...atticBase,
          updatedAtIso: '2026-12-28T10:00:00.000Z',
          completionPercent: 20,
        },
        [ROOM_02_SUNROOM_STUDIO.id]: {
          ...sunroomBase,
          updatedAtIso: '2026-12-28T11:00:00.000Z',
          completionPercent: 50,
        },
      },
      unlockedCatalogIds: ['sofa_boucle'],
    };

    const reconciled = reconcilePlayerSaves(localSave, nativeSave);

    // Room 01 MUST keep local's newer 14:00 / 80% save (NOT native's older 10:00 / 20%!).
    expect(
      reconciled.merged.rooms[ROOM_01_ATTIC_NOOK.id]?.completionPercent,
    ).toBe(80);
    expect(
      reconciled.merged.rooms[ROOM_01_ATTIC_NOOK.id]?.updatedAtIso,
    ).toBe('2026-12-28T14:00:00.000Z');
    // Room 02 MUST be preserved from native so no room is dropped either!
    expect(
      reconciled.merged.rooms[ROOM_02_SUNROOM_STUDIO.id]?.completionPercent,
    ).toBe(50);
    // Active room follows the freshest overall save (local 14:00 > native 11:00).
    expect(reconciled.merged.activeRoomId).toBe(ROOM_01_ATTIC_NOOK.id);
    // Unlocked catalog IDs are unioned cleanly.
    expect(reconciled.merged.unlockedCatalogIds).toEqual(
      expect.arrayContaining(['desk_oak', 'sofa_boucle']),
    );
    expect(reconciled.adoptOverLocal).toBe(true);
    expect(reconciled.mirrorToNative).toBe(true);
  });

  it('backs up an incompatible room payload to CORRUPT_BACKUP_KEY before fallback reset', () => {
    const mem = createMemoryStorage();
    const incompatible = { roomId: ROOM_01_ATTIC_NOOK.id, badMask: true };

    backupIncompatibleRoomSave(ROOM_01_ATTIC_NOOK.id, incompatible, mem);
    const backedUp = mem.getItem(CORRUPT_BACKUP_KEY);
    expect(backedUp).not.toBeNull();
    expect(backedUp).toContain(ROOM_01_ATTIC_NOOK.id);
    expect(backedUp).toContain('badMask');
  });
});
