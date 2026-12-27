import { memo, useEffect, useRef } from 'react';
import { Environment, Lightformer } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { MOOD_LIGHTING_PRESETS } from '../content';
import type { LightingMood, MoodLightingPreset } from '../core';

export { MOOD_LIGHTING_PRESETS, type MoodLightingPreset };

interface PreallocatedMoodTargets {
  readonly hemiSky: THREE.Color;
  readonly hemiGround: THREE.Color;
  readonly keyColor: THREE.Color;
  readonly keyPos: THREE.Vector3;
  readonly fillColor: THREE.Color;
  readonly fillPos: THREE.Vector3;
  readonly windowBounceColor: THREE.Color;
  readonly bounceLightColor: THREE.Color;
}

function preallocateTargets(
  preset: MoodLightingPreset,
): PreallocatedMoodTargets {
  return {
    hemiSky: new THREE.Color(preset.hemiSky),
    hemiGround: new THREE.Color(preset.hemiGround),
    keyColor: new THREE.Color(preset.keyColor),
    keyPos: new THREE.Vector3(
      preset.keyPosition[0],
      preset.keyPosition[1],
      preset.keyPosition[2],
    ),
    fillColor: new THREE.Color(preset.fillColor),
    fillPos: new THREE.Vector3(
      preset.fillPosition[0],
      preset.fillPosition[1],
      preset.fillPosition[2],
    ),
    windowBounceColor: new THREE.Color(preset.windowBounceColor),
    bounceLightColor: new THREE.Color(preset.bounceLightColor),
  };
}

// Pre-allocated THREE.Color / THREE.Vector3 targets per mood (ZERO allocations in useFrame!).
const PARSED_MOOD_TARGETS: Readonly<
  Record<LightingMood, PreallocatedMoodTargets>
> = {
  morning: preallocateTargets(MOOD_LIGHTING_PRESETS.morning),
  golden_hour: preallocateTargets(MOOD_LIGHTING_PRESETS.golden_hour),
  rainy_night: preallocateTargets(MOOD_LIGHTING_PRESETS.rainy_night),
};

export interface PracticalLightSource {
  readonly position: readonly [number, number, number];
  readonly color: string;
  readonly intensity: number;
  readonly distance: number;
  readonly flicker?: boolean;
}

const DEFAULT_PRACTICAL_COLOR = new THREE.Color('#FFBC66');
const scratchPracticalColor0 = new THREE.Color('#FFBC66');
const scratchPracticalColor1 = new THREE.Color('#FFBC66');
const scratchPracticalPos0 = new THREE.Vector3();
const scratchPracticalPos1 = new THREE.Vector3();

/**
 * Isolated zero-prop static IBL `<Environment>` baked ONCE per canvas lifecycle.
 * Prevents `@react-three/drei` from re-rendering the 6-face HalfFloat cubemap
 * whenever room state, mood, or brush masks change.
 */
const StaticDioramaEnvironment = memo(function StaticDioramaEnvironment() {
  return (
    <Environment resolution={128} frames={1}>
      <Lightformer
        form="rect"
        intensity={2.2}
        color="#FFF5E2"
        position={[2.0, 2.2, -5.0]}
        scale={[5.0, 3.2, 1]}
        target={[0, 0, 0]}
      />
      <Lightformer
        form="ring"
        intensity={1.15}
        color="#EBF3FF"
        position={[0, 6, 0]}
        rotation={[Math.PI / 2, 0, 0]}
        scale={8}
      />
      <Lightformer
        form="rect"
        intensity={1.0}
        color="#F7DEC4"
        position={[4.5, 1.8, 4.5]}
        scale={[5, 3, 1]}
        target={[0, 0, 0]}
      />
    </Environment>
  );
});

