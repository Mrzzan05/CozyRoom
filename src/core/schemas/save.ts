import { z } from 'zod';
import {
  HexColorSchema,
  LightingMoodSchema,
  SurfaceIdSchema,
} from './common';
import { MaskResolutionSchema, RoomEntitySpawnSchema } from './room';

export const CURRENT_SAVE_SCHEMA_VERSION = 3 as const;

export const MaskEncodingSchema = z.enum(['rle_hex', 'base64_bitset', 'rle_u8']);

const RLE_HEX_SEGMENT_RE = /^([01]):([0-9a-fA-F]+)$/;
const RLE_U8_SEGMENT_RE = /^([0-9a-fA-F]{2}):([0-9a-fA-F]+)$/;
const BASE64_RE = /^[A-Za-z0-9+/]*={0,2}$/;
const BASE64_ALPHABET =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function validateMaskSnapshotData(
  encoding: 'rle_hex' | 'base64_bitset' | 'rle_u8',
  data: string,
  resolution: number,
): string | null {
  const expectedCells = resolution * resolution;
  if (data.length === 0) {
    return 'Mask snapshot data must not be empty.';
  }

  if (encoding === 'rle_hex' || encoding === 'rle_u8') {
    const segRe =
      encoding === 'rle_u8' ? RLE_U8_SEGMENT_RE : RLE_HEX_SEGMENT_RE;
    const segments = data.split(',');
    let total = 0;
    for (const seg of segments) {
      const m = segRe.exec(seg);
      if (!m || m[2] === undefined) {
        return `Malformed ${encoding} segment "${seg}".`;
      }
      const count = Number.parseInt(m[2], 16);
      if (!Number.isSafeInteger(count) || count <= 0) {
        return `Invalid ${encoding} run length "${m[2]}".`;
      }
      total += count;
      if (total > expectedCells) {
        return `${encoding} total cells exceed expected ${expectedCells}.`;
      }
    }
    if (total !== expectedCells) {
      return `${encoding} decoded ${total} cells, expected ${expectedCells}.`;
    }
    return null;
  }

  // base64_bitset
  if (data.length % 4 !== 0 || !BASE64_RE.test(data)) {
    return 'Malformed base64_bitset payload.';
  }
  const padding = data.endsWith('==') ? 2 : data.endsWith('=') ? 1 : 0;
  if (padding === 2) {
    const ch1 = data[data.length - 3];
    const v1 = ch1 !== undefined ? BASE64_ALPHABET.indexOf(ch1) : -1;
    if (v1 < 0 || (v1 & 0x0f) !== 0) {
      return 'Malformed base64_bitset payload: non-zero trailing padding bits.';
    }
  } else if (padding === 1) {
    const ch2 = data[data.length - 2];
    const v2 = ch2 !== undefined ? BASE64_ALPHABET.indexOf(ch2) : -1;
    if (v2 < 0 || (v2 & 0x03) !== 0) {
      return 'Malformed base64_bitset payload: non-zero trailing padding bits.';
    }
  }
  const byteLength = (data.length / 4) * 3 - padding;
  const expectedBytes = Math.ceil(expectedCells / 8);
  if (byteLength !== expectedBytes) {
    return `Malformed base64_bitset mask snapshot: decoded ${byteLength} bytes, expected ${expectedBytes} bytes.`;
  }
  return null;
}

export const MaskSnapshotSchema = z
  .object({
    zoneId: z.string().min(1),
    resolution: MaskResolutionSchema,
    encoding: MaskEncodingSchema,
    data: z.string(),
    coverageRatio: z.number().finite().min(0).max(1),
  })
  .superRefine((snap, ctx) => {
    const err = validateMaskSnapshotData(
      snap.encoding,
      snap.data,
      snap.resolution,
    );
    if (err !== null) {
      ctx.addIssue({
        code: 'custom',
        path: ['data'],
        message: err,
      });
    }
  });

export const RoomSaveStateSchema = z
  .object({
    schemaVersion: z.literal(CURRENT_SAVE_SCHEMA_VERSION),
    roomId: z.string().min(1),
    roomVersion: z.number().int().positive().default(1),
    roomSeed: z.string().min(1).optional(),
    updatedAtIso: z.iso.datetime({ offset: true }),
    activeMood: LightingMoodSchema,
    activePaintColor: HexColorSchema.optional(),
    entities: z.array(RoomEntitySpawnSchema),
    removedEntityIds: z.array(z.string().min(1)),
    openedBoxIds: z.array(z.string().min(1)),
    unlockedNoteIds: z.array(z.string().min(1)),
    knownInitialEntityIds: z.array(z.string().min(1)).optional(),
    masks: z.array(MaskSnapshotSchema),
    surfacePaintColors: z.record(z.string(), HexColorSchema).default({}),
    stashedCatalogIds: z.array(z.string().min(1)).default([]),
    pryProgressByEntityId: z
      .record(z.string(), z.number().int().min(1))
      .default({}),
    completionPercent: z.number().finite().min(0).max(100),
  })
  .superRefine((save, ctx) => {
    const seenEntityIds = new Set<string>();
    for (let i = 0; i < save.entities.length; i++) {
      const entity = save.entities[i]!;
      if (seenEntityIds.has(entity.instanceId)) {
        ctx.addIssue({
          code: 'custom',
          path: ['entities', i, 'instanceId'],
          message: `Duplicate entity instanceId "${entity.instanceId}" in room save.`,
        });
      } else {
        seenEntityIds.add(entity.instanceId);
      }
    }

    const seenZoneIds = new Set<string>();
    for (let i = 0; i < save.masks.length; i++) {
      const mask = save.masks[i]!;
      if (seenZoneIds.has(mask.zoneId)) {
        ctx.addIssue({
          code: 'custom',
          path: ['masks', i, 'zoneId'],
          message: `Duplicate mask zoneId "${mask.zoneId}" in room save.`,
        });
      } else {
        seenZoneIds.add(mask.zoneId);
      }
    }

    for (const surfaceKey of Object.keys(save.surfacePaintColors)) {
      if (!SurfaceIdSchema.safeParse(surfaceKey).success) {
        ctx.addIssue({
          code: 'custom',
          path: ['surfacePaintColors', surfaceKey],
          message: `Invalid surfacePaintColors key "${surfaceKey}".`,
        });
      }
    }
  });

