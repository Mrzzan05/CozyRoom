import { describe, expect, it } from 'vitest';
import {
  MASK_COVERAGE_THRESHOLD,
  MASK_FULL_VALUE,
  MaskSnapshotSchema,
  applyMaskDab,
  applyMaskStroke,
  createZoneMask,
  decodeMaskSnapshot,
  doesStrokeHitMaskTarget,
  encodeMaskSnapshot,
  findRemainingMaskCentroid,
  snapMaskComplete,
  type CleanableZone,
  type CleanableZonePattern,
  type MaskResolution,
} from '../../src/core';

function makeZone(
  overrides: Partial<CleanableZone> = {},
): CleanableZone {
  return {
    id: 'zone_test_01',
    surfaceId: 'floor',
    kind: 'dirt_stain',
    bounds: { u0: 0.1, v0: 0.1, u1: 0.9, v1: 0.9 },
    maskResolution: 64,
    pattern: 'spill',
    completionThreshold: 0.95,
    required: true,
    ...overrides,
  };
}

describe('Deterministic Mask Engine', () => {
  const allPatterns: readonly CleanableZonePattern[] = [
    'spill',
    'dust_corners',
    'footsteps',
    'wall_peel',
    'full_wall',
  ];

  it('generates identical deterministic target masks for all 5 patterns with totalTargetCells > 0', () => {
    for (const pattern of allPatterns) {
      const zone = makeZone({
        id: `zone_${pattern}`,
        pattern,
        kind:
          pattern === 'wall_peel' || pattern === 'full_wall'
            ? 'wall_paint'
            : 'dirt_stain',
        surfaceId:
          pattern === 'wall_peel' || pattern === 'full_wall'
            ? 'wall_north'
            : 'floor',
      });

      const first = createZoneMask(zone, 'seed-alpha');
      const second = createZoneMask(zone, 'seed-alpha');

      expect(first.target).toEqual(second.target);
      expect(first.totalTargetCells).toBeGreaterThan(0);
      expect(first.completedTargetCells).toBe(0);
      expect(first.coverageRatio).toBe(0);
      expect(first.isComplete).toBe(false);

      if (pattern === 'full_wall') {
        expect(first.totalTargetCells).toBe(zone.maskResolution ** 2);
      } else {
        // Organic shapes must leave empty non-target regions inside the bounding rect.
        expect(first.totalTargetCells).toBeLessThan(zone.maskResolution ** 2);
      }
    }
  });

  it('applies dabs strictly within target cells, preserves immutability, and ignores out-of-bounds UVs', () => {
    const zone = makeZone({ pattern: 'spill', maskResolution: 64 });
    const initial = createZoneMask(zone, 'seed-dab');

    // Out-of-bounds and invalid inputs should be harmless no-ops returning the exact same reference.
    const oob = applyMaskDab(initial, -1.5, 2.5, 0.1);
    expect(oob.mask).toBe(initial);
    expect(oob.changedCells).toBe(0);
    expect(oob.dirtyRect).toBeNull();
    expect(oob.justCompleted).toBe(false);

    const zeroRadius = applyMaskDab(initial, 0.5, 0.5, 0);
    expect(zeroRadius.mask).toBe(initial);
    expect(zeroRadius.changedCells).toBe(0);

    const nanInput = applyMaskDab(initial, Number.NaN, 0.5, 0.1);
    expect(nanInput.mask).toBe(initial);

    // Dab near center of the spill (dirt_stain: gradual Hozy 2-pass soft scrub).
    const hit = applyMaskDab(initial, 0.5, 0.5, 0.12);
    expect(hit.changedCells).toBeGreaterThan(0);
    expect(hit.dirtyRect).not.toBeNull();
    expect(hit.mask).not.toBe(initial);
    expect(hit.mask.revision).toBe(1);
    expect(hit.mask.lastDirtyRect).toEqual(hit.dirtyRect);
    expect(initial.completedTargetCells).toBe(0); // Immutability verified
    expect(initial.revision).toBe(0);

    // Verify no non-target cell was ever marked in progress, and center lifts softly (< 255 on pass 1).
    let hasPartialSoftCell = false;
    let hasCoveredCell = false;
    for (let i = 0; i < hit.mask.progress.length; i++) {
      const val = hit.mask.progress[i] ?? 0;
      if (hit.mask.target[i] === 0) {
        expect(val).toBe(0);
      } else {
        if (val > 0 && val < MASK_FULL_VALUE) {
          hasPartialSoftCell = true;
        }
        if (val >= MASK_COVERAGE_THRESHOLD) {
          hasCoveredCell = true;
        }
      }
    }
    expect(hasPartialSoftCell).toBe(true);
    expect(hasCoveredCell).toBe(true);

    // Second pass at the exact same spot finishes the soft damp residue to full 255.
    const secondPass = applyMaskDab(hit.mask, 0.5, 0.5, 0.12);
    expect(secondPass.changedCells).toBeGreaterThan(0);
    expect(secondPass.mask.revision).toBe(2);
    const centerIdx = 32 * 64 + 32;
    if (secondPass.mask.target[centerIdx] === 1) {
      expect(secondPass.mask.progress[centerIdx]).toBe(MASK_FULL_VALUE);
    }

    // Third dab at the exact same spot (already buffed to cap) must be a zero-allocation no-op.
    const repeat = applyMaskDab(secondPass.mask, 0.5, 0.5, 0.12);
    expect(repeat.mask).toBe(secondPass.mask);
    expect(repeat.changedCells).toBe(0);
    expect(repeat.dirtyRect).toBeNull();
    expect(repeat.justCompleted).toBe(false);
    expect(repeat.mask.revision).toBe(2);
  });

  it('interpolates fast strokes cleanly with zero skipped gaps across the zone', () => {
    const zone = makeZone({
      id: 'zone_full_stroke',
      pattern: 'full_wall',
      kind: 'wall_paint',
      surfaceId: 'wall_north',
      maskResolution: 64,
    });
    const mask = createZoneMask(zone);

    // Rapid horizontal swipe across nearly the entire width with a slim brush.
    const horizontal = applyMaskStroke(mask, 0.05, 0.5, 0.95, 0.5, 0.025);
    expect(horizontal.changedCells).toBeGreaterThan(0);
    expect(horizontal.dirtyRect).not.toBeNull();

    const midRow = 32;
    for (let cx = 4; cx <= 60; cx++) {
      expect(horizontal.mask.progress[midRow * 64 + cx]).toBe(MASK_FULL_VALUE);
    }

    // Rapid diagonal swipe across the zone.
    const diagonal = applyMaskStroke(mask, 0.1, 0.1, 0.9, 0.9, 0.03);
    for (let step = 8; step <= 56; step++) {
      expect(diagonal.mask.progress[step * 64 + step]).toBe(MASK_FULL_VALUE);
    }
  });

  it('computes exact tight dirtyRect bounds around modified cells', () => {
    const zone = makeZone({
      id: 'zone_dirty_rect',
      pattern: 'full_wall',
      kind: 'wall_paint',
      surfaceId: 'wall_west',
      maskResolution: 32,
    });
    const initial = createZoneMask(zone);

    const res = applyMaskDab(initial, 0.5, 0.5, 0.1);
    expect(res.dirtyRect).not.toBeNull();

    let expectedMinX = Infinity;
    let expectedMinY = Infinity;
    let expectedMaxX = -Infinity;
    let expectedMaxY = -Infinity;
    let counted = 0;

    for (let y = 0; y < 32; y++) {
      for (let x = 0; x < 32; x++) {
        if ((res.mask.progress[y * 32 + x] ?? 0) > 0) {
          counted++;
          expectedMinX = Math.min(expectedMinX, x);
          expectedMinY = Math.min(expectedMinY, y);
          expectedMaxX = Math.max(expectedMaxX, x);
          expectedMaxY = Math.max(expectedMaxY, y);
        }
      }
    }

    expect(res.changedCells).toBe(counted);
    expect(res.dirtyRect).toEqual({
      minX: expectedMinX,
      minY: expectedMinY,
      maxX: expectedMaxX,
      maxY: expectedMaxY,
    });
  });

  it('stays incomplete just below threshold (0.95) and auto-snaps cleanly to 1.0 upon crossing', () => {
    const zone = makeZone({
      id: 'zone_snap_test',
      pattern: 'full_wall',
      kind: 'wall_paint',
      surfaceId: 'wall_north',
      maskResolution: 32, // 1024 total cells; 95% = 972.8 => 972 (<95%), 973 (>=95%)
      completionThreshold: 0.95,
    });

    let mask = createZoneMask(zone);
    // Clean the first 30 full rows (30 * 32 = 960 cells) + 12 cells on row 30 => 972 cells (94.92%).
    for (let y = 0; y < 30; y++) {
      const v = (y + 0.5) / 32;
      const stroke = applyMaskStroke(mask, 0.5 / 32, v, 31.5 / 32, v, 0.01);
      mask = stroke.mask;
      expect(stroke.justCompleted).toBe(false);
    }

    const row30V = (30 + 0.5) / 32;
    const partialRow = applyMaskStroke(
      mask,
      0.5 / 32,
      row30V,
      11.5 / 32,
      row30V,
      0.01,
    );
    mask = partialRow.mask;

    expect(mask.completedTargetCells).toBe(972);
    expect(mask.coverageRatio).toBeCloseTo(972 / 1024, 6);
    expect(mask.isComplete).toBe(false);
    expect(partialRow.justCompleted).toBe(false);

    // One more cell (cell 12 on row 30) crosses 973 / 1024 = 0.950195 >= 0.95 -> auto-snap!
    const snapResult = applyMaskDab(mask, (12 + 0.5) / 32, row30V, 0.01);
    expect(snapResult.justCompleted).toBe(true);
    expect(snapResult.mask.isComplete).toBe(true);
    expect(snapResult.mask.coverageRatio).toBe(1);
    expect(snapResult.mask.completedTargetCells).toBe(1024);
    // 1 dabbed cell + 51 remaining cells snapped = 52 changed cells.
    expect(snapResult.changedCells).toBe(52);
    // Dirty rect must cover the snapped bottom-right corner too (row 31, col 31).
    expect(snapResult.dirtyRect).toEqual({
      minX: 0,
      minY: 30,
      maxX: 31,
      maxY: 31,
    });

    // Subsequent dab on an already-complete mask must be a no-op with justCompleted === false.
    const afterSnap = applyMaskDab(snapResult.mask, 0.5, 0.5, 0.2);
    expect(afterSnap.mask).toBe(snapResult.mask);
    expect(afterSnap.changedCells).toBe(0);
    expect(afterSnap.dirtyRect).toBeNull();
    expect(afterSnap.justCompleted).toBe(false);
  });

  it('snapMaskComplete completes all target cells idempotently', () => {
    const zone = makeZone({ pattern: 'footsteps', maskResolution: 64 });
    const initial = createZoneMask(zone, 'boot-seed');
    const snapped = snapMaskComplete(initial);

    expect(snapped.isComplete).toBe(true);
    expect(snapped.coverageRatio).toBe(1);
    expect(snapped.completedTargetCells).toBe(snapped.totalTargetCells);
    expect(snapMaskComplete(snapped)).toBe(snapped);
  });

  it('round-trips encodeMaskSnapshot and decodeMaskSnapshot losslessly for base64_bitset and rle_hex', () => {
    const resolutions: readonly MaskResolution[] = [32, 64, 128];

    for (const resolution of resolutions) {
      const zone = makeZone({
        id: `zone_codec_${resolution}`,
        pattern: 'wall_peel',
        kind: 'wall_paint',
        surfaceId: 'wall_west',
        maskResolution: resolution,
      });

      let mask = createZoneMask(zone, 'codec-seed');
      mask = applyMaskStroke(mask, 0.15, 0.25, 0.65, 0.6, 0.08).mask;
      mask = applyMaskDab(mask, 0.35, 0.75, 0.09).mask;
      expect(mask.completedTargetCells).toBeGreaterThan(0);

      for (const encoding of ['base64_bitset', 'rle_hex'] as const) {
        const snapshot = encodeMaskSnapshot(mask, encoding);
        expect(() => MaskSnapshotSchema.parse(snapshot)).not.toThrow();
        expect(snapshot.encoding).toBe(encoding);

        const restored = decodeMaskSnapshot(zone, snapshot, 'codec-seed');
        expect(restored.target).toEqual(mask.target);
        expect(restored.completedTargetCells).toBe(mask.completedTargetCells);
        expect(restored.coverageRatio).toBeCloseTo(mask.coverageRatio, 10);
        expect(restored.isComplete).toBe(mask.isComplete);
        // Every covered cell (>= threshold) restores as MASK_FULL_VALUE, uncovered as 0.
        for (let i = 0; i < restored.progress.length; i++) {
          const expectedCovered =
            mask.target[i] === 1 &&
            (mask.progress[i] ?? 0) >= MASK_COVERAGE_THRESHOLD;
          expect(restored.progress[i]).toBe(
            expectedCovered ? MASK_FULL_VALUE : 0,
          );
        }
      }
    }
  });

  it('throws descriptive errors when decoding mismatched or malformed snapshots', () => {
    const zone = makeZone({ id: 'zone_err', maskResolution: 64 });
    const mask = createZoneMask(zone);
    const validB64 = encodeMaskSnapshot(mask, 'base64_bitset');

    expect(() =>
      decodeMaskSnapshot(zone, { ...validB64, resolution: 32 }),
    ).toThrow(/resolution 32 does not match/i);

    expect(() =>
      decodeMaskSnapshot(zone, { ...validB64, zoneId: 'other_zone' }),
    ).toThrow(/zoneId "other_zone" does not match/i);

    expect(() =>
      decodeMaskSnapshot(zone, { ...validB64, data: 'not_valid_b64!' }),
    ).toThrow(/base64/i);

    expect(() =>
      decodeMaskSnapshot(zone, { ...validB64, data: 'AAAA' }),
    ).toThrow(/decoded 3 bytes, expected 512 bytes/i);

    expect(() =>
      decodeMaskSnapshot(zone, {
        zoneId: zone.id,
        resolution: 64,
        encoding: 'rle_hex',
        data: '0:10,2:5',
        coverageRatio: 0,
      }),
    ).toThrow(/Malformed rle_hex/i);

    expect(() =>
      decodeMaskSnapshot(zone, {
        zoneId: zone.id,
        resolution: 64,
        encoding: 'rle_hex',
        data: '0:10', // too short (16 cells instead of 4096)
        coverageRatio: 0,
      }),
    ).toThrow(/decoded 16 cells, expected 4096/i);
  });

  it('excludes architectural window openings from target cells so glass never blocks wall completion', () => {
    const zone = makeZone({
      id: 'zone_wall_with_window',
      surfaceId: 'wall_north',
      kind: 'wall_paint',
      bounds: { u0: 0, v0: 0, u1: 1, v1: 1 },
      maskResolution: 64,
      pattern: 'full_wall',
      completionThreshold: 0.95,
    });

    // Window spanning the central 25% horizontally and ~36% vertically (Room 01 proportions).
    const excludedRects = [{ u0: 0.4375, v0: 0.3928, u1: 0.6875, v1: 0.75 }];
    const mask = createZoneMask(zone, 'win-seed', excludedRects);

    expect(mask.totalTargetCells).toBeLessThan(64 * 64);

    // Every cell strictly inside the window cutout must have target === 0.
    for (let cy = 0; cy < 64; cy++) {
      const v = (cy + 0.5) / 64;
      for (let cx = 0; cx < 64; cx++) {
        const u = (cx + 0.5) / 64;
        const inWindow =
          u >= 0.4375 && u <= 0.6875 && v >= 0.3928 && v <= 0.75;
        if (inWindow) {
          expect(mask.target[cy * 64 + cx]).toBe(0);
        }
      }
    }

    // Dabbing strictly inside the window glass changes 0 cells.
    const glassDab = applyMaskDab(mask, 0.56, 0.57, 0.05);
    expect(glassDab.changedCells).toBe(0);
    expect(glassDab.mask).toBe(mask);

    // Round-trip save encoding/decoding preserves excluded window cells and coverage.
    const partial = applyMaskStroke(mask, 0.05, 0.5, 0.35, 0.5, 0.1).mask;
    const snap = encodeMaskSnapshot(partial, 'base64_bitset');
    const restored = decodeMaskSnapshot(zone, snap, 'win-seed', excludedRects);
    expect(restored.totalTargetCells).toBe(mask.totalTargetCells);
    expect(restored.target).toEqual(mask.target);
    expect(restored.completedTargetCells).toBe(partial.completedTargetCells);
    expect(restored.coverageRatio).toBeCloseTo(partial.coverageRatio, 10);
  });

  it('stamps true elliptical local radii (radiusU !== radiusV), clips out-of-bounds strokes, and checks target hits cleanly', () => {
    const zone = makeZone({
      id: 'zone_aspect_test',
      surfaceId: 'wall_north',
      kind: 'wall_paint',
      bounds: { u0: 0, v0: 0, u1: 1, v1: 1 },
      maskResolution: 64,
      pattern: 'full_wall',
    });
    const mask = createZoneMask(zone);

    // Stamp an ellipse with radiusU = 0.10, radiusV = 0.20 centered at (0.5, 0.5).
    const res = applyMaskDab(mask, 0.5, 0.5, 0.1, 0.2);
    expect(res.dirtyRect).not.toBeNull();
    const widthCells = res.dirtyRect!.maxX - res.dirtyRect!.minX + 1;
    const heightCells = res.dirtyRect!.maxY - res.dirtyRect!.minY + 1;
    // Height in cells must be ~2x width in cells.
    expect(heightCells / widthCells).toBeGreaterThan(1.75);
    expect(heightCells / widthCells).toBeLessThan(2.25);

    // Wall paint must have smooth feathered outer cells (1..254) as well as solid 255 core.
    let hasFeathered = false;
    let hasFull = false;
    for (let i = 0; i < res.mask.progress.length; i++) {
      const v = res.mask.progress[i] ?? 0;
      if (v > 0 && v < MASK_FULL_VALUE) hasFeathered = true;
      if (v === MASK_FULL_VALUE) hasFull = true;
    }
    expect(hasFeathered).toBe(true);
    expect(hasFull).toBe(true);

    // Completely out-of-bounds long stroke is clipped with zero mutation and returns exact same reference.
    const clipped = applyMaskStroke(mask, -5, -5, -2, -5, 0.1, 0.1);
    expect(clipped.mask).toBe(mask);
    expect(clipped.changedCells).toBe(0);
    expect(clipped.dirtyRect).toBeNull();

    // Target hit helper respects excluded window rects.
    const excluded = [{ u0: 0.4, v0: 0.4, u1: 0.6, v1: 0.6 }];
    const withWindow = createZoneMask(zone, 'hit-win', excluded);
    expect(doesStrokeHitMaskTarget(withWindow, 0.5, 0.5, 0.5, 0.5, 0.04, 0.04)).toBe(false);
    expect(doesStrokeHitMaskTarget(withWindow, 0.1, 0.5, 0.1, 0.5, 0.04, 0.04)).toBe(true);
  });

  it('handles zones completely occluded by openings without forcing glass target cells and rejects non-canonical base64 padding bits', () => {
    const zone = makeZone({
      id: 'zone_fully_occluded',
      surfaceId: 'wall_north',
      kind: 'wall_paint',
      bounds: { u0: 0, v0: 0, u1: 1, v1: 1 },
      maskResolution: 32,
      pattern: 'full_wall',
    });

    // Opening covers 100% of the zone -> zero target cells, already complete, zero phantom glass cells!
    const occluded = createZoneMask(zone, 'occ', [
      { u0: 0, v0: 0, u1: 1, v1: 1 },
    ]);
    expect(occluded.totalTargetCells).toBe(0);
    expect(occluded.coverageRatio).toBe(1);
    expect(occluded.isComplete).toBe(true);
    expect(occluded.target.every((cell) => cell === 0)).toBe(true);

    // Non-canonical base64 with non-zero trailing padding bits in final '=' quantum must be rejected.
    // For 64x64 (512 bytes), valid base64 is 683 chars + '='. The 683rd char has 2 low unused bits.
    // 'B' (index 1 = 0b000001) has non-zero trailing padding bits!
    const nonCanonical = 'A'.repeat(682) + 'B=';
    expect(() =>
      decodeMaskSnapshot(
        makeZone({ id: 'zone_pad_err', maskResolution: 64 }),
        {
          zoneId: 'zone_pad_err',
          resolution: 64,
          encoding: 'base64_bitset',
          data: nonCanonical,
          coverageRatio: 0,
        },
      ),
    ).toThrow(/padding/i);
  });

  it('locates the densest remaining uncleaned/unpainted patch centroid and returns null when complete', () => {
    const zone = makeZone({
      id: 'zone_hint_test',
      surfaceId: 'wall_west',
      kind: 'wall_paint',
      bounds: { u0: 0.2, v0: 0.1, u1: 0.8, v1: 0.9 },
      maskResolution: 32,
      pattern: 'full_wall',
      completionThreshold: 0.95,
    });

    let mask = createZoneMask(zone);
    // Paint almost everything EXCEPT the top-right quadrant (local u > 0.72, v > 0.72).
    for (let y = 0; y < 32; y++) {
      const v = (y + 0.5) / 32;
      const maxU = v > 0.72 ? 0.68 : 1.0;
      mask = applyMaskStroke(mask, 0.01, v, maxU, v, 0.025).mask;
    }

    expect(mask.isComplete).toBe(false);
    const hint = findRemainingMaskCentroid(zone, mask);
    expect(hint).not.toBeNull();
    expect(hint?.zoneId).toBe('zone_hint_test');
    expect(hint?.surfaceId).toBe('wall_west');
    expect(hint?.remainingCells).toBeGreaterThan(0);
    // Surface UV must land inside the unpainted top-right quadrant:
    // u0 + 0.72*(u1-u0) = 0.2 + 0.432 = 0.632 .. 0.8
    // v0 + 0.72*(v1-v0) = 0.1 + 0.576 = 0.676 .. 0.9
    expect(hint!.surfaceU).toBeGreaterThan(0.6);
    expect(hint!.surfaceU).toBeLessThanOrEqual(0.8);
    expect(hint!.surfaceV).toBeGreaterThan(0.64);
    expect(hint!.surfaceV).toBeLessThanOrEqual(0.9);

    // Completed zone returns null.
    const snapped = snapMaskComplete(mask);
    expect(findRemainingMaskCentroid(zone, snapped)).toBeNull();
  });

  it('preserves partial sub-threshold (1..127) and feathered (128..254) dirt scrub progress losslessly across snapshot round-trip', () => {
    const zone = makeZone({
      id: 'zone_partial_roundtrip',
      surfaceId: 'floor',
      kind: 'dirt_stain',
      maskResolution: 64,
      pattern: 'spill',
    });

    const initial = createZoneMask(zone, 'partial-seed');
    const stroked = applyMaskStroke(initial, 0.35, 0.5, 0.55, 0.5, 0.14).mask;

    let partialCountBefore = 0;
    for (let i = 0; i < stroked.progress.length; i++) {
      const v = stroked.progress[i] ?? 0;
      if (stroked.target[i] === 1 && v > 0 && v < 128) {
        partialCountBefore++;
      }
    }
    expect(partialCountBefore).toBeGreaterThan(0);

    const snapshot = encodeMaskSnapshot(stroked);
    expect(() => MaskSnapshotSchema.parse(snapshot)).not.toThrow();

    const restored = decodeMaskSnapshot(zone, snapshot, 'partial-seed');
    expect(Array.from(restored.progress)).toEqual(Array.from(stroked.progress));
    expect(restored.completedTargetCells).toBe(stroked.completedTargetCells);
    expect(restored.coverageRatio).toBeCloseTo(stroked.coverageRatio, 10);
  });
});
