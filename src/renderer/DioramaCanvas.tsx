import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
  type MutableRefObject,
} from 'react';
import { OrbitControls } from '@react-three/drei';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { MOOD_LIGHTING_PRESETS } from '../content';
import {
  getRotatedFootprint,
  getSupportElevationMeters,
  gridToWorldCenter,
  type CatalogItem,
  type LightingMood,
  type RoomDefinition,
  type RoomEntitySpawn,
} from '../core';
import {
  registerCanvasSnapshotCapturer,
  useGameStore,
} from '../store/useGameStore';
import { DustMotesLayer } from './DustMotesLayer';
import { LightingRig, type PracticalLightSource } from './LightingRig';
import { ParticleFxLayer } from './ParticleFxLayer';
import { RoomEntities } from './RoomEntities';
import { RoomShell } from './RoomShell';
import { SurfaceBrushLayer } from './SurfaceBrushLayer';
import { SurfaceMaskOverlay } from './SurfaceMaskOverlay';
import {
  MAX_POLAR_ANGLE_RAD,
  MIN_POLAR_ANGLE_RAD,
  clampOrbitTargetWithCamera,
  computeDioramaCameraFraming,
  computeInspectCameraFraming,
  rescaleCameraDistanceForViewport,
} from './cameraRig';
import { WallVisibilityProvider } from './cutawayContext';
import { FurniturePbrProvider } from './furnitureMaterialsContext';
import { markSharedPbrTexturesNeedsUpdate } from './pbrMaterials';
import { getQualityTierConfig } from './qualityPresets';
import { markShellLightmapsNeedsUpdate } from './shellLightmaps';
import { TouchArbitrator } from './touchArbitration';
import { getRoomWindowOpenings } from './windowLayout';

const ALL_MOODS: readonly LightingMood[] = [
  'morning',
  'golden_hour',
  'rainy_night',
];

const INSPECT_MIN_POLAR_RAD = THREE.MathUtils.degToRad(12);
const INSPECT_MAX_POLAR_RAD = THREE.MathUtils.degToRad(84);

// Scratch vectors for zero-allocation camera fly-in & restore transitions
const scratchDesiredPos = new THREE.Vector3();
const scratchDesiredTarget = new THREE.Vector3();

function computeEntityInspectBounds(
  entity: RoomEntitySpawn,
  item: CatalogItem,
  entities: readonly RoomEntitySpawn[],
  catalog: Readonly<Record<string, CatalogItem>>,
  room: RoomDefinition,
): {
  centerX: number;
  baseY: number;
  centerZ: number;
  width: number;
  height: number;
  depth: number;
  rotationDeg: number;
} {
  const roomWidth = room.gridWidth * room.cellSizeMeters;
  const roomDepth = room.gridDepth * room.cellSizeMeters;

  if (
    entity.mountType === 'wall_north' ||
    entity.mountType === 'wall_south' ||
    entity.mountType === 'wall_west' ||
    entity.mountType === 'wall_east'
  ) {
    const span = item.footprint.width * room.cellSizeMeters;
    const baseY = entity.wallElevationMeters ?? 0;
    const h = item.footprint.heightMeters;
    const d = item.footprint.depth * room.cellSizeMeters;
    if (entity.mountType === 'wall_north') {
      return {
        centerX: entity.gridX * room.cellSizeMeters + span * 0.5,
        baseY,
        centerZ: 0.06,
        width: span,
        height: h,
        depth: d,
        rotationDeg: 0,
      };
    }
    if (entity.mountType === 'wall_south') {
      return {
        centerX: entity.gridX * room.cellSizeMeters + span * 0.5,
        baseY,
        centerZ: roomDepth - 0.06,
        width: span,
        height: h,
        depth: d,
        rotationDeg: 180,
      };
    }
    if (entity.mountType === 'wall_west') {
      return {
        centerX: 0.06,
        baseY,
        centerZ: entity.gridZ * room.cellSizeMeters + span * 0.5,
        width: d,
        height: h,
        depth: span,
        rotationDeg: 90,
      };
    }
    return {
      centerX: roomWidth - 0.06,
      baseY,
      centerZ: entity.gridZ * room.cellSizeMeters + span * 0.5,
      width: d,
      height: h,
      depth: span,
      rotationDeg: 270,
    };
  }

  const entitiesById = new Map<string, RoomEntitySpawn>();
  for (const e of entities) {
    entitiesById.set(e.instanceId, e);
  }
  const rotated = getRotatedFootprint(item.footprint, entity.rotation);
  const center = gridToWorldCenter(
    entity.gridX,
    entity.gridZ,
    rotated.width,
    rotated.depth,
    room,
  );
  const baseY = getSupportElevationMeters(entity, entitiesById, catalog);

  return {
    centerX: center.x,
    baseY,
    centerZ: center.z,
    width: rotated.width * room.cellSizeMeters,
    height: item.footprint.heightMeters,
    depth: rotated.depth * room.cellSizeMeters,
    rotationDeg: entity.rotation,
  };
}

