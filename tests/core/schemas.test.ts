import { describe, expect, it } from 'vitest';
import { MOOD_LIGHTING_PRESETS } from '../../src/content';
import {
  CatalogItemSchema,
  CleanableZoneSchema,
  GridCoordSchema,
  LightingMoodSchema,
  MoodLightingPresetMapSchema,
  MoodLightingPresetSchema,
  PlayerSaveSchema,
  RoomDefinitionSchema,
  RotationQuarterSchema,
  ToolIdSchema,
  getRotatedFootprint,
  migrateSave,
  type CatalogItem,
  type PlayerSave,
  type RoomDefinitionInput,
} from '../../src/core';

function createValidCatalogItem(
  overrides: Partial<CatalogItem> = {},
): CatalogItem {
  return {
    id: 'desk_test',
    name: 'Test Desk',
    category: 'furniture',
    mountType: 'floor',
    footprint: { width: 4, depth: 2, heightMeters: 0.75 },
    canStackOnTop: true,
    surfaceTopHeightMeters: 0.75,
    blocksPlacement: true,
    removableWith: null,
    movable: true,
    rotatable: true,
    visual: {
      shape: 'desk',
      primaryColor: '#B9824D',
      accentColor: '#855832',
    },
    ...overrides,
  };
}

function createValidRoomInput(
  overrides: Partial<RoomDefinitionInput> = {},
): RoomDefinitionInput {
  return {
    id: 'room_test',
    version: 1,
    name: 'Test Room',
    subtitle: 'Minimal valid test room',
    mode: 'handcrafted',
    gridWidth: 16,
    gridDepth: 16,
    wallHeightMeters: 2.8,
    cellSizeMeters: 0.25,
    defaultMood: 'golden_hour',
    surfaces: [
      {
        id: 'floor',
        cleanable: true,
        paintable: false,
        baseColor: '#C89F74',
        dirtyColor: '#6E5A47',
      },
      {
        id: 'wall_north',
        cleanable: false,
        paintable: true,
        baseColor: '#DDD3C5',
        targetPaintColor: '#F3EAE0',
      },
    ],
    cleanableZones: [
      {
        id: 'zone_stain_1',
        surfaceId: 'floor',
        kind: 'dirt_stain',
        bounds: { u0: 0.1, v0: 0.2, u1: 0.6, v1: 0.8 },
        pattern: 'spill',
        required: true,
      },
    ],
    initialEntities: [
      {
        instanceId: 'desk_1',
        catalogItemId: 'desk_test',
        mountType: 'floor',
        gridX: 2,
        gridZ: 2,
        rotation: 90,
      },
    ],
    secretNotes: [
      {
        id: 'note_1',
        title: 'Hello',
        body: 'Cozy note text.',
        unlockCondition: 'on_room_complete',
      },
    ],
    progressWeights: {
      trash: 0.2,
      fixtures: 0.15,
      cleaning: 0.3,
      painting: 0.25,
      unpacking: 0.1,
    },
    ...overrides,
  };
}

function createValidPlayerSave(): PlayerSave {
  const empty64Bitset = 'A'.repeat(683) + '='; // 512 zero bytes = 4096 bits for 64x64
  return {
    schemaVersion: 3,
    activeRoomId: 'room_01_attic_nook',
    rooms: {
      room_01_attic_nook: {
        schemaVersion: 3,
        roomId: 'room_01_attic_nook',
        roomVersion: 1,
        roomSeed: 'seed-attic-01',
        updatedAtIso: '2026-12-24T11:30:00.000Z',
        activeMood: 'rainy_night',
        activePaintColor: '#CFD9C8',
        entities: [
          {
            instanceId: 'desk_main',
            catalogItemId: 'desk_oak',
            mountType: 'floor',
            gridX: 1,
            gridZ: 0,
            rotation: 0,
          },
          {
            instanceId: 'lamp_desk_starter',
            catalogItemId: 'lamp_desk_warm',
            mountType: 'surface_top',
            parentInstanceId: 'desk_main',
            gridX: 1,
            gridZ: 0,
            rotation: 270,
          },
        ],
        removedEntityIds: ['trash_paper_01', 'fixture_window_planks'],
        openedBoxIds: ['box_decor_01'],
        unlockedNoteIds: ['note_attic_welcome'],
        masks: [
          {
            zoneId: 'zone_floor_spill_center',
            resolution: 64,
            encoding: 'rle_hex',
            data: '1:800,0:800',
            coverageRatio: 0.5,
          },
          {
            zoneId: 'zone_wall_north_peel',
            resolution: 64,
            encoding: 'base64_bitset',
            data: empty64Bitset,
            coverageRatio: 0,
          },
        ],
        surfacePaintColors: {
          wall_north: '#CFD9C8',
          wall_west: '#E5DEC9',
        },
        stashedCatalogIds: ['mug_ceramic'],
        pryProgressByEntityId: {},
        completionPercent: 42.5,
      },
    },
    unlockedCatalogIds: ['desk_oak', 'lamp_desk_warm', 'vinyl_player_retro'],
  };
}