interface LightingRigProps {
  readonly mood: LightingMood;
  readonly roomWidth: number;
  readonly roomDepth: number;
  readonly roomCenter: readonly [number, number, number];
  readonly windowCenter: readonly [number, number, number] | null;
  readonly windowOpenRatio: number;
  /**
   * Fixed-count practical lamp/candle light pool inputs (max 2 active slots).
   * Keeps WebGL `NUM_POINT_LIGHTS` strictly constant so adding/removing lamps
   * never triggers synchronous shader recompilation stalls on Android GPUs!
   */
  readonly practicalLights?: readonly PracticalLightSource[];
}

function computeOpenMultipliers(mood: LightingMood, open: number) {
  return {
    keyOpenMult:
      mood === 'rainy_night' ? 0.52 + 0.48 * open : 0.36 + 0.64 * open,
    hemiOpenMult:
      mood === 'rainy_night' ? 0.85 + 0.15 * open : 0.72 + 0.28 * open,
    windowBounceMult: 0.14 + 0.86 * open,
    roomBounceMult: 0.45 + 0.55 * open,
    envMult: 0.78 + 0.22 * open,
  };
}

/**
 * Window-aligned atmospheric lighting rig with:
 * - Static once-baked offline studio IBL (`StaticDioramaEnvironment`),
 * - Zero-allocation smooth `useFrame` lerps across moods & window board removal
 *   (mount-captured initial JSX props prevent re-renders from strobing intensities),
 * - Fixed 2-slot practical point-light pool so placing/removing lamps never recompiles shaders,
 * - Dynamic shadow camera frustum scaled to the active room's physical dimensions.
 */
