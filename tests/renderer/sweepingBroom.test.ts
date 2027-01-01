import { describe, expect, it } from 'vitest';
import {
  COLLECT_KICK_DURATION_SEC,
  TAP_WHISK_DURATION_SEC,
  buildSweepingBroomGeometry,
  createBroomPoseOut,
  createInitialBroomState,
  shortestBroomAngleDelta,
  stepBroomKinematics,
} from '../../src/renderer/sweepingBroom';

describe('3D Sweeping Broom Visual & Kinematics', () => {
  it('builds a single merged vertex-colored BufferGeometry pivoted at bristle tips y >= 0', () => {
    const geom = buildSweepingBroomGeometry();
    try {
      const pos = geom.getAttribute('position');
      const col = geom.getAttribute('color');
      expect(pos).toBeDefined();
      expect(col).toBeDefined();
      expect(pos.count).toBeGreaterThan(100);
      expect(pos.count).toBeLessThan(2000);

      geom.computeBoundingBox();
      const box = geom.boundingBox!;
      expect(box.min.y).toBeGreaterThanOrEqual(-0.005);
      expect(box.max.y).toBeGreaterThan(0.95);
      expect(box.max.y).toBeLessThan(1.25);
      expect(box.max.x - box.min.x).toBeGreaterThan(0.2);
    } finally {
      geom.dispose();
    }
  });

  it('pops in smoothly while sweeping, tracks direction via shortest arc, and hides cleanly when idle', () => {
    const state = createInitialBroomState();
    const out = createBroomPoseOut();

    // Idle start -> invisible
    expect(stepBroomKinematics(state, out, 0.016, 0.017, false)).toBe(false);
    expect(out.visible).toBe(false);

    // Active drag sweep -> springs up toward scale ~1 with ergonomic backward handle lean
    state.active = true;
    state.targetWorldX = 2.0;
    state.targetWorldZ = 1.5;
    state.targetHeadingRad = Math.PI * 0.75;
    state.speed = 0.8;
    state.collectKickSec = COLLECT_KICK_DURATION_SEC;

    for (let i = 0; i < 15; i++) {
      stepBroomKinematics(state, out, 0.016, 0.017, false);
    }
    expect(out.visible).toBe(true);
    expect(out.scaleX).toBeGreaterThan(0.9);
    expect(out.rotX).toBeLessThan(-0.44);

    // Release -> smoothly shrinks and hides (0 draw calls when hidden)
    state.active = false;
    for (let i = 0; i < 40; i++) {
      stepBroomKinematics(state, out, 0.016, 0.017, false);
    }
    expect(out.visible).toBe(false);
    expect(state.scale).toBe(0);
  });

  it('plays a self-completing single-tap whisk burst and dampens motion under reducedMotion', () => {
    const normalState = createInitialBroomState();
    const normalOut = createBroomPoseOut();
    normalState.tapWhiskRemainingSec = TAP_WHISK_DURATION_SEC;
    normalState.scale = 0.85;

    const reducedState = createInitialBroomState();
    const reducedOut = createBroomPoseOut();
    reducedState.tapWhiskRemainingSec = TAP_WHISK_DURATION_SEC;
    reducedState.scale = 0.85;

    stepBroomKinematics(normalState, normalOut, 0.04, 0.017, false);
    stepBroomKinematics(reducedState, reducedOut, 0.04, 0.017, true);

    expect(normalOut.visible).toBe(true);
    expect(Math.abs(reducedOut.rotZ)).toBeLessThan(Math.abs(normalOut.rotZ));

    // After duration + fadeout, whisk hides automatically
    for (let i = 0; i < 50; i++) {
      stepBroomKinematics(normalState, normalOut, 0.02, 0.017, false);
    }
    expect(normalOut.visible).toBe(false);
  });

  it('computes shortest wrapped angle deltas across the +/-PI boundary', () => {
    const delta = shortestBroomAngleDelta(Math.PI - 0.1, -Math.PI + 0.1);
    expect(delta).toBeCloseTo(0.2, 5);
  });
});
