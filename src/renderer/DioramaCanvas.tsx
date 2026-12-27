import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
} from 'react';
import { OrbitControls } from '@react-three/drei';
import { Canvas, useThree } from '@react-three/fiber';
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
  rescaleCameraDistanceForViewport,
} from './cameraRig';
import { WallVisibilityProvider } from './cutawayContext';
import { FurniturePbrProvider } from './furnitureMaterialsContext';
import { markSharedPbrTexturesNeedsUpdate } from './pbrMaterials';
import { TouchArbitrator } from './touchArbitration';
import { getRoomWindowOpenings } from './windowLayout';

const ALL_MOODS: readonly LightingMood[] = [
  'morning',
  'golden_hour',
  'rainy_night',
];

const ClampedDioramaControls = memo(function ClampedDioramaControls({
  touchArbitrator,
  roomWidth,
  roomDepth,
  wallHeight,
  roomId,
  cameraResetNonce,
}: {
  readonly touchArbitrator: TouchArbitrator;
  readonly roomWidth: number;
  readonly roomDepth: number;
  readonly wallHeight: number;
  readonly roomId: string;
  readonly cameraResetNonce: number;
}) {
  const controlsRef = useRef<ComponentRef<typeof OrbitControls>>(null);
  const { camera, size } = useThree();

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

  const framingRef = useRef(framing);
  framingRef.current = framing;
  const prevDefaultDistanceRef = useRef<number | null>(null);
  const initializedRoomRef = useRef<string | null>(null);
  const handledResetNonceRef = useRef<number>(cameraResetNonce);

  // Register imperative OrbitControls handle with TouchArbitrator for synchronous multi-touch locking.
  useEffect(() => {
    const controls = controlsRef.current;
    touchArbitrator.registerOrbitControls(controls);
    return () => {
      touchArbitrator.registerOrbitControls(null);
    };
  }, [touchArbitrator]);

  // Reset camera target + vantage cleanly ONLY on initial mount, room switch, or explicit Recenter Camera.
  // Never pass a JSX `target={[...]}` prop — doing so would wipe the user's two-finger pan on re-render!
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
  }, [camera, roomId, roomWidth, roomDepth, wallHeight, cameraResetNonce]);

  // Dynamically adapt FOV and viewing distance on Portrait <-> Landscape orientation changes
  // while preserving the player's current orbit angle and two-finger pan target.
  useEffect(() => {
    const controls = controlsRef.current;
    if (!controls || initializedRoomRef.current !== roomId) {
      return;
    }

    if (camera instanceof THREE.PerspectiveCamera && camera.fov !== framing.fov) {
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
  }, [camera, framing, roomId, roomWidth, roomDepth, wallHeight]);

  // Synchronous target clamping inside OrbitControls' own change event (runs at priority -1
  // inside controls.update(), shifting camera.position identically to prevent wobble/jitter).
  const handleControlsChange = useCallback(() => {
    const controls = controlsRef.current;
    if (!controls) {
      return;
    }
    clampOrbitTargetWithCamera(
      controls.target,
      camera.position,
      roomWidth,
      roomDepth,
      wallHeight,
    );
  }, [camera, roomWidth, roomDepth, wallHeight]);

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.08}
      minPolarAngle={MIN_POLAR_ANGLE_RAD}
      maxPolarAngle={MAX_POLAR_ANGLE_RAD}
      minDistance={framing.minDistance}
      maxDistance={framing.maxDistance}
      enablePan
      screenSpacePanning
      panSpeed={0.75}
      onChange={handleControlsChange}
    />
  );
});

/**
 * Isolated store-connected wrapper so high-frequency 60-120 Hz brush mask updates
 * ONLY re-render SurfaceMaskOverlay — never LightingRig, RoomShell, RoomEntities, or Environment!
 */
const ConnectedSurfaceMaskOverlay = memo(function ConnectedSurfaceMaskOverlay({
  room,
  catalog,
}: {
  readonly room: RoomDefinition;
  readonly catalog: Readonly<Record<string, CatalogItem>>;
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
    />
  );
});

