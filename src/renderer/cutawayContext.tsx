import {
  createContext,
  useContext,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useFrame } from '@react-three/fiber';
import type * as THREE from 'three';
import type { WallSurfaceId } from './windowLayout';

export type WallVisibilityMap = Readonly<Record<WallSurfaceId, boolean>>;

export const DEFAULT_WALL_VISIBILITY: WallVisibilityMap = {
  wall_north: true,
  wall_west: true,
  wall_south: false,
  wall_east: false,
};

// Hysteresis thresholds from docs/ARCHITECTURE.md Section 3 to prevent grazing-angle flicker.
const SHOW_THRESHOLD = 0.08;
const HIDE_THRESHOLD = -0.02;

const WallVisibilityContext =
  createContext<WallVisibilityMap>(DEFAULT_WALL_VISIBILITY);

interface WallVisibilityProviderProps {
  readonly roomWidth: number;
  readonly roomDepth: number;
  readonly wallHeight?: number;
  readonly children: ReactNode;
}

function evaluateAxisVisibility(
  dot: number,
  currentlyVisible: boolean,
): boolean {
  if (currentlyVisible) {
    return dot >= HIDE_THRESHOLD;
  }
  return dot > SHOW_THRESHOLD;
}

function computeWallSightlineDot(
  camX: number,
  camY: number,
  camZ: number,
  wallCenterX: number,
  wallCenterY: number,
  wallCenterZ: number,
  normalX: number,
  normalZ: number,
): number {
  const dx = camX - wallCenterX;
  const dy = camY - wallCenterY;
  const dz = camZ - wallCenterZ;
  const lenSq = dx * dx + dy * dy + dz * dz;
  if (lenSq < 1e-6) {
    return 1;
  }
  return (dx * normalX + dz * normalZ) / Math.sqrt(lenSq);
}

/**
 * Evaluates automatic cutaway visibility per wall using `v = normalize(cameraPosition - P_wall)`
 * against each wall's inward normal `n_in` (docs/ARCHITECTURE.md Section 3).
 *
 * Returns `prev` by reference when no wall crosses its hysteresis threshold so idle frames
 * perform zero heap allocations and trigger zero React re-renders.
 */
export function evaluateWallVisibility(
  cameraPosition: Readonly<Pick<THREE.Vector3, 'x' | 'y' | 'z'>>,
  roomWidth: number,
  roomDepth: number,
  wallHeight: number,
  prev: WallVisibilityMap,
): WallVisibilityMap {
  const centerX = roomWidth * 0.5;
  const centerZ = roomDepth * 0.5;
  const midY = wallHeight * 0.5;

  // Inward wall normals & centers P_wall:
  // wall_north: z = 0,          n_in = (0, 0, +1)
  // wall_south: z = roomDepth,  n_in = (0, 0, -1)
  // wall_west:  x = 0,          n_in = (+1, 0, 0)
  // wall_east:  x = roomWidth,  n_in = (-1, 0, 0)
  const dotNorth = computeWallSightlineDot(
    cameraPosition.x,
    cameraPosition.y,
    cameraPosition.z,
    centerX,
    midY,
    0,
    0,
    1,
  );
  const dotSouth = computeWallSightlineDot(
    cameraPosition.x,
    cameraPosition.y,
    cameraPosition.z,
    centerX,
    midY,
    roomDepth,
    0,
    -1,
  );
  const dotWest = computeWallSightlineDot(
    cameraPosition.x,
    cameraPosition.y,
    cameraPosition.z,
    0,
    midY,
    centerZ,
    1,
    0,
  );
  const dotEast = computeWallSightlineDot(
    cameraPosition.x,
    cameraPosition.y,
    cameraPosition.z,
    roomWidth,
    midY,
    centerZ,
    -1,
    0,
  );

  const nextNorth = evaluateAxisVisibility(dotNorth, prev.wall_north);
  const nextSouth = evaluateAxisVisibility(dotSouth, prev.wall_south);
  const nextWest = evaluateAxisVisibility(dotWest, prev.wall_west);
  const nextEast = evaluateAxisVisibility(dotEast, prev.wall_east);

  if (
    nextNorth === prev.wall_north &&
    nextSouth === prev.wall_south &&
    nextWest === prev.wall_west &&
    nextEast === prev.wall_east
  ) {
    return prev;
  }

  return {
    wall_north: nextNorth,
    wall_south: nextSouth,
    wall_west: nextWest,
    wall_east: nextEast,
  };
}

/**
 * Tracks camera sightline relative to each wall's center `P_wall` and cuts away
 * walls that sit between the camera and the diorama interior. Only triggers a
 * React update when a wall actually crosses a hysteresis threshold.
 */
export function WallVisibilityProvider({
  roomWidth,
  roomDepth,
  wallHeight = 2.8,
  children,
}: WallVisibilityProviderProps) {
  const [visibility, setVisibility] = useState<WallVisibilityMap>(
    DEFAULT_WALL_VISIBILITY,
  );
  const visibilityRef = useRef<WallVisibilityMap>(DEFAULT_WALL_VISIBILITY);

  useFrame(({ camera }) => {
    const prev = visibilityRef.current;
    const next = evaluateWallVisibility(
      camera.position,
      roomWidth,
      roomDepth,
      wallHeight,
      prev,
    );
    if (next !== prev) {
      visibilityRef.current = next;
      setVisibility(next);
    }
  });

  return (
    <WallVisibilityContext.Provider value={visibility}>
      {children}
    </WallVisibilityContext.Provider>
  );
}

export function useWallVisibility(): WallVisibilityMap {
  return useContext(WallVisibilityContext);
}
