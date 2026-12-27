import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { BASE_CATALOG, ROOM_01_ATTIC_NOOK } from '../../src/content';
import type { RoomEntitySpawn } from '../../src/core';
import {
  MAX_POLAR_ANGLE_RAD,
  MIN_POLAR_ANGLE_RAD,
  clampOrbitTargetWithCamera,
  computeDioramaCameraFraming,
  rescaleCameraDistanceForViewport,
} from '../../src/renderer/cameraRig';
import {
  DEFAULT_WALL_VISIBILITY,
  evaluateWallVisibility,
} from '../../src/renderer/cutawayContext';
import {
  TouchArbitrator,
  findFloorTrashWithinRadius,
  hasDragCandidateChanged,
  isWithinTapSlop,
  type OrbitControlsHandle,
} from '../../src/renderer/touchArbitration';

function createFakeControls(): OrbitControlsHandle {
  return {
    enabled: true,
    enableRotate: true,
    enablePan: true,
    enableZoom: true,
  };
}

describe('Phase 4 — Touch Arbitration (Task 12)', () => {
  it('keeps OrbitControls tracking Finger #1 on touch lock (enableRotate=false) and synchronously restores full controls on Finger #2', () => {
    const controls = createFakeControls();
    const onLockChange = vi.fn();
    const arbitrator = new TouchArbitrator({ onLockChange });
    arbitrator.registerOrbitControls(controls);

    const cancelTool = vi.fn();
    arbitrator.subscribeMultiTouchCancel(cancelTool);

    // Finger #1 lands and brush tool locks single-finger touch orbit
    arbitrator.handlePointerDown(1, 'touch', 100, 200);
    arbitrator.lockOrbit('brush', 'touch');

    expect(arbitrator.activePointerCount).toBe(1);
    expect(arbitrator.isOrbitLocked).toBe(true);
    // Crucial for seamless 2-finger pinch upgrade: OrbitControls stays enabled to track pointer 1,
    // while single-finger rotation is suppressed synchronously!
    expect(controls.enabled).toBe(true);
    expect(controls.enableRotate).toBe(false);
    expect(controls.enablePan).toBe(true);
    expect(controls.enableZoom).toBe(true);
    expect(onLockChange).toHaveBeenLastCalledWith(true);

    // Finger #2 lands -> synchronously cancels tool & restores rotation/pinch BEFORE OrbitControls sees pointer #2!
    arbitrator.handlePointerDown(2, 'touch', 260, 240);

    expect(arbitrator.activePointerCount).toBe(2);
    expect(cancelTool).toHaveBeenCalledTimes(1);
    expect(arbitrator.isOrbitLocked).toBe(false);
    expect(controls.enabled).toBe(true);
    expect(controls.enableRotate).toBe(true);
    expect(onLockChange).toHaveBeenLastCalledWith(false);

    // Attempting to lock orbit while >= 2 fingers are active is rejected cleanly
    expect(arbitrator.lockOrbit('brush', 'touch')).toBe(false);
    expect(controls.enableRotate).toBe(true);

    // Releasing both fingers resets cleanly
    arbitrator.handlePointerUp(2);
    arbitrator.handlePointerUp(1);
    expect(arbitrator.activePointerCount).toBe(0);
  });

  it('disables OrbitControls fully during mouse locks and restores cleanly when all lock owners release or window blurs', () => {
    const controls = createFakeControls();
    const arbitrator = new TouchArbitrator();
    arbitrator.registerOrbitControls(controls);

    arbitrator.handlePointerDown(1, 'mouse', 50, 50);
    arbitrator.lockOrbit('drag', 'mouse');
    expect(controls.enabled).toBe(false);

    // Second owner lock doesn't get clobbered when first unlocks
    arbitrator.lockOrbit('brush', 'touch');
    arbitrator.unlockOrbit('drag');
    expect(arbitrator.isOrbitLocked).toBe(true);
    expect(controls.enabled).toBe(true);
    expect(controls.enableRotate).toBe(false);

    // Window blur clears everything safely
    const cancelCb = vi.fn();
    arbitrator.subscribeMultiTouchCancel(cancelCb);
    arbitrator.handleBlur();

    expect(cancelCb).toHaveBeenCalledTimes(1);
    expect(arbitrator.activePointerCount).toBe(0);
    expect(arbitrator.isOrbitLocked).toBe(false);
    expect(controls.enabled).toBe(true);
    expect(controls.enableRotate).toBe(true);
  });

  it('tracks per-gesture multi-touch history so lifting Finger #2 never triggers an accidental tap on Finger #1 release', () => {
    const arbitrator = new TouchArbitrator();

    arbitrator.handlePointerDown(10, 'touch', 100, 100);
    expect(arbitrator.didGestureHaveMultiTouch()).toBe(false);

    arbitrator.handlePointerDown(11, 'touch', 200, 200);
    expect(arbitrator.didGestureHaveMultiTouch()).toBe(true);

    arbitrator.handlePointerUp(11);
    // Finger #1 is still down from a multi-touch gesture -> still marked as multi-touch!
    expect(arbitrator.didGestureHaveMultiTouch()).toBe(true);

    arbitrator.handlePointerUp(10);
    // Next fresh single-finger gesture starts clean
    arbitrator.handlePointerDown(12, 'touch', 120, 120);
    expect(arbitrator.didGestureHaveMultiTouch()).toBe(false);
  });

  it('throttles drag preview updates to only fire when cell, mount, elevation, parent, rotation, or validity changes', () => {
    const base: RoomEntitySpawn = {
      instanceId: 'desk_1',
      catalogItemId: 'desk_wood_small',
      mountType: 'floor',
      gridX: 4,
      gridZ: 6,
      rotation: 0,
    };

    expect(hasDragCandidateChanged(base, true, { ...base }, true)).toBe(false);
    expect(
      hasDragCandidateChanged(base, true, { ...base, gridX: 5 }, true),
    ).toBe(true);
    expect(
      hasDragCandidateChanged(base, true, { ...base, gridZ: 7 }, true),
    ).toBe(true);
    expect(hasDragCandidateChanged(base, true, { ...base }, false)).toBe(true);
    expect(
      hasDragCandidateChanged(
        base,
        true,
        { ...base, mountType: 'wall_west' },
        true,
      ),
    ).toBe(true);
    expect(
      hasDragCandidateChanged(
        base,
        true,
        { ...base, wallElevationMeters: 1.25 },
        true,
      ),
    ).toBe(true);
    expect(
      hasDragCandidateChanged(
        base,
        true,
        { ...base, parentInstanceId: 'table_1' },
        true,
      ),
    ).toBe(true);
    expect(
      hasDragCandidateChanged(base, true, { ...base, rotation: 90 }, true),
    ).toBe(true);
  });

  it('evaluates tap slop and discovers floor trash within touch sweep radius', () => {
    expect(isWithinTapSlop(100, 100, 105, 104, 10)).toBe(true);
    expect(isWithinTapSlop(100, 100, 112, 100, 10)).toBe(false);

    const floorTrash = ROOM_01_ATTIC_NOOK.initialEntities.filter((e) => {
      const item = BASE_CATALOG[e.catalogItemId];
      return item?.removableWith === 'trash_bag' && e.mountType === 'floor';
    });
    expect(floorTrash.length).toBeGreaterThan(0);

    const first = floorTrash[0]!;
    const cx = (first.gridX + 0.5) * ROOM_01_ATTIC_NOOK.cellSizeMeters;
    const cz = (first.gridZ + 0.5) * ROOM_01_ATTIC_NOOK.cellSizeMeters;

    // 15cm beside the tiny trash item is still cleanly collected by sweep radius 0.44m
    const hits = findFloorTrashWithinRadius(
      cx + 0.15,
      cz + 0.1,
      ROOM_01_ATTIC_NOOK.initialEntities,
      BASE_CATALOG,
      ROOM_01_ATTIC_NOOK,
      0.44,
    );
    expect(hits).toContain(first.instanceId);

    // Far away point collects nothing
    const empty = findFloorTrashWithinRadius(
      99,
      99,
      ROOM_01_ATTIC_NOOK.initialEntities,
      BASE_CATALOG,
      ROOM_01_ATTIC_NOOK,
      0.44,
    );
    expect(empty).toHaveLength(0);
  });
});

