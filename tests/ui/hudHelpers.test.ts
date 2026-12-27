import { describe, expect, it } from 'vitest';
import { BASE_CATALOG, ROOM_01_ATTIC_NOOK } from '../../src/content';
import { createRoomSession, unpackBox } from '../../src/core';
import {
  formatFriendlyActionError,
  getContextualToolTip,
} from '../../src/ui/hudHelpers';

describe('UI HUD helpers (friendly errors & room-aware tips)', () => {
  it('never leaks raw catalog IDs, snake_case mount types, or technical error strings to players', () => {
    const lamp = BASE_CATALOG['lamp_desk_warm'];
    const rug = BASE_CATALOG['rug_woven_warm'];
    const frame = BASE_CATALOG['frame_art_large'];
    expect(lamp).toBeDefined();
    expect(rug).toBeDefined();
    expect(frame).toBeDefined();

    const tabletopMsg = formatFriendlyActionError(
      {
        code: 'NO_SPACE_FOR_PLACEMENT',
        message: 'No valid "surface_top" spot available for "lamp_desk_warm".',
      },
      lamp,
    );
    expect(tabletopMsg).not.toContain('surface_top');
    expect(tabletopMsg).not.toContain('lamp_desk_warm');
    expect(tabletopMsg).toContain(lamp!.name);

    const rugMsg = formatFriendlyActionError(
      {
        code: 'NO_SPACE_FOR_PLACEMENT',
        message: 'No valid "floor" spot available for "rug_woven_warm".',
      },
      rug,
    );
    expect(rugMsg).not.toContain('rug_woven_warm');
    expect(rugMsg.toLowerCase()).toContain('overlap');

    const wallMsg = formatFriendlyActionError(
      {
        code: 'NO_SPACE_FOR_PLACEMENT',
        message: 'No valid "wall_north" spot available for "frame_art_large".',
      },
      frame,
    );
    expect(wallMsg).not.toContain('wall_north');
    expect(wallMsg).not.toContain('frame_art_large');

    const fallbackMsg = formatFriendlyActionError(
      {
        code: 'CATALOG_ITEM_NOT_FOUND',
        message: 'Catalog item "secret_internal_id" was not found.',
      },
      undefined,
    );
    expect(fallbackMsg).not.toContain('secret_internal_id');
  });

  it('adapts Hand tool guidance once all boxes in the room have been unpacked', () => {
    let state = createRoomSession(ROOM_01_ATTIC_NOOK, BASE_CATALOG);

    // Before unpacking boxes, Hand tip mentions boxes.
    expect(getContextualToolTip('hand', state.progress).toLowerCase()).toContain(
      'boxes',
    );

    // Unpack every box in Room 01.
    const boxIds = state.entities
      .filter((e) => BASE_CATALOG[e.catalogItemId]?.category === 'box')
      .map((e) => e.instanceId);
    expect(boxIds.length).toBeGreaterThan(0);
    for (const id of boxIds) {
      state = unpackBox(state, id).state;
    }

    // Once all boxes are opened, Hand tip MUST no longer tell the player to tap boxes!
    const afterTip = getContextualToolTip('hand', state.progress);
    expect(afterTip.toLowerCase()).not.toContain('boxes');
    expect(afterTip.toLowerCase()).toContain('furniture');
  });
});
