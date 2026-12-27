import type {
  ActionError,
  CatalogItem,
  ProgressBreakdown,
  ToolId,
} from '../core';

/**
 * Translates internal core ActionErrors into warm, player-friendly guidance
 * so raw IDs, snake_case mount types, or technical error codes never appear in UI.
 */
export function formatFriendlyActionError(
  error: ActionError | undefined,
  item?: CatalogItem,
): string {
  const itemLabel = item?.name ?? 'this item';

  if (!error) {
    return `No open space available for ${itemLabel}.`;
  }

  switch (error.code) {
    case 'NO_SPACE_FOR_PLACEMENT':
      if (item?.mountType === 'surface_top') {
        return `No free tabletop space for ${itemLabel} — place a desk or clear space on a table first.`;
      }
      if (
        item?.mountType === 'wall_north' ||
        item?.mountType === 'wall_west' ||
        item?.mountType === 'wall_east' ||
        item?.mountType === 'wall_south'
      ) {
        return `No clear wall space left for ${itemLabel}.`;
      }
      if (item?.category === 'rug') {
        return `No clear floor space for ${itemLabel} — rugs cannot overlap each other.`;
      }
      return `No open floor space left for ${itemLabel} — try moving or stashing another piece first.`;

    case 'NO_SPACE_FOR_UNPACK':
      return 'Room is too crowded to unpack right now — move or stash an item first.';

    case 'INVALID_PLACEMENT':
      if (error.placementCode === 'PARENT_FOOTPRINT_EXCEEDED' || error.placementCode === 'PARENT_NOT_STACKABLE') {
        return `${itemLabel} needs a larger flat tabletop surface.`;
      }
      if (error.placementCode === 'WALL_OPENING_OVERLAP') {
        return 'Try placing that beside the window instead of over it.';
      }
      if (item?.category === 'rug') {
        return 'Rugs need clear floor space and cannot stack on top of another rug.';
      }
      return `That spot is blocked — try another space for ${itemLabel}.`;

    case 'ITEM_NOT_IN_STASH':
      return 'That item is no longer in your Item Tray.';

    case 'NOT_ROTATABLE':
      return `${itemLabel} cannot be rotated.`;

    case 'NOT_STASHABLE':
      return `${itemLabel} needs to stay in the room.`;

    case 'NOT_MOVABLE':
      return `${itemLabel} cannot be moved.`;

    case 'TOOL_MISMATCH':
      return 'Try switching to the matching tool for that item.';

    default:
      return `Unable to place ${itemLabel} right now.`;
  }
}

/**
 * Generates concise, room-state-aware guidance for the active tool so hints
 * stay accurate once boxes are unpacked, debris is cleared, or walls are painted.
 */
export function getContextualToolTip(
  tool: ToolId,
  progress: ProgressBreakdown,
): string {
  switch (tool) {
    case 'orbit':
      return 'Drag to turn the room; pinch with two fingers to zoom.';

    case 'hand': {
      const boxesLeft = progress.unpacking.total - progress.unpacking.completed;
      if (boxesLeft > 0) {
        return 'Tap boxes to unpack, or drag furniture to rearrange.';
      }
      if (progress.isRoomComplete) {
        return 'Room restored! Rearrange freely or open Decor.';
      }
      return 'Tap or drag furniture to rearrange your room.';
    }

    case 'trash_bag': {
      const trashLeft = progress.trash.total - progress.trash.completed;
      if (trashLeft > 0) {
        return 'Swipe across the floor to gather debris in one motion.';
      }
      return 'All debris cleared! Switch tools to keep restoring.';
    }

    case 'mop_sponge': {
      const stainsLeft = progress.cleaning.total - progress.cleaning.completed;
      if (stainsLeft > 0) {
        return 'Scrub floor stains gently — two fingers zoom anytime.';
      }
      return 'Floors are spotless!';
    }

    case 'paint_roller': {
      const wallsLeft = progress.painting.total - progress.painting.completed;
      if (wallsLeft > 0) {
        return 'Pick a swatch and roll fresh paint across bare walls.';
      }
      return 'Walls painted! Pick any swatch to repaint anytime.';
    }

    case 'crowbar': {
      const fixturesLeft =
        progress.fixtures.total - progress.fixtures.completed;
      if (fixturesLeft > 0) {
        return 'Tap nailed planks or loose boards 3 times to pry free.';
      }
      return 'All repairs done!';
    }
  }
}