describe('common schemas & helpers', () => {
  it('validates tools, moods, rotations, and grid coordinates', () => {
    expect(ToolIdSchema.parse('orbit')).toBe('orbit');
    expect(ToolIdSchema.parse('mop_sponge')).toBe('mop_sponge');
    expect(LightingMoodSchema.parse('golden_hour')).toBe('golden_hour');
    expect(RotationQuarterSchema.parse(270)).toBe(270);
    expect(GridCoordSchema.parse({ x: 4, z: 7, y: 0.75 })).toEqual({
      x: 4,
      z: 7,
      y: 0.75,
    });

    expect(RotationQuarterSchema.safeParse(45).success).toBe(false);
    expect(RotationQuarterSchema.safeParse(-90).success).toBe(false);
    expect(GridCoordSchema.safeParse({ x: 1.5, z: 2 }).success).toBe(false);
  });

  it('swaps width and depth for 90 and 270 degree rotations', () => {
    expect(getRotatedFootprint({ width: 5, depth: 2 }, 0)).toEqual({
      width: 5,
      depth: 2,
    });
    expect(getRotatedFootprint({ width: 5, depth: 2 }, 90)).toEqual({
      width: 2,
      depth: 5,
    });
    expect(getRotatedFootprint({ width: 5, depth: 2 }, 180)).toEqual({
      width: 5,
      depth: 2,
    });
    expect(getRotatedFootprint({ width: 5, depth: 2 }, 270)).toEqual({
      width: 2,
      depth: 5,
    });
  });
});

describe('CatalogItemSchema', () => {
  it('accepts valid stackable furniture and non-blocking rugs', () => {
    const desk = CatalogItemSchema.parse(createValidCatalogItem());
    expect(desk.surfaceTopHeightMeters).toBe(0.75);

    const rug = CatalogItemSchema.parse(
      createValidCatalogItem({
        id: 'rug_test',
        category: 'rug',
        canStackOnTop: false,
        surfaceTopHeightMeters: undefined,
        blocksPlacement: false,
        visual: { shape: 'rug', primaryColor: '#C97B63' },
      }),
    );
    expect(rug.blocksPlacement).toBe(false);
  });

  it('rejects inconsistent stacking metadata and invalid hex colors', () => {
    expect(
      CatalogItemSchema.safeParse(
        createValidCatalogItem({
          canStackOnTop: true,
          surfaceTopHeightMeters: undefined,
        }),
      ).success,
    ).toBe(false);

    expect(
      CatalogItemSchema.safeParse(
        createValidCatalogItem({
          canStackOnTop: false,
          surfaceTopHeightMeters: 0.5,
        }),
      ).success,
    ).toBe(false);

    expect(
      CatalogItemSchema.safeParse(
        createValidCatalogItem({
          canStackOnTop: true,
          surfaceTopHeightMeters: 1.5,
        }),
      ).success,
    ).toBe(false);

    expect(
      CatalogItemSchema.safeParse(
        createValidCatalogItem({
          visual: { shape: 'desk', primaryColor: 'oak-brown' },
        }),
      ).success,
    ).toBe(false);
  });
});

