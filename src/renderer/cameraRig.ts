import * as THREE from 'three';

// Polar angle bounds from docs/ARCHITECTURE.md Section 3: [25°, 75°]
export const MIN_POLAR_ANGLE_RAD = THREE.MathUtils.degToRad(25);
export const MAX_POLAR_ANGLE_RAD = THREE.MathUtils.degToRad(75);

const DEFAULT_CAMERA_DIR = new THREE.Vector3(4.8, 4.2, 4.8).normalize();
const BASE_LANDSCAPE_FOV_DEG = 35;
const MAX_PORTRAIT_FOV_DEG = 43;
const BASE_LANDSCAPE_DISTANCE_4M = Math.hypot(4.8, 4.2, 4.8); // ~7.9825m

const scratchOffset = new THREE.Vector3();

export interface DioramaCameraFraming {
  readonly fov: number;
  readonly defaultDistance: number;
  readonly minDistance: number;
  readonly maxDistance: number;
  readonly defaultTarget: readonly [number, number, number];
  readonly defaultPosition: readonly [number, number, number];
}

/**
 * Computes responsive vertical FOV, comfortable default distance, and zoom limits
 * for any viewport aspect ratio (360×800 portrait phone, 800×360 landscape phone,
 * tablet, or widescreen desktop) so the full diorama stays warmly framed without
 * horizontal clipping.
 */
export function computeDioramaCameraFraming(
  viewportWidth: number,
  viewportHeight: number,
  roomWidth: number,
  roomDepth: number,
  wallHeight: number,
): DioramaCameraFraming {
  const safeW = Math.max(1, viewportWidth);
  const safeH = Math.max(1, viewportHeight);
  const aspect = safeW / safeH;

  const maxSpan = Math.max(roomWidth, roomDepth);
  const roomScale = maxSpan / 4.0;

  // Gently widen FOV on portrait screens without introducing fisheye distortion.
  const portraitFactor = Math.max(0, Math.min(1, (1.0 - aspect) / 0.55));
  const fov =
    BASE_LANDSCAPE_FOV_DEG +
    portraitFactor * (MAX_PORTRAIT_FOV_DEG - BASE_LANDSCAPE_FOV_DEG);

  // Subtle vertical framing lift on 360x800 portrait to balance taller top HUD vs compact tool dock.
  const targetY = Math.min(1.0, wallHeight * 0.45) - portraitFactor * 0.08;
  const defaultTarget: readonly [number, number, number] = [
    roomWidth * 0.5,
    targetY,
    roomDepth * 0.5,
  ];

  const baseDistance = BASE_LANDSCAPE_DISTANCE_4M * roomScale;
  const desiredHalfWidth = maxSpan * 0.635;
  const halfFovRad = THREE.MathUtils.degToRad(fov * 0.5);
  const tanHalfHfov = Math.tan(halfFovRad) * aspect;
  const horizontalFitDistance =
    aspect < 1.0 ? desiredHalfWidth / Math.max(0.12, tanHalfHfov) : baseDistance;

  const defaultDistance = Math.max(
    baseDistance,
    Math.min(14.6 * roomScale, horizontalFitDistance),
  );
  const minDistance = 3.2 * Math.min(1.0, roomScale);
  const maxDistance = Math.max(10.5 * roomScale, defaultDistance + 2.2 * roomScale);

  const defaultPosition: readonly [number, number, number] = [
    defaultTarget[0] + DEFAULT_CAMERA_DIR.x * defaultDistance,
    defaultTarget[1] + DEFAULT_CAMERA_DIR.y * defaultDistance,
    defaultTarget[2] + DEFAULT_CAMERA_DIR.z * defaultDistance,
  ];

  return {
    fov,
    defaultDistance,
    minDistance,
    maxDistance,
    defaultTarget,
    defaultPosition,
  };
}

/**
 * Clamps the two-finger pan target comfortably inside the diorama volume AND shifts
 * `cameraPosition` by the exact same delta so distance, polar angle, and azimuth
 * never wobble or drift when hitting a pan boundary. Zero allocations.
 */
