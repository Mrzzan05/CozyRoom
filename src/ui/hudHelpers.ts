import type {
  ActionError,
  CatalogItem,
  ProgressBreakdown,
  ToolId,
} from '../core';
import type { LocaleCode } from '../platform';
import { getLocalizedItemName, getUiCopy } from './i18n';

/**
 * Translates internal core ActionErrors into warm, player-friendly guidance
 * (English & Persian) so raw IDs, snake_case mount types, or technical codes
 * never appear in UI.
 */
export function formatFriendlyActionError(
  error: ActionError | undefined,
  item?: CatalogItem,
  locale: LocaleCode = 'en',
): string {
  const itemLabel = item
    ? getLocalizedItemName(item, locale)
    : locale === 'fa'
      ? 'این وسیله'
      : 'this item';

  if (locale === 'fa') {
    if (!error) {
      return `فضای خالی برای قرار دادن «${itemLabel}» پیدا نشد.`;
    }
    switch (error.code) {
      case 'NO_SPACE_FOR_PLACEMENT':
        if (item?.mountType === 'surface_top') {
          return `جای خالی روی میز برای «${itemLabel}» نیست — اول کمی روی میز جا باز کنید.`;
        }
        if (
          item?.mountType === 'wall_north' ||
          item?.mountType === 'wall_west' ||
          item?.mountType === 'wall_east' ||
          item?.mountType === 'wall_south'
        ) {
          return `فضای خالی روی دیوار برای «${itemLabel}» باقی نمانده است.`;
        }
        if (item?.category === 'rug') {
          return `فضای خالی روی کف برای «${itemLabel}» نیست — فرش‌ها نمی‌توانند روی هم بیفتند.`;
        }
        return `فضای خالی روی کف برای «${itemLabel}» نیست — یک وسیله را جابه‌جا یا به سینی منتقل کنید.`;
      case 'NO_SPACE_FOR_UNPACK':
        return 'اتاق برای باز کردن جعبه کمی شلوغ است — اول یک وسیله را جابه‌جا یا به سینی منتقل کنید.';
      case 'INVALID_PLACEMENT':
        if (
          error.placementCode === 'PARENT_FOOTPRINT_EXCEEDED' ||
          error.placementCode === 'PARENT_NOT_STACKABLE'
        ) {
          return `«${itemLabel}» به سطح میز صاف و بزرگ‌تری نیاز دارد.`;
        }
        if (error.placementCode === 'WALL_OPENING_OVERLAP') {
          return 'این وسیله را کنار پنجره نصب کنید، نه روی آن.';
        }
        if (item?.category === 'rug') {
          return 'فرش‌ها به فضای باز روی کف نیاز دارند و روی فرش دیگر قرار نمی‌گیرند.';
        }
        return `این نقطه پر است — جای دیگری برای «${itemLabel}» امتحان کنید.`;
      case 'ITEM_NOT_IN_STASH':
        return 'این وسیله دیگر در سینی شما نیست.';
      case 'NOT_ROTATABLE':
        return `«${itemLabel}» قابل چرخش نیست.`;
      case 'NOT_STASHABLE':
        return `«${itemLabel}» باید در اتاق باقی بماند.`;
      case 'NOT_MOVABLE':
        return `«${itemLabel}» قابل جابه‌جایی نیست.`;
      case 'TOOL_MISMATCH':
        return 'ابزار مناسب این وسیله را انتخاب کنید.';
      default:
        return `فعلاً امکان قرار دادن «${itemLabel}» وجود ندارد.`;
    }
  }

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
      if (
        error.placementCode === 'PARENT_FOOTPRINT_EXCEEDED' ||
        error.placementCode === 'PARENT_NOT_STACKABLE'
      ) {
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
  locale: LocaleCode = 'en',
): string {
  if (locale === 'fa') {
    switch (tool) {
      case 'orbit':
        return 'برای چرخاندن اتاق بکشید و با دو انگشت زوم کنید.';
      case 'hand': {
        const boxesLeft = progress.unpacking.total - progress.unpacking.completed;
        if (boxesLeft > 0) {
          return 'روی جعبه‌ها بزنید تا باز شوند، یا مبلمان را بکشید و بچینید.';
        }
        if (progress.isRoomComplete) {
          return 'اتاق بازسازی شد! آزادانه بچینید یا کاتالوگ دکور را باز کنید.';
        }
        return 'روی مبلمان بزنید یا بکشید تا چیدمان اتاق را عوض کنید.';
      }
      case 'trash_bag': {
        const trashLeft = progress.trash.total - progress.trash.completed;
        if (trashLeft > 0) {
          return 'با یک کشیدن روی کف، زباله‌ها را یکجا جمع کنید.';
        }
        return 'همه‌ی زباله‌ها جمع شد! ابزار بعدی را انتخاب کنید.';
      }
      case 'mop_sponge': {
        const stainsLeft = progress.cleaning.total - progress.cleaning.completed;
        if (stainsLeft > 0) {
          return 'روی لکه‌های کف بکشید — هر زمان با دو انگشت زوم کنید.';
        }
        return 'کف اتاق کاملاً تمیز و درخشان است!';
      }
      case 'paint_roller': {
        const wallsLeft = progress.painting.total - progress.painting.completed;
        if (wallsLeft > 0) {
          return 'یک رنگ دلخواه بردارید و دیوارها را رنگ‌آمیزی کنید.';
        }
        return 'دیوارها رنگ شدند! هر زمان می‌توانید رنگ تازه بزنید.';
      }
      case 'crowbar': {
        const fixturesLeft =
          progress.fixtures.total - progress.fixtures.completed;
        if (fixturesLeft > 0) {
          return 'روی تخته‌های میخ‌کوب یا شل ۳ بار بزنید تا جدا شوند.';
        }
        return 'تمام تعمیرات چوبی انجام شد!';
      }
    }
  }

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

export interface OnboardingStepHint {
  readonly stepNumber: number;
  readonly totalSteps: number;
  readonly suggestedTool: ToolId;
  readonly text: string;
}

/**
 * Computes the next natural in-game renovation micro-step without any wall of text.
 * Advances organically as the player completes each room category.
 */
export function getNextOnboardingHint(
  progress: ProgressBreakdown,
  locale: LocaleCode,
): OnboardingStepHint | null {
  const copy = getUiCopy(locale);

  if (progress.unpacking.total > 0 && progress.unpacking.completed === 0) {
    return {
      stepNumber: 1,
      totalSteps: 5,
      suggestedTool: 'hand',
      text: copy.onboardingStepUnpack,
    };
  }
  if (progress.trash.total > 0 && progress.trash.completed < progress.trash.total) {
    return {
      stepNumber: 2,
      totalSteps: 5,
      suggestedTool: 'trash_bag',
      text: copy.onboardingStepTrash,
    };
  }
  if (
    progress.fixtures.total > 0 &&
    progress.fixtures.completed < progress.fixtures.total
  ) {
    return {
      stepNumber: 3,
      totalSteps: 5,
      suggestedTool: 'crowbar',
      text: copy.onboardingStepCrowbar,
    };
  }
  if (
    progress.cleaning.total > 0 &&
    progress.cleaning.completed < progress.cleaning.total
  ) {
    return {
      stepNumber: 4,
      totalSteps: 5,
      suggestedTool: 'mop_sponge',
      text: copy.onboardingStepMop,
    };
  }
  if (
    progress.painting.total > 0 &&
    progress.painting.completed < progress.painting.total
  ) {
    return {
      stepNumber: 5,
      totalSteps: 5,
      suggestedTool: 'paint_roller',
      text: copy.onboardingStepPaint,
    };
  }
  return null;
}