describe('RoomDefinitionSchema & CleanableZoneSchema', () => {
  it('parses valid rooms and fills CleanableZone and architectureStyle defaults', () => {
    const room = RoomDefinitionSchema.parse(createValidRoomInput());
    expect(room.cleanableZones[0]?.maskResolution).toBe(64);
    expect(room.cleanableZones[0]?.completionThreshold).toBe(0.95);
    expect(room.architectureStyle).toBe('attic_eaves');

    const sunroom = RoomDefinitionSchema.parse(
      createValidRoomInput({ architectureStyle: 'sunroom_conservatory' }),
    );
    expect(sunroom.architectureStyle).toBe('sunroom_conservatory');
  });

  it('rejects out-of-bounds or inverted UV rects', () => {
    const invertedU = CleanableZoneSchema.safeParse({
      id: 'bad_uv_1',
      surfaceId: 'floor',
      kind: 'dirt_stain',
      bounds: { u0: 0.6, v0: 0.1, u1: 0.4, v1: 0.5 },
      pattern: 'spill',
      required: true,
    });
    expect(invertedU.success).toBe(false);

    const equalV = CleanableZoneSchema.safeParse({
      id: 'bad_uv_2',
      surfaceId: 'floor',
      kind: 'dirt_stain',
      bounds: { u0: 0.1, v0: 0.5, u1: 0.4, v1: 0.5 },
      pattern: 'spill',
      required: true,
    });
    expect(equalV.success).toBe(false);

    const outOfRange = CleanableZoneSchema.safeParse({
      id: 'bad_uv_3',
      surfaceId: 'floor',
      kind: 'dirt_stain',
      bounds: { u0: -0.1, v0: 0.1, u1: 1.2, v1: 0.9 },
      pattern: 'spill',
      required: true,
    });
    expect(outOfRange.success).toBe(false);
  });

  it('rejects invalid entity rotation (45 degrees)', () => {
    const raw = createValidRoomInput();
    const invalidRoom = {
      ...raw,
      initialEntities: [
        {
          instanceId: 'bad_rot',
          catalogItemId: 'desk_test',
          mountType: 'floor',
          gridX: 0,
          gridZ: 0,
          rotation: 45,
        },
      ],
    };
    expect(RoomDefinitionSchema.safeParse(invalidRoom).success).toBe(false);
  });

  it('rejects progressWeights that do not sum to 1.0', () => {
    const underSum = RoomDefinitionSchema.safeParse(
      createValidRoomInput({
        progressWeights: {
          trash: 0.1,
          fixtures: 0.1,
          cleaning: 0.3,
          painting: 0.2,
          unpacking: 0.1,
        },
      }),
    );
    expect(underSum.success).toBe(false);

    const overSum = RoomDefinitionSchema.safeParse(
      createValidRoomInput({
        progressWeights: {
          trash: 0.3,
          fixtures: 0.2,
          cleaning: 0.3,
          painting: 0.2,
          unpacking: 0.1,
        },
      }),
    );
    expect(overSum.success).toBe(false);
  });
});

