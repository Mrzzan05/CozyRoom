import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { LightingMood } from '../core';
import {
  mergeColoredGeometries,
  type ColoredGeometryPart,
} from './geometryBatch';

const VISTA_URLS: Readonly<Record<LightingMood, string>> = {
  morning: './textures/vistas/vista_morning.jpg',
  golden_hour: './textures/vistas/vista_golden_hour.jpg',
  rainy_night: './textures/vistas/vista_rainy_night.jpg',
};

const STAR_SEEDS: readonly {
  readonly x: number;
  readonly y: number;
  readonly size: number;
  readonly phase: number;
  readonly speed: number;
}[] = [
  { x: -0.34, y: 0.34, size: 0.011, phase: 0.4, speed: 2.1 },
  { x: -0.18, y: 0.28, size: 0.008, phase: 1.7, speed: 2.9 },
  { x: -0.05, y: 0.37, size: 0.012, phase: 3.1, speed: 1.8 },
  { x: 0.14, y: 0.31, size: 0.009, phase: 0.9, speed: 2.6 },
  { x: 0.28, y: 0.38, size: 0.013, phase: 2.3, speed: 1.6 },
  { x: 0.36, y: 0.22, size: 0.008, phase: 4.2, speed: 2.4 },
  { x: -0.28, y: 0.15, size: 0.009, phase: 5.0, speed: 2.0 },
  { x: 0.06, y: 0.19, size: 0.008, phase: 1.2, speed: 3.1 },
  { x: -0.12, y: 0.4, size: 0.01, phase: 2.8, speed: 2.3 },
  { x: 0.21, y: 0.12, size: 0.007, phase: 3.9, speed: 2.7 },
];

const scratchDummy = new THREE.Object3D();

/**
 * Generates a warm painterly procedural fallback vista texture synchronously so
 * frame 0 never flashes flat or blank before external PNG vistas load.
 */