const MAX_POOLED_PRACTICAL_LIGHTS = 2;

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
          intensity: isNight ? 2.35 : isGolden ? 0.85 : 0.12,
          distance: 5.2,
          flicker: false,
        },
      });
    } else if (shape === 'lamp') {
      prioritized.push({
        priority: 2,
        source: {
          position: [center.x, baseY + h * 0.68, center.z + 0.08],
          color: '#FFBC66',
          intensity: isNight ? 2.05 : isGolden ? 0.72 : 0.1,
          distance: 4.4,
          flicker: false,
        },
      });
    } else {
      prioritized.push({
        priority: 1,
        source: {
          position: [center.x, baseY + 0.2, center.z],
          color: '#FF9D3D',
          intensity: isNight ? 1.25 : isGolden ? 0.62 : 0.22,
          distance: 3.0,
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
 * so the browser can recover the GPU context cleanly and flagging cached PBR textures
 * for re-upload once restored.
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
}: {
  readonly touchArbitrator: TouchArbitrator;
  readonly onContextLostChange: (lost: boolean) => void;
}) {
  const roomDef = useGameStore((s) => s.roomDef);
  const catalog = useGameStore((s) => s.catalog);
  const activeMood = useGameStore((s) => s.session.activeMood);
  const entities = useGameStore((s) => s.session.entities);
  const cameraResetNonce = useGameStore((s) => s.cameraResetNonce);

  const roomWidth = roomDef.gridWidth * roomDef.cellSizeMeters;
  const roomDepth = roomDef.gridDepth * roomDef.cellSizeMeters;
  const wallHeight = roomDef.wallHeightMeters;
  const roomCenter = useMemo<readonly [number, number, number]>(
    () => [roomWidth * 0.5, 1.0, roomDepth * 0.5],
    [roomWidth, roomDepth],
  );

  const { windowCenter, windowOpenRatio } = useMemo(() => {
    const openings = getRoomWindowOpenings(roomDef, catalog);
    const northWindow = openings.find((o) => o.wallId === 'wall_north');
    const winCenter: readonly [number, number, number] | null = northWindow
      ? [northWindow.centerAlong, northWindow.centerY, 0]
      : null;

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
      return { windowCenter: winCenter, windowOpenRatio: 1 };
    }
    const remainingPlanks = entities.filter(isWindowBlocker).length;
    return {
      windowCenter: winCenter,
      windowOpenRatio: Math.max(
        0,
        Math.min(1, 1 - remainingPlanks / totalPlanks),
      ),
    };
  }, [roomDef, catalog, entities]);

  const practicalLights = useMemo(
    () => collectPracticalLights(entities, catalog, roomDef, activeMood),
    [entities, catalog, roomDef, activeMood],
  );

  return (
    <FurniturePbrProvider>
      <WebGLContextGuard onContextLostChange={onContextLostChange} />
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
          windowCenter={windowCenter}
          windowOpenRatio={windowOpenRatio}
          practicalLights={practicalLights}
        />

        <ClampedDioramaControls
          touchArbitrator={touchArbitrator}
          roomWidth={roomWidth}
          roomDepth={roomDepth}
          wallHeight={wallHeight}
          roomId={roomDef.id}
          cameraResetNonce={cameraResetNonce}
        />

        <RoomShell
          key={roomDef.id}
          room={roomDef}
          catalog={catalog}
          entities={entities}
          mood={activeMood}
        />

        <ConnectedSurfaceMaskOverlay
          key={`masks-${roomDef.id}`}
          room={roomDef}
          catalog={catalog}
        />

        <SurfaceBrushLayer
          room={roomDef}
          touchArbitrator={touchArbitrator}
        />

        <RoomEntities
          room={roomDef}
          catalog={catalog}
          entities={entities}
          mood={activeMood}
          touchArbitrator={touchArbitrator}
        />

        <DustMotesLayer room={roomDef} catalog={catalog} mood={activeMood} />

        <ParticleFxLayer />
      </WallVisibilityProvider>
    </FurniturePbrProvider>
  );
}

/**
 * Full-viewport touch-safe React Three Fiber diorama canvas over a mood-tuned
 * radial studio backdrop, with synchronous multi-touch pinch/pan/orbit priority
 * arbitration, orientation-adaptive framing, and Android background pause.
 */
export function DioramaCanvas() {
  const activeMood = useGameStore((s) => s.session.activeMood);
  const isAppActive = useGameStore((s) => s.isAppActive);
  const roomDef = useGameStore((s) => s.roomDef);
  const commitStroke = useGameStore((s) => s.commitStroke);
  const setOrbitLocked = useGameStore((s) => s.setOrbitLocked);

  const containerRef = useRef<HTMLDivElement>(null);
  const [isContextLost, setIsContextLost] = useState(false);
  const handleContextLostChange = useCallback((lost: boolean) => {
    setIsContextLost(lost);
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
      touchArbitrator.handlePointerMove(e.pointerId, e.clientX, e.clientY);
    };

    const onPointerRelease = (e: PointerEvent) => {
      touchArbitrator.handlePointerUp(e.pointerId);
    };

    const onBlur = () => {
      touchArbitrator.handleBlur();
      commitStroke();
    };

    container.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('pointermove', onPointerMove, true);
    window.addEventListener('pointerup', onPointerRelease, true);
    window.addEventListener('pointercancel', onPointerRelease, true);
    window.addEventListener('blur', onBlur);

    return () => {
      container.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('pointermove', onPointerMove, true);
      window.removeEventListener('pointerup', onPointerRelease, true);
      window.removeEventListener('pointercancel', onPointerRelease, true);
      window.removeEventListener('blur', onBlur);
    };
  }, [touchArbitrator, commitStroke]);

  // Initial Canvas camera props computed once at mount; ClampedDioramaControls handles
  // subsequent room switches, orientation flips, and Recenter Camera imperatively.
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
        frameloop={isAppActive ? 'always' : 'never'}
        dpr={[1, 1.75]}
        className="relative z-10"
        camera={{
          fov: initialFraming.fov,
          near: 0.1,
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