describe('PlayerSaveSchema & migrateSave', () => {
  it('round-trips JSON serialization losslessly through PlayerSaveSchema and migrateSave', () => {
    const original = createValidPlayerSave();
    const serialized = JSON.stringify(original);
    const deserialized: unknown = JSON.parse(serialized);

    const parsed = PlayerSaveSchema.parse(deserialized);
    expect(parsed).toEqual(original);

    const migrated = migrateSave(deserialized);
    expect(migrated).toEqual(original);
  });

  it('migrates schemaVersion 1 and schemaVersion 2 saves cleanly to schemaVersion 3', () => {
    const v3 = createValidPlayerSave();
    const atticV3 = v3.rooms['room_01_attic_nook'];
    if (!atticV3) {
      throw new Error('Expected room_01_attic_nook');
    }
    const legacyV1 = {
      schemaVersion: 1,
      activeRoomId: v3.activeRoomId,
      unlockedCatalogIds: v3.unlockedCatalogIds,
      rooms: {
        room_01_attic_nook: {
          schemaVersion: 1,
          roomId: atticV3.roomId,
          roomSeed: atticV3.roomSeed,
          updatedAtIso: atticV3.updatedAtIso,
          activeMood: atticV3.activeMood,
          entities: atticV3.entities,
          removedEntityIds: atticV3.removedEntityIds,
          openedBoxIds: atticV3.openedBoxIds,
          unlockedNoteIds: atticV3.unlockedNoteIds,
          masks: atticV3.masks,
          completionPercent: atticV3.completionPercent,
        },
      },
    };

    const migratedV1 = migrateSave(legacyV1);
    expect(migratedV1.schemaVersion).toBe(3);
    expect(migratedV1.rooms['room_01_attic_nook']?.schemaVersion).toBe(3);
    expect(migratedV1.rooms['room_01_attic_nook']?.roomVersion).toBe(1);
    expect(migratedV1.rooms['room_01_attic_nook']?.surfacePaintColors).toEqual({});
    expect(migratedV1.rooms['room_01_attic_nook']?.stashedCatalogIds).toEqual([]);
    expect(migratedV1.rooms['room_01_attic_nook']?.completionPercent).toBe(42.5);

    const legacyV2 = {
      schemaVersion: 2,
      activeRoomId: v3.activeRoomId,
      unlockedCatalogIds: v3.unlockedCatalogIds,
      rooms: {
        room_01_attic_nook: {
          schemaVersion: 2,
          roomId: atticV3.roomId,
          roomSeed: atticV3.roomSeed,
          updatedAtIso: atticV3.updatedAtIso,
          activeMood: atticV3.activeMood,
          entities: atticV3.entities,
          removedEntityIds: atticV3.removedEntityIds,
          openedBoxIds: atticV3.openedBoxIds,
          unlockedNoteIds: atticV3.unlockedNoteIds,
          masks: atticV3.masks,
          surfacePaintColors: atticV3.surfacePaintColors,
          stashedCatalogIds: atticV3.stashedCatalogIds,
          pryProgressByEntityId: atticV3.pryProgressByEntityId,
          completionPercent: atticV3.completionPercent,
        },
      },
    };

    const migratedV2 = migrateSave(legacyV2);
    expect(migratedV2.schemaVersion).toBe(3);
    expect(migratedV2.rooms['room_01_attic_nook']?.schemaVersion).toBe(3);
    expect(migratedV2.rooms['room_01_attic_nook']?.roomVersion).toBe(1);
    expect(migratedV2.rooms['room_01_attic_nook']?.completionPercent).toBe(42.5);
  });

  it('rejects malformed payloads and unsupported future save versions', () => {
    expect(() => migrateSave(null)).toThrow(/expected a JSON object/i);
    expect(() => migrateSave([])).toThrow(/expected a JSON object/i);
    expect(() => migrateSave({ activeRoomId: 'room_01' })).toThrow(
      /schemaVersion/i,
    );
    expect(() => migrateSave({ schemaVersion: 0 })).toThrow(/schemaVersion/i);
    expect(() => migrateSave({ schemaVersion: '1' })).toThrow(/schemaVersion/i);
    expect(() =>
      migrateSave({ ...createValidPlayerSave(), schemaVersion: 4 }),
    ).toThrow(/Unsupported save schemaVersion 4/i);

    const invalidRoomDate = createValidPlayerSave();
    const atticSave = invalidRoomDate.rooms['room_01_attic_nook'];
    if (!atticSave) {
      throw new Error('Expected room_01_attic_nook in test fixture');
    }
    atticSave.updatedAtIso = 'not-a-timestamp';
    expect(() => migrateSave(invalidRoomDate)).toThrow();
  });

  it('rejects corrupted v1 rooms payloads, malformed mask snapshots, mismatched room keys, duplicate IDs, and accepts ISO timezone offsets', () => {
    // 1. Corrupted v1 rooms (null / array / string / missing) MUST throw instead of silently wiping to {}!
    for (const badRooms of [null, [], 'corrupted', undefined]) {
      expect(() =>
        migrateSave({
          schemaVersion: 1,
          activeRoomId: 'room_01_attic_nook',
          unlockedCatalogIds: [],
          rooms: badRooms,
        }),
      ).toThrow(/rooms/i);
    }

    // 2. Malformed rle_hex ('ff:2048,00:2048') and wrong-length base64_bitset ('AAAA') rejected by schema!
    const badRle = createValidPlayerSave();
    badRle.rooms['room_01_attic_nook']!.masks[0]!.data = 'ff:2048,00:2048';
    expect(() => PlayerSaveSchema.parse(badRle)).toThrow();

    const badB64 = createValidPlayerSave();
    badB64.rooms['room_01_attic_nook']!.masks[1]!.data = 'AAAA';
    expect(() => PlayerSaveSchema.parse(badB64)).toThrow();

    // 3. Mismatched rooms[key].roomId !== key rejected!
    const mismatchedKey = createValidPlayerSave();
    mismatchedKey.rooms['wrong_room_key'] =
      mismatchedKey.rooms['room_01_attic_nook']!;
    expect(() => PlayerSaveSchema.parse(mismatchedKey)).toThrow(/roomId/i);

    // 4. Duplicate entity instanceId and duplicate mask zoneId rejected!
    const dupEnt = createValidPlayerSave();
    dupEnt.rooms['room_01_attic_nook']!.entities.push({
      ...dupEnt.rooms['room_01_attic_nook']!.entities[0]!,
    });
    expect(() => PlayerSaveSchema.parse(dupEnt)).toThrow(/duplicate/i);

    const dupMask = createValidPlayerSave();
    dupMask.rooms['room_01_attic_nook']!.masks.push({
      ...dupMask.rooms['room_01_attic_nook']!.masks[0]!,
    });
    expect(() => PlayerSaveSchema.parse(dupMask)).toThrow(/duplicate/i);

    // 5. Invalid surfacePaintColors key rejected!
    const badPaintKey = createValidPlayerSave();
    badPaintKey.rooms['room_01_attic_nook']!.surfacePaintColors['ceiling'] =
      '#FFFFFF';
    expect(() => PlayerSaveSchema.parse(badPaintKey)).toThrow();

    // 6. ISO-8601 datetime with non-Z timezone offset accepted!
    const withOffset = createValidPlayerSave();
    withOffset.rooms['room_01_attic_nook']!.updatedAtIso =
      '2026-12-27T10:30:00+03:30';
    expect(PlayerSaveSchema.parse(withOffset).rooms['room_01_attic_nook']?.updatedAtIso).toBe(
      '2026-12-27T10:30:00+03:30',
    );
  });
});

