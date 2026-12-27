import { describe, expect, it } from 'vitest';
import { BASE_CATALOG, ROOM_01_ATTIC_NOOK } from '../../src/content';
import { RoomDefinitionSchema } from '../../src/core';
import {
  getRoomWallOpenings,
  getRoomWindowOpenings,
} from '../../src/renderer/windowLayout';

describe('windowLayout architectural openings', () => {
  it('exposes all wall opening kinds (window, doorway, archway) via getRoomWallOpenings while filtering windows via getRoomWindowOpenings', () => {
    const multiOpeningRoom = RoomDefinitionSchema.parse({
      ...ROOM_01_ATTIC_NOOK,
      id: 'room_openings_test',
      wallOpenings: [
        {
          id: 'win_north',
          wallId: 'wall_north',
          kind: 'window',
          gridStart: 7,
          widthCells: 4,
          elevationMeters: 1.1,
          heightMeters: 1.0,
        },
        {
          id: 'door_west',
          wallId: 'wall_west',
          kind: 'doorway',
          gridStart: 10,
          widthCells: 4,
          elevationMeters: 0,
          heightMeters: 2.1,
        },
        {
          id: 'arch_east',
          wallId: 'wall_east',
          kind: 'archway',
          gridStart: 4,
          widthCells: 4,
          elevationMeters: 0,
          heightMeters: 2.2,
        },
      ],
    });

    const allOpenings = getRoomWallOpenings(multiOpeningRoom, BASE_CATALOG);
    expect(allOpenings.map((o) => ({ id: o.id, kind: o.kind }))).toEqual([
      { id: 'win_north', kind: 'window' },
      { id: 'door_west', kind: 'doorway' },
      { id: 'arch_east', kind: 'archway' },
    ]);
    expect(allOpenings[1]).toMatchObject({
      wallId: 'wall_west',
      minAlong: 2.5,
      maxAlong: 3.5,
      minY: 0,
      maxY: 2.1,
    });

    const windowsOnly = getRoomWindowOpenings(multiOpeningRoom, BASE_CATALOG);
    expect(windowsOnly.map((w) => w.id)).toEqual(['win_north']);
  });
});
