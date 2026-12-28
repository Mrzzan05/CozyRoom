import { memo, useEffect, useRef } from 'react';
import { Environment, Lightformer } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { MOOD_LIGHTING_PRESETS } from '../content';
import type { LightingMood, MoodLightingPreset } from '../core';

export { MOOD_LIGHTING_PRESETS, type MoodLightingPreset };

/**
 * Hard Phase 2 lighting discipline: strictly <= 3 live analytic Three.js lights
 * (1 HemisphereLight + 1 shadow-casting DirectionalLight + 1 pooled practical PointLight).
 * All secondary wall/floor bounce and corner depth comes from 3-mood Cycles baked
 * shell lightmaps + architectural AO + once-baked studio IBL.
 */
export const MAX_LIVE_ANALYTIC_LIGHTS = 3;

interface PreallocatedMoodTargets {
  readonly hemiSky: THREE.Color;
  readonly hemiGround: THREE.Color;
  readonly keyColor: THREE.Color;
  readonly keyPos: THREE.Vector3;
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
const scratchPracticalPos0 = new THREE.Vector3();

/**
 * Isolated zero-prop static IBL `<Environment>` baked ONCE per canvas lifecycle.
 * Replaces the legacy second fill directional light with warm specular/diffuse studio
 * reflections on brass, oak, ceramic, and vinyl at zero per-frame light cost.
 */
const StaticDioramaEnvironment = memo(function StaticDioramaEnvironment() {
  return (
    <Environment resolution={128} frames={1}>
      <Lightformer
        form="rect"
        intensity={2.35}
        color="#FFF5E2"
        position={[2.0, 2.2, -5.0]}
        scale={[5.2, 3.4, 1]}
        target={[0, 0, 0]}
      />
      <Lightformer
        form="ring"
        intensity={1.25}
        color="#EBF3FF"
        position={[0, 6, 0]}
        rotation={[Math.PI / 2, 0, 0]}
        scale={8}
      />
      <Lightformer
        form="rect"
        intensity={1.35}
        color="#F8E2C8"
        position={[4.8, 2.2, 4.8]}
        scale={[5.5, 3.4, 1]}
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
  readonly windowOpenRatio: number;
  /** Configurable shadow map resolution driven by Quality Tier (`512` Low, `1024` Med/High). */
  readonly shadowMapSize?: 512 | 1024;
  /**
   * Single pooled practical lamp/candle light slot (keeps WebGL `NUM_POINT_LIGHTS = 1`
   * strictly constant so placing/removing lamps NEVER recompiles Android GPU shaders).
   */
  readonly practicalLights?: readonly PracticalLightSource[];
}

function computeOpenMultipliers(mood: LightingMood, open: number) {
  return {
    keyOpenMult:
      mood === 'rainy_night' ? 0.56 + 0.44 * open : 0.40 + 0.60 * open,
    hemiOpenMult:
      mood === 'rainy_night' ? 0.88 + 0.12 * open : 0.78 + 0.22 * open,
    envMult: 0.82 + 0.18 * open,
  };
}

/**
 * Lean 3-light atmospheric diorama lighting rig (`<= 3` live analytic lights):
 * 1. `HemisphereLight` — smooth sky/floor fill for movable furniture,
 * 2. `DirectionalLight` — single physical window-aligned shadow caster,
 * 3. `PointLight` — single constant-count pooled practical lamp/candle emitter.
 * Paired with 3-mood Cycles baked shell lightmaps + architectural AO + static studio IBL.
 */
export const LightingRig = memo(function LightingRig({
  mood,
  roomWidth,
  roomDepth,
  roomCenter,
  windowOpenRatio,
  shadowMapSize = 1024,
  practicalLights = [],
}: LightingRigProps) {
  const { scene } = useThree();

  // Capture mount-only initial values so React re-renders NEVER stomp smooth useFrame lerps.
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
  const practicalLight0Ref = useRef<THREE.PointLight>(null);
  const targetRef = useRef<THREE.Object3D>(null);
  const smoothOpenRef = useRef<number>(windowOpenRatio);
  const practicalBaseIntensityRef = useRef<number>(0);

  const practicalLightsRef = useRef<readonly PracticalLightSource[]>(
    practicalLights,
  );
  practicalLightsRef.current = practicalLights;

  // Bind shadow-casting key directional light to room center & adapt frustum + shadow map size cleanly.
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

      if (
        dir.shadow.mapSize.width !== shadowMapSize ||
        dir.shadow.mapSize.height !== shadowMapSize
      ) {
        dir.shadow.mapSize.set(shadowMapSize, shadowMapSize);
        if (dir.shadow.map) {
          dir.shadow.map.dispose();
          dir.shadow.map = null;
        }
        dir.shadow.needsUpdate = true;
      }
    }
  }, [roomCenter, shadowExtent, shadowMapSize]);

  // Initialize environment intensity cleanly once on mount.
  useEffect(() => {
    scene.environmentIntensity = mountPreset.envIntensity * mountMult.envMult;
  }, [scene, mountPreset, mountMult]);

  // Pre-parse primary practical light target outside useFrame (zero allocations).
  useEffect(() => {
    const s0 = practicalLights[0];
    if (s0) {
      scratchPracticalColor0.set(s0.color);
      scratchPracticalPos0.set(s0.position[0], s0.position[1], s0.position[2]);
    } else {
      scratchPracticalColor0.copy(DEFAULT_PRACTICAL_COLOR);
    }
  }, [practicalLights]);

  useFrame(({ clock }, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05);
    const lerpFactor = 1 - Math.exp(-delta * 4.8);
    const preset = MOOD_LIGHTING_PRESETS[mood];
    const targets = PARSED_MOOD_TARGETS[mood];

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

    // Single constant-count pooled practical lamp/candle light (zero shader recompiles!).
    const p0 = practicalLight0Ref.current;
    if (p0) {
      const src0 = practicalLightsRef.current[0];
      const targetInt = src0 ? src0.intensity : 0;
      practicalBaseIntensityRef.current +=
        (targetInt - practicalBaseIntensityRef.current) * lerpFactor;
      if (src0) {
        p0.position.lerp(scratchPracticalPos0, Math.min(1, delta * 12));
        p0.color.lerp(scratchPracticalColor0, lerpFactor);
        p0.distance = src0.distance;
      }
      const t = clock.elapsedTime;
      const flicker0 = src0?.flicker
        ? 1 + Math.sin(t * 8.4) * 0.09 + Math.cos(t * 15.7) * 0.05
        : 1;
      p0.intensity = practicalBaseIntensityRef.current * flicker0;
    }
  });

  return (
    <>
      <StaticDioramaEnvironment />

      {/* Live Light 1/3: Smooth sky/floor hemisphere fill for dynamic movable props */}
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

      {/* Live Light 2/3: Single window-aligned sun/moon shadow caster */}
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
        shadow-mapSize-width={shadowMapSize}
        shadow-mapSize-height={shadowMapSize}
        shadow-camera-near={1.0}
        shadow-camera-far={20}
        shadow-camera-left={-shadowExtent}
        shadow-camera-right={shadowExtent}
        shadow-camera-top={shadowExtent}
        shadow-camera-bottom={-shadowExtent}
        shadow-bias={-0.0004}
        shadow-normalBias={0.026}
      />

      {/* Live Light 3/3: Constant-count pooled practical lamp/candle emitter */}
      <pointLight
        ref={practicalLight0Ref}
        position={[roomCenter[0], 1.2, roomCenter[2]]}
        color="#FFBC66"
        intensity={0}
        distance={5.2}
        decay={2}
      />
    </>
  );
});