describe('MoodLightingPresetSchema & MOOD_LIGHTING_PRESETS', () => {
  it('validates all data-driven lighting mood presets and rejects malformed colors or negative intensities', () => {
    const parsed = MoodLightingPresetMapSchema.parse(MOOD_LIGHTING_PRESETS);
    expect(Object.keys(parsed).sort()).toEqual([
      'golden_hour',
      'morning',
      'rainy_night',
    ]);
    expect(Object.isFrozen(MOOD_LIGHTING_PRESETS)).toBe(true);
    expect(Object.isFrozen(MOOD_LIGHTING_PRESETS.morning)).toBe(true);
    expect(Object.isFrozen(MOOD_LIGHTING_PRESETS.morning.keyPosition)).toBe(
      true,
    );

    // Reject invalid hex color
    expect(
      MoodLightingPresetSchema.safeParse({
        ...MOOD_LIGHTING_PRESETS.morning,
        keyColor: 'warm-yellow',
      }).success,
    ).toBe(false);

    // Reject negative intensity and out-of-range opacity
    expect(
      MoodLightingPresetSchema.safeParse({
        ...MOOD_LIGHTING_PRESETS.morning,
        keyIntensity: -1,
      }).success,
    ).toBe(false);
    expect(
      MoodLightingPresetSchema.safeParse({
        ...MOOD_LIGHTING_PRESETS.morning,
        sunbeamOpacity: 1.5,
      }).success,
    ).toBe(false);
  });
});
