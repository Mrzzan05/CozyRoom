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
  const targetY = Math.min(1.0, wallHeight * 0.45);
  const defaultTarget: readonly [number, number, number] = [
    roomWidth * 0.5,
    targetY,
    roomDepth * 0.5,
  ];

  // Gently widen FOV on portrait screens without introducing fisheye distortion.
  const portraitFactor = Math.max(0, Math.min(1, (1.0 - aspect) / 0.55));
  const fov =
    BASE_LANDSCAPE_FOV_DEG +
    portraitFactor * (MAX_PORTRAIT_FOV_DEG - BASE_LANDSCAPE_FOV_DEG);

  const baseDistance = BASE_LANDSCAPE_DISTANCE_4M * roomScale;
  const desiredHalfWidth = maxSpan * 0.65;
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
