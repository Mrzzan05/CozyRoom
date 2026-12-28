import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  BASE_CATALOG,
  BASE_CATALOG_ITEMS,
  PAINT_SWATCHES,
  ROOM_01_ATTIC_NOOK,
  ROOM_LIST,
} from '../../src/content';
import {
  createRoomSession,
  pryFixtureWithCrowbar,
  removeEntityWithTool,
  selectTool,
  unpackBox,
} from '../../src/core';
import {
  formatFriendlyActionError,
  getContextualToolTip,
  getNextOnboardingHint,
} from '../../src/ui/hudHelpers';
import {
  formatNumber,
  formatPercent,
  getCatalogThumbnailUrl,
  getLocalizedItemName,
  getLocalizedNote,
  getLocalizedRoomName,
  getLocalizedRoomSubtitle,
  getLocalizedSwatchName,
  isRtlLocale,
} from '../../src/ui/i18n';

const ROOT_DIR = path.resolve(process.cwd());
const PLACEABLE_CATEGORIES = new Set([
  'furniture',
  'decor',
  'plant',
  'lighting',
  'wall_art',
  'rug',
]);

describe('Phase 3 Renovation Notebook UI — Bilingual EN/FA RTL, Thumbnails, Fonts & Onboarding', () => {
  it('provides complete Persian (fa) localization for every room, placeable catalog item, paint swatch, and secret note', () => {
    expect(isRtlLocale('en')).toBe(false);
    expect(isRtlLocale('fa')).toBe(true);
    expect(formatNumber(42, 'fa')).toBe('۴۲');
    expect(formatPercent(68, 'fa')).toBe('۶۸٪');
    expect(formatPercent(68, 'en')).toBe('68%');

    for (const room of ROOM_LIST) {
      const faName = getLocalizedRoomName(room, 'fa');
      const faSubtitle = getLocalizedRoomSubtitle(room, 'fa');
      expect(faName).not.toBe(room.name);
      expect(faSubtitle).not.toBe(room.subtitle);
      expect(/[\u0600-\u06FF]/.test(faName)).toBe(true);

      for (const note of room.secretNotes) {
        const faNote = getLocalizedNote(note, 'fa');
        expect(faNote.title).not.toBe(note.title);
        expect(faNote.body).not.toBe(note.body);
        expect(/[\u0600-\u06FF]/.test(faNote.body)).toBe(true);
      }
    }

    for (const item of BASE_CATALOG_ITEMS) {
      const faName = getLocalizedItemName(item, 'fa');
      expect(faName).not.toBe(item.name);
      expect(/[\u0600-\u06FF]/.test(faName)).toBe(true);
    }

    for (const swatch of PAINT_SWATCHES) {
      const faSwatch = getLocalizedSwatchName(swatch, 'fa');
      expect(faSwatch).not.toBe(swatch.name);
      expect(/[\u0600-\u06FF]/.test(faSwatch)).toBe(true);
    }
  });

  it('ships real Cycles-rendered WebP 3D thumbnails for every placeable catalog item (< 30 KB each)', () => {
    const placeableItems = BASE_CATALOG_ITEMS.filter((item) =>
      PLACEABLE_CATEGORIES.has(item.category),
    );
    expect(placeableItems.length).toBe(22);

    for (const item of placeableItems) {
      const relUrl = getCatalogThumbnailUrl(item.id);
      expect(relUrl).toBe(`./textures/thumbnails/${item.id}.webp`);

      const absPath = path.join(
        ROOT_DIR,
        'public',
        'textures',
        'thumbnails',
        `${item.id}.webp`,
      );
      expect(fs.existsSync(absPath)).toBe(true);
      const buf = fs.readFileSync(absPath);
      expect(buf.length).toBeGreaterThan(500);
      expect(buf.length).toBeLessThan(30_000);
      // Verify RIFF....WEBP binary magic header
      expect(buf.subarray(0, 4).toString('ascii')).toBe('RIFF');
      expect(buf.subarray(8, 12).toString('ascii')).toBe('WEBP');
    }
  });

  it('bundles verified offline Vazirmatn WOFF2 font weights under 200 KB total', () => {
    const fonts = [
      'Vazirmatn-Regular.woff2',
      'Vazirmatn-SemiBold.woff2',
      'Vazirmatn-Bold.woff2',
    ];
    let totalBytes = 0;
    for (const file of fonts) {
      const absPath = path.join(ROOT_DIR, 'public', 'fonts', file);
      expect(fs.existsSync(absPath)).toBe(true);
      const buf = fs.readFileSync(absPath);
      expect(buf.subarray(0, 4).toString('ascii')).toBe('wOF2');
      totalBytes += buf.length;
    }
    expect(totalBytes).toBeLessThan(200_000);
  });

  it('formats Persian friendly placement errors and tool tips without leaking raw technical identifiers', () => {
    const lamp = BASE_CATALOG['lamp_desk_warm'];
    const rug = BASE_CATALOG['rug_woven_warm'];
    const errFa = formatFriendlyActionError(
      {
        code: 'NO_SPACE_FOR_PLACEMENT',
        message: 'No valid "surface_top" spot available for "lamp_desk_warm".',
      },
      lamp,
      'fa',
    );
    expect(errFa).not.toContain('surface_top');
    expect(errFa).not.toContain('lamp_desk_warm');
    expect(/[\u0600-\u06FF]/.test(errFa)).toBe(true);

    const rugErrFa = formatFriendlyActionError(
      {
        code: 'INVALID_PLACEMENT',
        message: 'Overlap',
      },
      rug,
      'fa',
    );
    expect(rugErrFa).toContain('فرش');
    expect(rugErrFa).not.toContain('rug_woven_warm');

    const session = createRoomSession(ROOM_01_ATTIC_NOOK, BASE_CATALOG);
    const tipFa = getContextualToolTip('hand', session.progress, 'fa');
    expect(/[\u0600-\u06FF]/.test(tipFa)).toBe(true);
  });

  it('advances diegetic onboarding steps organically as the player unpacks, gathers trash, and pries fixtures', () => {
    let state = createRoomSession(ROOM_01_ATTIC_NOOK, BASE_CATALOG);

    // Step 1: Unpack a box
    const step1 = getNextOnboardingHint(state.progress, 'en');
    expect(step1?.stepNumber).toBe(1);
    expect(step1?.suggestedTool).toBe('hand');

    const firstBox = state.entities.find(
      (e) => BASE_CATALOG[e.catalogItemId]?.category === 'box',
    )!;
    state = unpackBox(state, firstBox.instanceId).state;

    // Step 2: Gather trash
    const step2 = getNextOnboardingHint(state.progress, 'fa');
    expect(step2?.stepNumber).toBe(2);
    expect(step2?.suggestedTool).toBe('trash_bag');
    expect(/[\u0600-\u06FF]/.test(step2?.text ?? '')).toBe(true);

    for (const trash of state.entities.filter(
      (e) => BASE_CATALOG[e.catalogItemId]?.removableWith === 'trash_bag',
    )) {
      state = removeEntityWithTool(state, trash.instanceId, 'trash_bag').state;
    }

    // Step 3: Pry loose boards
    const step3 = getNextOnboardingHint(state.progress, 'en');
    expect(step3?.stepNumber).toBe(3);
    expect(step3?.suggestedTool).toBe('crowbar');

    state = selectTool(state, 'crowbar').state;
    for (const fix of state.entities.filter(
      (e) => BASE_CATALOG[e.catalogItemId]?.removableWith === 'crowbar',
    )) {
      for (let hit = 0; hit < 3; hit++) {
        state = pryFixtureWithCrowbar(state, fix.instanceId).state;
      }
    }

    // Step 4: Scrub floor stains
    const step4 = getNextOnboardingHint(state.progress, 'en');
    expect(step4?.stepNumber).toBe(4);
    expect(step4?.suggestedTool).toBe('mop_sponge');
  });
});