export const LightingRig = memo(function LightingRig({
  mood,
  roomWidth,
  roomDepth,
  roomCenter,
  windowCenter,
  windowOpenRatio,
  practicalLights = [],
}: LightingRigProps) {
  const { scene } = useThree();

  // Capture mount-only initial values so subsequent re-renders NEVER overwrite live useFrame lerps!
  const mountInitRef = useRef<{
    readonly preset: MoodLightingPreset;
    readonly mult: ReturnType<typeof computeOpenMultipliers>;
  } | null>(null);
  if (mountInitRef.current === null) {
    mountInitRef.current = {
      preset: MOOD_LIGHTING_PRESETS[mood],
      mult: computeOpenMultipliers(mood, windowOpenRatio),
    };
  }
  const mountPreset = mountInitRef.current.preset;
  const mountMult = mountInitRef.current.mult;

  const hemiLightRef = useRef<THREE.HemisphereLight>(null);
  const dirLightRef = useRef<THREE.DirectionalLight>(null);
  const fillLightRef = useRef<THREE.DirectionalLight>(null);
  const windowBounceRef = useRef<THREE.PointLight>(null);
  const roomBounceRef = useRef<THREE.PointLight>(null);
  const practicalLight0Ref = useRef<THREE.PointLight>(null);
  const practicalLight1Ref = useRef<THREE.PointLight>(null);
  const targetRef = useRef<THREE.Object3D>(null);
  const smoothOpenRef = useRef<number>(windowOpenRatio);
  const practicalBaseIntensityRef = useRef<[number, number]>([0, 0]);

  // Keep latest practical light descriptors accessible inside useFrame without allocating.
  const practicalLightsRef = useRef<readonly PracticalLightSource[]>(
    practicalLights,
  );
  practicalLightsRef.current = practicalLights;

  // Bind both key and fill directional lights to room center target & size shadow frustum dynamically.
  const shadowExtent = Math.max(3.6, Math.max(roomWidth, roomDepth) * 0.9);
  useEffect(() => {
    const target = targetRef.current;
    if (!target) {
      return;
    }
    target.position.set(roomCenter[0], 0.9, roomCenter[2]);
    target.updateMatrixWorld();

    const dir = dirLightRef.current;
    if (dir) {
      dir.target = target;
      const cam = dir.shadow.camera;
      cam.left = -shadowExtent;
      cam.right = shadowExtent;
      cam.top = shadowExtent;
      cam.bottom = -shadowExtent;
      cam.updateProjectionMatrix();
    }

    const fill = fillLightRef.current;
    if (fill) {
      fill.target = target;
    }
  }, [roomCenter, shadowExtent]);

  // Initialize environment intensity cleanly once on mount.
  useEffect(() => {
    scene.environmentIntensity = mountPreset.envIntensity * mountMult.envMult;
  }, [scene, mountPreset, mountMult]);

  // Pre-parse practical light target colors only when practicalLights array changes (never in useFrame).
  useEffect(() => {
    const s0 = practicalLights[0];
    const s1 = practicalLights[1];
    if (s0) {
      scratchPracticalColor0.set(s0.color);
      scratchPracticalPos0.set(s0.position[0], s0.position[1], s0.position[2]);
    } else {
      scratchPracticalColor0.copy(DEFAULT_PRACTICAL_COLOR);
    }
    if (s1) {
      scratchPracticalColor1.set(s1.color);
      scratchPracticalPos1.set(s1.position[0], s1.position[1], s1.position[2]);
    } else {
      scratchPracticalColor1.copy(DEFAULT_PRACTICAL_COLOR);
    }
  }, [practicalLights]);

  useFrame(({ clock }, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05);
    const lerpFactor = 1 - Math.exp(-delta * 4.8);
    const preset = MOOD_LIGHTING_PRESETS[mood];
    const targets = PARSED_MOOD_TARGETS[mood];

    // Smoothly transition light flood when prying off window boards (0 = boarded, 1 = open).
    smoothOpenRef.current +=
      (windowOpenRatio - smoothOpenRef.current) * lerpFactor;
    const open = smoothOpenRef.current;
    const mult = computeOpenMultipliers(mood, open);

    const envTarget = preset.envIntensity * mult.envMult;
    scene.environmentIntensity +=
      (envTarget - scene.environmentIntensity) * lerpFactor;

    const hemi = hemiLightRef.current;
    if (hemi) {
      hemi.color.lerp(targets.hemiSky, lerpFactor);
      hemi.groundColor.lerp(targets.hemiGround, lerpFactor);
      hemi.intensity +=
        (preset.hemiIntensity * mult.hemiOpenMult - hemi.intensity) *
        lerpFactor;
    }

    const dir = dirLightRef.current;
    if (dir) {
      dir.color.lerp(targets.keyColor, lerpFactor);
      dir.intensity +=
        (preset.keyIntensity * mult.keyOpenMult - dir.intensity) * lerpFactor;
      dir.position.lerp(targets.keyPos, lerpFactor);
    }

    const fill = fillLightRef.current;
    if (fill) {
      fill.color.lerp(targets.fillColor, lerpFactor);
      fill.intensity +=
        (preset.fillIntensity * mult.hemiOpenMult - fill.intensity) *
        lerpFactor;
      fill.position.lerp(targets.fillPos, lerpFactor);
    }

    const winBounce = windowBounceRef.current;
    if (winBounce) {
      winBounce.color.lerp(targets.windowBounceColor, lerpFactor);
      winBounce.intensity +=
        (preset.windowBounceIntensity * mult.windowBounceMult -
          winBounce.intensity) *
        lerpFactor;
    }

    const roomBounce = roomBounceRef.current;
    if (roomBounce) {
      roomBounce.color.lerp(targets.bounceLightColor, lerpFactor);
      roomBounce.intensity +=
        (preset.bounceLightIntensity * mult.roomBounceMult -
          roomBounce.intensity) *
        lerpFactor;
    }

    // Update fixed 2-slot practical lamp/candle light pool (zero shader recompiles!).
    const t = clock.elapsedTime;
    const sources = practicalLightsRef.current;
    const baseIntensities = practicalBaseIntensityRef.current;

    const p0 = practicalLight0Ref.current;
    if (p0) {
      const src0 = sources[0];
      const targetInt = src0 ? src0.intensity : 0;
      baseIntensities[0] += (targetInt - baseIntensities[0]) * lerpFactor;
      if (src0) {
        p0.position.lerp(scratchPracticalPos0, Math.min(1, delta * 12));
        p0.color.lerp(scratchPracticalColor0, lerpFactor);
        p0.distance = src0.distance;
      }
      const flicker0 = src0?.flicker
        ? 1 + Math.sin(t * 8.4) * 0.09 + Math.cos(t * 15.7) * 0.05
        : 1;
      p0.intensity = baseIntensities[0] * flicker0;
    }

    const p1 = practicalLight1Ref.current;
    if (p1) {
      const src1 = sources[1];
      const targetInt = src1 ? src1.intensity : 0;
      baseIntensities[1] += (targetInt - baseIntensities[1]) * lerpFactor;
      if (src1) {
        p1.position.lerp(scratchPracticalPos1, Math.min(1, delta * 12));
        p1.color.lerp(scratchPracticalColor1, lerpFactor);
        p1.distance = src1.distance;
      }
      const flicker1 = src1?.flicker
        ? 1 + Math.sin(t * 8.9 + 1.4) * 0.09 + Math.cos(t * 14.3) * 0.05
        : 1;
      p1.intensity = baseIntensities[1] * flicker1;
    }
  });

  const winPos: readonly [number, number, number] = windowCenter
    ? [windowCenter[0], windowCenter[1], windowCenter[2] + 0.52]
    : [roomCenter[0], 1.7, 0.55];

  return (
    <>
      <StaticDioramaEnvironment />

      <hemisphereLight
        ref={hemiLightRef}
        color={mountPreset.hemiSky}
        groundColor={mountPreset.hemiGround}
        intensity={mountPreset.hemiIntensity * mountMult.hemiOpenMult}
      />

      <object3D
        ref={targetRef}
        position={[roomCenter[0], 0.9, roomCenter[2]]}
      />

      {/* Primary sun/moon light streaming physically through the North window */}
      <directionalLight
        ref={dirLightRef}
        castShadow
        color={mountPreset.keyColor}
        intensity={mountPreset.keyIntensity * mountMult.keyOpenMult}
        position={[
          mountPreset.keyPosition[0],
          mountPreset.keyPosition[1],
          mountPreset.keyPosition[2],
        ]}
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-camera-near={1.0}
        shadow-camera-far={20}
        shadow-camera-left={-shadowExtent}
        shadow-camera-right={shadowExtent}
        shadow-camera-top={shadowExtent}
        shadow-camera-bottom={-shadowExtent}
        shadow-bias={-0.0004}
        shadow-normalBias={0.026}
      />

      {/* Soft non-shadow front readability lift aimed at room center */}
      <directionalLight
        ref={fillLightRef}
        color={mountPreset.fillColor}
        intensity={mountPreset.fillIntensity * mountMult.hemiOpenMult}
        position={[
          mountPreset.fillPosition[0],
          mountPreset.fillPosition[1],
          mountPreset.fillPosition[2],
        ]}
      />

      {/* Window portal sky-bounce light that surges warmly when boards are pried off */}
      <pointLight
        ref={windowBounceRef}
        position={[winPos[0], winPos[1], winPos[2]]}
        color={mountPreset.windowBounceColor}
        intensity={mountPreset.windowBounceIntensity * mountMult.windowBounceMult}
        distance={5.6}
        decay={2}
      />

      {/* Soft warm interior volume fill */}
      <pointLight
        ref={roomBounceRef}
        position={[roomCenter[0], 2.15, roomCenter[2] + 0.15]}
        color={mountPreset.bounceLightColor}
        intensity={mountPreset.bounceLightIntensity * mountMult.roomBounceMult}
        distance={6.8}
        decay={2}
      />

      {/* Fixed 2-slot practical lamp/candle light pool (constant NUM_POINT_LIGHTS -> zero shader stalls) */}
      <pointLight
        ref={practicalLight0Ref}
        position={[roomCenter[0], 1.2, roomCenter[2]]}
        color="#FFBC66"
        intensity={0}
        distance={4.8}
        decay={2}
      />
      <pointLight
        ref={practicalLight1Ref}
        position={[roomCenter[0], 1.2, roomCenter[2]]}
        color="#FFBC66"
        intensity={0}
        distance={4.4}
        decay={2}
      />
    </>
  );
});
