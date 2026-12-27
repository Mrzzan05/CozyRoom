import { memo, useEffect, useMemo, useRef } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import {
  findRemainingMaskCentroid,
  hasActionableSurfaceTargetAt,
  type RoomDefinition,
  type SurfaceDefinition,
  type SurfaceId,
  type ToolId,
  type UnfinishedMaskCluster,
} from '../core';
import { useGameStore } from '../store/useGameStore';
import {
  mergeColoredGeometries,
  type ColoredGeometryPart,
} from './geometryBatch';
import { useWallVisibility } from './cutawayContext';
import {
  surfaceUvToWorldPoint,
  worldPointToSurfaceUv,
} from './surfaceCoords';
import {
  STROKE_CONFIRM_PX,
  isWithinTapSlop,
  type TouchArbitrator,
} from './touchArbitration';
import type { WallSurfaceId } from './windowLayout';

// Physical brush radii in world meters — matched 1-to-1 between 3D reticle and core stamping.
const MOP_RADIUS_METERS = 0.26;
const ROLLER_RADIUS_METERS = 0.26;
const HIT_OFFSET_METERS = 0.009;
const WALL_RETICLE_OFFSET_METERS = 0.017;
// Floor reticle clears woven rug top (0.026m) so the sponge indicator never vanishes under rugs.
const FLOOR_RETICLE_OFFSET_METERS = 0.032;
const NO_RAYCAST = () => false;

interface SurfaceBrushLayerProps {
  readonly room: RoomDefinition;
  readonly touchArbitrator: TouchArbitrator;
}

interface ActiveStrokeState {
  tool: 'mop_sponge' | 'paint_roller';
  surfaceId: SurfaceId;
  pointerId: number;
  lastU: number;
  lastV: number;
}

interface PendingStrokeState {
  readonly tool: 'mop_sponge' | 'paint_roller';
  readonly surfaceId: SurfaceId;
  readonly pointerId: number;
  readonly startX: number;
  readonly startY: number;
  readonly startU: number;
  readonly startV: number;
  readonly radiusUv: number;
  readonly radiusMeters: number;
  readonly reticleColor: string;
}

interface PendingFloorDeselectState {
  readonly pointerId: number;
  readonly startX: number;
  readonly startY: number;
}

function getSurfaceRotation(
  surfaceId: SurfaceId,
): readonly [number, number, number] {
  switch (surfaceId) {
    case 'floor':
      return [-Math.PI / 2, 0, 0];
    case 'wall_north':
      return [0, 0, 0];
    case 'wall_south':
      return [0, Math.PI, 0];
    case 'wall_west':
      return [0, Math.PI / 2, 0];
    case 'wall_east':
      return [0, -Math.PI / 2, 0];
  }
}

function isSurfaceEligibleForTool(
  surface: SurfaceDefinition | undefined,
  tool: ToolId,
): boolean {
  if (!surface) {
    return false;
  }
  if (tool === 'mop_sponge') {
    return surface.cleanable;
  }
  if (tool === 'paint_roller') {
    return surface.paintable;
  }
  return false;
}

function getSurfaceMaxSpanMeters(
  surfaceId: SurfaceId,
  roomWidth: number,
  roomDepth: number,
  wallHeight: number,
): number {
  switch (surfaceId) {
    case 'floor':
      return Math.max(roomWidth, roomDepth);
    case 'wall_north':
    case 'wall_south':
      return Math.max(roomWidth, wallHeight);
    case 'wall_west':
    case 'wall_east':
      return Math.max(roomDepth, wallHeight);
  }
}

/**
 * Gentle warm golden firefly beacon pulsing softly over an unfinished stain or
 * unpainted wall patch when the player requests a hint (zero allocations in useFrame).
 */