export function clampOrbitTargetWithCamera(
  target: THREE.Vector3,
  cameraPosition: THREE.Vector3,
  roomWidth: number,
  roomDepth: number,
  wallHeight = 2.8,
): boolean {
  const minX = 0.6;
  const maxX = Math.max(minX, roomWidth - 0.6);
  const minY = 0.35;
  const maxY = Math.max(minY, Math.min(2.05, wallHeight - 0.55));
  const minZ = 0.6;
  const maxZ = Math.max(minZ, roomDepth - 0.6);

  const clampedX = Math.max(minX, Math.min(maxX, target.x));
  const clampedY = Math.max(minY, Math.min(maxY, target.y));
  const clampedZ = Math.max(minZ, Math.min(maxZ, target.z));

  const dx = clampedX - target.x;
  const dy = clampedY - target.y;
  const dz = clampedZ - target.z;

  if (dx === 0 && dy === 0 && dz === 0) {
    return false;
  }

  target.set(clampedX, clampedY, clampedZ);
  cameraPosition.x += dx;
  cameraPosition.y += dy;
  cameraPosition.z += dz;
  return true;
}

export interface InspectCameraFraming {
  readonly target: readonly [number, number, number];
  readonly position: readonly [number, number, number];
  readonly minDistance: number;
  readonly maxDistance: number;
}

/**
 * Computes a close-up 360-degree hero inspection framing centered on a placed
 * item's physical volume, angled gently at a 3/4 front vantage aligned with its
 * facing rotation (`rotationDeg`) so micro-details read crisply on 360x800 mobile.
 */
export function computeInspectCameraFraming(
  worldCenterX: number,
  baseY: number,
  worldCenterZ: number,
  widthMeters: number,
  heightMeters: number,
  depthMeters: number,
  rotationDeg: number,
  viewportWidth: number,
  viewportHeight: number,
  fovDeg: number,
): InspectCameraFraming {
  const safeW = Math.max(0.14, widthMeters);
  const safeH = Math.max(0.14, heightMeters);
  const safeD = Math.max(0.14, depthMeters);
  const radius = 0.5 * Math.hypot(safeW, safeH, safeD);

  const aspect = Math.max(0.3, viewportWidth / Math.max(1, viewportHeight));
  const halfFovRad = THREE.MathUtils.degToRad(Math.max(20, fovDeg) * 0.5);
  const tanV = Math.tan(halfFovRad);
  const tanH = tanV * aspect;
  const limitingTan = Math.min(tanV, tanH);

  // Fill ~52% of the narrowest viewport axis comfortably without clipping HUD bars
  const idealDistance = (radius / Math.max(0.14, limitingTan)) * 1.42;
  const distance = Math.max(0.56, Math.min(3.1, idealDistance));

  const targetY = baseY + safeH * 0.52;
  // Front-facing 3/4 azimuth offset relative to entity rotation (+Z is entity front)
  const azimuth = THREE.MathUtils.degToRad(rotationDeg) + 0.52;
  const elevation = 0.38; // ~22 degrees above horizontal
  const horiz = Math.cos(elevation) * distance;
  const posX = worldCenterX + Math.sin(azimuth) * horiz;
  const posY = Math.max(0.28, targetY + Math.sin(elevation) * distance);
  const posZ = worldCenterZ + Math.cos(azimuth) * horiz;

  return {
    target: [worldCenterX, targetY, worldCenterZ],
    position: [posX, posY, posZ],
    minDistance: Math.max(0.32, radius * 1.25),
    maxDistance: Math.max(2.2, distance * 2.1),
  };
}

/**
 * Scales the camera distance along its current viewing ray when the viewport
 * rotates between Portrait and Landscape, preserving the player's current orbit
 * azimuth, polar angle, and two-finger pan target. Zero allocations.
 */
export function rescaleCameraDistanceForViewport(
  cameraPosition: THREE.Vector3,
  target: THREE.Vector3,
  prevDefaultDistance: number,
  nextDefaultDistance: number,
  minDistance: number,
  maxDistance: number,
): boolean {
  scratchOffset.subVectors(cameraPosition, target);
  const currentDist = scratchOffset.length();
  if (currentDist < 1e-4) {
    return false;
  }

  const ratio = nextDefaultDistance / Math.max(0.01, prevDefaultDistance);
  const nextDist = Math.max(
    minDistance,
    Math.min(maxDistance, currentDist * ratio),
  );

  scratchOffset.multiplyScalar(nextDist / currentDist);
  cameraPosition.copy(target).add(scratchOffset);
  return true;
}