const ClampedDioramaControls = memo(function ClampedDioramaControls({
  touchArbitrator,
  room,
  catalog,
  entities,
  cameraResetNonce,
  celebrationSweepNonce,
  reducedMotion,
  inspectedEntityId,
  inspectAutoSpin,
  onControlsActivity,
}: {
  readonly touchArbitrator: TouchArbitrator;
  readonly room: RoomDefinition;
  readonly catalog: Readonly<Record<string, CatalogItem>>;
  readonly entities: readonly RoomEntitySpawn[];
  readonly cameraResetNonce: number;
  readonly celebrationSweepNonce: number;
  readonly reducedMotion: boolean;
  readonly inspectedEntityId: string | null;
  readonly inspectAutoSpin: boolean;
  readonly onControlsActivity: () => void;
}) {
  const controlsRef = useRef<ComponentRef<typeof OrbitControls>>(null);
  const { camera, size, invalidate } = useThree();

  const roomWidth = room.gridWidth * room.cellSizeMeters;
  const roomDepth = room.gridDepth * room.cellSizeMeters;
  const wallHeight = room.wallHeightMeters;
  const roomId = room.id;

  const framing = useMemo(
    () =>
      computeDioramaCameraFraming(
        size.width,
        size.height,
        roomWidth,
        roomDepth,
        wallHeight,
      ),
    [size.width, size.height, roomWidth, roomDepth, wallHeight],
  );

  const inspectFraming = useMemo(() => {
    if (inspectedEntityId === null) {
      return null;
    }
    const entity = entities.find((e) => e.instanceId === inspectedEntityId);
    if (!entity) {
      return null;
    }
    const item = Object.prototype.hasOwnProperty.call(
      catalog,
      entity.catalogItemId,
    )
      ? catalog[entity.catalogItemId]
      : undefined;
    if (!item) {
      return null;
    }
    const bounds = computeEntityInspectBounds(
      entity,
      item,
      entities,
      catalog,
      room,
    );
    return computeInspectCameraFraming(
      bounds.centerX,
      bounds.baseY,
      bounds.centerZ,
      bounds.width,
      bounds.height,
      bounds.depth,
      bounds.rotationDeg,
      size.width,
      size.height,
      framing.fov,
    );
  }, [
    inspectedEntityId,
    entities,
    catalog,
    room,
    size.width,
    size.height,
    framing.fov,
  ]);

  const framingRef = useRef(framing);
  framingRef.current = framing;
  const prevDefaultDistanceRef = useRef<number | null>(null);
  const initializedRoomRef = useRef<string | null>(null);
  const handledResetNonceRef = useRef<number>(cameraResetNonce);
  const handledSweepNonceRef = useRef<number>(celebrationSweepNonce);
  const sweepRemainingSecRef = useRef<number>(0);

  // Smooth fly-in / fly-out camera transition state for Hero Close-Up Inspect Mode
  const savedCameraBeforeInspectRef = useRef<{
    pos: THREE.Vector3;
    target: THREE.Vector3;
  } | null>(null);
  const activeTransitionRef = useRef<{
    targetPos: THREE.Vector3;
    targetLookAt: THREE.Vector3;
  } | null>(null);
  const prevInspectedIdRef = useRef<string | null>(null);

  // Register imperative OrbitControls handle with TouchArbitrator for synchronous multi-touch locking.
  useEffect(() => {
    const controls = controlsRef.current;
    touchArbitrator.registerOrbitControls(controls);
    return () => {
      touchArbitrator.registerOrbitControls(null);
    };
  }, [touchArbitrator]);

  // Reset camera target + vantage cleanly ONLY on initial mount, room switch, or explicit Recenter Camera.
  useEffect(() => {
    const controls = controlsRef.current;
    if (!controls) {
      return;
    }

    const f = framingRef.current;
    const isInitialOrRoomSwitch = initializedRoomRef.current !== roomId;
    const isExplicitReset = handledResetNonceRef.current !== cameraResetNonce;

    if (!isInitialOrRoomSwitch && !isExplicitReset) {
      return;
    }

    initializedRoomRef.current = roomId;
    handledResetNonceRef.current = cameraResetNonce;
    prevDefaultDistanceRef.current = f.defaultDistance;
    activeTransitionRef.current = null;
    savedCameraBeforeInspectRef.current = null;

    if (camera instanceof THREE.PerspectiveCamera) {
      camera.fov = f.fov;
      camera.updateProjectionMatrix();
    }
    controls.target.set(
      f.defaultTarget[0],
      f.defaultTarget[1],
      f.defaultTarget[2],
    );
    camera.position.set(
      f.defaultPosition[0],
      f.defaultPosition[1],
      f.defaultPosition[2],
    );
    controls.update();
    onControlsActivity();
  }, [
    camera,
    roomId,
    roomWidth,
    roomDepth,
    wallHeight,
    cameraResetNonce,
    onControlsActivity,
  ]);

  // Smoothly fly into Close-Up Inspect Mode or restore previous diorama vantage on exit.
  useEffect(() => {
    const controls = controlsRef.current;
    if (!controls) {
      return;
    }

    const prevId = prevInspectedIdRef.current;
    prevInspectedIdRef.current = inspectedEntityId;

    if (inspectedEntityId !== null && inspectFraming !== null) {
      if (prevId === null) {
        savedCameraBeforeInspectRef.current = {
          pos: camera.position.clone(),
          target: controls.target.clone(),
        };
      }
      activeTransitionRef.current = {
        targetPos: new THREE.Vector3(
          inspectFraming.position[0],
          inspectFraming.position[1],
          inspectFraming.position[2],
        ),
        targetLookAt: new THREE.Vector3(
          inspectFraming.target[0],
          inspectFraming.target[1],
          inspectFraming.target[2],
        ),
      };
      onControlsActivity();
    } else if (prevId !== null && inspectedEntityId === null) {
      const saved = savedCameraBeforeInspectRef.current;
      savedCameraBeforeInspectRef.current = null;
      const f = framingRef.current;
      activeTransitionRef.current = {
        targetPos: saved
          ? saved.pos
          : new THREE.Vector3(
              f.defaultPosition[0],
              f.defaultPosition[1],
              f.defaultPosition[2],
            ),
        targetLookAt: saved
          ? saved.target
          : new THREE.Vector3(
              f.defaultTarget[0],
              f.defaultTarget[1],
              f.defaultTarget[2],
            ),
      };
      onControlsActivity();
    }
  }, [inspectedEntityId, inspectFraming, camera, onControlsActivity]);

  // Dynamically adapt FOV and viewing distance on Portrait <-> Landscape orientation changes.
  useEffect(() => {
    const controls = controlsRef.current;
    if (
      !controls ||
      initializedRoomRef.current !== roomId ||
      inspectedEntityId !== null
    ) {
      return;
    }

    if (
      camera instanceof THREE.PerspectiveCamera &&
      camera.fov !== framing.fov
    ) {
      camera.fov = framing.fov;
      camera.updateProjectionMatrix();
    }

    const prevDist = prevDefaultDistanceRef.current;
    if (
      prevDist !== null &&
      Math.abs(prevDist - framing.defaultDistance) > 0.01
    ) {
      rescaleCameraDistanceForViewport(
        camera.position,
        controls.target,
        prevDist,
        framing.defaultDistance,
        framing.minDistance,
        framing.maxDistance,
      );
      clampOrbitTargetWithCamera(
        controls.target,
        camera.position,
        roomWidth,
        roomDepth,
        wallHeight,
      );
      controls.update();
    }
    prevDefaultDistanceRef.current = framing.defaultDistance;
    // WebGL clears the drawing buffer on canvas resize; wake + invalidate immediately so
    // Portrait <-> Landscape flips or split-screen resizes never flash a blank frame in IDLE mode.
    onControlsActivity();
    invalidate();
  }, [
    camera,
    framing,
    size.width,
    size.height,
    roomId,
    roomWidth,
    roomDepth,
    wallHeight,
    inspectedEntityId,
    onControlsActivity,
    invalidate,
  ]);

  // Gentle celebratory camera showcase glide when a room hits 100% (disabled under reducedMotion).
  useEffect(() => {
    if (celebrationSweepNonce === handledSweepNonceRef.current) {
      return;
    }
    handledSweepNonceRef.current = celebrationSweepNonce;
    if (reducedMotion || inspectedEntityId !== null) {
      return;
    }
    const f = framingRef.current;
    activeTransitionRef.current = {
      targetPos: new THREE.Vector3(
        f.defaultPosition[0],
        f.defaultPosition[1],
        f.defaultPosition[2],
      ),
      targetLookAt: new THREE.Vector3(
        f.defaultTarget[0],
        f.defaultTarget[1],
        f.defaultTarget[2],
      ),
    };
    sweepRemainingSecRef.current = 2.6;
    onControlsActivity();
  }, [
    celebrationSweepNonce,
    reducedMotion,
    inspectedEntityId,
    onControlsActivity,
  ]);

  // Smooth zero-allocation camera transition & celebration sweep stepper (yields immediately on touch).
  useFrame((_, rawDelta) => {
    const controls = controlsRef.current;
    if (!controls) {
      return;
    }
    const dt = Math.min(rawDelta, 0.05);
    const transition = activeTransitionRef.current;
    if (transition) {
      const alpha = 1 - Math.exp(-dt * 9.5);
      scratchDesiredPos.copy(transition.targetPos);
      scratchDesiredTarget.copy(transition.targetLookAt);

      camera.position.lerp(scratchDesiredPos, alpha);
      controls.target.lerp(scratchDesiredTarget, alpha);
      controls.update();

      if (
        camera.position.distanceToSquared(scratchDesiredPos) < 0.0002 &&
        controls.target.distanceToSquared(scratchDesiredTarget) < 0.0002
      ) {
        camera.position.copy(scratchDesiredPos);
        controls.target.copy(scratchDesiredTarget);
        controls.update();
        activeTransitionRef.current = null;
      }
      return;
    }

    if (sweepRemainingSecRef.current > 0) {
      sweepRemainingSecRef.current = Math.max(
        0,
        sweepRemainingSecRef.current - dt,
      );
      const offsetX = camera.position.x - controls.target.x;
      const offsetZ = camera.position.z - controls.target.z;
      const angle = dt * 0.42;
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);
      camera.position.x = controls.target.x + offsetX * cosA - offsetZ * sinA;
      camera.position.z = controls.target.z + offsetX * sinA + offsetZ * cosA;
      controls.update();
    }
  });

  const handleControlsStart = useCallback(() => {
    // Player took direct manual touch/mouse orbit -> cancel any active fly-in or sweep immediately!
    activeTransitionRef.current = null;
    sweepRemainingSecRef.current = 0;
    onControlsActivity();
  }, [onControlsActivity]);

  const handleControlsChange = useCallback(() => {
    const controls = controlsRef.current;
    if (!controls) {
      return;
    }
    if (inspectedEntityId === null && activeTransitionRef.current === null) {
      clampOrbitTargetWithCamera(
        controls.target,
        camera.position,
        roomWidth,
        roomDepth,
        wallHeight,
      );
    }
    onControlsActivity();
  }, [
    camera,
    roomWidth,
    roomDepth,
    wallHeight,
    inspectedEntityId,
    onControlsActivity,
  ]);

  const isInspecting = inspectedEntityId !== null && inspectFraming !== null;

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.08}
      minPolarAngle={isInspecting ? INSPECT_MIN_POLAR_RAD : MIN_POLAR_ANGLE_RAD}
      maxPolarAngle={isInspecting ? INSPECT_MAX_POLAR_RAD : MAX_POLAR_ANGLE_RAD}
      minDistance={isInspecting ? inspectFraming.minDistance : framing.minDistance}
      maxDistance={isInspecting ? inspectFraming.maxDistance : framing.maxDistance}
      enablePan={!isInspecting}
      screenSpacePanning
      panSpeed={0.75}
      autoRotate={isInspecting && inspectAutoSpin}
      autoRotateSpeed={1.85}
      onStart={handleControlsStart}
      onChange={handleControlsChange}
    />
  );
});

