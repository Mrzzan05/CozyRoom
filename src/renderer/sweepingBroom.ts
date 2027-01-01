import * as THREE from 'three';
import {
  mergeColoredGeometries,
  type ColoredGeometryPart,
} from './geometryBatch';

/**
 * Shortest signed angular delta in [-PI, +PI] for smooth directional broom heading.
 */
export function shortestBroomAngleDelta(
  fromRad: number,
  toRad: number,
): number {
  let diff = ((toRad - fromRad + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) {
    diff += Math.PI * 2;
  }
  return diff;
}

/**
 * Builds a single-draw-call stylized-realism cottage parlour broom geometry
 * (`BufferGeometry` with baked vertex colors, ~340 tris) pivoted cleanly at the
 * bottom-center of the straw bristle tips `(0, 0, 0)` so sweeping tilts & flicks
 * pivot naturally right on the floor plane.
 *
 * Caller MUST call `.dispose()` on unmount.
 */
export function buildSweepingBroomGeometry(): THREE.BufferGeometry {
  const parts: ColoredGeometryPart[] = [
    // --- Layer 1: Flared layered sorghum/straw bristle fan (broad in X, slim in Z) ---
    // Center primary straw bundle
    {
      geometry: new THREE.CylinderGeometry(0.036, 0.068, 0.23, 8),
      position: [0, 0.12, 0],
      scale: [1.18, 1, 0.46],
      color: '#DDB668',
    },
    // Inner left & right splayed straw bundles
    {
      geometry: new THREE.CylinderGeometry(0.025, 0.052, 0.225, 7),
      position: [-0.048, 0.118, 0.002],
      rotation: [0, 0, -0.17],
      scale: [1.0, 1, 0.44],
      color: '#CFA452',
    },
    {
      geometry: new THREE.CylinderGeometry(0.025, 0.052, 0.225, 7),
      position: [0.048, 0.118, -0.002],
      rotation: [0, 0, 0.17],
      scale: [1.0, 1, 0.44],
      color: '#E4C278',
    },
    // Outer winged straw tufts for unmistakable cottage broom silhouette at 360x800
    {
      geometry: new THREE.CylinderGeometry(0.017, 0.038, 0.205, 6),
      position: [-0.092, 0.106, -0.003],
      rotation: [0, 0, -0.32],
      scale: [0.95, 1, 0.4],
      color: '#C29443',
    },
    {
      geometry: new THREE.CylinderGeometry(0.017, 0.038, 0.205, 6),
      position: [0.092, 0.106, 0.003],
      rotation: [0, 0, 0.32],
      scale: [0.95, 1, 0.4],
      color: '#C89B4A',
    },
    // Toasted darker wear-line along the sweeping bristle edge
    {
      geometry: new THREE.BoxGeometry(0.245, 0.028, 0.046),
      position: [0, 0.014, 0],
      color: '#AC7E35',
    },

    // --- Layer 2: Stitched terracotta twine binding bands & walnut-brass socket ---
    // Lower woven twine cinch band
    {
      geometry: new THREE.BoxGeometry(0.168, 0.022, 0.056),
      position: [0, 0.145, 0],
      color: '#B64E37',
    },
    // Upper woven twine cinch band
    {
      geometry: new THREE.BoxGeometry(0.116, 0.024, 0.052),
      position: [0, 0.205, 0],
      color: '#9F3E2A',
    },
    // Turned walnut wooden broom shoulder cap
    {
      geometry: new THREE.CylinderGeometry(0.025, 0.046, 0.072, 10),
      position: [0, 0.252, 0],
      scale: [1.35, 1, 0.78],
      color: '#6C452A',
    },
    // Antique brass collar ferrule
    {
      geometry: new THREE.CylinderGeometry(0.022, 0.024, 0.024, 10),
      position: [0, 0.295, 0],
      color: '#D4A84E',
    },

    // --- Layer 3: Turned honey-ash handle, walnut pommel & leather hanging loop ---
    {
      geometry: new THREE.CylinderGeometry(0.014, 0.0185, 0.74, 10),
      position: [0, 0.675, 0],
      color: '#BE8751',
    },
    // Rounded dark-walnut grip pommel cap
    {
      geometry: new THREE.SphereGeometry(0.0185, 10, 8),
      position: [0, 1.048, 0],
      scale: [1, 1.15, 1],
      color: '#5B3922',
    },
    // Warm leather hanging strap loop peeking from top pommel
    {
      geometry: new THREE.TorusGeometry(0.022, 0.0048, 6, 12),
      position: [0, 1.076, 0],
      color: '#8E4D33',
    },
  ];

  return mergeColoredGeometries(parts);
}

export interface BroomKinematicState {
  active: boolean;
  hovering: boolean;
  /** Remaining seconds for a celebratory single-tap whisk burst animation. */
  tapWhiskRemainingSec: number;
  /** Remaining seconds for a punchy sweep kick when a trash item is collected. */
  collectKickSec: number;
  worldX: number;
  worldZ: number;
  targetWorldX: number;
  targetWorldZ: number;
  headingRad: number;
  targetHeadingRad: number;
  speed: number;
  scale: number;
  sweepPhase: number;
  lastMoveMs: number;
  lastFeedbackMs: number;
  initialized: boolean;
}

export interface BroomPoseOut {
  visible: boolean;
  posX: number;
  posY: number;
  posZ: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
}

export const TAP_WHISK_DURATION_SEC = 0.42;
export const COLLECT_KICK_DURATION_SEC = 0.24;

export function createInitialBroomState(): BroomKinematicState {
  return {
    active: false,
    hovering: false,
    tapWhiskRemainingSec: 0,
    collectKickSec: 0,
    worldX: 0,
    worldZ: 0,
    targetWorldX: 0,
    targetWorldZ: 0,
    headingRad: 0.45,
    targetHeadingRad: 0.45,
    speed: 0,
    scale: 0,
    sweepPhase: 0,
    lastMoveMs: 0,
    lastFeedbackMs: 0,
    initialized: false,
  };
}

export function createBroomPoseOut(): BroomPoseOut {
  return {
    visible: false,
    posX: 0,
    posY: 0,
    posZ: 0,
    rotX: 0,
    rotY: 0,
    rotZ: 0,
    scaleX: 1,
    scaleY: 1,
    scaleZ: 1,
  };
}

/**
 * Pure, zero-allocation per-frame broom animation solver.
 * Advances spring pop-in/out, directional heading alignment, ergonomic handle tilt,
 * rhythmic bristle sweeping arcs, and single-tap whisk bursts.
 */
export function stepBroomKinematics(
  state: BroomKinematicState,
  out: BroomPoseOut,
  rawDelta: number,
  baseFloorY: number,
  reducedMotion: boolean,
): boolean {
  const dt = Math.min(Math.max(rawDelta, 0), 0.05);
  const motionScale = reducedMotion ? 0.3 : 1.0;

  if (state.tapWhiskRemainingSec > 0) {
    state.tapWhiskRemainingSec = Math.max(0, state.tapWhiskRemainingSec - dt);
  }
  if (state.collectKickSec > 0) {
    state.collectKickSec = Math.max(0, state.collectKickSec - dt);
  }

  const isTapWhisking = state.tapWhiskRemainingSec > 0;
  const isEngaged = state.active || isTapWhisking;
  const wantsVisible = isEngaged || state.hovering;

  // Spring-smooth pop-in & crisp vanish
  const targetScale = wantsVisible ? 1 : 0;
  const scaleLerp = Math.min(1, dt * (wantsVisible ? 20 : 16));
  state.scale += (targetScale - state.scale) * scaleLerp;

  if (!wantsVisible && state.scale < 0.015) {
    state.scale = 0;
    state.speed = 0;
    out.visible = false;
    return false;
  }

  // Smoothly follow target world position on the floor
  const posLerp = Math.min(1, dt * 24);
  state.worldX += (state.targetWorldX - state.worldX) * posLerp;
  state.worldZ += (state.targetWorldZ - state.worldZ) * posLerp;

  // Align broom face smoothly with swipe heading
  const angleDiff = shortestBroomAngleDelta(
    state.headingRad,
    state.targetHeadingRad,
  );
  state.headingRad += angleDiff * Math.min(1, dt * 15);
  state.speed *= Math.exp(-dt * 8.5);

  // Advance rhythmic sweeping whisk phase faster while actively sweeping or whisking
  const phaseRate = isTapWhisking
    ? 22
    : state.active
      ? 13 + state.speed * 10
      : 2.2;
  state.sweepPhase += dt * phaseRate;

  // Tap whisk arc envelope (crisp side-to-side whisk + gentle lift-off at tail)
  let tapArc = 0;
  let tapLift = 0;
  if (isTapWhisking) {
    const p = 1 - state.tapWhiskRemainingSec / TAP_WHISK_DURATION_SEC;
    tapArc = Math.sin(p * Math.PI * 2.5) * Math.sin(p * Math.PI);
    tapLift = p > 0.72 ? ((p - 0.72) / 0.28) * 0.14 : 0;
  }

  // Subtle celebratory kick impulse whenever a piece of debris gets swept up
  const kickEnv =
    state.collectKickSec > 0
      ? Math.sin(
          (state.collectKickSec / COLLECT_KICK_DURATION_SEC) * Math.PI,
        )
      : 0;

  const sweepOsc = isTapWhisking
    ? tapArc * 0.42 * motionScale
    : state.active
      ? Math.sin(state.sweepPhase) * (0.14 + state.speed * 0.18) * motionScale
      : Math.sin(state.sweepPhase) * 0.035 * motionScale;

  // Subtle lateral brush sweep slide perpendicular to heading
  const sideSlide = isTapWhisking
    ? tapArc * 0.13 * motionScale
    : state.active
      ? Math.sin(state.sweepPhase) * 0.045 * motionScale
      : 0;

  const hoverLift = isEngaged ? tapLift : 0.065;
  const pressSquash =
    isEngaged && tapLift < 0.02
      ? 1 - (0.08 + kickEnv * 0.09) * motionScale
      : 1;
  const spreadSplay =
    isEngaged && tapLift < 0.02
      ? 1 + (0.07 + kickEnv * 0.08) * motionScale
      : 1;

  // World-space offset along broom's local X axis
  const cosH = Math.cos(state.headingRad);
  const sinH = Math.sin(state.headingRad);

  out.visible = true;
  out.posX = state.worldX + cosH * sideSlide;
  out.posY = baseFloorY + hoverLift;
  out.posZ = state.worldZ - sinH * sideSlide;

  // Ergonomic tilted handle posture (~26 deg lean back, increasing gently with swipe speed)
  out.rotX =
    -0.44 - (isEngaged ? (0.08 + state.speed * 0.16 + kickEnv * 0.12) * motionScale : 0);
  out.rotY = state.headingRad;
  out.rotZ = sweepOsc + kickEnv * 0.16 * motionScale;

  const s = Math.max(0.001, state.scale);
  out.scaleX = s * spreadSplay;
  out.scaleY = s * pressSquash;
  out.scaleZ = s * spreadSplay;

  return true;
}