describe('Phase 4 — Diorama Camera Rig & P_wall Cutaway (Task 13)', () => {
  it('enforces [25°, 75°] polar angle bounds per docs/ARCHITECTURE.md', () => {
    expect(MIN_POLAR_ANGLE_RAD).toBeCloseTo(THREE.MathUtils.degToRad(25), 6);
    expect(MAX_POLAR_ANGLE_RAD).toBeCloseTo(THREE.MathUtils.degToRad(75), 6);
  });

  it('computes P_wall cutaway visibility so zooming/panning into a corner NEVER hides walls facing the camera', () => {
    const roomW = 4.0;
    const roomD = 4.0;
    const wallH = 2.8;

    // 1. Default diorama camera at (+X, +Y, +Z) sees North & West, hides South & East
    const defaultVis = evaluateWallVisibility(
      new THREE.Vector3(6.8, 5.2, 6.8),
      roomW,
      roomD,
      wallH,
      DEFAULT_WALL_VISIBILITY,
    );
    expect(defaultVis).toEqual({
      wall_north: true,
      wall_west: true,
      wall_south: false,
      wall_east: false,
    });

    // 2. Zoomed & panned deep into the North-West corner (1.2, 2.2, 1.2):
    // Old room-center math erroneously hid BOTH wall_north and wall_west here!
    const nwCornerVis = evaluateWallVisibility(
      new THREE.Vector3(1.2, 2.2, 1.2),
      roomW,
      roomD,
      wallH,
      defaultVis,
    );
    expect(nwCornerVis.wall_north).toBe(true);
    expect(nwCornerVis.wall_west).toBe(true);

    // 3. Camera orbiting behind North-East corner (+6.5, 4.5, -2.5) hides North & East, shows South & West
    const neOutsideVis = evaluateWallVisibility(
      new THREE.Vector3(6.5, 4.5, -2.5),
      roomW,
      roomD,
      wallH,
      defaultVis,
    );
    expect(neOutsideVis).toEqual({
      wall_north: false,
      wall_east: false,
      wall_south: true,
      wall_west: true,
    });

    // 4. Steady frame inside thresholds returns EXACT same object reference (zero allocations!)
    const steadyRef = evaluateWallVisibility(
      new THREE.Vector3(6.8, 5.2, 6.8),
      roomW,
      roomD,
      wallH,
      defaultVis,
    );
    expect(steadyRef).toBe(defaultVis);

    // 5. Hysteresis deadband [-0.02, +0.08] preserves previous visibility without flicker
    // For wall_north (P=(2, 1.4, 0), n=(0,0,+1)), cam at (5, 1.4, 0.09) -> dx=3, dz=0.09, dot ≈ +0.03 (inside [-0.02, +0.08])
    const grazingCam = new THREE.Vector3(5.0, 1.4, 0.09);
    const staysVisible = evaluateWallVisibility(grazingCam, roomW, roomD, wallH, {
      ...DEFAULT_WALL_VISIBILITY,
      wall_north: true,
    });
    const staysHidden = evaluateWallVisibility(grazingCam, roomW, roomD, wallH, {
      ...DEFAULT_WALL_VISIBILITY,
      wall_north: false,
    });
    expect(staysVisible.wall_north).toBe(true);
    expect(staysHidden.wall_north).toBe(false);
  });

  it('clamps panned orbit target into room bounds while shifting camera.position identically to preserve orbit offset', () => {
    const target = new THREE.Vector3(-0.5, 2.8, 5.2);
    const camPos = new THREE.Vector3(3.5, 6.8, 9.2);
    const originalOffset = camPos.clone().sub(target);

    const clamped = clampOrbitTargetWithCamera(target, camPos, 4.0, 4.0, 2.8);
    expect(clamped).toBe(true);
    expect(target.x).toBeCloseTo(0.6, 6);
    expect(target.y).toBeCloseTo(2.05, 6);
    expect(target.z).toBeCloseTo(3.4, 6);

    // Camera-to-target vector (distance, polar, azimuth) must be 100% preserved!
    const afterOffset = camPos.clone().sub(target);
    expect(afterOffset.x).toBeCloseTo(originalOffset.x, 6);
    expect(afterOffset.y).toBeCloseTo(originalOffset.y, 6);
    expect(afterOffset.z).toBeCloseTo(originalOffset.z, 6);

    // A valid panned corner target must NOT be reset or mutated!
    const validTarget = new THREE.Vector3(1.1, 0.85, 1.2);
    const validCam = new THREE.Vector3(5.1, 4.85, 5.2);
    expect(clampOrbitTargetWithCamera(validTarget, validCam, 4.0, 4.0, 2.8)).toBe(
      false,
    );
    expect(validTarget.x).toBeCloseTo(1.1, 6);
    expect(validTarget.y).toBeCloseTo(0.85, 6);
    expect(validTarget.z).toBeCloseTo(1.2, 6);
  });

  it('adapts camera framing cleanly between 360x800 portrait and 800x360 landscape without clipping or losing orbit angle', () => {
    const portrait = computeDioramaCameraFraming(360, 800, 4.0, 4.0, 2.8);
    const landscape = computeDioramaCameraFraming(800, 360, 4.0, 4.0, 2.8);

    // Portrait needs a wider FOV and greater pull-back distance than landscape
    expect(portrait.fov).toBeGreaterThan(landscape.fov);
    expect(portrait.defaultDistance).toBeGreaterThan(landscape.defaultDistance);
    expect(portrait.maxDistance).toBeGreaterThanOrEqual(portrait.defaultDistance + 1.0);

    // Verify horizontal visible width at default portrait distance comfortably frames the entire diorama + brick rims (>= 5.0m)
    const portraitAspect = 360 / 800;
    const halfVisW =
      portrait.defaultDistance *
      Math.tan(THREE.MathUtils.degToRad(portrait.fov * 0.5)) *
      portraitAspect;
    expect(halfVisW * 2).toBeGreaterThanOrEqual(5.0);

    // Rotating from landscape to portrait rescales distance along the CURRENT viewing ray
    // without disturbing the player's panned target or viewing direction!
    const pannedTarget = new THREE.Vector3(1.2, 0.9, 1.4);
    const customDir = new THREE.Vector3(-0.6, 0.5, 0.62).normalize();
    const camPos = pannedTarget
      .clone()
      .addScaledVector(customDir, landscape.defaultDistance);

    rescaleCameraDistanceForViewport(
      camPos,
      pannedTarget,
      landscape.defaultDistance,
      portrait.defaultDistance,
      portrait.minDistance,
      portrait.maxDistance,
    );

    const newOffset = camPos.clone().sub(pannedTarget);
    expect(newOffset.length()).toBeCloseTo(portrait.defaultDistance, 5);
    const newDir = newOffset.clone().normalize();
    expect(newDir.x).toBeCloseTo(customDir.x, 5);
    expect(newDir.y).toBeCloseTo(customDir.y, 5);
    expect(newDir.z).toBeCloseTo(customDir.z, 5);
  });
});
