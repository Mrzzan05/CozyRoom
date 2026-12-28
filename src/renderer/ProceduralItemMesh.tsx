import { memo, useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { CatalogItem, LightingMood, MountType } from '../core';
import { useFurniturePbr } from './furnitureMaterialsContext';
import {
  createRoundedBox,
  mergeColoredGeometries,
  type ColoredGeometryPart,
} from './geometryBatch';

export type MaterialBucket = 'wood' | 'fabric' | 'ceramic' | 'metal' | 'matte';

export interface MergedBucketMesh {
  readonly bucket: MaterialBucket;
  readonly geometry: THREE.BufferGeometry;
  readonly castShadow: boolean;
}

export function LampWarmHalo({
  position,
  opacity,
  scale,
}: {
  readonly position: readonly [number, number, number];
  readonly opacity: number;
  readonly scale: number;
}) {
  const pbr = useFurniturePbr();
  const matRef = useRef<THREE.SpriteMaterial>(null);
  const spriteRef = useRef<THREE.Sprite>(null);
  // Capture mount-time opacity/scale so mood re-renders never overwrite smooth useFrame lerps.
  const mountInitRef = useRef<{ opacity: number; scale: number }>({
    opacity,
    scale,
  });

  useFrame((_, rawDelta) => {
    const t = 1 - Math.exp(-Math.min(rawDelta, 0.05) * 5.0);
    if (matRef.current) {
      matRef.current.opacity += (opacity - matRef.current.opacity) * t;
    }
    if (spriteRef.current) {
      const nextScale =
        spriteRef.current.scale.x + (scale - spriteRef.current.scale.x) * t;
      spriteRef.current.scale.set(nextScale, nextScale, 1);
      spriteRef.current.visible = (matRef.current?.opacity ?? opacity) > 0.08;
    }
  });

  if (!pbr) {
    return null;
  }

  return (
    <sprite
      ref={spriteRef}
      position={[position[0], position[1], position[2]]}
      scale={[mountInitRef.current.scale, mountInitRef.current.scale, 1]}
      raycast={() => null}
    >
      <spriteMaterial
        ref={matRef}
        map={pbr.lampHalo}
        transparent
        opacity={mountInitRef.current.opacity}
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </sprite>
  );
}

function SpinningVinylDisc({
  x,
  y,
  radius,
  accent,
  spinning = true,
}: {
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  readonly accent: string;
  readonly spinning?: boolean;
}) {
  const discRef = useRef<THREE.Mesh>(null);
  const discGeometry = useMemo(() => {
    return mergeColoredGeometries([
      {
        geometry: new THREE.CylinderGeometry(radius, radius, 0.02, 22),
        color: accent,
      },
      {
        geometry: new THREE.CylinderGeometry(
          radius * 0.34,
          radius * 0.34,
          0.024,
          14,
        ),
        color: '#D97757',
      },
      {
        geometry: new THREE.BoxGeometry(radius * 0.16, 0.025, 0.008),
        position: [radius * 0.65, 0, 0],
        color: '#636363',
      },
    ]);
  }, [radius, accent]);

  useEffect(() => {
    return () => {
      discGeometry.dispose();
    };
  }, [discGeometry]);

  useFrame((_, rawDelta) => {
    if (spinning && discRef.current) {
      discRef.current.rotation.y -= Math.min(rawDelta, 0.05) * 1.4;
    }
  });

  return (
    <mesh
      ref={discRef}
      geometry={discGeometry}
      position={[x, y, 0]}
      castShadow
      receiveShadow
    >
      <meshStandardMaterial vertexColors roughness={0.36} metalness={0.16} />
    </mesh>
  );
}

function FlickeringCandleFlames({
  candles,
  mood,
}: {
  readonly candles: readonly {
    readonly x: number;
    readonly z: number;
    readonly topY: number;
  }[];
  readonly mood: LightingMood;
}) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const matRef = useRef<THREE.MeshStandardMaterial>(null);
  const mountEmissiveRef = useRef<number>(
    mood === 'rainy_night' || mood === 'golden_hour' ? 3.1 : 1.9,
  );
  const dummyRef = useRef<THREE.Object3D | null>(null);
  if (dummyRef.current === null) {
    dummyRef.current = new THREE.Object3D();
  }

  useFrame(({ clock }, rawDelta) => {
    const mesh = meshRef.current;
    const dummy = dummyRef.current;
    if (!mesh || !dummy) {
      return;
    }
    const t = clock.elapsedTime;
    const delta = Math.min(rawDelta, 0.05);

    if (matRef.current) {
      const targetEmissive =
        mood === 'rainy_night' || mood === 'golden_hour' ? 3.1 : 1.9;
      matRef.current.emissiveIntensity +=
        (targetEmissive - matRef.current.emissiveIntensity) *
        (1 - Math.exp(-delta * 5.0));
    }

    for (let i = 0; i < candles.length; i++) {
      const c = candles[i];
      if (!c) {
        continue;
      }
      const wave =
        1 + Math.sin(t * 7.2 + i * 2.1) * 0.13 + Math.cos(t * 13.1 + i) * 0.06;
      dummy.position.set(c.x, c.topY + 0.018, c.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(0.85, wave * 1.38, 0.85);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });

  // Single instanced draw call for all 3 candle flames (down from 3 meshes + 1 pointLight!).
  // Practical warm candle illumination is served by LightingRig's fixed 2-slot point-light pool.
  return (
    <instancedMesh
      ref={meshRef}
      args={[undefined, undefined, candles.length]}
      frustumCulled={false}
    >
      <octahedronGeometry args={[0.013, 0]} />
      <meshStandardMaterial
        ref={matRef}
        color="#FFF4B8"
        emissive="#FF9E2C"
        emissiveIntensity={mountEmissiveRef.current}
        roughness={0.2}
      />
    </instancedMesh>
  );
}

/**
 * Merged glowing lamp shade + interior warm bulb (1 draw call instead of 2) with
 * smooth mood-driven emissiveIntensity lerping.
 */
function LampGlowingShade({
  variant,
  h,
  accent,
  mood,
}: {
  readonly variant: 'floor_lamp' | 'lamp';
  readonly h: number;
  readonly accent: string;
  readonly mood: LightingMood;
}) {
  const pbr = useFurniturePbr();
  const matRef = useRef<THREE.MeshStandardMaterial>(null);
  const targetEmissive =
    mood === 'rainy_night' ? 0.92 : mood === 'golden_hour' ? 0.46 : 0.1;
  const mountEmissiveRef = useRef<number>(targetEmissive);

  const geometry = useMemo(() => {
    const parts: ColoredGeometryPart[] =
      variant === 'floor_lamp'
        ? [
            {
              geometry: new THREE.CylinderGeometry(
                0.14,
                0.185,
                0.26,
                18,
                1,
                false,
              ),
              position: [0, h - 0.22, 0],
              color: accent,
            },
            {
              geometry: new THREE.SphereGeometry(0.042, 10, 10),
              position: [0, h - 0.24, 0],
              color: '#FFF6D6',
            },
          ]
        : [
            {
              geometry: new THREE.CylinderGeometry(0.048, 0.105, 0.125, 16),
              position: [0, h * 0.8, 0.05],
              rotation: [0.28, 0, 0],
              color: accent,
            },
            {
              geometry: new THREE.SphereGeometry(0.03, 10, 10),
              position: [0, h * 0.74, 0.055],
              color: '#FFF6D6',
            },
          ];
    return mergeColoredGeometries(parts);
  }, [variant, h, accent]);

  useEffect(() => {
    return () => {
      geometry.dispose();
    };
  }, [geometry]);

  useFrame((_, rawDelta) => {
    const mat = matRef.current;
    if (!mat) {
      return;
    }
    const diff = targetEmissive - mat.emissiveIntensity;
    if (Math.abs(diff) > 0.002) {
      mat.emissiveIntensity += diff * (1 - Math.exp(-Math.min(rawDelta, 0.05) * 5.0));
    }
  });

  return (
    <mesh geometry={geometry} castShadow>
      <meshStandardMaterial
        ref={matRef}
        vertexColors
        bumpMap={variant === 'floor_lamp' ? pbr?.fabric.bumpMap : undefined}
        bumpScale={variant === 'floor_lamp' ? 0.008 : 0}
        roughness={variant === 'floor_lamp' ? 0.88 : 0.65}
        emissive="#FFCB77"
        emissiveIntensity={mountEmissiveRef.current}
      />
    </mesh>
  );
}

/**
 * Builds soft, rounded, high-craft cozy furniture geometry merged into 1–2
 * vertex-colored PBR buckets per item — keeping total scene draw calls strictly
 * under Android's 50-draw-call 60 FPS ceiling!
 */
export function buildStaticItemBatches(
  item: CatalogItem,
  isWall: boolean,
  cellSizeMeters: number,
  pryStage: number,
): MergedBucketMesh[] {
  const w = item.footprint.width * cellSizeMeters;
  const d = item.footprint.depth * cellSizeMeters;
  const h = item.footprint.heightMeters;
  const primary = item.visual.primaryColor;
  const accent = item.visual.accentColor ?? '#6E5540';

  const buckets: Record<MaterialBucket, ColoredGeometryPart[]> = {
    wood: [],
    fabric: [],
    ceramic: [],
    metal: [],
    matte: [],
  };

  let castShadow = item.category !== 'rug';

  switch (item.visual.shape) {
    case 'desk': {
      const topThick = 0.055;
      const legHeight = h - topThick;
      const legThick = 0.052;
      const legX = w * 0.5 - 0.08;
      const legZ = d * 0.5 - 0.08;

      // Softly beveled warm oak tabletop (exact y = h = 0.75m)
      buckets.wood.push(
        {
          geometry: createRoundedBox(w - 0.02, topThick, d - 0.02, 0.014, 2),
          position: [0, h - topThick * 0.5, 0],
          color: primary,
        },
        {
          geometry: new THREE.BoxGeometry(w - 0.05, 0.02, d - 0.05),
          position: [0, h - topThick - 0.01, 0],
          color: accent,
        },
        {
          geometry: new THREE.BoxGeometry(w - 0.14, 0.082, d - 0.14),
          position: [0, h - topThick - 0.048, 0],
          color: accent,
        },
        // Right drawer cabinet + beveled drawer faces
        {
          geometry: createRoundedBox(w * 0.34, 0.26, d - 0.12, 0.01, 2),
          position: [w * 0.26, h - topThick - 0.15, 0.01],
          color: primary,
        },
        {
          geometry: createRoundedBox(w * 0.31, 0.105, 0.016, 0.005, 1),
          position: [w * 0.26, h - topThick - 0.095, d * 0.5 - 0.048],
          color: primary,
        },
        {
          geometry: createRoundedBox(w * 0.31, 0.105, 0.016, 0.005, 1),
          position: [w * 0.26, h - topThick - 0.215, d * 0.5 - 0.048],
          color: primary,
        },
        // Warm brass knobs merged smoothly with subtle accent & desk blotter pad
        {
          geometry: new THREE.SphereGeometry(0.017, 10, 8),
          position: [w * 0.26, h - topThick - 0.095, d * 0.5 - 0.032],
          color: '#D4AF37',
        },
        {
          geometry: new THREE.SphereGeometry(0.017, 10, 8),
          position: [w * 0.26, h - topThick - 0.215, d * 0.5 - 0.032],
          color: '#D4AF37',
        },
      );
      // Four slightly splayed tapered mid-century legs
      const legs: readonly [number, number, number, number][] = [
        [-legX, -legZ, -0.05, 0.05],
        [legX, -legZ, -0.05, -0.05],
        [-legX, legZ, 0.05, 0.05],
        [legX, legZ, 0.05, -0.05],
      ];
      for (const [lx, lz, rx, rz] of legs) {
        buckets.wood.push({
          geometry: new THREE.CylinderGeometry(
            legThick * 0.55,
            legThick * 0.36,
            legHeight,
            10,
          ),
          position: [lx, legHeight * 0.5, lz],
          rotation: [rx, 0, rz],
          color: accent,
        });
      }
      // Cozy cream felt desk blotter pad + tiny leather notebook on left side
      buckets.fabric.push({
        geometry: createRoundedBox(w * 0.42, 0.008, d * 0.56, 0.003, 1),
        position: [-w * 0.16, h + 0.004, 0.03],
        color: '#E9DEC9',
      });
      break;
    }

    case 'chair': {
      const legH = 0.16;
      const seatY = legH + 0.11;
      const legOff = Math.min(w, d) * 0.35;

      // Tapered splayed wooden legs
      const legs: readonly [number, number, number, number][] = [
        [-legOff, -legOff, -0.08, 0.08],
        [legOff, -legOff, -0.08, -0.08],
        [-legOff, legOff, 0.08, 0.08],
        [legOff, legOff, 0.08, -0.08],
      ];
      for (const [lx, lz, rx, rz] of legs) {
        buckets.wood.push({
          geometry: new THREE.CylinderGeometry(0.028, 0.018, legH, 10),
          position: [lx, legH * 0.5, lz],
          rotation: [rx, 0, rz],
          color: accent,
        });
      }

      // Softly rounded plush armchair shell, bolster arms, puffy seat & accent pillow
      buckets.fabric.push(
        {
          geometry: createRoundedBox(w * 0.84, 0.21, d * 0.8, 0.048, 2),
          position: [0, seatY, 0.02],
          color: primary,
        },
        {
          geometry: createRoundedBox(w * 0.72, 0.11, d * 0.66, 0.044, 2),
          position: [0, seatY + 0.125, 0.04],
          color: '#E6B756',
        },
        {
          geometry: createRoundedBox(
            w * 0.84,
            h - seatY - 0.06,
            0.18,
            0.065,
            2,
          ),
          position: [0, seatY + 0.34, -d * 0.31],
          rotation: [-0.11, 0, 0],
          color: primary,
        },
        // Left & right rounded bolster armrests
        {
          geometry: createRoundedBox(0.145, 0.29, d * 0.74, 0.055, 2),
          position: [-w * 0.38, seatY + 0.21, 0.01],
          color: primary,
        },
        {
          geometry: createRoundedBox(0.145, 0.29, d * 0.74, 0.055, 2),
          position: [w * 0.38, seatY + 0.21, 0.01],
          color: primary,
        },
        // Cozy plump cream accent pillow
        {
          geometry: createRoundedBox(0.26, 0.22, 0.105, 0.042, 2),
          position: [0.06, seatY + 0.26, -d * 0.15],
          rotation: [-0.24, 0.18, 0.08],
          color: '#F5EDE2',
        },
      );
      break;
    }

    case 'sofa': {
      const legH = 0.14;
      const baseY = legH + 0.09;
      const legX = w * 0.44;
      const legZ = d * 0.36;
      const backH = h - baseY - 0.05;

      for (const [lx, lz] of [
        [-legX, -legZ],
        [legX, -legZ],
        [-legX, legZ],
        [legX, legZ],
      ] as const) {
        buckets.wood.push({
          geometry: new THREE.CylinderGeometry(0.03, 0.019, legH, 10),
          position: [lx, legH * 0.5, lz],
          color: accent,
        });
      }
      buckets.wood.push({
        geometry: createRoundedBox(w * 0.94, 0.052, d * 0.84, 0.012, 2),
        position: [0, legH + 0.025, 0],
        color: accent,
      });

      // Soft pillowy bouclé loveseat with rounded cushions, bolsters, throw pillows & folded blanket
      buckets.fabric.push(
        {
          geometry: createRoundedBox(w * 0.92, 0.17, d * 0.82, 0.045, 2),
          position: [0, baseY + 0.06, 0.02],
          color: primary,
        },
        {
          geometry: createRoundedBox(w * 0.41, 0.14, d * 0.69, 0.05, 2),
          position: [-w * 0.21, baseY + 0.195, 0.05],
          color: '#F7F1E7',
        },
        {
          geometry: createRoundedBox(w * 0.41, 0.14, d * 0.69, 0.05, 2),
          position: [w * 0.21, baseY + 0.195, 0.05],
          color: '#F7F1E7',
        },
        {
          geometry: createRoundedBox(w * 0.92, backH, 0.19, 0.068, 2),
          position: [0, baseY + backH * 0.5 + 0.05, -d * 0.34],
          rotation: [-0.09, 0, 0],
          color: primary,
        },
        {
          geometry: createRoundedBox(0.155, 0.34, d * 0.81, 0.06, 2),
          position: [-w * 0.44, baseY + 0.26, 0.01],
          color: primary,
        },
        {
          geometry: createRoundedBox(0.155, 0.34, d * 0.81, 0.06, 2),
          position: [w * 0.44, baseY + 0.26, 0.01],
          color: primary,
        },
        // Sage & terracotta plump throw pillows
        {
          geometry: createRoundedBox(0.27, 0.25, 0.11, 0.045, 2),
          position: [-w * 0.31, baseY + 0.36, -d * 0.16],
          rotation: [-0.22, 0.32, 0.12],
          color: '#88A282',
        },
        {
          geometry: createRoundedBox(0.26, 0.24, 0.105, 0.045, 2),
          position: [w * 0.29, baseY + 0.35, -d * 0.15],
          rotation: [-0.2, -0.28, -0.09],
          color: '#D68664',
        },
        // Draped soft blush knit throw blanket over right arm
        {
          geometry: createRoundedBox(0.185, 0.33, 0.3, 0.052, 2),
          position: [w * 0.44, baseY + 0.28, 0.08],
          color: '#E2B6A0',
        },
      );
      break;
    }

    case 'coffee_table': {
      const topThick = 0.044;
      const legH = h - topThick;
      const legX = w * 0.4;
      const legZ = d * 0.36;

      buckets.wood.push(
        {
          geometry: createRoundedBox(w - 0.03, topThick, d - 0.03, 0.018, 2),
          position: [0, h - topThick * 0.5, 0],
          color: primary,
        },
        {
          geometry: createRoundedBox(w * 0.78, 0.024, d * 0.66, 0.008, 1),
          position: [0, legH * 0.38, 0],
          color: accent,
        },
      );
      const legs: readonly [number, number, number, number][] = [
        [-legX, -legZ, -0.1, 0.1],
        [legX, -legZ, -0.1, -0.1],
        [-legX, legZ, 0.1, 0.1],
        [legX, legZ, 0.1, -0.1],
      ];
      for (const [lx, lz, rx, rz] of legs) {
        buckets.wood.push({
          geometry: new THREE.CylinderGeometry(0.024, 0.014, legH, 10),
          position: [lx, legH * 0.5, lz],
          rotation: [rx, 0, rz],
          color: accent,
        });
      }
      break;
    }

    case 'bookshelf': {
      const sideT = 0.045;
      const shelfYs = [0.1, 0.52, 0.94, 1.36, h - 0.025];
      const bookColors = [
        '#4E6E75',
        '#C87D55',
        '#D9A441',
        '#6B8F71',
        '#B56576',
        '#E5D3B3',
      ];

      buckets.wood.push(
        {
          geometry: new THREE.BoxGeometry(w - 0.02, h, 0.035),
          position: [0, h * 0.5, -d * 0.5 + 0.02],
          color: accent,
        },
        {
          geometry: createRoundedBox(sideT, h, d - 0.02, 0.008, 1),
          position: [-w * 0.5 + sideT * 0.5, h * 0.5, 0],
          color: primary,
        },
        {
          geometry: createRoundedBox(sideT, h, d - 0.02, 0.008, 1),
          position: [w * 0.5 - sideT * 0.5, h * 0.5, 0],
          color: primary,
        },
      );
      for (const sy of shelfYs) {
        buckets.wood.push({
          geometry: createRoundedBox(w - sideT * 1.8, 0.045, d - 0.03, 0.006, 1),
          position: [0, sy, 0],
          color: primary,
        });
      }
      // All 18 cozy books (including slight natural tilts!) merged into 1 matte draw call!
      for (const [shelfIdx, baseY] of [0.125, 0.545, 0.965].entries()) {
        for (const [bIdx, color] of bookColors.entries()) {
          const bw = 0.065;
          const bh = 0.22 + ((bIdx + shelfIdx) % 3) * 0.035;
          const bx = -w * 0.34 + bIdx * 0.115 + (shelfIdx === 1 ? 0.04 : 0);
          const leaning = bIdx === bookColors.length - 1 && shelfIdx === 0;
          buckets.matte.push({
            geometry: createRoundedBox(bw, bh, d * 0.55, 0.008, 1),
            position: [bx + (leaning ? 0.025 : 0), baseY + bh * 0.5, 0.02],
            rotation: [0, 0, leaning ? -0.16 : 0],
            color,
          });
        }
      }
      // Tiny stoneware decorative vase merged into matte bucket (keeps bookshelf at 2 draw calls!)
      buckets.matte.push({
        geometry: new THREE.CylinderGeometry(0.035, 0.055, 0.16, 12),
        position: [-w * 0.18, 1.46, 0.02],
        color: '#EFE5D6',
      });
      break;
    }

    case 'rug': {
      castShadow = false;
      const rugH = Math.max(0.015, h);
      buckets.fabric.push(
        {
          geometry: createRoundedBox(w - 0.04, rugH, d - 0.04, 0.007, 1),
          position: [0, rugH * 0.5, 0],
          color: primary,
        },
        {
          geometry: new THREE.BoxGeometry(w - 0.24, 0.004, d - 0.24),
          position: [0, rugH + 0.002, 0],
          color: accent,
        },
        {
          geometry: new THREE.BoxGeometry(w - 0.38, 0.004, d - 0.38),
          position: [0, rugH + 0.004, 0],
          color: primary,
        },
        {
          geometry: new THREE.BoxGeometry(0.045, rugH * 0.6, d - 0.08),
          position: [-w * 0.5 + 0.014, rugH * 0.35, 0],
          color: accent,
        },
        {
          geometry: new THREE.BoxGeometry(0.045, rugH * 0.6, d - 0.08),
          position: [w * 0.5 - 0.014, rugH * 0.35, 0],
          color: accent,
        },
      );
      break;
    }

    case 'plant': {
      const potH = h * 0.36;
      const potR = Math.min(w, d) * 0.34;
      const leafCount =
        item.visual.variant === 'monstera' || item.footprint.width >= 2 ? 8 : 6;
      const leafScale = Math.min(w, d) * 0.39;

      buckets.ceramic.push(
        {
          geometry: new THREE.CylinderGeometry(potR, potR * 0.72, potH, 16),
          position: [0, potH * 0.5, 0],
          color: accent,
        },
        {
          geometry: new THREE.CylinderGeometry(
            potR * 1.09,
            potR * 1.04,
            0.044,
            16,
          ),
          position: [0, potH - 0.02, 0],
          color: accent,
        },
      );
      buckets.matte.push({
        geometry: new THREE.CylinderGeometry(potR * 0.92, potR * 0.92, 0.02, 12),
        position: [0, potH - 0.005, 0],
        color: '#4A3728',
      });

      for (let idx = 0; idx < leafCount; idx++) {
        const angle = (idx / leafCount) * Math.PI * 2 + 0.35;
        const tilt = 0.45 + (idx % 2) * 0.24;
        const stemH = h * (0.34 + (idx % 3) * 0.11);
        const cosA = Math.cos(angle);
        const sinA = Math.sin(angle);
        const radial = potR * 0.72;
        const shade = idx % 2 === 0 ? primary : '#639460';

        // Stem + sculpted leaf blade placed radially around pot
        buckets.matte.push(
          {
            geometry: new THREE.CylinderGeometry(0.01, 0.014, stemH, 6),
            position: [cosA * radial * 0.5, potH * 0.9 + stemH * 0.46, sinA * radial * 0.5],
            rotation: [sinA * tilt * 0.4, 0, -cosA * tilt * 0.4],
            color: '#3E6540',
          },
          {
            geometry: new THREE.DodecahedronGeometry(leafScale, 1),
            position: [cosA * radial * 0.92, potH * 0.9 + stemH, sinA * radial * 0.92],
            rotation: [sinA * tilt, -angle, -cosA * tilt],
            scale: [1.22, 0.15, 0.88],
            color: shade,
          },
        );
      }
      break;
    }

    case 'teapot_set': {
      buckets.wood.push(
        {
          geometry: new THREE.CylinderGeometry(0.108, 0.1, 0.018, 18),
          position: [0, 0.01, 0],
          color: '#B58958',
        },
        {
          geometry: new THREE.TorusGeometry(0.054, 0.006, 6, 14, Math.PI),
          position: [-0.022, 0.108, -0.008],
          color: '#7C5330',
        },
        {
          geometry: new THREE.SphereGeometry(0.011, 8, 8),
          position: [-0.022, 0.132, -0.008],
          color: '#8B5A34',
        },
      );
      buckets.ceramic.push(
        {
          geometry: new THREE.SphereGeometry(0.058, 16, 12),
          position: [-0.022, 0.068, -0.008],
          scale: [1, 0.84, 1],
          color: primary,
        },
        {
          geometry: new THREE.CylinderGeometry(0.026, 0.03, 0.014, 12),
          position: [-0.022, 0.116, -0.008],
          color: primary,
        },
        {
          geometry: new THREE.CylinderGeometry(0.008, 0.014, 0.055, 8),
          position: [0.036, 0.078, -0.008],
          rotation: [0, 0, -0.78],
          color: primary,
        },
        {
          geometry: new THREE.CylinderGeometry(0.025, 0.019, 0.046, 14),
          position: [0.054, 0.044, 0.036],
          color: accent,
        },
        {
          geometry: new THREE.CylinderGeometry(0.02, 0.02, 0.006, 12),
          position: [0.054, 0.063, 0.036],
          color: '#7F9B58',
        },
      );
      break;
    }

    case 'candle_cluster': {
      const candles = [
        { x: -0.032, z: -0.016, h: 0.12, r: 0.022 },
        { x: 0.028, z: -0.022, h: 0.088, r: 0.02 },
        { x: 0.006, z: 0.032, h: 0.068, r: 0.019 },
      ] as const;
      buckets.ceramic.push({
        geometry: new THREE.CylinderGeometry(0.095, 0.08, 0.02, 16),
        position: [0, 0.012, 0],
        color: accent,
      });
      for (const c of candles) {
        buckets.ceramic.push({
          geometry: new THREE.CylinderGeometry(c.r, c.r * 1.04, c.h, 12),
          position: [c.x, 0.015 + c.h * 0.5, c.z],
          color: primary,
        });
      }
      break;
    }

    case 'cushion_pile': {
      const radius = Math.min(w, d) * 0.44;
      buckets.fabric.push(
        {
          geometry: new THREE.CylinderGeometry(
            radius * 0.96,
            radius * 0.94,
            h * 0.72,
            18,
          ),
          position: [0, h * 0.44, 0],
          color: primary,
        },
        {
          geometry: new THREE.SphereGeometry(radius * 0.95, 16, 10),
          position: [0, h * 0.76, 0],
          scale: [1, 0.34, 1],
          color: primary,
        },
        {
          geometry: new THREE.TorusGeometry(radius * 0.96, 0.018, 8, 22),
          position: [0, h * 0.46, 0],
          rotation: [Math.PI / 2, 0, 0],
          color: accent,
        },
        {
          geometry: createRoundedBox(radius * 1.15, 0.105, radius * 0.95, 0.04, 2),
          position: [0.04, h * 0.92, -0.02],
          rotation: [0.08, 0.42, -0.06],
          color: accent,
        },
      );
      break;
    }

    case 'wall_shelf': {
      const plankT = 0.036;
      const shelfD = 0.22;
      buckets.wood.push(
        {
          geometry: createRoundedBox(w - 0.04, plankT, shelfD, 0.008, 1),
          position: [0, -0.04, shelfD * 0.5],
          color: primary,
        },
        {
          geometry: new THREE.BoxGeometry(0.022, 0.09, 0.11),
          position: [-w * 0.34, -0.095, 0.065],
          color: '#B89443',
        },
        {
          geometry: new THREE.BoxGeometry(0.022, 0.09, 0.11),
          position: [w * 0.34, -0.095, 0.065],
          color: '#B89443',
        },
      );
      buckets.matte.push(
        {
          geometry: new THREE.CylinderGeometry(0.034, 0.042, 0.11, 12),
          position: [-w * 0.3, 0.032, 0.11],
          color: '#EFE7DA',
        },
        {
          geometry: new THREE.DodecahedronGeometry(0.065, 1),
          position: [-w * 0.3, 0.11, 0.12],
          color: accent,
        },
        {
          geometry: new THREE.DodecahedronGeometry(0.042, 0),
          position: [-w * 0.26, 0.02, 0.18],
          color: '#597F58',
        },
        {
          geometry: createRoundedBox(0.052, 0.16, 0.14, 0.007, 1),
          position: [w * 0.14, 0.06, 0.11],
          color: '#4E6E75',
        },
        {
          geometry: createRoundedBox(0.052, 0.19, 0.14, 0.007, 1),
          position: [w * 0.21, 0.075, 0.11],
          color: '#C87D55',
        },
        {
          geometry: createRoundedBox(0.052, 0.15, 0.14, 0.007, 1),
          position: [w * 0.28, 0.055, 0.11],
          color: '#D9A441',
        },
      );
      break;
    }

    case 'cat_bed': {
      const r = Math.min(w, d) * 0.44;
      // Woven wicker basket + braided rim
      buckets.wood.push(
        {
          geometry: new THREE.CylinderGeometry(r, r * 0.9, 0.11, 20),
          position: [0, 0.055, 0],
          color: primary,
        },
        {
          geometry: new THREE.TorusGeometry(r * 0.94, 0.042, 10, 22),
          position: [0, 0.12, 0],
          rotation: [Math.PI / 2, 0, 0],
          color: primary,
        },
      );
      // Soft cream fleece cushion + adorable curled-up sleeping ginger cat!
      buckets.fabric.push(
        {
          geometry: new THREE.SphereGeometry(r * 0.84, 16, 10),
          position: [0, 0.088, 0],
          scale: [1, 0.35, 1],
          color: accent,
        },
        // Curled ginger cat body
        {
          geometry: new THREE.SphereGeometry(r * 0.5, 16, 12),
          position: [-0.02, 0.165, -0.015],
          scale: [1.18, 0.66, 0.92],
          color: '#D98E4E',
        },
        // Soft cream belly patch
        {
          geometry: new THREE.SphereGeometry(r * 0.34, 12, 10),
          position: [0.02, 0.155, 0.02],
          scale: [1.0, 0.52, 0.85],
          color: '#F6E3C8',
        },
        // Cat head resting gently near paws
        {
          geometry: new THREE.SphereGeometry(r * 0.27, 14, 12),
          position: [0.075, 0.19, 0.04],
          scale: [1.06, 0.92, 0.96],
          color: '#E09756',
        },
        // Two cute triangular cat ears
        {
          geometry: new THREE.ConeGeometry(0.022, 0.044, 4),
          position: [0.055, 0.242, 0.018],
          rotation: [0.15, 0.3, 0.24],
          color: '#CF7E3E',
        },
        {
          geometry: new THREE.ConeGeometry(0.022, 0.044, 4),
          position: [0.095, 0.242, 0.014],
          rotation: [0.15, -0.3, -0.22],
          color: '#CF7E3E',
        },
        // Curled fluffy tail tucked snugly around side
        {
          geometry: new THREE.TorusGeometry(r * 0.44, 0.026, 8, 16, Math.PI * 1.15),
          position: [-0.01, 0.148, 0.01],
          rotation: [Math.PI / 2, 0, 0.55],
          color: '#D18242',
        },
      );
      break;
    }

    case 'easel': {
      buckets.wood.push(
        {
          geometry: new THREE.BoxGeometry(0.036, h * 0.98, 0.036),
          position: [-0.14, h * 0.48, 0.04],
          rotation: [-0.14, 0, -0.1],
          color: primary,
        },
        {
          geometry: new THREE.BoxGeometry(0.036, h * 0.98, 0.036),
          position: [0.14, h * 0.48, 0.04],
          rotation: [-0.14, 0, 0.1],
          color: primary,
        },
        {
          geometry: new THREE.BoxGeometry(0.034, h * 0.95, 0.034),
          position: [0, h * 0.46, -0.18],
          rotation: [0.26, 0, 0],
          color: primary,
        },
        {
          geometry: createRoundedBox(0.46, 0.032, 0.085, 0.006, 1),
          position: [0, h * 0.46, 0.11],
          color: primary,
        },
      );
      // Stretched painted sunset canvas merged cleanly in matte bucket
      buckets.matte.push(
        {
          geometry: createRoundedBox(0.42, 0.52, 0.024, 0.005, 1),
          position: [0, h * 0.67, 0.075],
          rotation: [-0.14, 0, 0],
          color: accent,
        },
        {
          geometry: new THREE.PlaneGeometry(0.37, 0.28),
          position: [0, h * 0.67 + 0.068, 0.089],
          rotation: [-0.14, 0, 0],
          color: '#F2C08A',
        },
        {
          geometry: new THREE.CircleGeometry(0.055, 16),
          position: [0.06, h * 0.67 + 0.108, 0.092],
          rotation: [-0.14, 0, 0],
          color: '#FFF2C6',
        },
        {
          geometry: new THREE.PlaneGeometry(0.37, 0.18),
          position: [0, h * 0.67 - 0.118, 0.116],
          rotation: [-0.14, 0, 0],
          color: '#6F9070',
        },
      );
      break;
    }

    case 'floor_lamp': {
      buckets.wood.push({
        geometry: new THREE.CylinderGeometry(0.15, 0.165, 0.048, 18),
        position: [0, 0.024, 0],
        color: '#6D4A2E',
      });
      buckets.metal.push(
        {
          geometry: new THREE.CylinderGeometry(0.055, 0.068, 0.022, 14),
          position: [0, 0.055, 0],
          color: primary,
        },
        {
          geometry: new THREE.CylinderGeometry(0.014, 0.018, h * 0.86, 10),
          position: [0, h * 0.48, 0],
          color: primary,
        },
      );
      break;
    }

    case 'lamp': {
      buckets.metal.push(
        {
          geometry: new THREE.CylinderGeometry(0.075, 0.085, 0.036, 14),
          position: [0, 0.018, 0],
          color: primary,
        },
        {
          geometry: new THREE.CylinderGeometry(0.012, 0.015, h * 0.62, 8),
          position: [0, h * 0.34, -0.02],
          rotation: [0.14, 0, 0],
          color: primary,
        },
        {
          geometry: new THREE.CylinderGeometry(0.011, 0.012, h * 0.32, 8),
          position: [0, h * 0.72, 0.015],
          rotation: [-0.4, 0, 0],
          color: primary,
        },
      );
      break;
    }

    case 'vinyl_player': {
      buckets.wood.push({
        geometry: createRoundedBox(w * 0.86, h * 0.56, d * 0.78, 0.016, 2),
        position: [0, h * 0.36, 0],
        color: primary,
      });
      buckets.metal.push(
        {
          geometry: new THREE.CylinderGeometry(0.022, 0.024, 0.04, 10),
          position: [w * 0.27, h * 0.72, -d * 0.2],
          color: '#C8CDD3',
        },
        {
          geometry: new THREE.CylinderGeometry(0.007, 0.007, d * 0.48, 8),
          position: [w * 0.2, h * 0.78, 0.02],
          rotation: [Math.PI / 2, 0, 0.32],
          color: '#D8DCE0',
        },
      );
      break;
    }

    case 'frame': {
      const border = 0.04;
      const frameDepth = 0.032;
      buckets.wood.push({
        geometry: createRoundedBox(w - 0.04, h - 0.04, frameDepth, 0.008, 1),
        position: [0, 0, frameDepth * 0.5],
        color: primary,
      });
      buckets.matte.push(
        {
          geometry: new THREE.PlaneGeometry(w - border * 2.6, h - border * 2.6),
          position: [0, 0, frameDepth + 0.003],
          color: accent,
        },
        {
          geometry: new THREE.PlaneGeometry(w - border * 4.4, h - border * 4.4),
          position: [0, 0, frameDepth + 0.006],
          color: '#7C9A7E',
        },
        {
          geometry: new THREE.CircleGeometry(Math.min(w, h) * 0.14, 14),
          position: [w * 0.08, h * 0.07, frameDepth + 0.009],
          color: '#E9B872',
        },
      );
      break;
    }

    case 'cardboard_box': {
      buckets.matte.push(
        {
          geometry: createRoundedBox(w * 0.86, h, d * 0.86, 0.012, 1),
          position: [0, h * 0.5, 0],
          color: primary,
        },
        {
          geometry: new THREE.BoxGeometry(w * 0.87, 0.006, 0.065),
          position: [0, h + 0.003, 0],
          color: '#D9BC8C',
        },
        {
          geometry: new THREE.BoxGeometry(0.006, h * 0.34, 0.065),
          position: [-w * 0.433, h * 0.82, 0],
          color: '#D9BC8C',
        },
        {
          geometry: new THREE.PlaneGeometry(0.14, 0.09),
          position: [w * 0.14, h * 0.58, d * 0.433],
          color: '#F4EDE0',
        },
      );
      break;
    }

    case 'plank': {
      if (isWall) {
        const boardH = h * 0.21;
        const boardT = 0.036;
        const planks = [
          {
            y: h * 0.27,
            rotZ: 0.035 + (pryStage >= 1 ? 0.11 : 0),
            rotY: pryStage >= 1 ? 0.14 : 0,
            pullZ: pryStage >= 1 ? 0.052 : 0,
            looseNail: pryStage >= 1,
          },
          {
            y: 0.0,
            rotZ: -0.05 - (pryStage >= 2 ? 0.13 : 0),
            rotY: pryStage >= 2 ? -0.16 : 0,
            pullZ: pryStage >= 2 ? 0.068 : 0,
            looseNail: pryStage >= 2,
          },
          {
            y: -h * 0.27,
            rotZ: 0.025 + (pryStage >= 2 ? 0.05 : 0),
            rotY: pryStage >= 2 ? 0.06 : 0,
            pullZ: pryStage >= 2 ? 0.024 : 0,
            looseNail: false,
          },
        ];
        for (const [idx, p] of planks.entries()) {
          const z = boardT * 0.5 + idx * 0.006 + p.pullZ;
          buckets.wood.push(
            {
              geometry: new THREE.BoxGeometry(w + 0.06, boardH, boardT),
              position: [0, p.y, z],
              rotation: [0, p.rotY, p.rotZ],
              color: idx === 1 ? accent : primary,
            },
            {
              geometry: new THREE.CylinderGeometry(0.012, 0.012, 0.016, 6),
              position: [
                -w * 0.44,
                p.y - w * 0.44 * Math.sin(p.rotZ),
                z + boardT * 0.55 + (p.looseNail ? 0.022 : 0),
              ],
              color: '#2D2B2A',
            },
            {
              geometry: new THREE.CylinderGeometry(0.012, 0.012, 0.016, 6),
              position: [
                w * 0.44,
                p.y + w * 0.44 * Math.sin(p.rotZ),
                z + boardT * 0.55 + (p.looseNail ? 0.012 : 0),
              ],
              color: '#2D2B2A',
            },
          );
        }
      } else {
        const lift1 = pryStage >= 1 ? 0.055 : 0;
        const lift2 = pryStage >= 2 ? 0.068 : 0;
        buckets.wood.push(
          {
            geometry: new THREE.BoxGeometry(w * 0.94, 0.032, d * 0.44),
            position: [-0.02, 0.028 + lift1, -0.03],
            rotation: [0.04 + lift1 * 1.4, 0.03, 0.06 + lift1 * 1.8],
            color: primary,
          },
          {
            geometry: new THREE.BoxGeometry(w * 0.88, 0.03, d * 0.42),
            position: [0.02, 0.022 + lift2, 0.045],
            rotation: [-0.03 - lift2 * 1.2, -0.04, -0.04 - lift2 * 1.6],
            color: accent,
          },
        );
      }
      break;
    }

    case 'trash_pile': {
      if (item.visual.variant === 'soda_cans') {
        buckets.metal.push(
          {
            geometry: new THREE.CylinderGeometry(0.032, 0.032, 0.1, 10),
            position: [-0.045, 0.05, -0.02],
            rotation: [0.15, 0.2, 0.1],
            color: primary,
          },
          {
            geometry: new THREE.CylinderGeometry(0.03, 0.03, 0.095, 10),
            position: [0.045, 0.032, 0.03],
            rotation: [Math.PI / 2, 0.4, 0.8],
            color: accent,
          },
          {
            geometry: new THREE.CylinderGeometry(0.03, 0.03, 0.095, 10),
            position: [0.01, 0.032, -0.055],
            rotation: [Math.PI / 2, 0.2, -0.5],
            color: primary,
          },
        );
      } else if (item.visual.variant === 'dust_bunny') {
        const puffs = [
          [0, 0.042, 0, 0.052],
          [-0.048, 0.032, 0.028, 0.038],
          [0.048, 0.03, -0.022, 0.036],
          [0.015, 0.035, 0.046, 0.034],
        ] as const;
        for (const [idx, [px, py, pz, pr]] of puffs.entries()) {
          buckets.matte.push({
            geometry: new THREE.DodecahedronGeometry(pr, 0),
            position: [px, py, pz],
            color: idx % 2 === 0 ? primary : accent,
          });
        }
      } else {
        const balls = [
          [0, 0.06, 0, 0.065],
          [-0.055, 0.045, 0.035, 0.05],
          [0.06, 0.045, -0.025, 0.048],
          [-0.025, 0.042, -0.055, 0.045],
          [0.03, 0.095, 0.02, 0.042],
        ] as const;
        for (const [idx, [bx, by, bz, br]] of balls.entries()) {
          buckets.matte.push({
            geometry: new THREE.IcosahedronGeometry(br, 0),
            position: [bx, by, bz],
            rotation: [idx * 0.7, idx * 1.1, idx * 0.4],
            color: idx % 2 === 0 ? primary : accent,
          });
        }
      }
      break;
    }

    case 'cylinder': {
      if (item.category === 'furniture') {
        const topThick = 0.042;
        const radius = Math.min(w, d) * 0.46;
        const legH = h - topThick;
        const legAngles = [0, (Math.PI * 2) / 3, (Math.PI * 4) / 3];
        buckets.wood.push({
          geometry: new THREE.CylinderGeometry(radius, radius * 0.96, topThick, 22),
          position: [0, h - topThick * 0.5, 0],
          color: primary,
        });
        for (const angle of legAngles) {
          buckets.wood.push({
            geometry: new THREE.CylinderGeometry(0.022, 0.015, legH, 8),
            position: [
              Math.cos(angle) * radius * 0.56,
              legH * 0.5,
              Math.sin(angle) * radius * 0.56,
            ],
            rotation: [Math.sin(angle) * 0.1, 0, -Math.cos(angle) * 0.1],
            color: accent,
          });
        }
      } else {
        const mugR = Math.min(w, d) * 0.24;
        buckets.ceramic.push(
          {
            geometry: new THREE.CylinderGeometry(mugR, mugR * 0.92, h, 14),
            position: [0, h * 0.5, 0],
            color: primary,
          },
          {
            geometry: new THREE.CylinderGeometry(
              mugR * 0.82,
              mugR * 0.82,
              0.01,
              12,
            ),
            position: [0, h * 0.88, 0],
            color: '#5C3B24',
          },
          {
            geometry: new THREE.TorusGeometry(h * 0.26, 0.011, 8, 12, Math.PI),
            position: [mugR * 0.96, h * 0.52, 0],
            color: accent,
          },
        );
      }
      break;
    }

    case 'box': {
      const bookH = h / 3;
      const books = [
        { y: bookH * 0.5, rotY: 0.08, color: primary, scale: 1.0 },
        { y: bookH * 1.5, rotY: -0.14, color: accent, scale: 0.92 },
        { y: bookH * 2.5, rotY: 0.22, color: '#D9A441', scale: 0.84 },
      ];
      for (const b of books) {
        buckets.matte.push(
          {
            geometry: createRoundedBox(
              w * 0.72 * b.scale,
              bookH * 0.92,
              d * 0.56 * b.scale,
              0.006,
              1,
            ),
            position: [0, b.y, 0],
            rotation: [0, b.rotY, 0],
            color: b.color,
          },
          {
            geometry: new THREE.BoxGeometry(
              w * 0.68 * b.scale,
              bookH * 0.72,
              0.008,
            ),
            position: [
              Math.sin(b.rotY) * d * 0.275 * b.scale,
              b.y,
              Math.cos(b.rotY) * d * 0.275 * b.scale,
            ],
            rotation: [0, b.rotY, 0],
            color: '#F2EAE0',
          },
        );
      }
      break;
    }
  }

  const results: MergedBucketMesh[] = [];
  const order: readonly MaterialBucket[] = [
    'wood',
    'fabric',
    'ceramic',
    'metal',
    'matte',
  ];
  for (const bucket of order) {
    const list = buckets[bucket];
    if (list.length > 0) {
      results.push({
        bucket,
        geometry: mergeColoredGeometries(list),
        castShadow,
      });
    }
  }
  return results;
}

interface ProceduralItemMeshProps {
  readonly item: CatalogItem;
  readonly mountType: MountType;
  readonly cellSizeMeters: number;
  readonly mood: LightingMood;
  readonly pryStage?: number;
  readonly isGhost?: boolean;
}

/**
 * High-craft curved cozy furniture & decor renderer with per-item vertex-colored
 * geometry merging (reducing 12–26 draw calls per furniture piece down to 1–2!).
 */
export const ProceduralItemMesh = memo(function ProceduralItemMesh({
  item,
  mountType,
  cellSizeMeters,
  mood,
  pryStage = 0,
  isGhost = false,
}: ProceduralItemMeshProps) {
  const pbr = useFurniturePbr();
  const w = item.footprint.width * cellSizeMeters;
  const d = item.footprint.depth * cellSizeMeters;
  const h = item.footprint.heightMeters;
  const accent = item.visual.accentColor ?? '#6E5540';
  const isWall =
    mountType === 'wall_north' ||
    mountType === 'wall_west' ||
    mountType === 'wall_east' ||
    mountType === 'wall_south';

  const batches = useMemo(
    () => buildStaticItemBatches(item, isWall, cellSizeMeters, pryStage),
    [item, isWall, cellSizeMeters, pryStage],
  );

  useEffect(() => {
    return () => {
      for (const b of batches) {
        b.geometry.dispose();
      }
    };
  }, [batches]);

  const isNight = mood === 'rainy_night';
  const isGolden = mood === 'golden_hour';

  return (
    <group>
      {/* Batched static sub-parts sharing global vertex-colored PBR materials */}
      {batches.map((b) => (
        <mesh
          key={b.bucket}
          geometry={b.geometry}
          material={pbr ? pbr.materials[b.bucket] : undefined}
          castShadow={b.castShadow}
          receiveShadow
        >
          {!pbr && <meshStandardMaterial vertexColors roughness={0.82} />}
        </mesh>
      ))}

      {/* Dynamic glowing/animated attachments only for hero interactive/lighting shapes */}
      {item.visual.shape === 'floor_lamp' && (
        <>
          <LampGlowingShade
            variant="floor_lamp"
            h={h}
            accent={accent}
            mood={mood}
          />
          {!isGhost && (
            <LampWarmHalo
              position={[0, h - 0.22, 0]}
              opacity={isNight ? 0.86 : isGolden ? 0.48 : 0.06}
              scale={isNight ? 0.96 : isGolden ? 0.66 : 0.36}
            />
          )}
        </>
      )}

      {item.visual.shape === 'lamp' && (
        <>
          <LampGlowingShade variant="lamp" h={h} accent={accent} mood={mood} />
          {!isGhost && (
            <LampWarmHalo
              position={[0, h * 0.76, 0.055]}
              opacity={isNight ? 0.82 : isGolden ? 0.45 : 0.06}
              scale={isNight ? 0.66 : isGolden ? 0.46 : 0.28}
            />
          )}
        </>
      )}

      {item.visual.shape === 'vinyl_player' && (
        <SpinningVinylDisc
          x={-w * 0.07}
          y={h * 0.68}
          radius={d * 0.32}
          accent={accent}
          spinning={!isGhost}
        />
      )}

      {item.visual.shape === 'candle_cluster' && !isGhost && (
        <>
          <FlickeringCandleFlames
            candles={[
              { x: -0.032, z: -0.016, topY: 0.135 },
              { x: 0.028, z: -0.022, topY: 0.103 },
              { x: 0.006, z: 0.032, topY: 0.083 },
            ]}
            mood={mood}
          />
          <LampWarmHalo
            position={[0, 0.145, 0]}
            opacity={isNight ? 0.72 : isGolden ? 0.42 : 0.16}
            scale={isNight ? 0.44 : 0.34}
          />
        </>
      )}
    </group>
  );
});