/**
 * Adaptive demand-driven render loop:
 * - Full native refresh rate while interacting, orbiting, scrubbing, inspecting, or animating FX
 * - Smooth throttled idle cadence (`15–24 FPS` per quality tier, `8 FPS` on reduced motion) when static
 * - Strictly 0 GPU frame submissions when Capacitor app is backgrounded (`!isAppActive`)
 */
const AdaptiveRenderLoop = memo(function AdaptiveRenderLoop({
  isAppActive,
  idleFps,
  reducedMotion,
  forceActive,
  activeUntilRef,
  isIdleThrottledRef,
}: {
  readonly isAppActive: boolean;
  readonly idleFps: number;
  readonly reducedMotion: boolean;
  readonly forceActive: boolean;
  readonly activeUntilRef: MutableRefObject<number>;
  readonly isIdleThrottledRef: MutableRefObject<boolean>;
}) {
  const { invalidate } = useThree();

  useEffect(() => {
    if (!isAppActive) {
      isIdleThrottledRef.current = true;
      return;
    }

    let rafId = 0;
    let lastDrawMs = 0;
    const effectiveIdleFps = Math.max(6, reducedMotion ? Math.min(8, idleFps) : idleFps);
    const idleIntervalMs = 1000 / effectiveIdleFps;

    const tick = (nowMs: number) => {
      const isActiveWindow = forceActive || nowMs < activeUntilRef.current;
      if (isActiveWindow) {
        isIdleThrottledRef.current = false;
        lastDrawMs = nowMs;
        invalidate();
      } else {
        isIdleThrottledRef.current = true;
        if (nowMs - lastDrawMs >= idleIntervalMs) {
          lastDrawMs = nowMs;
          invalidate();
        }
      }
      rafId = window.requestAnimationFrame(tick);
    };

    invalidate();
    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [
    isAppActive,
    idleFps,
    reducedMotion,
    forceActive,
    invalidate,
    activeUntilRef,
    isIdleThrottledRef,
  ]);

  return null;
});

/**
 * Lightweight live performance telemetry reporter (active ONLY when user enables
 * Performance HUD in Settings — zero React churn or per-frame allocations).
 */
const PerfMonitorReporter = memo(function PerfMonitorReporter({
  enabled,
  isIdleThrottledRef,
}: {
  readonly enabled: boolean;
  readonly isIdleThrottledRef: MutableRefObject<boolean>;
}) {
  const { gl } = useThree();
  const updatePerfStats = useGameStore((s) => s.updatePerfStats);
  const sampleRef = useRef({
    frames: 0,
    accumDeltaSec: 0,
    lastFlushMs: 0,
  });

  useFrame((_, rawDelta) => {
    if (!enabled) {
      return;
    }
    const sample = sampleRef.current;
    sample.frames += 1;
    sample.accumDeltaSec += Math.min(rawDelta, 0.25);

    const nowMs = performance.now();
    if (sample.lastFlushMs === 0) {
      sample.lastFlushMs = nowMs;
      return;
    }
    const elapsedMs = nowMs - sample.lastFlushMs;
    if (elapsedMs < 500) {
      return;
    }

    const fps = Math.round((sample.frames * 1000) / Math.max(1, elapsedMs));
    const frameTimeMs =
      Math.round((sample.accumDeltaSec / Math.max(1, sample.frames)) * 10000) /
      10;
    sample.frames = 0;
    sample.accumDeltaSec = 0;
    sample.lastFlushMs = nowMs;

    updatePerfStats({
      fps,
      frameTimeMs,
      drawCalls: gl.info.render.calls,
      triangles: gl.info.render.triangles,
      geometries: gl.info.memory.geometries,
      textures: gl.info.memory.textures,
      dpr: Math.round(gl.getPixelRatio() * 100) / 100,
      isIdleThrottled: isIdleThrottledRef.current,
    });
  });

  return null;
});

/**
 * Isolated store-connected wrapper so high-frequency 60-120 Hz brush mask updates
 * ONLY re-render SurfaceMaskOverlay — never LightingRig, RoomShell, RoomEntities, or Environment!
 */
const ConnectedSurfaceMaskOverlay = memo(function ConnectedSurfaceMaskOverlay({
  room,
  catalog,
  mood,
  windowOpenRatio,
}: {
  readonly room: RoomDefinition;
  readonly catalog: Readonly<Record<string, CatalogItem>>;
  readonly mood: LightingMood;
  readonly windowOpenRatio: number;
}) {
  const masks = useGameStore((s) => s.session.masks);
  const maskVersions = useGameStore((s) => s.maskVersions);
  const surfacePaintColors = useGameStore((s) => s.session.surfacePaintColors);

  return (
    <SurfaceMaskOverlay
      room={room}
      catalog={catalog}
      masks={masks}
      maskVersions={maskVersions}
      surfacePaintColors={surfacePaintColors}
      mood={mood}
      windowOpenRatio={windowOpenRatio}
    />
  );
});

// Phase 2 strict lighting cap: 1 Hemisphere + 1 Directional + 1 pooled Practical = 3 live analytic lights!
const MAX_POOLED_PRACTICAL_LIGHTS = 1;

function collectPracticalLights(
  entities: readonly RoomEntitySpawn[],
  catalog: Readonly<Record<string, CatalogItem>>,
  room: RoomDefinition,
  mood: LightingMood,
): readonly PracticalLightSource[] {
  const isNight = mood === 'rainy_night';
  const isGolden = mood === 'golden_hour';
  const entitiesById = new Map<string, RoomEntitySpawn>();
  for (const e of entities) {
    entitiesById.set(e.instanceId, e);
  }

  const prioritized: Array<{ priority: number; source: PracticalLightSource }> =
    [];

  for (const entity of entities) {
    const item = Object.prototype.hasOwnProperty.call(
      catalog,
      entity.catalogItemId,
    )
      ? catalog[entity.catalogItemId]
      : undefined;
    if (!item) {
      continue;
    }

    const shape = item.visual.shape;
    if (
      shape !== 'floor_lamp' &&
      shape !== 'lamp' &&
      shape !== 'candle_cluster'
    ) {
      continue;
    }

    const rotated = getRotatedFootprint(item.footprint, entity.rotation);
    const center = gridToWorldCenter(
      entity.gridX,
      entity.gridZ,
      rotated.width,
      rotated.depth,
      room,
    );
    const baseY = getSupportElevationMeters(entity, entitiesById, catalog);
    const h = item.footprint.heightMeters;

    if (shape === 'floor_lamp') {
      prioritized.push({
        priority: 3,
        source: {
          position: [center.x, baseY + h - 0.3, center.z + 0.06],
          color: '#FFB961',
          intensity: isNight ? 2.55 : isGolden ? 0.92 : 0.14,
          distance: 5.4,
          flicker: false,
        },
      });
    } else if (shape === 'lamp') {
      prioritized.push({
        priority: 2,
        source: {
          position: [center.x, baseY + h * 0.68, center.z + 0.08],
          color: '#FFBC66',
          intensity: isNight ? 2.25 : isGolden ? 0.78 : 0.12,
          distance: 4.8,
          flicker: false,
        },
      });
    } else {
      prioritized.push({
        priority: 1,
        source: {
          position: [center.x, baseY + 0.2, center.z],
          color: '#FF9D3D',
          intensity: isNight ? 1.45 : isGolden ? 0.68 : 0.22,
          distance: 3.4,
          flicker: true,
        },
      });
    }
  }

  prioritized.sort((a, b) => b.priority - a.priority);
  return prioritized.slice(0, MAX_POOLED_PRACTICAL_LIGHTS).map((p) => p.source);
}

/**
 * Listens for Android WebView WebGL context loss/restoration, calling preventDefault()
 * so the browser can recover the GPU context cleanly and flagging cached PBR & shell
 * lightmap textures for re-upload once restored.
 */
const WebGLContextGuard = memo(function WebGLContextGuard({
  onContextLostChange,
}: {
  readonly onContextLostChange: (lost: boolean) => void;
}) {
  const { gl, scene, camera, invalidate } = useThree();

  useEffect(() => {
    registerCanvasSnapshotCapturer(() => {
      gl.render(scene, camera);
      return gl.domElement;
    });
    return () => {
      registerCanvasSnapshotCapturer(null);
    };
  }, [gl, scene, camera]);

  useEffect(() => {
    const canvas = gl.domElement;
    const handleLost = (event: Event) => {
      event.preventDefault();
      onContextLostChange(true);
    };
    const handleRestored = () => {
      markSharedPbrTexturesNeedsUpdate();
      markShellLightmapsNeedsUpdate();
      onContextLostChange(false);
      invalidate();
    };

    canvas.addEventListener('webglcontextlost', handleLost, false);
    canvas.addEventListener('webglcontextrestored', handleRestored, false);
    return () => {
      canvas.removeEventListener('webglcontextlost', handleLost, false);
      canvas.removeEventListener('webglcontextrestored', handleRestored, false);
    };
  }, [gl, invalidate, onContextLostChange]);

  return null;
});

function DioramaScene({
  touchArbitrator,
  onContextLostChange,
  activeUntilRef,
  isIdleThrottledRef,
  wakeRenderLoop,
}: {
  readonly touchArbitrator: TouchArbitrator;
  readonly onContextLostChange: (lost: boolean) => void;
  readonly activeUntilRef: MutableRefObject<number>;
  readonly isIdleThrottledRef: MutableRefObject<boolean>;
  readonly wakeRenderLoop: (durationMs?: number) => void;
}) {
  const roomDef = useGameStore((s) => s.roomDef);
  const appScreen = useGameStore((s) => s.appScreen);
  const catalog = useGameStore((s) => s.catalog);
  const activeMood = useGameStore((s) => s.session.activeMood);
  const entities = useGameStore((s) => s.session.entities);
  const cameraResetNonce = useGameStore((s) => s.cameraResetNonce);
  const celebrationSweepNonce = useGameStore((s) => s.celebrationSweepNonce);
  const captureBeforeSnapshotIfNeeded = useGameStore(
    (s) => s.captureBeforeSnapshotIfNeeded,
  );
  const qualityTier = useGameStore((s) => s.qualityTier);
  const reducedMotion = useGameStore((s) => s.reducedMotion);
  const showPerfHud = useGameStore((s) => s.showPerfHud);
  const isAppActive = useGameStore((s) => s.isAppActive);
  const inspectedEntityId = useGameStore((s) => s.inspectedEntityId);
  const inspectAutoSpin = useGameStore((s) => s.inspectAutoSpin);
  const fxQueueCount = useGameStore((s) => s.fxQueue.length);
  const hintActiveUntilMs = useGameStore((s) => s.hintActiveUntilMs);

  const qualityConfig = useMemo(
    () => getQualityTierConfig(qualityTier),
    [qualityTier],
  );

  // Wake full-rate render window cleanly whenever room visual state or active screen transitions.
  useEffect(() => {
    wakeRenderLoop(2600);
  }, [
    wakeRenderLoop,
    appScreen,
    roomDef.id,
    activeMood,
    entities,
    cameraResetNonce,
    celebrationSweepNonce,
    qualityTier,
    inspectedEntityId,
    inspectAutoSpin,
    fxQueueCount,
    hintActiveUntilMs,
  ]);

  // Quietly capture a lightweight "Before" room preview once a dusty room settles on screen.
  useEffect(() => {
    const timer = setTimeout(() => {
      captureBeforeSnapshotIfNeeded();
    }, 1100);
    return () => clearTimeout(timer);
  }, [roomDef.id, captureBeforeSnapshotIfNeeded]);

  const roomWidth = roomDef.gridWidth * roomDef.cellSizeMeters;
  const roomDepth = roomDef.gridDepth * roomDef.cellSizeMeters;
  const wallHeight = roomDef.wallHeightMeters;
  const roomCenter = useMemo<readonly [number, number, number]>(
    () => [roomWidth * 0.5, 1.0, roomDepth * 0.5],
    [roomWidth, roomDepth],
  );

  const windowOpenRatio = useMemo(() => {
    const isWindowBlocker = (entity: RoomEntitySpawn): boolean => {
      const item = Object.prototype.hasOwnProperty.call(
        catalog,
        entity.catalogItemId,
      )
        ? catalog[entity.catalogItemId]
        : undefined;
      return (
        item?.category === 'broken_fixture' &&
        entity.mountType === 'wall_north'
      );
    };

    const totalPlanks = roomDef.initialEntities.filter(isWindowBlocker).length;
    if (totalPlanks === 0) {
      return 1;
    }
    const remainingPlanks = entities.filter(isWindowBlocker).length;
    return Math.max(0, Math.min(1, 1 - remainingPlanks / totalPlanks));
  }, [roomDef, catalog, entities]);

  const practicalLights = useMemo(
    () => collectPracticalLights(entities, catalog, roomDef, activeMood),
    [entities, catalog, roomDef, activeMood],
  );

  // Keep full FPS active while auto-spinning inspect view, running FX bursts, or showing hints.
  const forceFullRate =
    inspectAutoSpin || fxQueueCount > 0 || hintActiveUntilMs > 0;

  return (
    <FurniturePbrProvider>
      <WebGLContextGuard onContextLostChange={onContextLostChange} />
      <AdaptiveRenderLoop
        isAppActive={isAppActive}
        idleFps={qualityConfig.idleFps}
        reducedMotion={reducedMotion}
        forceActive={forceFullRate}
        activeUntilRef={activeUntilRef}
        isIdleThrottledRef={isIdleThrottledRef}
      />
      <PerfMonitorReporter
        enabled={showPerfHud}
        isIdleThrottledRef={isIdleThrottledRef}
      />
      <WallVisibilityProvider
        roomWidth={roomWidth}
        roomDepth={roomDepth}
        wallHeight={wallHeight}
      >
        <LightingRig
          mood={activeMood}
          roomWidth={roomWidth}
          roomDepth={roomDepth}
          roomCenter={roomCenter}
          windowOpenRatio={windowOpenRatio}
          shadowMapSize={qualityConfig.shadowMapSize}
          practicalLights={practicalLights}
        />

        <ClampedDioramaControls
          touchArbitrator={touchArbitrator}
          room={roomDef}
          catalog={catalog}
          entities={entities}
          cameraResetNonce={cameraResetNonce}
          celebrationSweepNonce={celebrationSweepNonce}
          reducedMotion={reducedMotion}
          inspectedEntityId={inspectedEntityId}
          inspectAutoSpin={inspectAutoSpin}
          onControlsActivity={wakeRenderLoop}
        />

        <RoomShell
          key={roomDef.id}
          room={roomDef}
          catalog={catalog}
          entities={entities}
          mood={activeMood}
          windowOpenRatio={windowOpenRatio}
        />

        <ConnectedSurfaceMaskOverlay
          key={`masks-${roomDef.id}`}
          room={roomDef}
          catalog={catalog}
          mood={activeMood}
          windowOpenRatio={windowOpenRatio}
        />

        <SurfaceBrushLayer
          room={roomDef}
          touchArbitrator={touchArbitrator}
          wetTrailMaxDecals={qualityConfig.wetTrailMaxDecals}
          reducedMotion={reducedMotion}
          onActiveInteraction={wakeRenderLoop}
        />

        <RoomEntities
          room={roomDef}
          catalog={catalog}
          entities={entities}
          mood={activeMood}
          touchArbitrator={touchArbitrator}
          reducedMotion={reducedMotion}
          onActiveInteraction={wakeRenderLoop}
        />

        <DustMotesLayer
          room={roomDef}
          catalog={catalog}
          mood={activeMood}
          moteCount={qualityConfig.dustMoteCount}
          raindropCount={qualityConfig.raindropCount}
          reducedMotion={reducedMotion}
        />

        <ParticleFxLayer
          particleMultiplier={qualityConfig.particleMultiplier}
          reducedMotion={reducedMotion}
        />
      </WallVisibilityProvider>
    </FurniturePbrProvider>
  );
}

/**
 * Full-viewport touch-safe React Three Fiber diorama canvas over a mood-tuned
 * radial studio backdrop, with synchronous multi-touch pinch/pan/orbit priority
 * arbitration, configurable Quality Tiers, adaptive idle render throttling,
 * in-canvas 360° Hero Inspect Mode, and Android background pause.
 */
export function DioramaCanvas() {
  const activeMood = useGameStore((s) => s.session.activeMood);
  const isAppActive = useGameStore((s) => s.isAppActive);
  const roomDef = useGameStore((s) => s.roomDef);
  const qualityTier = useGameStore((s) => s.qualityTier);
  const commitStroke = useGameStore((s) => s.commitStroke);
  const setOrbitLocked = useGameStore((s) => s.setOrbitLocked);

  const qualityConfig = useMemo(
    () => getQualityTierConfig(qualityTier),
    [qualityTier],
  );

  const containerRef = useRef<HTMLDivElement>(null);
  const [isContextLost, setIsContextLost] = useState(false);
  const handleContextLostChange = useCallback((lost: boolean) => {
    setIsContextLost(lost);
  }, []);

  const activeUntilRef = useRef<number>(
    typeof performance !== 'undefined' ? performance.now() + 2600 : 2600,
  );
  const isIdleThrottledRef = useRef<boolean>(false);

  const wakeRenderLoop = useCallback((durationMs = 1800) => {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const target = now + durationMs;
    if (target > activeUntilRef.current) {
      activeUntilRef.current = target;
    }
  }, []);

  const touchArbitratorRef = useRef<TouchArbitrator | null>(null);
  if (touchArbitratorRef.current === null) {
    touchArbitratorRef.current = new TouchArbitrator({
      onLockChange: setOrbitLocked,
    });
  }
  const touchArbitrator = touchArbitratorRef.current;

  // Centralized capture-phase pointer tracking on the canvas container:
  // Finger #2 runs strictly BEFORE R3F & OrbitControls, synchronously cancelling active
  // tools/pending taps and restoring OrbitControls so pinch-zoom starts on the very first frame.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return;
    }

    const onPointerDown = (e: PointerEvent) => {
      wakeRenderLoop(2000);
      touchArbitrator.handlePointerDown(
        e.pointerId,
        e.pointerType,
        e.clientX,
        e.clientY,
      );
      if (touchArbitrator.activePointerCount >= 2) {
        commitStroke();
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (e.buttons !== 0 || e.pointerType !== 'mouse') {
        wakeRenderLoop(1600);
      }
      touchArbitrator.handlePointerMove(e.pointerId, e.clientX, e.clientY);
    };

    const onPointerRelease = (e: PointerEvent) => {
      wakeRenderLoop(1600);
      touchArbitrator.handlePointerUp(e.pointerId);
    };

    const onWheel = () => {
      wakeRenderLoop(1600);
    };

    const onBlur = () => {
      touchArbitrator.handleBlur();
      commitStroke();
    };

    container.addEventListener('pointerdown', onPointerDown, true);
    container.addEventListener('wheel', onWheel, { passive: true });
    window.addEventListener('pointermove', onPointerMove, true);
    window.addEventListener('pointerup', onPointerRelease, true);
    window.addEventListener('pointercancel', onPointerRelease, true);
    window.addEventListener('blur', onBlur);

    return () => {
      container.removeEventListener('pointerdown', onPointerDown, true);
      container.removeEventListener('wheel', onWheel);
      window.removeEventListener('pointermove', onPointerMove, true);
      window.removeEventListener('pointerup', onPointerRelease, true);
      window.removeEventListener('pointercancel', onPointerRelease, true);
      window.removeEventListener('blur', onBlur);
    };
  }, [touchArbitrator, commitStroke, wakeRenderLoop]);

  // Initial Canvas camera props computed once at mount; ClampedDioramaControls handles
  // subsequent room switches, orientation flips, Inspect Mode, and Recenter Camera imperatively.
  const initialFramingRef = useRef<ReturnType<
    typeof computeDioramaCameraFraming
  > | null>(null);
  if (initialFramingRef.current === null) {
    const w = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const h = typeof window !== 'undefined' ? window.innerHeight : 720;
    initialFramingRef.current = computeDioramaCameraFraming(
      w,
      h,
      roomDef.gridWidth * roomDef.cellSizeMeters,
      roomDef.gridDepth * roomDef.cellSizeMeters,
      roomDef.wallHeightMeters,
    );
  }
  const initialFraming = initialFramingRef.current;

  // Unused helper import guard: getRoomWindowOpenings remains exported for layout utilities.
  void getRoomWindowOpenings;

  return (
    <div
      ref={containerRef}
      className="relative h-full w-full touch-none select-none overflow-hidden"
    >
      {/* Crossfading mood backdrop layers (true 700ms gradient interpolation with zero snap) */}
      {ALL_MOODS.map((moodId) => (
        <div
          key={moodId}
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 transition-opacity duration-700 ease-out ${
            activeMood === moodId ? 'opacity-100' : 'opacity-0'
          }`}
          style={{
            background: MOOD_LIGHTING_PRESETS[moodId].backdropGradient,
          }}
        />
      ))}

      <Canvas
        shadows
        frameloop={isAppActive ? 'demand' : 'never'}
        dpr={[qualityConfig.dpr[0], qualityConfig.dpr[1]]}
        className="relative z-10"
        camera={{
          fov: initialFraming.fov,
          near: 0.08,
          far: 60,
          position: [
            initialFraming.defaultPosition[0],
            initialFraming.defaultPosition[1],
            initialFraming.defaultPosition[2],
          ],
        }}
        gl={{
          alpha: true,
          antialias: true,
          powerPreference: 'high-performance',
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.08,
        }}
      >
        <DioramaScene
          touchArbitrator={touchArbitrator}
          onContextLostChange={handleContextLostChange}
          activeUntilRef={activeUntilRef}
          isIdleThrottledRef={isIdleThrottledRef}
          wakeRenderLoop={wakeRenderLoop}
        />
      </Canvas>

      {isContextLost && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-stone-950/55 backdrop-blur-xs"
        >
          <div className="rounded-2xl border border-amber-200/30 bg-stone-900/90 px-5 py-3 text-sm font-medium text-amber-100 shadow-xl">
            Restoring cozy 3D view…
          </div>
        </div>
      )}
    </div>
  );
}
