import {
  Component,
  memo,
  Suspense,
  useEffect,
  useMemo,
  useRef,
  type ErrorInfo,
  type ReactNode,
} from 'react';
import { useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { clone as cloneSkeletonScene } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { CatalogItem, LightingMood, MountType } from '../core';
import { LampWarmHalo, ProceduralItemMesh } from './ProceduralItemMesh';

const NO_RAYCAST = () => false;

/**
 * Resolves a model/decoder relative path cleanly against Vite's `BASE_URL`
 * (works identically under root `/`, relative `./`, subpath deployments, and Capacitor WebView).
 */
export function resolveAssetUrl(
  rawUrl: string,
  baseUrl: string = import.meta.env.BASE_URL,
): string {
  if (/^https?:\/\//i.test(rawUrl) || rawUrl.startsWith('data:')) {
    return rawUrl;
  }
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  let trimmed = rawUrl;
  while (trimmed.startsWith('./')) {
    trimmed = trimmed.slice(2);
  }
  while (trimmed.startsWith('/')) {
    trimmed = trimmed.slice(1);
  }
  return `${normalizedBase}${trimmed}`;
}

// Configure offline Draco glTF decoder path once using normalized base URL.
useGLTF.setDecoderPath(resolveAssetUrl('draco/'));

export interface NormalizedModelTransform {
  readonly scale: number;
  readonly position: readonly [number, number, number];
}

/**
 * Computes uniform scale and pivot alignment for a loaded GLTF object so it fits
 * snugly inside the catalog item's physical footprint and aligns its base to `y = 0`
 * (or back face to `z = 0` for wall-mounted items), safely guarding empty meshes.
 */
export function computeNormalizedModelTransform(
  object: THREE.Object3D,
  item: Pick<CatalogItem, 'footprint'>,
  mountType: MountType,
  cellSizeMeters: number,
): NormalizedModelTransform {
  object.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(object);
  if (box.isEmpty()) {
    return { scale: 1, position: [0, 0, 0] };
  }

  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const targetW = item.footprint.width * cellSizeMeters;
  const targetD = item.footprint.depth * cellSizeMeters;
  const targetH = item.footprint.heightMeters;

  const safeX = size.x > 1e-4 ? size.x : targetW;
  const safeY = size.y > 1e-4 ? size.y : targetH;
  const safeZ = size.z > 1e-4 ? size.z : targetD;

  const uniformScale = Math.min(
    targetW / safeX,
    targetH / safeY,
    targetD / safeZ,
  );
  if (!Number.isFinite(uniformScale) || uniformScale <= 0) {
    return { scale: 1, position: [0, 0, 0] };
  }

  const isWall =
    mountType === 'wall_north' ||
    mountType === 'wall_west' ||
    mountType === 'wall_east' ||
    mountType === 'wall_south';

  const offsetX = -center.x * uniformScale;
  const offsetY = isWall
    ? -center.y * uniformScale
    : -box.min.y * uniformScale;
  const offsetZ = isWall
    ? -box.min.z * uniformScale
    : -center.z * uniformScale;

  return {
    scale: uniformScale,
    position: [offsetX, offsetY, offsetZ],
  };
}

interface ModelAssetMeshProps {
  readonly item: CatalogItem;
  readonly mountType: MountType;
  readonly cellSizeMeters: number;
  readonly mood: LightingMood;
  readonly isGhost?: boolean;
  readonly ghostMaterial?: THREE.Material;
}

interface ModelErrorBoundaryProps {
  readonly resetKey: string;
  readonly fallback: ReactNode;
  readonly children: ReactNode;
}

interface ModelErrorBoundaryState {
  hasError: boolean;
}

class ModelErrorBoundary extends Component<
  ModelErrorBoundaryProps,
  ModelErrorBoundaryState
> {
  constructor(props: ModelErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): ModelErrorBoundaryState {
    return { hasError: true };
  }

  override componentDidCatch(_error: Error, _info: ErrorInfo): void {
    // Gracefully fall back to ProceduralItemMesh when an optional GLB fails to load.
  }

  override componentDidUpdate(prevProps: ModelErrorBoundaryProps): void {
    if (prevProps.resetKey !== this.props.resetKey && this.state.hasError) {
      this.setState({ hasError: false });
    }
  }

  override render(): ReactNode {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

/**
 * Computes the target emissiveIntensity multiplier for lighting GLB models
 * across the three Cozy Room lighting moods.
 */
export function getLightingModelEmissiveIntensity(mood: LightingMood): number {
  if (mood === 'rainy_night') {
    return 2.55;
  }
  if (mood === 'golden_hour') {
    return 1.35;
  }
  return 0.24;
}

/**
 * Pure, zero-allocation ambient breeze sway angles (in radians) for named
 * `*Foliage` nodes inside botanical GLB models (keeps the pot rock-solid while
 * giving the upper canopy a subtle living breath).
 */
export function computeFoliageBreezeSwayX(
  elapsedSeconds: number,
  phaseOffset = 0,
): number {
  const t = elapsedSeconds + phaseOffset;
  return 0.011 * Math.sin(t * 0.85) + 0.005 * Math.sin(t * 1.47 + 0.9);
}

export function computeFoliageBreezeSwayZ(
  elapsedSeconds: number,
  phaseOffset = 0,
): number {
  const t = elapsedSeconds + phaseOffset;
  return 0.009 * Math.cos(t * 0.67 + 0.4) + 0.004 * Math.sin(t * 1.23 + 2.1);
}

function LoadedGltfModel({
  modelUrl,
  item,
  mountType,
  cellSizeMeters,
  mood,
  isGhost = false,
  ghostMaterial,
}: {
  readonly modelUrl: string;
  readonly item: CatalogItem;
  readonly mountType: MountType;
  readonly cellSizeMeters: number;
  readonly mood: LightingMood;
  readonly isGhost?: boolean;
  readonly ghostMaterial?: THREE.Material;
}) {
  const resolvedUrl = resolveAssetUrl(modelUrl);
  // Second argument `true` enables offline Draco decoding via `public/draco/`.
  const gltf = useGLTF(resolvedUrl, true);
  const latestMoodRef = useRef<LightingMood>(mood);
  latestMoodRef.current = mood;

  const normalized = useMemo(() => {
    const cloned = cloneSkeletonScene(gltf.scene);
    const shouldCastShadow = !isGhost && item.category !== 'rug';
    const shouldModulateEmissive = !isGhost && item.category === 'lighting';
    const shouldDetectFoliageSway = !isGhost && item.category === 'plant';
    const initialEmissiveIntensity = getLightingModelEmissiveIntensity(
      latestMoodRef.current,
    );
    const clonedEmissiveMaterials: THREE.MeshStandardMaterial[] = [];
    const clonedMaterialMap = new Map<
      THREE.Material,
      THREE.MeshStandardMaterial
    >();
    let foliageSwayNode: THREE.Object3D | null = null;
    let foliageBaseRotX = 0;
    let foliageBaseRotZ = 0;

    cloned.traverse((obj) => {
      if (
        shouldDetectFoliageSway &&
        foliageSwayNode === null &&
        /Foliage$/i.test(obj.name)
      ) {
        foliageSwayNode = obj;
        foliageBaseRotX = obj.rotation.x;
        foliageBaseRotZ = obj.rotation.z;
      }
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = shouldCastShadow;
        obj.receiveShadow = !isGhost;
        if (isGhost) {
          if (ghostMaterial) {
            obj.material = ghostMaterial;
          }
          obj.raycast = NO_RAYCAST;
        } else if (shouldModulateEmissive) {
          const cloneIfEmissive = (mat: THREE.Material): THREE.Material => {
            if (!(mat instanceof THREE.MeshStandardMaterial)) {
              return mat;
            }
            const hasEmission =
              mat.emissiveMap !== null ||
              mat.emissive.r > 0 ||
              mat.emissive.g > 0 ||
              mat.emissive.b > 0;
            if (!hasEmission) {
              return mat;
            }
            let copy = clonedMaterialMap.get(mat);
            if (!copy) {
              copy = mat.clone();
              copy.emissiveIntensity = initialEmissiveIntensity;
              clonedMaterialMap.set(mat, copy);
              clonedEmissiveMaterials.push(copy);
            }
            return copy;
          };

          if (Array.isArray(obj.material)) {
            obj.material = obj.material.map(cloneIfEmissive);
          } else if (obj.material) {
            obj.material = cloneIfEmissive(obj.material);
          }
        }
      }
    });

    const transform = computeNormalizedModelTransform(
      cloned,
      item,
      mountType,
      cellSizeMeters,
    );

    return {
      object: cloned,
      scale: transform.scale,
      position: transform.position,
      emissiveMaterials: clonedEmissiveMaterials,
      foliageSwayNode: foliageSwayNode as THREE.Object3D | null,
      foliageBaseRotX,
      foliageBaseRotZ,
    };
  }, [
    gltf.scene,
    item,
    cellSizeMeters,
    mountType,
    isGhost,
    ghostMaterial,
  ]);

  // Explicitly dispose cloned emissive materials on unmount or re-clone (zero GPU leaks).
  useEffect(() => {
    return () => {
      for (const mat of normalized.emissiveMaterials) {
        mat.dispose();
      }
    };
  }, [normalized.emissiveMaterials]);

  useFrame((state, rawDelta) => {
    const mats = normalized.emissiveMaterials;
    if (mats.length > 0) {
      const target = getLightingModelEmissiveIntensity(mood);
      const step = 1 - Math.exp(-Math.min(rawDelta, 0.05) * 5.0);
      for (let i = 0; i < mats.length; i++) {
        const mat = mats[i];
        if (!mat) {
          continue;
        }
        const diff = target - mat.emissiveIntensity;
        if (Math.abs(diff) > 0.002) {
          mat.emissiveIntensity += diff * step;
        }
      }
    }

    const swayNode = normalized.foliageSwayNode;
    if (swayNode) {
      const elapsed = state.clock.elapsedTime;
      swayNode.rotation.x =
        normalized.foliageBaseRotX + computeFoliageBreezeSwayX(elapsed);
      swayNode.rotation.z =
        normalized.foliageBaseRotZ + computeFoliageBreezeSwayZ(elapsed);
    }
  });

  const isNight = mood === 'rainy_night';
  const isGolden = mood === 'golden_hour';
  const h = item.footprint.heightMeters;

  return (
    <group>
      <group
        position={[
          normalized.position[0],
          normalized.position[1],
          normalized.position[2],
        ]}
        scale={[normalized.scale, normalized.scale, normalized.scale]}
      >
        <primitive object={normalized.object} />
      </group>

      {!isGhost && item.visual.shape === 'lamp' && (
        <LampWarmHalo
          position={[0, h * 0.63, 0.068]}
          opacity={isNight ? 0.54 : isGolden ? 0.34 : 0.04}
          scale={isNight ? 0.48 : isGolden ? 0.36 : 0.24}
        />
      )}

      {!isGhost && item.visual.shape === 'floor_lamp' && (
        <LampWarmHalo
          position={[0, h - 0.22, 0]}
          opacity={isNight ? 0.84 : isGolden ? 0.46 : 0.05}
          scale={isNight ? 0.94 : isGolden ? 0.64 : 0.34}
        />
      )}
    </group>
  );
}

/**
 * Loads an offline Draco-compressed `.glb` defined on `item.visual.modelUrl`,
 * auto-normalizes its scale and pivot to the catalog footprint (handling empty/nested
 * scenes, rug shadows, mood-reactive emissive lighting, and async ghost overrides), and
 * seamlessly falls back to `<ProceduralItemMesh />` while loading or if missing/invalid.
 */
export const ModelAssetMesh = memo(function ModelAssetMesh({
  item,
  mountType,
  cellSizeMeters,
  mood,
  isGhost = false,
  ghostMaterial,
}: ModelAssetMeshProps) {
  const modelUrl = item.visual.modelUrl;
  const fallback = (
    <ProceduralItemMesh
      item={item}
      mountType={mountType}
      cellSizeMeters={cellSizeMeters}
      mood={mood}
      isGhost={isGhost}
    />
  );

  if (!modelUrl) {
    return fallback;
  }

  return (
    <ModelErrorBoundary resetKey={modelUrl} fallback={fallback}>
      <Suspense fallback={fallback}>
        <LoadedGltfModel
          modelUrl={modelUrl}
          item={item}
          mountType={mountType}
          cellSizeMeters={cellSizeMeters}
          mood={mood}
          isGhost={isGhost}
          ghostMaterial={ghostMaterial}
        />
      </Suspense>
    </ModelErrorBoundary>
  );
});