function SurfaceHintBeacon({
  cluster,
  room,
  activeUntilMs,
  visible,
  onExpired,
}: {
  readonly cluster: UnfinishedMaskCluster;
  readonly room: RoomDefinition;
  readonly activeUntilMs: number;
  readonly visible: boolean;
  readonly onExpired: () => void;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const ringRef = useRef<THREE.Mesh>(null);
  const ringMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const coreRef = useRef<THREE.Mesh>(null);
  const coreMatRef = useRef<THREE.MeshStandardMaterial>(null);

  const worldPos = useMemo(
    () =>
      surfaceUvToWorldPoint(
        cluster.surfaceId,
        cluster.surfaceU,
        cluster.surfaceV,
        room,
        0.028,
      ),
    [cluster.surfaceId, cluster.surfaceU, cluster.surfaceV, room],
  );
  const rot = getSurfaceRotation(cluster.surfaceId);

  useFrame(({ clock }) => {
    const group = groupRef.current;
    if (!group) {
      return;
    }
    const remainingMs = activeUntilMs - Date.now();
    if (remainingMs <= 0) {
      group.visible = false;
      onExpired();
      return;
    }
    if (!visible) {
      group.visible = false;
      return;
    }

    group.visible = true;
    const t = clock.elapsedTime;
    const fadeOut = Math.min(1, remainingMs / 1100);
    const pulse = (t * 1.15) % 1;

    if (ringRef.current && ringMatRef.current) {
      const s = 0.65 + pulse * 1.15;
      ringRef.current.scale.set(s, s, 1);
      ringMatRef.current.opacity = (1 - pulse) * 0.85 * fadeOut;
    }
    if (coreRef.current && coreMatRef.current) {
      coreRef.current.position.z = 0.045 + Math.sin(t * 4.2) * 0.025;
      coreRef.current.rotation.z = t * 1.8;
      coreRef.current.rotation.x = t * 1.2;
      const coreScale = (0.85 + Math.sin(t * 5.0) * 0.15) * fadeOut;
      coreRef.current.scale.setScalar(Math.max(0.01, coreScale));
      coreMatRef.current.opacity = 0.92 * fadeOut;
    }
  });

  return (
    <group
      ref={groupRef}
      visible={false}
      position={[worldPos[0], worldPos[1], worldPos[2]]}
      rotation={[rot[0], rot[1], rot[2]]}
    >
      <mesh ref={ringRef} raycast={NO_RAYCAST}>
        <ringGeometry args={[0.12, 0.165, 28]} />
        <meshBasicMaterial
          ref={ringMatRef}
          color="#FDE68A"
          transparent
          opacity={0.8}
          depthWrite={false}
          side={THREE.DoubleSide}
          blending={THREE.AdditiveBlending}
        />
      </mesh>
      <mesh ref={coreRef} position={[0, 0, 0.045]} raycast={NO_RAYCAST}>
        <octahedronGeometry args={[0.045, 0]} />
        <meshStandardMaterial
          ref={coreMatRef}
          color="#FFFBEB"
          emissive="#FBBF24"
          emissiveIntensity={2.2}
          transparent
          opacity={0.92}
          depthWrite={false}
        />
      </mesh>
    </group>
  );
}

/**
 * Handles data-driven touch/mouse scrubbing (`cleanable`) and rolling (`paintable`),
 * Priority-3 vs Priority-4 camera fallthrough on clean floor and window glass,
 * auto-expiring hint firefly beacons, and tactile 3D floating tool reticles.
 */
export const SurfaceBrushLayer = memo(function SurfaceBrushLayer({
  room,
  touchArbitrator,
}: SurfaceBrushLayerProps) {
  const activeTool = useGameStore((s) => s.session.activeTool);
  const activePaintColor = useGameStore((s) => s.session.activePaintColor);
  const masks = useGameStore((s) => s.session.masks);
  const maskVersions = useGameStore((s) => s.maskVersions);
  const hintActiveUntilMs = useGameStore((s) => s.hintActiveUntilMs);
  const isShowcaseMode = useGameStore((s) => s.isShowcaseMode);
  const beginStroke = useGameStore((s) => s.beginStroke);
  const strokeSurface = useGameStore((s) => s.strokeSurface);
  const commitStroke = useGameStore((s) => s.commitStroke);
  const selectEntity = useGameStore((s) => s.selectEntity);
  const clearSurfaceHint = useGameStore((s) => s.clearSurfaceHint);

  const visibleWalls = useWallVisibility();
  const activeStrokeRef = useRef<ActiveStrokeState | null>(null);
  const pendingStrokeRef = useRef<PendingStrokeState | null>(null);
  const pendingFloorDeselectRef = useRef<PendingFloorDeselectState | null>(null);
  const reticleRef = useRef<THREE.Group>(null);
  const toolAnimRef = useRef<THREE.Group>(null);
  const rollerCylinderRef = useRef<THREE.Mesh>(null);
  const reticleMatRef = useRef<THREE.MeshBasicMaterial>(null);

  const roomWidth = room.gridWidth * room.cellSizeMeters;
  const roomDepth = room.gridDepth * room.cellSizeMeters;
  const wallHeight = room.wallHeightMeters;

  const surfaceById = useMemo(() => {
    const map = new Map<SurfaceId, SurfaceDefinition>();
    for (const surface of room.surfaces) {
      map.set(surface.id, surface);
    }
    return map;
  }, [room.surfaces]);

  const floorSurface = surfaceById.get('floor');

  // Build hit-planes for ALL walls that are either cleanable or paintable (zero hardcoded floor/wall routing).
  const interactiveWalls = useMemo(() => {
    const walls: Array<{
      id: WallSurfaceId;
      surface: SurfaceDefinition;
      position: readonly [number, number, number];
      rotation: readonly [number, number, number];
      width: number;
      height: number;
    }> = [];

    for (const surface of room.surfaces) {
      if (surface.id === 'floor' || (!surface.cleanable && !surface.paintable)) {
        continue;
      }
      const wallId: WallSurfaceId = surface.id;

      switch (wallId) {
        case 'wall_north':
          walls.push({
            id: wallId,
            surface,
            position: [roomWidth * 0.5, wallHeight * 0.5, HIT_OFFSET_METERS],
            rotation: [0, 0, 0],
            width: roomWidth,
            height: wallHeight,
          });
          break;
        case 'wall_south':
          walls.push({
            id: wallId,
            surface,
            position: [
              roomWidth * 0.5,
              wallHeight * 0.5,
              roomDepth - HIT_OFFSET_METERS,
            ],
            rotation: [0, Math.PI, 0],
            width: roomWidth,
            height: wallHeight,
          });
          break;
        case 'wall_west':
          walls.push({
            id: wallId,
            surface,
            position: [HIT_OFFSET_METERS, wallHeight * 0.5, roomDepth * 0.5],
            rotation: [0, Math.PI / 2, 0],
            width: roomDepth,
            height: wallHeight,
          });
          break;
        case 'wall_east':
          walls.push({
            id: wallId,
            surface,
            position: [
              roomWidth - HIT_OFFSET_METERS,
              wallHeight * 0.5,
              roomDepth * 0.5,
            ],
            rotation: [0, -Math.PI / 2, 0],
            width: roomDepth,
            height: wallHeight,
          });
          break;
      }
    }

    return walls;
  }, [room.surfaces, roomWidth, roomDepth, wallHeight]);

  // Global release/cancel safety net + synchronous multi-touch override.
  useEffect(() => {
    const cancelAllPendingAndActive = () => {
      pendingStrokeRef.current = null;
      pendingFloorDeselectRef.current = null;
      if (activeStrokeRef.current !== null) {
        activeStrokeRef.current = null;
        commitStroke();
      }
      touchArbitrator.unlockOrbit('brush');
      if (reticleRef.current) {
        reticleRef.current.visible = false;
      }
    };

    const handlePointerMove = (event: PointerEvent) => {
      const pendingDeselect = pendingFloorDeselectRef.current;
      if (
        pendingDeselect !== null &&
        pendingDeselect.pointerId === event.pointerId &&
        !isWithinTapSlop(
          pendingDeselect.startX,
          pendingDeselect.startY,
          event.clientX,
          event.clientY,
        )
      ) {
        pendingFloorDeselectRef.current = null;
      }
    };

    const handlePointerUp = (event: PointerEvent) => {
      const pendingDeselect = pendingFloorDeselectRef.current;
      if (
        pendingDeselect !== null &&
        pendingDeselect.pointerId === event.pointerId
      ) {
        pendingFloorDeselectRef.current = null;
        if (
          !touchArbitrator.didGestureHaveMultiTouch() &&
          isWithinTapSlop(
            pendingDeselect.startX,
            pendingDeselect.startY,
            event.clientX,
            event.clientY,
          ) &&
          useGameStore.getState().selectedEntityId !== null
        ) {
          selectEntity(null);
        }
      }

      const pendingStroke = pendingStrokeRef.current;
      if (
        pendingStroke !== null &&
        pendingStroke.pointerId === event.pointerId
      ) {
        pendingStrokeRef.current = null;
        if (
          !touchArbitrator.didGestureHaveMultiTouch() &&
          isWithinTapSlop(
            pendingStroke.startX,
            pendingStroke.startY,
            event.clientX,
            event.clientY,
          )
        ) {
          // Deliberate single-finger tap/dab on a dirty stain or paintable wall patch.
          beginStroke();
          strokeSurface({
            tool: pendingStroke.tool,
            surfaceId: pendingStroke.surfaceId,
            fromU: pendingStroke.startU,
            fromV: pendingStroke.startV,
            toU: pendingStroke.startU,
            toV: pendingStroke.startV,
            radiusUv: pendingStroke.radiusUv,
            radiusMeters: pendingStroke.radiusMeters,
          });
          commitStroke();
        }
        touchArbitrator.unlockOrbit('brush');
      }

      if (
        activeStrokeRef.current !== null &&
        activeStrokeRef.current.pointerId === event.pointerId
      ) {
        activeStrokeRef.current = null;
        commitStroke();
        touchArbitrator.unlockOrbit('brush');
      }

      if (event.pointerType !== 'mouse' && reticleRef.current) {
        reticleRef.current.visible = false;
      }
    };

    const handlePointerCancel = () => {
      cancelAllPendingAndActive();
    };

    const unsubscribeMultiTouch = touchArbitrator.subscribeMultiTouchCancel(
      cancelAllPendingAndActive,
    );

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerCancel);

    return () => {
      unsubscribeMultiTouch();
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerCancel);
      cancelAllPendingAndActive();
    };
  }, [
    touchArbitrator,
    beginStroke,
    strokeSurface,
    commitStroke,
    selectEntity,
  ]);

  // Hide reticle cleanly when switching away from brush tools or entering showcase mode.
  useEffect(() => {
    if (
      isShowcaseMode ||
      (activeTool !== 'mop_sponge' && activeTool !== 'paint_roller')
    ) {
      if (reticleRef.current) {
        reticleRef.current.visible = false;
      }
    }
    pendingStrokeRef.current = null;
    pendingFloorDeselectRef.current = null;
    if (activeStrokeRef.current !== null) {
      activeStrokeRef.current = null;
      commitStroke();
    }
    touchArbitrator.unlockOrbit('brush');
  }, [activeTool, isShowcaseMode, commitStroke, touchArbitrator]);

  // Tactile 3D scrubbing/rolling micro-animation (zero allocations per frame).
  useFrame(({ clock }, rawDelta) => {
    const toolGroup = toolAnimRef.current;
    if (!toolGroup || !reticleRef.current?.visible) {
      return;
    }
    const isActive =
      activeStrokeRef.current !== null || pendingStrokeRef.current !== null;
    const t = clock.elapsedTime;
    const delta = Math.min(rawDelta, 0.05);

    if (activeTool === 'mop_sponge') {
      const targetZ = isActive ? 0.032 : 0.09;
      toolGroup.position.z +=
        (targetZ - toolGroup.position.z) * Math.min(1, delta * 18);
      toolGroup.rotation.z = isActive
        ? Math.sin(t * 22) * 0.22
        : Math.sin(t * 2.5) * 0.05;
      toolGroup.position.x = isActive ? Math.cos(t * 22) * 0.025 : 0;
    } else if (activeTool === 'paint_roller') {
      const targetZ = isActive ? 0.035 : 0.095;
      toolGroup.position.z +=
        (targetZ - toolGroup.position.z) * Math.min(1, delta * 18);
      toolGroup.rotation.z = isActive ? Math.sin(t * 10) * 0.06 : 0;
      if (rollerCylinderRef.current && isActive) {
        rollerCylinderRef.current.rotation.x += delta * 14;
      }
    }
  });

  const positionReticle = (
    surfaceId: SurfaceId,
    u: number,
    v: number,
    colorHex: string,
  ) => {
    const reticle = reticleRef.current;
    if (!reticle) {
      return;
    }
    const worldPos = surfaceUvToWorldPoint(
      surfaceId,
      u,
      v,
      room,
      surfaceId === 'floor'
        ? FLOOR_RETICLE_OFFSET_METERS
        : WALL_RETICLE_OFFSET_METERS,
    );
    const rot = getSurfaceRotation(surfaceId);
    reticle.position.set(worldPos[0], worldPos[1], worldPos[2]);
    reticle.rotation.set(rot[0], rot[1], rot[2]);
    reticle.visible = true;
    if (reticleMatRef.current) {
      reticleMatRef.current.color.set(colorHex);
    }
  };

  const hideReticle = () => {
    if (
      reticleRef.current &&
      activeStrokeRef.current === null &&
      pendingStrokeRef.current === null
    ) {
      reticleRef.current.visible = false;
    }
  };

  const handleSurfacePointerDown = (
    surfaceId: SurfaceId,
    e: ThreeEvent<PointerEvent>,
  ) => {
    if (
      isShowcaseMode ||
      activeTool === 'orbit' ||
      touchArbitrator.activePointerCount >= 2 ||
      (e.pointerType === 'mouse' && e.button !== 0)
    ) {
      return;
    }

    // In Hand mode, only deselect furniture on a clean tap — dragging to orbit keeps selection!
    if (activeTool === 'hand' && surfaceId === 'floor') {
      pendingFloorDeselectRef.current = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
      };
      return;
    }

    if (activeTool !== 'mop_sponge' && activeTool !== 'paint_roller') {
      return;
    }

    const surface = surfaceById.get(surfaceId);
    if (!isSurfaceEligibleForTool(surface, activeTool)) {
      return;
    }

    const { u, v } = worldPointToSurfaceUv(surfaceId, e.point, room);
    const radiusMeters =
      activeTool === 'mop_sponge' ? MOP_RADIUS_METERS : ROLLER_RADIUS_METERS;

    // Touch Priority 3 vs 4: only intercept & lock camera orbit if pointer hits an actionable
    // dirty/paintable region; clean floor and window glass fall straight through to OrbitControls!
    const isActionable = hasActionableSurfaceTargetAt(
      useGameStore.getState().session,
      {
        tool: activeTool,
        surfaceId,
        u,
        v,
        radiusMeters,
      },
    );
    if (!isActionable) {
      if (e.pointerType !== 'mouse') {
        hideReticle();
      }
      return;
    }

    e.stopPropagation();

    if (!touchArbitrator.lockOrbit('brush', e.pointerType)) {
      return;
    }

    const maxSpan = getSurfaceMaxSpanMeters(
      surfaceId,
      roomWidth,
      roomDepth,
      wallHeight,
    );
    const radiusUv = radiusMeters / Math.max(0.01, maxSpan);
    const reticleColor =
      activeTool === 'mop_sponge' ? '#FEF3C7' : activePaintColor;

    positionReticle(surfaceId, u, v, reticleColor);

    if (e.pointerType === 'mouse') {
      beginStroke();
      activeStrokeRef.current = {
        tool: activeTool,
        surfaceId,
        pointerId: e.pointerId,
        lastU: u,
        lastV: v,
      };
      strokeSurface({
        tool: activeTool,
        surfaceId,
        fromU: u,
        fromV: v,
        toU: u,
        toV: v,
        radiusUv,
        radiusMeters,
      });
    } else {
      // Touch disambiguation: defer core mutation until 1-finger movement >= STROKE_CONFIRM_PX
      // or clean tap release so starting a 2-finger pinch never leaves an accidental dot!
      pendingStrokeRef.current = {
        tool: activeTool,
        surfaceId,
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        startU: u,
        startV: v,
        radiusUv,
        radiusMeters,
        reticleColor,
      };
    }
  };

  const handleSurfacePointerMove = (
    surfaceId: SurfaceId,
    e: ThreeEvent<PointerEvent>,
  ) => {
    if (isShowcaseMode) {
      return;
    }
    if (activeTool !== 'mop_sponge' && activeTool !== 'paint_roller') {
      return;
    }
    const surface = surfaceById.get(surfaceId);
    if (!isSurfaceEligibleForTool(surface, activeTool)) {
      return;
    }

    if (touchArbitrator.activePointerCount >= 2) {
      return;
    }

    const pending = pendingStrokeRef.current;
    const isPendingMatch =
      pending !== null &&
      pending.surfaceId === surfaceId &&
      pending.pointerId === e.pointerId;

    const active = activeStrokeRef.current;
    const isActiveMatch =
      active !== null &&
      active.surfaceId === surfaceId &&
      active.pointerId === e.pointerId;

    // On touchscreens, never pop up a lingering hover reticle when orbiting without an active stroke.
    if (!isPendingMatch && !isActiveMatch && e.pointerType !== 'mouse') {
      return;
    }

    const { u, v } = worldPointToSurfaceUv(surfaceId, e.point, room);
    const reticleColor =
      activeTool === 'mop_sponge' ? '#FEF3C7' : activePaintColor;
    positionReticle(surfaceId, u, v, reticleColor);

    if (isPendingMatch) {
      e.stopPropagation();
      const movedPx = Math.hypot(
        e.clientX - pending.startX,
        e.clientY - pending.startY,
      );
      if (movedPx < STROKE_CONFIRM_PX) {
        return;
      }
      pendingStrokeRef.current = null;
      beginStroke();
      activeStrokeRef.current = {
        tool: pending.tool,
        surfaceId: pending.surfaceId,
        pointerId: pending.pointerId,
        lastU: u,
        lastV: v,
      };
      strokeSurface({
        tool: pending.tool,
        surfaceId: pending.surfaceId,
        fromU: pending.startU,
        fromV: pending.startV,
        toU: u,
        toV: v,
        radiusUv: pending.radiusUv,
        radiusMeters: pending.radiusMeters,
      });
      return;
    }

    if (!isActiveMatch) {
      return;
    }

    e.stopPropagation();

    const radiusMeters =
      active.tool === 'mop_sponge' ? MOP_RADIUS_METERS : ROLLER_RADIUS_METERS;
    const maxSpan = getSurfaceMaxSpanMeters(
      surfaceId,
      roomWidth,
      roomDepth,
      wallHeight,
    );
    const radiusUv = radiusMeters / Math.max(0.01, maxSpan);

    strokeSurface({
      tool: active.tool,
      surfaceId,
      fromU: active.lastU,
      fromV: active.lastV,
      toU: u,
      toV: v,
      radiusUv,
      radiusMeters,
    });
    active.lastU = u;
    active.lastV = v;
  };

  const reticleRadius =
    activeTool === 'mop_sponge' ? MOP_RADIUS_METERS : ROLLER_RADIUS_METERS;

  // Merge static sponge head (4 -> 1 draw call) and paint roller handle/wire frame (3 -> 1 draw call).
  const toolHeadGeometries = useMemo(() => {
    const spongeParts: ColoredGeometryPart[] = [
      {
        geometry: new THREE.BoxGeometry(0.24, 0.14, 0.05),
        position: [0, 0, 0.025],
        color: '#F2CC66',
      },
      {
        geometry: new THREE.BoxGeometry(0.245, 0.145, 0.02),
        position: [0, 0, 0.06],
        color: '#5A8F63',
      },
      {
        geometry: new THREE.SphereGeometry(0.024, 8, 8),
        position: [-0.08, 0.06, 0.005],
        color: '#FFFFFF',
      },
      {
        geometry: new THREE.SphereGeometry(0.02, 8, 8),
        position: [0.09, -0.05, 0.005],
        color: '#FFFFFF',
      },
    ];
    const rollerFrameParts: ColoredGeometryPart[] = [
      {
        geometry: new THREE.CylinderGeometry(0.006, 0.006, 0.11, 8),
        position: [0.135, -0.05, 0.04],
        color: '#B8C0C8',
      },
      {
        geometry: new THREE.CylinderGeometry(0.006, 0.006, 0.145, 8),
        position: [0.065, -0.105, 0.04],
        rotation: [0, 0, Math.PI / 2],
        color: '#B8C0C8',
      },
      {
        geometry: new THREE.CylinderGeometry(0.017, 0.02, 0.18, 10),
        position: [0, -0.21, 0.04],
        color: '#A87444',
      },
    ];
    return {
      sponge: mergeColoredGeometries(spongeParts),
      rollerFrame: mergeColoredGeometries(rollerFrameParts),
    };
  }, []);

  useEffect(() => {
    return () => {
      toolHeadGeometries.sponge.dispose();
      toolHeadGeometries.rollerFrame.dispose();
    };
  }, [toolHeadGeometries]);

  const floorInteractive =
    !isShowcaseMode &&
    (activeTool === 'hand' || isSurfaceEligibleForTool(floorSurface, activeTool));

  // Recompute unfinished stain/paint hint clusters ONLY while hint window is live (0 scans once expired).
  const hintClusters = useMemo(() => {
    if (
      hintActiveUntilMs <= 0 ||
      hintActiveUntilMs <= Date.now() ||
      isShowcaseMode
    ) {
      return [];
    }
    const preferredKind =
      activeTool === 'mop_sponge'
        ? 'dirt_stain'
        : activeTool === 'paint_roller'
          ? 'wall_paint'
          : null;
    const clusters: UnfinishedMaskCluster[] = [];
    for (const zone of room.cleanableZones) {
      if (!zone.required) {
        continue;
      }
      if (preferredKind !== null && zone.kind !== preferredKind) {
        continue;
      }
      const mask = masks[zone.id];
      if (!mask || mask.isComplete) {
        continue;
      }
      const centroid = findRemainingMaskCentroid(zone, mask);
      if (centroid) {
        clusters.push(centroid);
      }
    }
    return clusters;
  }, [
    hintActiveUntilMs,
    isShowcaseMode,
    activeTool,
    room.cleanableZones,
    masks,
    maskVersions,
  ]);

  return (
    <group name="surface-brush-layer">
      {/* Gentle firefly beacons pointing out unfinished stain/paint spots on request */}
      {hintClusters.map((cluster) => (
        <SurfaceHintBeacon
          key={cluster.zoneId}
          cluster={cluster}
          room={room}
          activeUntilMs={hintActiveUntilMs}
          onExpired={clearSurfaceHint}
          visible={
            cluster.surfaceId === 'floor'
              ? true
              : visibleWalls[cluster.surfaceId]
          }
        />
      ))}

      {/* Floor raycast surface driven by `floor.cleanable` / `floor.paintable` + `hand` deselect */}
      {floorInteractive && (
        <mesh
          name="hit-surface-floor"
          position={[roomWidth * 0.5, HIT_OFFSET_METERS, roomDepth * 0.5]}
          rotation={[-Math.PI / 2, 0, 0]}
          onPointerDown={(e) => handleSurfacePointerDown('floor', e)}
          onPointerMove={(e) => handleSurfacePointerMove('floor', e)}
          onPointerOut={hideReticle}
        >
          <planeGeometry args={[roomWidth, roomDepth]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
      )}

      {/* Visible wall raycast surfaces driven by `surface.cleanable` / `surface.paintable` */}
      {!isShowcaseMode &&
        (activeTool === 'mop_sponge' || activeTool === 'paint_roller') &&
        interactiveWalls.map((wall) =>
          visibleWalls[wall.id] &&
          isSurfaceEligibleForTool(wall.surface, activeTool) ? (
            <mesh
              key={wall.id}
              name={`hit-surface-${wall.id}`}
              position={[
                wall.position[0],
                wall.position[1],
                wall.position[2],
              ]}
              rotation={[
                wall.rotation[0],
                wall.rotation[1],
                wall.rotation[2],
              ]}
              onPointerDown={(e) => handleSurfacePointerDown(wall.id, e)}
              onPointerMove={(e) => handleSurfacePointerMove(wall.id, e)}
              onPointerOut={hideReticle}
            >
              <planeGeometry args={[wall.width, wall.height]} />
              <meshBasicMaterial transparent opacity={0} depthWrite={false} />
            </mesh>
          ) : null,
        )}

      {/* Crisp floating 3D brush reticle + animated tactile sponge/roller head (non-raycastable) */}
      <group ref={reticleRef} visible={false}>
        <mesh raycast={NO_RAYCAST}>
          <ringGeometry args={[reticleRadius * 0.86, reticleRadius, 32]} />
          <meshBasicMaterial
            ref={reticleMatRef}
            color="#FEF3C7"
            transparent
            opacity={0.85}
            depthWrite={false}
            side={THREE.DoubleSide}
          />
        </mesh>
        <mesh raycast={NO_RAYCAST}>
          <circleGeometry args={[reticleRadius * 0.86, 32]} />
          <meshBasicMaterial
            color="#FFFFFF"
            transparent
            opacity={0.14}
            depthWrite={false}
            side={THREE.DoubleSide}
          />
        </mesh>

        <group ref={toolAnimRef} position={[0, 0, 0.08]}>
          {activeTool === 'mop_sponge' && (
            <mesh
              geometry={toolHeadGeometries.sponge}
              castShadow
              raycast={NO_RAYCAST}
            >
              <meshStandardMaterial vertexColors roughness={0.9} />
            </mesh>
          )}

          {activeTool === 'paint_roller' && (
            <group>
              {/* Swatch-tinted plush paint roller sleeve */}
              <mesh
                ref={rollerCylinderRef}
                position={[0, 0, 0.04]}
                rotation={[0, 0, Math.PI / 2]}
                castShadow
                raycast={NO_RAYCAST}
              >
                <cylinderGeometry args={[0.042, 0.042, 0.25, 16]} />
                <meshStandardMaterial
                  color={activePaintColor}
                  roughness={0.85}
                />
              </mesh>
              {/* Batched steel wire frame + warm wooden handle (1 draw call) */}
              <mesh
                geometry={toolHeadGeometries.rollerFrame}
                castShadow
                raycast={NO_RAYCAST}
              >
                <meshStandardMaterial
                  vertexColors
                  roughness={0.6}
                  metalness={0.22}
                />
              </mesh>
            </group>
          )}
        </group>
      </group>
    </group>
  );
});
