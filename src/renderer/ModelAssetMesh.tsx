import {
  Component,
  memo,
  Suspense,
  useMemo,
  type ErrorInfo,
  type ReactNode,
} from 'react';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { clone as cloneSkeletonScene } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { CatalogItem, LightingMood, MountType } from '../core';
import { ProceduralItemMesh } from './ProceduralItemMesh';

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

function LoadedGltfModel({
  modelUrl,
  item,
  mountType,
  cellSizeMeters,
  isGhost = false,
  ghostMaterial,
}: {
  readonly modelUrl: string;
  readonly item: CatalogItem;
  readonly mountType: MountType;
  readonly cellSizeMeters: number;
  readonly isGhost?: boolean;
  readonly ghostMaterial?: THREE.Material;
}) {
  const resolvedUrl = resolveAssetUrl(modelUrl);
  // Second argument `true` enables offline Draco decoding via `public/draco/`.
  const gltf = useGLTF(resolvedUrl, true);

  const normalized = useMemo(() => {
    const cloned = cloneSkeletonScene(gltf.scene);
    const shouldCastShadow = !isGhost && item.category !== 'rug';

    cloned.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = shouldCastShadow;
        obj.receiveShadow = !isGhost;
        if (isGhost) {
          if (ghostMaterial) {
            obj.material = ghostMaterial;
          }
          obj.raycast = NO_RAYCAST;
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
    };
  }, [
    gltf.scene,
    item,
    cellSizeMeters,
    mountType,
    isGhost,
    ghostMaterial,
  ]);

  return (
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
  );
}

/**
 * Loads an offline Draco-compressed `.glb` defined on `item.visual.modelUrl`,
 * auto-normalizes its scale and pivot to the catalog footprint (handling empty/nested
 * scenes, rug shadows, and async ghost overrides), and seamlessly falls back to
 * `<ProceduralItemMesh />` while loading or if missing/invalid.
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
          isGhost={isGhost}
          ghostMaterial={ghostMaterial}
        />
      </Suspense>
    </ModelErrorBoundary>
  );
});