export const PlayerSaveSchema = z
  .object({
    schemaVersion: z.literal(CURRENT_SAVE_SCHEMA_VERSION),
    activeRoomId: z.string().min(1),
    rooms: z.record(z.string(), RoomSaveStateSchema),
    unlockedCatalogIds: z.array(z.string().min(1)),
  })
  .superRefine((save, ctx) => {
    for (const [roomKey, roomSave] of Object.entries(save.rooms)) {
      if (roomSave.roomId !== roomKey) {
        ctx.addIssue({
          code: 'custom',
          path: ['rooms', roomKey, 'roomId'],
          message: `Room save key "${roomKey}" does not match roomId "${roomSave.roomId}".`,
        });
      }
    }
  });

export type MaskEncoding = z.infer<typeof MaskEncodingSchema>;
export type MaskSnapshot = z.infer<typeof MaskSnapshotSchema>;
export type RoomSaveState = z.infer<typeof RoomSaveStateSchema>;
export type PlayerSave = z.infer<typeof PlayerSaveSchema>;

function upgradeSaveV1ToV2(
  v1: Record<string, unknown>,
): Record<string, unknown> {
  const rawRooms = v1['rooms'];
  if (
    typeof rawRooms !== 'object' ||
    rawRooms === null ||
    Array.isArray(rawRooms)
  ) {
    throw new Error(
      'Invalid v1 save payload: expected "rooms" to be a plain object.',
    );
  }

  const upgradedRooms: Record<string, unknown> = {};
  for (const [roomId, roomValue] of Object.entries(
    rawRooms as Record<string, unknown>,
  )) {
    if (
      typeof roomValue === 'object' &&
      roomValue !== null &&
      !Array.isArray(roomValue)
    ) {
      const roomObj = roomValue as Record<string, unknown>;
      const nestedVersion = roomObj['schemaVersion'];
      if (nestedVersion === 1) {
        upgradedRooms[roomId] = {
          ...roomObj,
          schemaVersion: 2,
          surfacePaintColors:
            roomObj['surfacePaintColors'] !== undefined
              ? roomObj['surfacePaintColors']
              : {},
          stashedCatalogIds:
            roomObj['stashedCatalogIds'] !== undefined
              ? roomObj['stashedCatalogIds']
              : [],
          pryProgressByEntityId:
            roomObj['pryProgressByEntityId'] !== undefined
              ? roomObj['pryProgressByEntityId']
              : {},
        };
      } else {
        // Leave already-v2 or invalid-version nested rooms untouched so PlayerSaveSchema validates them strictly.
        upgradedRooms[roomId] = roomObj;
      }
    } else {
      upgradedRooms[roomId] = roomValue;
    }
  }

  return {
    ...v1,
    schemaVersion: 2,
    rooms: upgradedRooms,
  };
}

function upgradeSaveV2ToV3(
  v2: Record<string, unknown>,
): Record<string, unknown> {
  const rawRooms = v2['rooms'];
  if (
    typeof rawRooms !== 'object' ||
    rawRooms === null ||
    Array.isArray(rawRooms)
  ) {
    throw new Error(
      'Invalid v2 save payload: expected "rooms" to be a plain object.',
    );
  }

  const upgradedRooms: Record<string, unknown> = {};
  for (const [roomId, roomValue] of Object.entries(
    rawRooms as Record<string, unknown>,
  )) {
    if (
      typeof roomValue === 'object' &&
      roomValue !== null &&
      !Array.isArray(roomValue)
    ) {
      const roomObj = roomValue as Record<string, unknown>;
      const nestedVersion = roomObj['schemaVersion'];
      if (nestedVersion === 2) {
        upgradedRooms[roomId] = {
          ...roomObj,
          schemaVersion: 3,
          roomVersion:
            roomObj['roomVersion'] !== undefined ? roomObj['roomVersion'] : 1,
        };
      } else {
        upgradedRooms[roomId] = roomObj;
      }
    } else {
      upgradedRooms[roomId] = roomValue;
    }
  }

  return {
    ...v2,
    schemaVersion: 3,
    rooms: upgradedRooms,
  };
}

/**
 * Validates and migrates raw persisted save data to the current PlayerSave schema version.
 */
export function migrateSave(raw: unknown): PlayerSave {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new Error('Invalid save payload: expected a JSON object.');
  }

  const candidate = raw as Record<string, unknown>;
  const version = candidate['schemaVersion'];

  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    throw new Error(
      `Invalid save payload: expected a positive integer schemaVersion, received ${String(version)}.`,
    );
  }

  if (version > CURRENT_SAVE_SCHEMA_VERSION) {
    throw new Error(
      `Unsupported save schemaVersion ${version}; latest supported version is ${CURRENT_SAVE_SCHEMA_VERSION}.`,
    );
  }

  let current: Record<string, unknown> = candidate;
  let currentVersion = version;

  if (currentVersion === 1) {
    current = upgradeSaveV1ToV2(current);
    currentVersion = 2;
  }

  if (currentVersion === 2) {
    current = upgradeSaveV2ToV3(current);
    currentVersion = 3;
  }

  return PlayerSaveSchema.parse(current);
}