function createFallbackVistaTexture(mood: LightingMood): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const skyGrad = ctx.createLinearGradient(0, 0, 0, size);
    if (mood === 'morning') {
      skyGrad.addColorStop(0, '#A8D0EE');
      skyGrad.addColorStop(0.55, '#E4F1FA');
      skyGrad.addColorStop(0.85, '#FFF5DF');
      skyGrad.addColorStop(1, '#85A77B');
    } else if (mood === 'golden_hour') {
      skyGrad.addColorStop(0, '#D47B6A');
      skyGrad.addColorStop(0.42, '#F4A66C');
      skyGrad.addColorStop(0.75, '#FFE09E');
      skyGrad.addColorStop(1, '#7A5448');
    } else {
      skyGrad.addColorStop(0, '#101B36');
      skyGrad.addColorStop(0.55, '#1D2E54');
      skyGrad.addColorStop(0.82, '#2B406B');
      skyGrad.addColorStop(1, '#121B30');
    }
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, size, size);

    // Soft distant sunlit/moonlit glow orb
    const orbX = mood === 'golden_hour' ? size * 0.62 : size * 0.34;
    const orbY = mood === 'golden_hour' ? size * 0.62 : size * 0.26;
    const orbR = mood === 'rainy_night' ? 36 : 74;
    const orbGrad = ctx.createRadialGradient(orbX, orbY, 4, orbX, orbY, orbR);
    if (mood === 'morning') {
      orbGrad.addColorStop(0, 'rgba(255, 252, 232, 0.95)');
      orbGrad.addColorStop(1, 'rgba(255, 248, 220, 0)');
    } else if (mood === 'golden_hour') {
      orbGrad.addColorStop(0, 'rgba(255, 244, 198, 0.98)');
      orbGrad.addColorStop(0.45, 'rgba(255, 195, 118, 0.55)');
      orbGrad.addColorStop(1, 'rgba(255, 165, 92, 0)');
    } else {
      orbGrad.addColorStop(0, 'rgba(224, 238, 255, 0.9)');
      orbGrad.addColorStop(0.35, 'rgba(155, 192, 245, 0.25)');
      orbGrad.addColorStop(1, 'rgba(120, 160, 220, 0)');
    }
    ctx.fillStyle = orbGrad;
    ctx.fillRect(0, 0, size, size);

    // Soft rounded cloud puffs
    ctx.fillStyle =
      mood === 'morning'
        ? 'rgba(255, 251, 243, 0.72)'
        : mood === 'golden_hour'
          ? 'rgba(255, 222, 175, 0.48)'
          : 'rgba(84, 112, 162, 0.28)';
    const clouds = [
      [56, 78, 34],
      [88, 72, 28],
      [184, 62, 30],
      [212, 68, 24],
    ] as const;
    for (const [cx, cy, cr] of clouds) {
      ctx.beginPath();
      ctx.arc(cx, cy, cr, 0, Math.PI * 2);
      ctx.fill();
    }

    // Soft storybook treetop silhouettes at the bottom edge
    ctx.fillStyle =
      mood === 'morning'
        ? '#5F875B'
        : mood === 'golden_hour'
          ? '#6E5042'
          : '#16213A';
    const trees = [
      [24, 232, 46],
      [78, 244, 52],
      [146, 238, 48],
      [204, 230, 56],
      [244, 244, 42],
    ] as const;
    for (const [tx, ty, tr] of trees) {
      ctx.beginPath();
      ctx.arc(tx, ty, tr, 0, Math.PI * 2);
      ctx.fill();
    }

    if (mood === 'rainy_night') {
      // Distant warm cottage window lights
      ctx.fillStyle = '#FFCB72';
      ctx.fillRect(92, 222, 6, 8);
      ctx.fillRect(102, 222, 6, 8);
      ctx.fillRect(166, 218, 5, 7);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

interface LivingWindowVistaProps {
  readonly width: number;
  readonly height: number;
  readonly mood: LightingMood;
  readonly isUnboarded: boolean;
}

/**
 * Recessed living exterior view behind the attic/sunroom window:
 * - Crossfades smoothly across 3 painterly storybook vistas (`morning`, `golden_hour`, `rainy_night`),
 * - Adds gentle animated star twinkle at night & warm glass reflection sheen,
 * - Frames tiny 3D foliage leaves just outside the glass for natural diorama parallax,
 * - Backed cleanly so orbiting around the rear of the diorama stays neat.
 */
export const LivingWindowVista = memo(function LivingWindowVista({
  width,
  height,
  mood,
  isUnboarded,
}: LivingWindowVistaProps) {
  // Capture initial mount mood so JSX never snaps/overwrites live useFrame crossfade lerps!
  const mountMoodRef = useRef<LightingMood>(mood);
  const mountMood = mountMoodRef.current;

  const fallbacksRef = useRef<Partial<Record<LightingMood, THREE.CanvasTexture>> | null>(
    null,
  );
  if (fallbacksRef.current === null) {
    fallbacksRef.current = {
      morning: createFallbackVistaTexture('morning'),
      golden_hour: createFallbackVistaTexture('golden_hour'),
      rainy_night: createFallbackVistaTexture('rainy_night'),
    };
  }
  const [loadedTextures, setLoadedTextures] = useState<
    Partial<Record<LightingMood, THREE.Texture>>
  >({});

  useEffect(() => {
    let cancelled = false;
    const loader = new THREE.TextureLoader();
    const owned: THREE.Texture[] = [];

    (Object.keys(VISTA_URLS) as LightingMood[]).forEach((moodKey) => {
      loader.load(
        VISTA_URLS[moodKey],
        (tex) => {
          if (cancelled) {
            tex.dispose();
            return;
          }
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.minFilter = THREE.LinearFilter;
          tex.magFilter = THREE.LinearFilter;
          tex.generateMipmaps = false;
          tex.needsUpdate = true;
          owned.push(tex);
          setLoadedTextures((prev) => ({ ...prev, [moodKey]: tex }));

          // Release fallback CanvasTexture VRAM once the real vista JPG is loaded!
          const fb = fallbacksRef.current?.[moodKey];
          if (fb) {
            fb.dispose();
            if (fb.image instanceof HTMLCanvasElement) {
              fb.image.width = 0;
              fb.image.height = 0;
            }
            delete fallbacksRef.current![moodKey];
          }
        },
        undefined,
        () => {
          // Fallback canvas texture stays seamlessly active if image is unavailable.
        },
      );
    });

    return () => {
      cancelled = true;
      for (const tex of owned) {
        tex.dispose();
      }
    };
  }, []);

  useEffect(() => {
    return () => {
      const fbs = fallbacksRef.current;
      if (!fbs) {
        return;
      }
      for (const key of Object.keys(fbs) as LightingMood[]) {
        const tex = fbs[key];
        if (tex) {
          tex.dispose();
          if (tex.image instanceof HTMLCanvasElement) {
            tex.image.width = 0;
            tex.image.height = 0;
          }
        }
      }
      fallbacksRef.current = null;
    };
  }, []);

  // Single merged foliage + flower-bud geometry for exterior window box (7 -> 1 draw call).
  const foliageGeometry = useMemo(() => {
    const parts: ColoredGeometryPart[] = [
      {
        geometry: new THREE.DodecahedronGeometry(0.065, 0),
        position: [-width * 0.3, 0.04, 0],
        scale: [1.15, 0.85, 0.45],
        color: '#487447',
      },
      {
        geometry: new THREE.DodecahedronGeometry(0.058, 0),
        position: [-width * 0.21, 0.06, 0],
        scale: [1.15, 0.85, 0.45],
        color: '#5D8B54',
      },
      {
        geometry: new THREE.DodecahedronGeometry(0.048, 0),
        position: [-width * 0.12, 0.03, 0],
        scale: [1.15, 0.85, 0.45],
        color: '#3F693F',
      },
      {
        geometry: new THREE.DodecahedronGeometry(0.052, 0),
        position: [width * 0.18, 0.035, 0],
        scale: [1.15, 0.85, 0.45],
        color: '#4B7849',
      },
      {
        geometry: new THREE.DodecahedronGeometry(0.062, 0),
        position: [width * 0.28, 0.055, 0],
        scale: [1.15, 0.85, 0.45],
        color: '#629158',
      },
      {
        geometry: new THREE.SphereGeometry(0.018, 8, 8),
        position: [-width * 0.24, 0.085, 0.015],
        color: '#F5C469',
      },
      {
        geometry: new THREE.SphereGeometry(0.018, 8, 8),
        position: [width * 0.25, 0.08, 0.015],
        color: '#E8927C',
      },
    ];
    return mergeColoredGeometries(parts);
  }, [width]);

  useEffect(() => {
    return () => {
      foliageGeometry.dispose();
    };
  }, [foliageGeometry]);

  const morningMeshRef = useRef<THREE.Mesh>(null);
  const goldenMeshRef = useRef<THREE.Mesh>(null);
  const nightMeshRef = useRef<THREE.Mesh>(null);
  const morningMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const goldenMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const nightMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const glassMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const starsMeshRef = useRef<THREE.InstancedMesh>(null);
  const starMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const foliageGroupRef = useRef<THREE.Group>(null);

  const weightsRef = useRef<Record<LightingMood, number>>({
    morning: mood === 'morning' ? 1 : 0,
    golden_hour: mood === 'golden_hour' ? 1 : 0,
    rainy_night: mood === 'rainy_night' ? 1 : 0,
  });

  useFrame(({ clock }, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05);
    const lerp = 1 - Math.exp(-delta * 4.5);
    const t = clock.elapsedTime;

    const w = weightsRef.current;
    w.morning += ((mood === 'morning' ? 1 : 0) - w.morning) * lerp;
    w.golden_hour += ((mood === 'golden_hour' ? 1 : 0) - w.golden_hour) * lerp;
    w.rainy_night += ((mood === 'rainy_night' ? 1 : 0) - w.rainy_night) * lerp;

    // Exact 3-layer Porter-Duff over-blending so total sky alpha stays 1.0 (zero dark backing bleed)
    // and inactive mood planes are hidden to save draw calls.
    const denomGolden = w.morning + w.golden_hour;
    const morningAlpha = w.morning > 0.005 ? 1 : 0;
    const goldenAlpha =
      w.golden_hour > 0.005 && denomGolden > 0.005
        ? Math.min(1, w.golden_hour / denomGolden)
        : 0;
    const nightAlpha = w.rainy_night > 0.005 ? Math.min(1, w.rainy_night) : 0;

    const brightness = isUnboarded ? 1.0 : 0.72;
    if (morningMeshRef.current && morningMatRef.current) {
      morningMeshRef.current.visible = morningAlpha > 0;
      morningMatRef.current.opacity = morningAlpha;
      morningMatRef.current.color.setScalar(brightness);
    }
    if (goldenMeshRef.current && goldenMatRef.current) {
      goldenMeshRef.current.visible = goldenAlpha > 0;
      goldenMatRef.current.opacity = goldenAlpha;
      goldenMatRef.current.color.setScalar(brightness);
    }
    if (nightMeshRef.current && nightMatRef.current) {
      nightMeshRef.current.visible = nightAlpha > 0;
      nightMatRef.current.opacity = nightAlpha;
      nightMatRef.current.color.setScalar(brightness);
    }

    if (glassMatRef.current) {
      const targetOpacity =
        mood === 'rainy_night' ? 0.16 : mood === 'golden_hour' ? 0.12 : 0.09;
      glassMatRef.current.opacity +=
        (targetOpacity - glassMatRef.current.opacity) * lerp;
    }

    // Gentle exterior breeze on sill greenery silhouettes
    if (foliageGroupRef.current) {
      foliageGroupRef.current.rotation.z = Math.sin(t * 1.15) * 0.025;
    }

    // Soft twinkling stars in rainy_night sky
    if (starsMeshRef.current && starMatRef.current) {
      starMatRef.current.opacity = w.rainy_night * 0.85;
      starsMeshRef.current.visible = w.rainy_night > 0.02;
      if (w.rainy_night > 0.02) {
        for (let i = 0; i < STAR_SEEDS.length; i++) {
          const star = STAR_SEEDS[i];
          if (!star) {
            continue;
          }
          const twinkle =
            0.55 + 0.45 * Math.sin(t * star.speed + star.phase);
          const s = star.size * twinkle;
          scratchDummy.position.set(
            star.x * width,
            star.y * height,
            -0.064,
          );
          scratchDummy.rotation.set(0, 0, Math.PI / 4);
          scratchDummy.scale.set(s, s, 1);
          scratchDummy.updateMatrix();
          starsMeshRef.current.setMatrixAt(i, scratchDummy.matrix);
        }
        starsMeshRef.current.instanceMatrix.needsUpdate = true;
      }
    }
  });

  const morningTex = loadedTextures.morning ?? fallbacksRef.current?.morning;
  const goldenTex =
    loadedTextures.golden_hour ?? fallbacksRef.current?.golden_hour;
  const nightTex =
    loadedTextures.rainy_night ?? fallbacksRef.current?.rainy_night;

  return (
    <group name="living-window-vista">
      {/* Painterly Morning Vista (unlit luminous sky; mountMood prevents JSX overwriting useFrame crossfade) */}
      <mesh
        ref={morningMeshRef}
        position={[0, 0, -0.072]}
        visible={mountMood === 'morning'}
        raycast={() => null}
      >
        <planeGeometry args={[width, height]} />
        <meshBasicMaterial
          ref={morningMatRef}
          map={morningTex}
          transparent
          opacity={mountMood === 'morning' ? 1 : 0}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>

      {/* Painterly Golden Hour Vista */}
      <mesh
        ref={goldenMeshRef}
        position={[0, 0, -0.07]}
        visible={mountMood === 'golden_hour'}
        raycast={() => null}
      >
        <planeGeometry args={[width, height]} />
        <meshBasicMaterial
          ref={goldenMatRef}
          map={goldenTex}
          transparent
          opacity={mountMood === 'golden_hour' ? 1 : 0}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>

      {/* Painterly Rainy Night Vista */}
      <mesh
        ref={nightMeshRef}
        position={[0, 0, -0.068]}
        visible={mountMood === 'rainy_night'}
        raycast={() => null}
      >
        <planeGeometry args={[width, height]} />
        <meshBasicMaterial
          ref={nightMatRef}
          map={nightTex}
          transparent
          opacity={mountMood === 'rainy_night' ? 1 : 0}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>

      {/* Twinkling star diamonds during rainy_night */}
      <instancedMesh
        ref={starsMeshRef}
        args={[undefined, undefined, STAR_SEEDS.length]}
        visible={mountMood === 'rainy_night'}
        frustumCulled={false}
        raycast={() => null}
      >
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial
          ref={starMatRef}
          color="#FFF5D6"
          transparent
          opacity={mountMood === 'rainy_night' ? 0.85 : 0}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </instancedMesh>

      {/* Cozy exterior window-box leafy silhouette peeking past the sill (1 batched draw call) */}
      <group
        ref={foliageGroupRef}
        position={[0, -height * 0.44, -0.052]}
        raycast={() => null}
      >
        <mesh geometry={foliageGeometry} raycast={() => null}>
          <meshStandardMaterial
            vertexColors
            color={mood === 'rainy_night' ? '#4C6470' : '#FFFFFF'}
            roughness={0.82}
          />
        </mesh>
      </group>

      {/* Lightweight reflective casement glass pane (MeshStandardMaterial avoids physical-shader overhead) */}
      <mesh position={[0, 0, -0.024]} raycast={() => null}>
        <planeGeometry args={[width, height]} />
        <meshStandardMaterial
          ref={glassMatRef}
          color={
            mood === 'golden_hour'
              ? '#FFE5B8'
              : mood === 'rainy_night'
                ? '#96B8EB'
                : '#EEF7FF'
          }
          transparent
          opacity={0.11}
          roughness={0.08}
          metalness={0.05}
          depthWrite={false}
        />
      </mesh>
    </group>
  );
});
