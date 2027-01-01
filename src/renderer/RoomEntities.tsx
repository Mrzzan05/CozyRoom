import {
  memo,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import {
  getDescendantEntities,
  getEntityFootprintCells,
  getRotatedFootprint,
  getSupportElevationMeters,
  gridToWorldCenter,
  validateEntityPlacement,
  type CatalogItem,
  type LightingMood,
  type MountType,
  type RoomDefinition,
  type RoomEntitySpawn,
  type ToolId,
} from '../core';
import {
  CROWBAR_PRY_HITS_REQUIRED,
  useGameStore,
} from '../store/useGameStore';
import { useFurniturePbr } from './furnitureMaterialsContext';
import { ModelAssetMesh } from './ModelAssetMesh';
import {
  ProceduralItemMesh,
  buildStaticItemBatches,
} from './ProceduralItemMesh';
import {
  useWallVisibility,
  type WallVisibilityMap,
} from './cutawayContext';
import {
  DRAG_CONFIRM_PX,
  findFloorTrashWithinRadius,
  hasDragCandidateChanged,
  isWithinTapSlop,
  type TouchArbitrator,
} from './touchArbitration';
import {
  COLLECT_KICK_DURATION_SEC,
  TAP_WHISK_DURATION_SEC,
  buildSweepingBroomGeometry,
  createBroomPoseOut,
  createInitialBroomState,
  stepBroomKinematics,
  type BroomKinematicState,
  type BroomPoseOut,
} from './sweepingBroom';
import type { WallSurfaceId } from './windowLayout';

const ALL_WALL_SURFACES: readonly WallSurfaceId[] = [
  'wall_north',
  'wall_west',
  'wall_east',
  'wall_south',
];

const TRASH_SWEEP_RADIUS_METERS = 0.44;
const TRASH_TAP_FORGIVENESS_METERS = 0.34;
const PRY_JOLT_DURATION_MS = 240;
const MAX_CONTACT_SHADOWS = 96;
const RUG_TOP_ELEVATION_METERS = 0.026;
const SKIP_RAYCAST = () => false;
const DEFAULT_GROUP_RAYCAST = THREE.Object3D.prototype.raycast;
const scratchShadowDummy = new THREE.Object3D();

function doesFootprintOverlapAnyRug(
  entity: RoomEntitySpawn,
  item: CatalogItem,
  rugRects: readonly {
    readonly minX: number;
    readonly maxX: number;
    readonly minZ: number;
    readonly maxZ: number;
  }[],
): boolean {
  if (rugRects.length === 0 || entity.mountType !== 'floor') {
    return false;
  }
  const fp = getEntityFootprintCells(entity, item);
  for (const r of rugRects) {
    if (
      fp.minX <= r.maxX &&
      fp.maxX >= r.minX &&
      fp.minZ <= r.maxZ &&
      fp.maxZ >= r.minZ
    ) {
      return true;
    }
  }
  return false;
}

interface RoomEntitiesProps {
  readonly room: RoomDefinition;
  readonly catalog: Readonly<Record<string, CatalogItem>>;
  readonly entities: readonly RoomEntitySpawn[];
  readonly mood: LightingMood;
  readonly touchArbitrator: TouchArbitrator;
  readonly reducedMotion?: boolean;
  readonly onActiveInteraction?: () => void;
}

interface DragPreviewState {
  readonly entity: RoomEntitySpawn;
  readonly item: CatalogItem;
  readonly candidate: RoomEntitySpawn;
  readonly valid: boolean;
}

interface ActiveDragSession {
  readonly entity: RoomEntitySpawn;
  readonly item: CatalogItem;
  readonly pointerId: number;
  readonly pointerType: string;
  readonly startClientX: number;
  readonly startClientY: number;
  hasMoved: boolean;
  hasPreviewShown: boolean;
  latestCandidate: RoomEntitySpawn;
  latestValid: boolean;
}

interface ActiveTrashSweepSession {
  readonly pointerId: number;
  readonly pointerType: string;
  readonly startX: number;
  readonly startY: number;
  readonly startWorldX: number;
  readonly startWorldZ: number;
  readonly directEntityId: string | null;
  confirmed: boolean;
}

interface PendingEntityTap {
  readonly kind: 'pry_fixture' | 'unpack_box' | 'select_entity' | 'wrong_tool_hint';
  readonly entityId: string;
  readonly pointerId: number;
  readonly startX: number;
  readonly startY: number;
  readonly hintMessage?: string;
}

function getWrongToolHint(
  entity: RoomEntitySpawn,
  item: CatalogItem,
  tool: ToolId,
): string | null {
  if (tool === 'orbit' || tool === 'mop_sponge' || tool === 'paint_roller') {
    return null;
  }
  if (item.removableWith === 'crowbar' && tool !== 'crowbar') {
    return 'Switch to Crowbar to pry this loose.';
  }
  if (item.removableWith === 'trash_bag' && tool !== 'trash_bag') {
    return 'Switch to Trash Bag to sweep up debris.';
  }
  if (
    item.category === 'box' &&
    (entity.containsItemIds?.length ?? 0) > 0 &&
    tool !== 'hand'
  ) {
    return 'Switch to Hand to unpack this box.';
  }
  return null;
}

const WALL_MOUNT_OFFSET_METERS = 0.008;
const POP_IN_DURATION_MS = 380;

// Module-scoped scratch math objects (zero allocations during drag pointermove).
const scratchRaycaster = new THREE.Raycaster();
const scratchNdc = new THREE.Vector2();
const scratchPlane = new THREE.Plane();
const scratchNormal = new THREE.Vector3();
const scratchHit = new THREE.Vector3();
const scratchDelta = new THREE.Vector3();
const scratchBestHit = new THREE.Vector3();

function isWallMount(mountType: MountType): mountType is WallSurfaceId {
  return (
    mountType === 'wall_north' ||
    mountType === 'wall_west' ||
    mountType === 'wall_east' ||
    mountType === 'wall_south'
  );
}

function getCatalogSafe(
  catalog: Readonly<Record<string, CatalogItem>>,
  id: string,
): CatalogItem | undefined {
  if (!Object.prototype.hasOwnProperty.call(catalog, id)) {
    return undefined;
  }
  return catalog[id];
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    // Dual-stage grounded contact AO: tight warm-umber core directly under base + soft ambient skirt
    const grad = ctx.createRadialGradient(
      size * 0.5,
      size * 0.5,
      size * 0.08,
      size * 0.5,
      size * 0.5,
      size * 0.5,
    );
    grad.addColorStop(0, 'rgba(26, 15, 9, 0.52)');
    grad.addColorStop(0.44, 'rgba(28, 17, 10, 0.30)');
    grad.addColorStop(0.74, 'rgba(30, 19, 11, 0.11)');
    grad.addColorStop(1, 'rgba(30, 19, 11, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

function computeEntityTransform(
  entity: RoomEntitySpawn,
  item: CatalogItem,
  entitiesById: ReadonlyMap<string, RoomEntitySpawn>,
  catalog: Readonly<Record<string, CatalogItem>>,
  room: RoomDefinition,
): {
  position: readonly [number, number, number];
  rotY: number;
  widthMeters: number;
  depthMeters: number;
} {
  const roomWidth = room.gridWidth * room.cellSizeMeters;
  const roomDepth = room.gridDepth * room.cellSizeMeters;

  if (isWallMount(entity.mountType)) {
    const spanMeters = item.footprint.width * room.cellSizeMeters;
    const centerY =
      (entity.wallElevationMeters ?? 0) + item.footprint.heightMeters * 0.5;

    switch (entity.mountType) {
      case 'wall_north':
        return {
          position: [
            entity.gridX * room.cellSizeMeters + spanMeters * 0.5,
            centerY,
            WALL_MOUNT_OFFSET_METERS,
          ],
          rotY: 0,
          widthMeters: spanMeters,
          depthMeters: item.footprint.depth * room.cellSizeMeters,
        };
      case 'wall_south':
        return {
          position: [
            entity.gridX * room.cellSizeMeters + spanMeters * 0.5,
            centerY,
            roomDepth - WALL_MOUNT_OFFSET_METERS,
          ],
          rotY: Math.PI,
          widthMeters: spanMeters,
          depthMeters: item.footprint.depth * room.cellSizeMeters,
        };
      case 'wall_west':
        return {
          position: [
            WALL_MOUNT_OFFSET_METERS,
            centerY,
            entity.gridZ * room.cellSizeMeters + spanMeters * 0.5,
          ],
          rotY: Math.PI / 2,
          widthMeters: spanMeters,
          depthMeters: item.footprint.depth * room.cellSizeMeters,
        };
      case 'wall_east':
        return {
          position: [
            roomWidth - WALL_MOUNT_OFFSET_METERS,
            centerY,
            entity.gridZ * room.cellSizeMeters + spanMeters * 0.5,
          ],
          rotY: -Math.PI / 2,
          widthMeters: spanMeters,
          depthMeters: item.footprint.depth * room.cellSizeMeters,
        };
    }
  }

  const rotated = getRotatedFootprint(item.footprint, entity.rotation);
  const worldCenter = gridToWorldCenter(
    entity.gridX,
    entity.gridZ,
    rotated.width,
    rotated.depth,
    room,
  );

  const posY = getSupportElevationMeters(entity, entitiesById, catalog);

  return {
    position: [worldCenter.x, posY, worldCenter.z],
    rotY: (entity.rotation * Math.PI) / 180,
    widthMeters: rotated.width * room.cellSizeMeters,
    depthMeters: rotated.depth * room.cellSizeMeters,
  };
}

function isEntityActionableForTool(
  entity: RoomEntitySpawn,
  item: CatalogItem,
  tool: ToolId,
): boolean {
  if (tool === 'trash_bag') {
    return item.removableWith === 'trash_bag';
  }
  if (tool === 'crowbar') {
    return item.removableWith === 'crowbar';
  }
  if (tool === 'hand') {
    return (
      (item.category === 'box' && (entity.containsItemIds?.length ?? 0) > 0) ||
      item.movable ||
      item.rotatable
    );
  }
  return false;
}

function validateCandidateWithChildren(
  candidate: RoomEntitySpawn,
  originalEntity: RoomEntitySpawn,
  entities: readonly RoomEntitySpawn[],
  catalog: Readonly<Record<string, CatalogItem>>,
  room: RoomDefinition,
): boolean {
  const children = getDescendantEntities(originalEntity.instanceId, entities);
  const ignoreIds = [
    originalEntity.instanceId,
    ...children.map((c) => c.instanceId),
  ];

  const parentCheck = validateEntityPlacement(
    candidate,
    entities,
    catalog as Record<string, CatalogItem>,
    room,
    { ignoreInstanceIds: ignoreIds },
  );
  if (!parentCheck.ok) {
    return false;
  }

  if (children.length === 0) {
    return true;
  }

  const deltaX = candidate.gridX - originalEntity.gridX;
  const deltaZ = candidate.gridZ - originalEntity.gridZ;
  const childMap = new Map<string, RoomEntitySpawn>();
  for (const child of children) {
    childMap.set(child.instanceId, {
      ...child,
      gridX: child.gridX + deltaX,
      gridZ: child.gridZ + deltaZ,
    });
  }

  const provisional = entities.map((e) => {
    if (e.instanceId === originalEntity.instanceId) {
      return candidate;
    }
    return childMap.get(e.instanceId) ?? e;
  });

  for (const movedChild of childMap.values()) {
    const check = validateEntityPlacement(
      movedChild,
      provisional,
      catalog as Record<string, CatalogItem>,
      room,
    );
    if (!check.ok) {
      return false;
    }
  }

  return true;
}

function projectDragCandidate(
  entity: RoomEntitySpawn,
  item: CatalogItem,
  ray: THREE.Ray,
  entities: readonly RoomEntitySpawn[],
  catalog: Readonly<Record<string, CatalogItem>>,
  room: RoomDefinition,
  visibleWalls: WallVisibilityMap,
): RoomEntitySpawn {
  const cellSize = room.cellSizeMeters;
  const roomWidth = room.gridWidth * cellSize;
  const roomDepth = room.gridDepth * cellSize;

  if (entity.mountType === 'floor') {
    scratchNormal.set(0, 1, 0);
    scratchPlane.setFromNormalAndCoplanarPoint(
      scratchNormal,
      scratchHit.set(0, 0, 0),
    );
    if (!ray.intersectPlane(scratchPlane, scratchHit)) {
      return entity;
    }
    const rotated = getRotatedFootprint(item.footprint, entity.rotation);
    const maxX = Math.max(0, room.gridWidth - rotated.width);
    const maxZ = Math.max(0, room.gridDepth - rotated.depth);
    const gridX = Math.max(
      0,
      Math.min(maxX, Math.round(scratchHit.x / cellSize - rotated.width * 0.5)),
    );
    const gridZ = Math.max(
      0,
      Math.min(maxZ, Math.round(scratchHit.z / cellSize - rotated.depth * 0.5)),
    );
    return { ...entity, gridX, gridZ };
  }

  if (entity.mountType === 'surface_top') {
    const rotated = getRotatedFootprint(item.footprint, entity.rotation);
    let bestCandidate: RoomEntitySpawn | null = null;
    let bestScore = Infinity;

    for (const parent of entities) {
      if (parent.instanceId === entity.instanceId) {
        continue;
      }
      const parentItem = getCatalogSafe(catalog, parent.catalogItemId);
      if (!parentItem || !parentItem.canStackOnTop) {
        continue;
      }

      const topY =
        parentItem.surfaceTopHeightMeters ?? parentItem.footprint.heightMeters;
      scratchNormal.set(0, 1, 0);
      scratchPlane.setFromNormalAndCoplanarPoint(
        scratchNormal,
        scratchHit.set(0, topY, 0),
      );
      if (!ray.intersectPlane(scratchPlane, scratchHit)) {
        continue;
      }

      const fp = getEntityFootprintCells(parent, parentItem);
      const minWx = fp.minX * cellSize;
      const maxWx = (fp.maxX + 1) * cellSize;
      const minWz = fp.minZ * cellSize;
      const maxWz = (fp.maxZ + 1) * cellSize;

      const inside =
        scratchHit.x >= minWx - 0.08 &&
        scratchHit.x <= maxWx + 0.08 &&
        scratchHit.z >= minWz - 0.08 &&
        scratchHit.z <= maxWz + 0.08;

      const clampedX = Math.max(minWx, Math.min(maxWx, scratchHit.x));
      const clampedZ = Math.max(minWz, Math.min(maxWz, scratchHit.z));
      const dist = Math.hypot(scratchHit.x - clampedX, scratchHit.z - clampedZ);
      const score = inside ? dist * 0.1 : dist + 10;

      if (score < bestScore) {
        const minGridX = fp.minX;
        const maxGridX = Math.max(minGridX, fp.maxX - rotated.width + 1);
        const minGridZ = fp.minZ;
        const maxGridZ = Math.max(minGridZ, fp.maxZ - rotated.depth + 1);
        const gridX = Math.max(
          minGridX,
          Math.min(
            maxGridX,
            Math.round(scratchHit.x / cellSize - rotated.width * 0.5),
          ),
        );
        const gridZ = Math.max(
          minGridZ,
          Math.min(
            maxGridZ,
            Math.round(scratchHit.z / cellSize - rotated.depth * 0.5),
          ),
        );
        bestScore = score;
        bestCandidate = {
          ...entity,
          parentInstanceId: parent.instanceId,
          gridX,
          gridZ,
        };
      }
    }

    return bestCandidate ?? entity;
  }

  // Wall-mounted entity drag: raycast across ALL visible walls so frames & shelves
  // transfer seamlessly around room corners (e.g. wall_north <-> wall_west)!
  const configureWallPlane = (wall: WallSurfaceId) => {
    switch (wall) {
      case 'wall_north':
        scratchNormal.set(0, 0, 1);
        scratchPlane.setFromNormalAndCoplanarPoint(
          scratchNormal,
          scratchHit.set(0, 0, 0),
        );
        break;
      case 'wall_south':
        scratchNormal.set(0, 0, -1);
        scratchPlane.setFromNormalAndCoplanarPoint(
          scratchNormal,
          scratchHit.set(0, 0, roomDepth),
        );
        break;
      case 'wall_west':
        scratchNormal.set(1, 0, 0);
        scratchPlane.setFromNormalAndCoplanarPoint(
          scratchNormal,
          scratchHit.set(0, 0, 0),
        );
        break;
      case 'wall_east':
        scratchNormal.set(-1, 0, 0);
        scratchPlane.setFromNormalAndCoplanarPoint(
          scratchNormal,
          scratchHit.set(roomWidth, 0, 0),
        );
        break;
    }
  };

  let chosenWall: WallSurfaceId | null = null;
  let bestDistSq = Infinity;

  for (const wall of ALL_WALL_SURFACES) {
    if (!visibleWalls[wall]) {
      continue;
    }
    configureWallPlane(wall);
    if (!ray.intersectPlane(scratchPlane, scratchHit)) {
      continue;
    }
    scratchDelta.subVectors(scratchHit, ray.origin);
    if (scratchDelta.dot(ray.direction) <= 0) {
      continue;
    }

    const margin = 0.08;
    const withinY =
      scratchHit.y >= -0.05 && scratchHit.y <= room.wallHeightMeters + 0.05;
    const withinSpan =
      wall === 'wall_north' || wall === 'wall_south'
        ? scratchHit.x >= -margin && scratchHit.x <= roomWidth + margin
        : scratchHit.z >= -margin && scratchHit.z <= roomDepth + margin;

    if (!withinY || !withinSpan) {
      continue;
    }

    const distSq = scratchDelta.lengthSq();
    if (distSq < bestDistSq) {
      bestDistSq = distSq;
      chosenWall = wall;
      scratchBestHit.copy(scratchHit);
    }
  }

  // Fallback to current wall plane if dragging outside wall bounds (smooth edge clamping).
  if (chosenWall === null) {
    if (!isWallMount(entity.mountType) || !visibleWalls[entity.mountType]) {
      return entity;
    }
    configureWallPlane(entity.mountType);
    if (!ray.intersectPlane(scratchPlane, scratchBestHit)) {
      return entity;
    }
    chosenWall = entity.mountType;
  }

  const maxElev = Math.max(
    0.1,
    room.wallHeightMeters - item.footprint.heightMeters - 0.05,
  );
  const rawElev = scratchBestHit.y - item.footprint.heightMeters * 0.5;
  const wallElevationMeters =
    Math.round(Math.max(0.15, Math.min(maxElev, rawElev)) * 20) / 20;

  if (chosenWall === 'wall_north' || chosenWall === 'wall_south') {
    const maxX = Math.max(0, room.gridWidth - item.footprint.width);
    const gridX = Math.max(
      0,
      Math.min(
        maxX,
        Math.round(scratchBestHit.x / cellSize - item.footprint.width * 0.5),
      ),
    );
    return {
      ...entity,
      mountType: chosenWall,
      gridX,
      gridZ: chosenWall === 'wall_north' ? 0 : room.gridDepth - 1,
      wallElevationMeters,
    };
  }

  const maxZ = Math.max(0, room.gridDepth - item.footprint.width);
  const gridZ = Math.max(
    0,
    Math.min(
      maxZ,
      Math.round(scratchBestHit.z / cellSize - item.footprint.width * 0.5),
    ),
  );
  return {
    ...entity,
    mountType: chosenWall,
    gridX: chosenWall === 'wall_west' ? 0 : room.gridWidth - 1,
    gridZ,
    wallElevationMeters,
  };
}

interface EntityAnimRecord {
  group: THREE.Group | null;
  hovered: boolean;
  selected: boolean;
  isDraggingThis: boolean;
  spawnedAtMs: number | undefined;
  pryPulseAtMs: number | undefined;
  currentScale: number;
  currentLift: number;
  pryActive: boolean;
  settled: boolean;
}

interface AnimatedEntityGroupProps {
  readonly instanceId: string;
  readonly name: string;
  readonly visible: boolean;
  readonly position: readonly [number, number, number];
  readonly rotY: number;
  readonly hovered: boolean;
  readonly selected: boolean;
  readonly isDraggingThis: boolean;
  readonly spawnedAtMs: number | undefined;
  readonly pryPulseAtMs: number | undefined;
  readonly animRegistryRef: RefObject<Map<string, EntityAnimRecord> | null>;
  readonly onPointerDown: (e: ThreeEvent<PointerEvent>) => void;
  readonly onPointerEnter: (e: ThreeEvent<PointerEvent>) => void;
  readonly onPointerLeave: () => void;
  readonly children: ReactNode;
}

/**
 * Lightweight zero-useFrame wrapper that registers its inner transform group into
 * RoomEntities' single centralized animation driver (eliminating 20-40 idle useFrame loops!).
 */
const AnimatedEntityGroup = memo(function AnimatedEntityGroup({
  instanceId,
  name,
  visible,
  position,
  rotY,
  hovered,
  selected,
  isDraggingThis,
  spawnedAtMs,
  pryPulseAtMs,
  animRegistryRef,
  onPointerDown,
  onPointerEnter,
  onPointerLeave,
  children,
}: AnimatedEntityGroupProps) {
  const scaleGroupRef = useRef<THREE.Group>(null);

  useLayoutEffect(() => {
    const map = animRegistryRef.current;
    if (!map) {
      return;
    }
    const existing = map.get(instanceId);
    if (existing) {
      existing.group = scaleGroupRef.current;
      existing.hovered = hovered;
      existing.selected = selected;
      existing.isDraggingThis = isDraggingThis;
      existing.spawnedAtMs = spawnedAtMs;
      existing.pryPulseAtMs = pryPulseAtMs;
      existing.settled = false;
    } else {
      map.set(instanceId, {
        group: scaleGroupRef.current,
        hovered,
        selected,
        isDraggingThis,
        spawnedAtMs,
        pryPulseAtMs,
        currentScale: spawnedAtMs !== undefined ? 0.2 : 1,
        currentLift: 0,
        pryActive: false,
        settled: false,
      });
    }
  }, [
    animRegistryRef,
    instanceId,
    hovered,
    selected,
    isDraggingThis,
    spawnedAtMs,
    pryPulseAtMs,
  ]);

  useEffect(() => {
    const map = animRegistryRef.current;
    return () => {
      map?.delete(instanceId);
    };
  }, [animRegistryRef, instanceId]);

  return (
    <group
      name={name}
      visible={visible}
      raycast={visible ? DEFAULT_GROUP_RAYCAST : SKIP_RAYCAST}
      position={[position[0], position[1], position[2]]}
      rotation={[0, rotY, 0]}
      onPointerDown={onPointerDown}
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
    >
      <group ref={scaleGroupRef}>{children}</group>
    </group>
  );
});

const scratchTrashDummy = new THREE.Object3D();

/**
 * Renders all trash entities sharing one `catalogItemId` in a single InstancedMesh
 * draw call (3 draw calls total across an entire room, regardless of trash count!),
 * preserving full tap, hover, and touch-sweep interactions via `e.instanceId`.
 */
const InstancedTrashGroup = memo(function InstancedTrashGroup({
  item,
  entities,
  room,
  hoveredId,
  activeTool,
  isShowcaseMode,
  onTrashPointerDown,
  onTrashPointerEnter,
  onTrashPointerLeave,
}: {
  readonly item: CatalogItem;
  readonly entities: readonly RoomEntitySpawn[];
  readonly room: RoomDefinition;
  readonly hoveredId: string | null;
  readonly activeTool: ToolId;
  readonly isShowcaseMode: boolean;
  readonly onTrashPointerDown: (
    entity: RoomEntitySpawn,
    e: ThreeEvent<PointerEvent>,
  ) => void;
  readonly onTrashPointerEnter: (
    entity: RoomEntitySpawn,
    e: ThreeEvent<PointerEvent>,
  ) => void;
  readonly onTrashPointerLeave: (entity: RoomEntitySpawn) => void;
}) {
  const pbr = useFurniturePbr();
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const lastHoveredRef = useRef<RoomEntitySpawn | null>(null);

  const batch = useMemo(() => {
    const batches = buildStaticItemBatches(item, false, room.cellSizeMeters, 0);
    return batches[0] ?? null;
  }, [item, room.cellSizeMeters]);

  useEffect(() => {
    return () => {
      batch?.geometry.dispose();
    };
  }, [batch]);

  useLayoutEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) {
      return;
    }
    const showHover = !isShowcaseMode && activeTool === 'trash_bag';
    for (let i = 0; i < entities.length; i++) {
      const entity = entities[i];
      if (!entity) {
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
      const isHovered = showHover && hoveredId === entity.instanceId;
      const scale = isHovered ? 1.09 : 1.0;
      scratchTrashDummy.position.set(center.x, isHovered ? 0.015 : 0, center.z);
      scratchTrashDummy.rotation.set(0, (entity.rotation * Math.PI) / 180, 0);
      scratchTrashDummy.scale.setScalar(scale);
      scratchTrashDummy.updateMatrix();
      mesh.setMatrixAt(i, scratchTrashDummy.matrix);
    }
    mesh.count = entities.length;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [entities, item.footprint, room, hoveredId, activeTool, isShowcaseMode]);

  if (!batch || entities.length === 0) {
    return null;
  }

  return (
    <instancedMesh
      ref={meshRef}
      key={`${item.id}-${entities.length}`}
      name={`instanced-trash-${item.id}`}
      args={[batch.geometry, undefined, entities.length]}
      material={pbr ? pbr.materials[batch.bucket] : undefined}
      castShadow
      receiveShadow
      frustumCulled={false}
      onPointerDown={(e) => {
        const idx = e.instanceId;
        const entity = idx !== undefined ? entities[idx] : undefined;
        if (entity) {
          onTrashPointerDown(entity, e);
        }
      }}
      onPointerMove={(e) => {
        const idx = e.instanceId;
        const entity = idx !== undefined ? entities[idx] : undefined;
        if (entity && entity !== lastHoveredRef.current) {
          lastHoveredRef.current = entity;
          onTrashPointerEnter(entity, e);
        }
      }}
      onPointerOut={() => {
        if (lastHoveredRef.current) {
          const prev = lastHoveredRef.current;
          lastHoveredRef.current = null;
          onTrashPointerLeave(prev);
        }
      }}
    >
      {!pbr && <meshStandardMaterial vertexColors roughness={0.84} />}
    </instancedMesh>
  );
});

/**
 * Renders the actual furniture/decor 3D silhouette tinted in a translucent emerald
 * (valid) or coral (blocked) material during Hand-tool dragging, sharing two
 * explicitly disposed materials for zero GPU leaks.
 */
function GhostItemSilhouette({
  item,
  mountType,
  cellSizeMeters,
  valid,
}: {
  readonly item: CatalogItem;
  readonly mountType: MountType;
  readonly cellSizeMeters: number;
  readonly valid: boolean;
}) {
  const innerRef = useRef<THREE.Group>(null);

  const materials = useMemo(() => {
    const validMat = new THREE.MeshStandardMaterial({
      color: '#6ee7b7',
      emissive: '#34d399',
      emissiveIntensity: 0.42,
      roughness: 0.55,
      transparent: true,
      opacity: 0.54,
      depthWrite: false,
    });
    const invalidMat = new THREE.MeshStandardMaterial({
      color: '#fda4af',
      emissive: '#f43f5e',
      emissiveIntensity: 0.48,
      roughness: 0.55,
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
    });
    return { validMat, invalidMat };
  }, []);

  useEffect(() => {
    return () => {
      materials.validMat.dispose();
      materials.invalidMat.dispose();
    };
  }, [materials]);

  useLayoutEffect(() => {
    const root = innerRef.current;
    if (!root) {
      return;
    }
    const mat = valid ? materials.validMat : materials.invalidMat;
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.material = mat;
        obj.castShadow = false;
        obj.receiveShadow = false;
        obj.raycast = SKIP_RAYCAST;
      }
    });
  }, [valid, materials, item.id, mountType]);

  const activeGhostMaterial = valid ? materials.validMat : materials.invalidMat;

  return (
    <group ref={innerRef}>
      {item.visual.modelUrl ? (
        <ModelAssetMesh
          item={item}
          mountType={mountType}
          cellSizeMeters={cellSizeMeters}
          mood="morning"
          isGhost
          ghostMaterial={activeGhostMaterial}
        />
      ) : (
        <ProceduralItemMesh
          item={item}
          mountType={mountType}
          cellSizeMeters={cellSizeMeters}
          mood="morning"
          isGhost
        />
      )}
    </group>
  );
}

/**
 * Projects and animates all RoomEntitySpawn instances, grounded contact shadows,
 * selection highlights, translucent drag-move ghost preview, and tool interactions
 * (`trash_bag`, `crowbar`, `hand` unpack/select/drag).
 */
export const RoomEntities = memo(function RoomEntities({
  room,
  catalog,
  entities,
  mood,
  touchArbitrator,
  reducedMotion = false,
  onActiveInteraction,
}: RoomEntitiesProps) {
  const activeTool = useGameStore((s) => s.session.activeTool);
  const rawShowcaseMode = useGameStore((s) => s.isShowcaseMode);
  const inspectedEntityId = useGameStore((s) => s.inspectedEntityId);
  // While inspecting an item up close, suppress entity drag/tap edits so touch-drag orbits 360° smoothly!
  const isShowcaseMode = rawShowcaseMode || inspectedEntityId !== null;
  const selectedEntityId = useGameStore((s) => s.selectedEntityId);
  const recentlySpawnedIds = useGameStore((s) => s.recentlySpawnedIds);
  const pryProgressByEntityId = useGameStore(
    (s) => s.session.pryProgressByEntityId,
  );
  const pryPulseAtMsByEntityId = useGameStore((s) => s.pryPulseAtMsByEntityId);

  const removeEntity = useGameStore((s) => s.removeEntity);
  const pryFixture = useGameStore((s) => s.pryFixture);
  const unpackBox = useGameStore((s) => s.unpackBox);
  const moveEntity = useGameStore((s) => s.moveEntity);
  const selectEntity = useGameStore((s) => s.selectEntity);
  const beginStroke = useGameStore((s) => s.beginStroke);
  const commitStroke = useGameStore((s) => s.commitStroke);
  const notifyInvalidAction = useGameStore((s) => s.notifyInvalidAction);
  const emitBroomSweepFeedback = useGameStore((s) => s.emitBroomSweepFeedback);

  const visibleWalls = useWallVisibility();
  const { camera, gl } = useThree();

  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [dragPreview, setDragPreview] = useState<DragPreviewState | null>(null);

  const trashSweepRef = useRef<ActiveTrashSweepSession | null>(null);
  const pendingTapRef = useRef<PendingEntityTap | null>(null);
  const sweepReticleRef = useRef<THREE.Group>(null);
  const broomGroupRef = useRef<THREE.Group>(null);
  const broomStateRef = useRef<BroomKinematicState | null>(null);
  if (broomStateRef.current === null) {
    broomStateRef.current = createInitialBroomState();
  }
  const broomPoseRef = useRef<BroomPoseOut | null>(null);
  if (broomPoseRef.current === null) {
    broomPoseRef.current = createBroomPoseOut();
  }
  const broomGeometry = useMemo(() => buildSweepingBroomGeometry(), []);
  useEffect(() => {
    return () => {
      broomGeometry.dispose();
    };
  }, [broomGeometry]);
  const dragSessionRef = useRef<ActiveDragSession | null>(null);
  const animRegistryRef = useRef<Map<string, EntityAnimRecord> | null>(null);
  if (animRegistryRef.current === null) {
    animRegistryRef.current = new Map<string, EntityAnimRecord>();
  }
  const entitiesRef = useRef(entities);
  const visibleWallsRef = useRef(visibleWalls);

  entitiesRef.current = entities;
  visibleWallsRef.current = visibleWalls;

  const roomWidth = room.gridWidth * room.cellSizeMeters;
  const roomDepth = room.gridDepth * room.cellSizeMeters;

  // Single centralized useFrame animating all active entities AND the 3D sweeping broom
  // (replaces 20-40 per-entity useFrame loops; ZERO heap allocations per frame).
  useFrame((_, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05);

    // 1. Tactile 3D sweeping broom kinematics (skipped instantly when hidden/idle)
    const broomGroup = broomGroupRef.current;
    const broomState = broomStateRef.current;
    const broomPose = broomPoseRef.current;
    if (
      broomGroup &&
      broomState &&
      broomPose &&
      (broomState.active ||
        broomState.hovering ||
        broomState.tapWhiskRemainingSec > 0 ||
        broomState.scale > 0.001)
    ) {
      const visible = stepBroomKinematics(
        broomState,
        broomPose,
        delta,
        RUG_TOP_ELEVATION_METERS * 0.65,
        reducedMotion,
      );
      broomGroup.visible = visible;
      if (visible) {
        broomGroup.position.set(broomPose.posX, broomPose.posY, broomPose.posZ);
        broomGroup.rotation.set(broomPose.rotX, broomPose.rotY, broomPose.rotZ);
        broomGroup.scale.set(
          broomPose.scaleX,
          broomPose.scaleY,
          broomPose.scaleZ,
        );
        onActiveInteraction?.();
      }
    }

    const registry = animRegistryRef.current;
    if (!registry || registry.size === 0) {
      return;
    }
    let nowMs = 0;

    for (const rec of registry.values()) {
      const group = rec.group;
      if (!group || rec.settled) {
        continue;
      }

      if (rec.pryPulseAtMs !== undefined) {
        if (nowMs === 0) nowMs = Date.now();
        const pryElapsed = nowMs - rec.pryPulseAtMs;
        if (pryElapsed < PRY_JOLT_DURATION_MS) {
          rec.pryActive = true;
          const pt = pryElapsed / PRY_JOLT_DURATION_MS;
          const decay = 1 - pt;
          const shake = Math.sin(pt * Math.PI * 5) * decay;
          group.position.x = shake * 0.032;
          group.rotation.z = shake * 0.065;
          group.scale.setScalar(1 + decay * 0.04);
          continue;
        }
        if (rec.pryActive || group.position.x !== 0 || group.rotation.z !== 0) {
          rec.pryActive = false;
          group.position.x = 0;
          group.rotation.z = 0;
          group.scale.setScalar(rec.currentScale);
        }
      }

      if (rec.spawnedAtMs !== undefined) {
        if (nowMs === 0) nowMs = Date.now();
        const elapsed = nowMs - rec.spawnedAtMs;
        if (elapsed < POP_IN_DURATION_MS) {
          const t = Math.max(0, Math.min(1, elapsed / POP_IN_DURATION_MS));
          const overshoot =
            t < 0.7
              ? 0.2 + (t / 0.7) * 0.88
              : 1.08 - ((t - 0.7) / 0.3) * 0.08;
          const hopY = Math.sin(t * Math.PI) * 0.09;
          rec.currentScale = overshoot;
          rec.currentLift = hopY;
          group.scale.setScalar(overshoot);
          group.position.y = hopY;
          continue;
        }
      }

      let targetScale = 1;
      let targetLift = 0;
      if (rec.isDraggingThis) {
        targetScale = 0.96;
        targetLift = 0.048;
      } else if (rec.selected) {
        targetScale = 1.025;
        targetLift = 0.022;
      } else if (rec.hovered) {
        targetScale = 1.04;
        targetLift = 0.01;
      }

      const diffScale = targetScale - rec.currentScale;
      const diffLift = targetLift - rec.currentLift;
      const scaleMoving = Math.abs(diffScale) > 0.0008;
      const liftMoving = Math.abs(diffLift) > 0.0004;

      if (scaleMoving) {
        rec.currentScale += diffScale * Math.min(1, delta * 14);
        group.scale.setScalar(rec.currentScale);
      } else if (rec.currentScale !== targetScale) {
        rec.currentScale = targetScale;
        group.scale.setScalar(targetScale);
      }

      if (liftMoving) {
        rec.currentLift += diffLift * Math.min(1, delta * 16);
        group.position.y = rec.currentLift;
      } else if (rec.currentLift !== targetLift) {
        rec.currentLift = targetLift;
        group.position.y = targetLift;
      }

      if (!scaleMoving && !liftMoving) {
        rec.settled = true;
      }
    }
  });

  const contactShadowTexture = useMemo(() => createContactShadowTexture(), []);
  const contactShadowMeshRef = useRef<THREE.InstancedMesh>(null);

  const rugRects = useMemo(() => {
    const rects: Array<{
      readonly minX: number;
      readonly maxX: number;
      readonly minZ: number;
      readonly maxZ: number;
    }> = [];
    for (const entity of entities) {
      if (entity.mountType !== 'floor') {
        continue;
      }
      const item = getCatalogSafe(catalog, entity.catalogItemId);
      if (item?.category === 'rug') {
        rects.push(getEntityFootprintCells(entity, item));
      }
    }
    return rects;
  }, [entities, catalog]);

  useEffect(() => {
    return () => {
      contactShadowTexture.dispose();
      if (contactShadowTexture.image instanceof HTMLCanvasElement) {
        contactShadowTexture.image.width = 0;
        contactShadowTexture.image.height = 0;
      }
    };
  }, [contactShadowTexture]);

  // Batch ALL floor AND tabletop furniture/decor contact shadows into ONE single InstancedMesh draw call!
  // Floor props over a rug project above the rug top; surface_top props ground cleanly onto desks/tables!
  useLayoutEffect(() => {
    const mesh = contactShadowMeshRef.current;
    if (!mesh) {
      return;
    }
    const entityLookup = new Map<string, RoomEntitySpawn>();
    for (const entity of entities) {
      entityLookup.set(entity.instanceId, entity);
    }

    let count = 0;
    for (const entity of entities) {
      if (count >= MAX_CONTACT_SHADOWS) {
        break;
      }
      if (entity.mountType !== 'floor' && entity.mountType !== 'surface_top') {
        continue;
      }
      const item = getCatalogSafe(catalog, entity.catalogItemId);
      if (
        !item ||
        item.category === 'rug' ||
        item.category === 'trash' ||
        item.category === 'broken_fixture'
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
      const isTabletop = entity.mountType === 'surface_top';
      const pad = isTabletop ? 0.11 : 0.28;
      const shadowW = item.footprint.width * room.cellSizeMeters + pad;
      const shadowD = item.footprint.depth * room.cellSizeMeters + pad;
      const shadowY = isTabletop
        ? getSupportElevationMeters(entity, entityLookup, catalog) + 0.0022
        : doesFootprintOverlapAnyRug(entity, item, rugRects)
          ? RUG_TOP_ELEVATION_METERS + 0.0025
          : 0.0025;

      scratchShadowDummy.position.set(center.x, shadowY, center.z);
      scratchShadowDummy.rotation.set(
        -Math.PI / 2,
        0,
        (entity.rotation * Math.PI) / 180,
      );
      scratchShadowDummy.scale.set(shadowW, shadowD, 1);
      scratchShadowDummy.updateMatrix();
      mesh.setMatrixAt(count++, scratchShadowDummy.matrix);
    }
    mesh.count = count;
    mesh.instanceMatrix.needsUpdate = true;
  }, [entities, catalog, room, rugRects]);

  // Global drag, tap-disambiguation, and floor-wide touch trash-sweep listeners.
  useEffect(() => {
    const updateBroomPointer = (
      worldX: number,
      worldZ: number,
      isDragging: boolean,
    ) => {
      const b = broomStateRef.current;
      if (!b) {
        return;
      }
      const nowMs = Date.now();
      if (!b.initialized || b.scale < 0.05) {
        b.worldX = worldX;
        b.worldZ = worldZ;
        b.targetWorldX = worldX;
        b.targetWorldZ = worldZ;
        b.lastMoveMs = nowMs;
        b.initialized = true;
      } else {
        const dx = worldX - b.targetWorldX;
        const dz = worldZ - b.targetWorldZ;
        const dist = Math.hypot(dx, dz);
        const dtSec = Math.max(0.01, (nowMs - b.lastMoveMs) / 1000);
        if (dist > 0.008) {
          b.targetHeadingRad = Math.atan2(dx, dz);
          const instSpeed = Math.min(1, dist / dtSec / 2.2);
          b.speed = b.speed * 0.45 + instSpeed * 0.55;
        }
        b.targetWorldX = worldX;
        b.targetWorldZ = worldZ;
        b.lastMoveMs = nowMs;

        if (
          isDragging &&
          (dist >= 0.075 || (b.speed > 0.14 && nowMs - b.lastFeedbackMs >= 175))
        ) {
          b.lastFeedbackMs = nowMs;
          emitBroomSweepFeedback([worldX, 0.03, worldZ], Math.max(0.28, b.speed));
        }
      }
      b.active = isDragging;
      onActiveInteraction?.();
    };

    const triggerBroomTapWhisk = (worldX: number, worldZ: number) => {
      const b = broomStateRef.current;
      if (!b) {
        return;
      }
      b.worldX = worldX;
      b.worldZ = worldZ;
      b.targetWorldX = worldX;
      b.targetWorldZ = worldZ;
      b.targetHeadingRad = 0.52;
      b.headingRad = 0.52;
      b.speed = 0.72;
      b.scale = Math.max(b.scale, 0.35);
      b.tapWhiskRemainingSec = TAP_WHISK_DURATION_SEC;
      b.collectKickSec = COLLECT_KICK_DURATION_SEC;
      b.initialized = true;
      emitBroomSweepFeedback([worldX, 0.03, worldZ], 0.72);
      onActiveInteraction?.();
    };

    const endTrashSweep = () => {
      if (trashSweepRef.current !== null) {
        const wasConfirmed = trashSweepRef.current.confirmed;
        trashSweepRef.current = null;
        if (sweepReticleRef.current) {
          sweepReticleRef.current.visible = false;
        }
        if (broomStateRef.current) {
          broomStateRef.current.active = false;
        }
        if (wasConfirmed) {
          commitStroke();
        }
        touchArbitrator.unlockOrbit('trash_sweep');
      }
    };

    const cancelDrag = () => {
      if (dragSessionRef.current !== null) {
        dragSessionRef.current = null;
        setDragPreview(null);
        touchArbitrator.unlockOrbit('drag');
      }
    };

    const cancelAllInteractions = () => {
      pendingTapRef.current = null;
      if (broomStateRef.current) {
        broomStateRef.current.hovering = false;
        broomStateRef.current.tapWhiskRemainingSec = 0;
      }
      endTrashSweep();
      cancelDrag();
      setHoveredId(null);
    };

    const sweepTrashAtWorldPoint = (worldX: number, worldZ: number) => {
      if (sweepReticleRef.current) {
        sweepReticleRef.current.position.set(
          worldX,
          RUG_TOP_ELEVATION_METERS + 0.006,
          worldZ,
        );
        sweepReticleRef.current.visible = true;
      }
      updateBroomPointer(worldX, worldZ, true);

      const hits = findFloorTrashWithinRadius(
        worldX,
        worldZ,
        entitiesRef.current,
        catalog,
        room,
        TRASH_SWEEP_RADIUS_METERS,
      );
      if (hits.length > 0 && broomStateRef.current) {
        broomStateRef.current.collectKickSec = COLLECT_KICK_DURATION_SEC;
      }
      for (const id of hits) {
        removeEntity(id);
      }
    };

    const sweepTrashAlongRay = (clientX: number, clientY: number) => {
      const rect = gl.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) {
        return;
      }
      scratchNdc.set(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        -((clientY - rect.top) / rect.height) * 2 + 1,
      );
      scratchRaycaster.setFromCamera(scratchNdc, camera);
      scratchNormal.set(0, 1, 0);
      scratchPlane.setFromNormalAndCoplanarPoint(
        scratchNormal,
        scratchHit.set(0, 0, 0),
      );
      if (!scratchRaycaster.ray.intersectPlane(scratchPlane, scratchHit)) {
        return;
      }
      sweepTrashAtWorldPoint(scratchHit.x, scratchHit.z);
    };

    const handlePointerMove = (ev: PointerEvent) => {
      const pendingTap = pendingTapRef.current;
      if (
        pendingTap !== null &&
        pendingTap.pointerId === ev.pointerId &&
        !isWithinTapSlop(
          pendingTap.startX,
          pendingTap.startY,
          ev.clientX,
          ev.clientY,
        )
      ) {
        // User dragged off the box/fixture/entity to orbit the camera -> cancel tap cleanly!
        pendingTapRef.current = null;
      }

      const sweep = trashSweepRef.current;
      if (sweep !== null && ev.pointerId === sweep.pointerId) {
        if (touchArbitrator.activePointerCount >= 2) {
          endTrashSweep();
          return;
        }
        if (!sweep.confirmed) {
          const movedPx = Math.hypot(
            ev.clientX - sweep.startX,
            ev.clientY - sweep.startY,
          );
          if (movedPx < DRAG_CONFIRM_PX) {
            return;
          }
          sweep.confirmed = true;
          // Collapse the entire multi-item trash swipe into ONE single Undo entry!
          beginStroke();
          if (sweep.directEntityId) {
            removeEntity(sweep.directEntityId);
          }
          sweepTrashAtWorldPoint(sweep.startWorldX, sweep.startWorldZ);
        }
        sweepTrashAlongRay(ev.clientX, ev.clientY);
        return;
      }

      const session = dragSessionRef.current;
      if (!session || ev.pointerId !== session.pointerId) {
        return;
      }

      if (touchArbitrator.activePointerCount >= 2) {
        cancelDrag();
        return;
      }

      if (!session.hasMoved) {
        const distPx = Math.hypot(
          ev.clientX - session.startClientX,
          ev.clientY - session.startClientY,
        );
        if (distPx < DRAG_CONFIRM_PX) {
          return;
        }
        session.hasMoved = true;
        if (useGameStore.getState().selectedEntityId !== session.entity.instanceId) {
          selectEntity(session.entity.instanceId);
        }
      }

      const rect = gl.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) {
        return;
      }
      scratchNdc.set(
        ((ev.clientX - rect.left) / rect.width) * 2 - 1,
        -((ev.clientY - rect.top) / rect.height) * 2 + 1,
      );
      scratchRaycaster.setFromCamera(scratchNdc, camera);

      const candidate = projectDragCandidate(
        session.entity,
        session.item,
        scratchRaycaster.ray,
        entitiesRef.current,
        catalog,
        room,
        visibleWallsRef.current,
      );

      const valid = validateCandidateWithChildren(
        candidate,
        session.entity,
        entitiesRef.current,
        catalog,
        room,
      );

      // Throttle React re-renders: only update dragPreview when grid cell, mount,
      // elevation, parent, rotation, or validity actually changes!
      const shouldUpdatePreview =
        !session.hasPreviewShown ||
        hasDragCandidateChanged(
          session.latestCandidate,
          session.latestValid,
          candidate,
          valid,
        );

      session.latestCandidate = candidate;
      session.latestValid = valid;

      if (shouldUpdatePreview) {
        session.hasPreviewShown = true;
        setDragPreview({
          entity: session.entity,
          item: session.item,
          candidate,
          valid,
        });
      }
    };

    const handlePointerUp = (ev: PointerEvent) => {
      const isCancel = ev.type === 'pointercancel';

      const pendingTap = pendingTapRef.current;
      if (pendingTap !== null && pendingTap.pointerId === ev.pointerId) {
        pendingTapRef.current = null;
        if (
          !isCancel &&
          !touchArbitrator.didGestureHaveMultiTouch() &&
          isWithinTapSlop(
            pendingTap.startX,
            pendingTap.startY,
            ev.clientX,
            ev.clientY,
          )
        ) {
          if (pendingTap.kind === 'pry_fixture') {
            pryFixture(pendingTap.entityId);
          } else if (pendingTap.kind === 'unpack_box') {
            unpackBox(pendingTap.entityId);
          } else if (pendingTap.kind === 'select_entity') {
            selectEntity(pendingTap.entityId);
          } else if (
            pendingTap.kind === 'wrong_tool_hint' &&
            pendingTap.hintMessage
          ) {
            notifyInvalidAction(pendingTap.hintMessage);
          }
        }
      }

      const sweep = trashSweepRef.current;
      if (sweep !== null && ev.pointerId === sweep.pointerId) {
        if (
          !isCancel &&
          !sweep.confirmed &&
          !touchArbitrator.didGestureHaveMultiTouch() &&
          isWithinTapSlop(sweep.startX, sweep.startY, ev.clientX, ev.clientY)
        ) {
          // Clean single-finger tap with trash bag -> collect direct or nearest forgiving trash
          // and play a snappy 3D broom-whisk sweep right at that spot!
          if (sweep.directEntityId) {
            triggerBroomTapWhisk(sweep.startWorldX, sweep.startWorldZ);
            removeEntity(sweep.directEntityId);
          } else {
            const nearest = findFloorTrashWithinRadius(
              sweep.startWorldX,
              sweep.startWorldZ,
              entitiesRef.current,
              catalog,
              room,
              TRASH_TAP_FORGIVENESS_METERS,
            );
            if (nearest[0]) {
              triggerBroomTapWhisk(sweep.startWorldX, sweep.startWorldZ);
              removeEntity(nearest[0]);
            }
          }
        }
        endTrashSweep();
      }

      const session = dragSessionRef.current;
      if (!session || ev.pointerId !== session.pointerId) {
        return;
      }

      dragSessionRef.current = null;
      setDragPreview(null);
      touchArbitrator.unlockOrbit('drag');

      if (isCancel) {
        return;
      }

      if (session.hasMoved) {
        if (session.latestValid) {
          const target = session.latestCandidate;
          moveEntity(session.entity.instanceId, {
            gridX: target.gridX,
            gridZ: target.gridZ,
            ...(target.mountType !== session.entity.mountType
              ? { mountType: target.mountType }
              : {}),
            ...(target.wallElevationMeters !== undefined
              ? { wallElevationMeters: target.wallElevationMeters }
              : {}),
            ...(target.parentInstanceId !== undefined
              ? { parentInstanceId: target.parentInstanceId }
              : {}),
          });
        } else {
          // Tactile error bump + cozy toast whenever furniture is dropped on a blocked red cell!
          notifyInvalidAction('That spot is blocked — try another space.');
        }
      } else if (
        !touchArbitrator.didGestureHaveMultiTouch() &&
        isWithinTapSlop(
          session.startClientX,
          session.startClientY,
          ev.clientX,
          ev.clientY,
        ) &&
        useGameStore.getState().selectedEntityId !== session.entity.instanceId
      ) {
        selectEntity(session.entity.instanceId);
      }
    };

    const unsubscribeMultiTouch = touchArbitrator.subscribeMultiTouchCancel(
      cancelAllInteractions,
    );

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);

    return () => {
      unsubscribeMultiTouch();
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
      cancelAllInteractions();
    };
  }, [
    touchArbitrator,
    beginStroke,
    camera,
    catalog,
    commitStroke,
    emitBroomSweepFeedback,
    gl.domElement,
    moveEntity,
    notifyInvalidAction,
    onActiveInteraction,
    pryFixture,
    removeEntity,
    room,
    selectEntity,
    unpackBox,
  ]);

  // Cancel any active drag, pending tap, or trash sweep cleanly when switching tools.
  useEffect(() => {
    pendingTapRef.current = null;
    if (activeTool !== 'hand' && dragSessionRef.current !== null) {
      dragSessionRef.current = null;
      setDragPreview(null);
      touchArbitrator.unlockOrbit('drag');
    }
    if (activeTool !== 'trash_bag' || isShowcaseMode) {
      if (broomStateRef.current) {
        broomStateRef.current.active = false;
        broomStateRef.current.hovering = false;
        broomStateRef.current.tapWhiskRemainingSec = 0;
        broomStateRef.current.scale = 0;
      }
      if (broomGroupRef.current) {
        broomGroupRef.current.visible = false;
      }
    }
    if (activeTool !== 'trash_bag' && trashSweepRef.current !== null) {
      const wasConfirmed = trashSweepRef.current.confirmed;
      trashSweepRef.current = null;
      if (sweepReticleRef.current) {
        sweepReticleRef.current.visible = false;
      }
      if (wasConfirmed) {
        commitStroke();
      }
      touchArbitrator.unlockOrbit('trash_sweep');
    }
    setHoveredId(null);
  }, [activeTool, isShowcaseMode, commitStroke, touchArbitrator]);

  const entitiesById = useMemo(() => {
    const map = new Map<string, RoomEntitySpawn>();
    for (const entity of entities) {
      map.set(entity.instanceId, entity);
    }
    return map;
  }, [entities]);

  // Partition procedural floor trash by catalogItemId for InstancedMesh batching (3 draw calls total).
  const { trashGroups, regularEntities, hasFloorTrash } = useMemo(() => {
    const trashByCatalog = new Map<
      string,
      { item: CatalogItem; entities: RoomEntitySpawn[] }
    >();
    const regular: RoomEntitySpawn[] = [];
    let anyFloorTrash = false;

    for (const entity of entities) {
      const item = getCatalogSafe(catalog, entity.catalogItemId);
      if (!item) {
        continue;
      }
      if (item.removableWith === 'trash_bag' && entity.mountType === 'floor') {
        anyFloorTrash = true;
      }
      if (
        item.removableWith === 'trash_bag' &&
        entity.mountType === 'floor' &&
        !item.visual.modelUrl
      ) {
        let bucket = trashByCatalog.get(item.id);
        if (!bucket) {
          bucket = { item, entities: [] };
          trashByCatalog.set(item.id, bucket);
        }
        bucket.entities.push(entity);
      } else {
        regular.push(entity);
      }
    }

    return {
      trashGroups: Array.from(trashByCatalog.values()),
      regularEntities: regular,
      hasFloorTrash: anyFloorTrash,
    };
  }, [entities, catalog]);

  const startTrashGesture = (
    e: ThreeEvent<PointerEvent>,
    directEntityId: string | null,
  ) => {
    if (isShowcaseMode || activeTool !== 'trash_bag') {
      return;
    }
    if (
      touchArbitrator.activePointerCount >= 2 ||
      (e.pointerType === 'mouse' && e.button !== 0)
    ) {
      return;
    }
    e.stopPropagation();

    if (!touchArbitrator.lockOrbit('trash_sweep', e.pointerType)) {
      return;
    }

    if (e.pointerType === 'mouse') {
      beginStroke();
      trashSweepRef.current = {
        pointerId: e.pointerId,
        pointerType: e.pointerType,
        startX: e.clientX,
        startY: e.clientY,
        startWorldX: e.point.x,
        startWorldZ: e.point.z,
        directEntityId,
        confirmed: true,
      };
      if (sweepReticleRef.current) {
        sweepReticleRef.current.position.set(
          e.point.x,
          RUG_TOP_ELEVATION_METERS + 0.006,
          e.point.z,
        );
        sweepReticleRef.current.visible = true;
      }
      if (broomStateRef.current) {
        const b = broomStateRef.current;
        b.worldX = e.point.x;
        b.worldZ = e.point.z;
        b.targetWorldX = e.point.x;
        b.targetWorldZ = e.point.z;
        b.active = true;
        b.speed = 0.45;
        b.initialized = true;
        b.lastMoveMs = Date.now();
        if (directEntityId) {
          b.collectKickSec = COLLECT_KICK_DURATION_SEC;
        }
        onActiveInteraction?.();
      }
      if (directEntityId) {
        emitBroomSweepFeedback([e.point.x, 0.03, e.point.z], 0.65);
        removeEntity(directEntityId);
      }
    } else {
      // Touch disambiguation: defer removal until drag >= DRAG_CONFIRM_PX or clean tap release
      // so starting a 2-finger pinch near trash never accidentally collects it!
      trashSweepRef.current = {
        pointerId: e.pointerId,
        pointerType: e.pointerType,
        startX: e.clientX,
        startY: e.clientY,
        startWorldX: e.point.x,
        startWorldZ: e.point.z,
        directEntityId,
        confirmed: false,
      };
    }
  };

  const handleTrashPointerDown = (
    entity: RoomEntitySpawn,
    e: ThreeEvent<PointerEvent>,
  ) => {
    if (isShowcaseMode) {
      return;
    }
    if (activeTool !== 'trash_bag') {
      const item = getCatalogSafe(catalog, entity.catalogItemId);
      const hintMessage = item
        ? getWrongToolHint(entity, item, activeTool)
        : null;
      if (hintMessage && (e.pointerType !== 'mouse' || e.button === 0)) {
        pendingTapRef.current = {
          kind: 'wrong_tool_hint',
          entityId: entity.instanceId,
          pointerId: e.pointerId,
          startX: e.clientX,
          startY: e.clientY,
          hintMessage,
        };
      }
      return;
    }
    startTrashGesture(e, entity.instanceId);
  };

  const handleTrashPointerEnter = (
    entity: RoomEntitySpawn,
    e: ThreeEvent<PointerEvent>,
  ) => {
    if (isShowcaseMode || activeTool !== 'trash_bag') {
      return;
    }
    if (trashSweepRef.current?.confirmed) {
      e.stopPropagation();
      removeEntity(entity.instanceId);
      return;
    }
    if (e.pointerType === 'mouse') {
      e.stopPropagation();
      setHoveredId(entity.instanceId);
    }
  };

  const handleTrashPointerLeave = (entity: RoomEntitySpawn) => {
    setHoveredId((prev) => (prev === entity.instanceId ? null : prev));
  };

  const ghostTransform = useMemo(() => {
    if (!dragPreview) {
      return null;
    }
    return computeEntityTransform(
      dragPreview.candidate,
      dragPreview.item,
      entitiesById,
      catalog,
      room,
    );
  }, [dragPreview, entitiesById, catalog, room]);

  return (
    <group name="room-entities">
      {/* Floor-wide touch trash-sweep capture plane (active only while floor debris remains) */}
      {!isShowcaseMode && activeTool === 'trash_bag' && hasFloorTrash && (
        <mesh
          name="hit-trash-sweep-floor"
          position={[roomWidth * 0.5, 0.004, roomDepth * 0.5]}
          rotation={[-Math.PI / 2, 0, 0]}
          onPointerDown={(e) => startTrashGesture(e, null)}
          onPointerMove={(e) => {
            if (e.pointerType !== 'mouse' || trashSweepRef.current !== null) {
              return;
            }
            const b = broomStateRef.current;
            if (!b) {
              return;
            }
            if (!b.initialized || b.scale < 0.05) {
              b.worldX = e.point.x;
              b.worldZ = e.point.z;
              b.initialized = true;
            }
            b.targetWorldX = e.point.x;
            b.targetWorldZ = e.point.z;
            b.hovering = true;
            onActiveInteraction?.();
          }}
          onPointerOut={() => {
            if (broomStateRef.current) {
              broomStateRef.current.hovering = false;
              onActiveInteraction?.();
            }
          }}
        >
          <planeGeometry args={[roomWidth, roomDepth]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
      )}

      {/* Single instanced contact shadow layer for ALL floor & tabletop items (1 draw call total!) */}
      <instancedMesh
        ref={contactShadowMeshRef}
        args={[undefined, undefined, MAX_CONTACT_SHADOWS]}
        frustumCulled={false}
        raycast={SKIP_RAYCAST}
      >
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial
          map={contactShadowTexture}
          transparent
          opacity={
            mood === 'morning' ? 0.94 : mood === 'golden_hour' ? 0.86 : 0.64
          }
          depthWrite={false}
          polygonOffset
          polygonOffsetFactor={-1}
          polygonOffsetUnits={-1}
        />
      </instancedMesh>

      {/* Instanced procedural floor trash groups (1 draw call per trash type!) */}
      {trashGroups.map((group) => (
        <InstancedTrashGroup
          key={group.item.id}
          item={group.item}
          entities={group.entities}
          room={room}
          hoveredId={hoveredId}
          activeTool={activeTool}
          isShowcaseMode={isShowcaseMode}
          onTrashPointerDown={handleTrashPointerDown}
          onTrashPointerEnter={handleTrashPointerEnter}
          onTrashPointerLeave={handleTrashPointerLeave}
        />
      ))}

      {regularEntities.map((entity) => {
        const item = getCatalogSafe(catalog, entity.catalogItemId);
        if (!item) {
          return null;
        }

        const isWall = isWallMount(entity.mountType);
        const visible = isWallMount(entity.mountType)
          ? visibleWalls[entity.mountType]
          : true;
        const transform = computeEntityTransform(
          entity,
          item,
          entitiesById,
          catalog,
          room,
        );
        const actionable =
          !isShowcaseMode &&
          activeTool !== 'orbit' &&
          isEntityActionableForTool(entity, item, activeTool);
        const isSelected = !isShowcaseMode && selectedEntityId === entity.instanceId;
        const isHovered = actionable && hoveredId === entity.instanceId;
        const isDraggingThis =
          dragPreview?.entity.instanceId === entity.instanceId;

        const handlePointerDown = (e: ThreeEvent<PointerEvent>) => {
          if (!visible || isShowcaseMode || activeTool === 'orbit') {
            return;
          }
          if (
            touchArbitrator.activePointerCount >= 2 ||
            (e.pointerType === 'mouse' && e.button !== 0)
          ) {
            return;
          }

          if (activeTool === 'trash_bag' && item.removableWith === 'trash_bag') {
            startTrashGesture(e, entity.instanceId);
            return;
          }

          if (activeTool === 'crowbar' && item.removableWith === 'crowbar') {
            e.stopPropagation();
            // Tap-disambiguated pry: lifting cleanly within tap slop pries; dragging/pinching orbits!
            pendingTapRef.current = {
              kind: 'pry_fixture',
              entityId: entity.instanceId,
              pointerId: e.pointerId,
              startX: e.clientX,
              startY: e.clientY,
            };
            return;
          }

          if (activeTool === 'hand') {
            if (
              item.category === 'box' &&
              (entity.containsItemIds?.length ?? 0) > 0
            ) {
              e.stopPropagation();
              // Tap-disambiguated unpack: prevents accidental box unpack when starting pinch/orbit!
              pendingTapRef.current = {
                kind: 'unpack_box',
                entityId: entity.instanceId,
                pointerId: e.pointerId,
                startX: e.clientX,
                startY: e.clientY,
              };
              return;
            }

            if (item.movable) {
              e.stopPropagation();
              if (!touchArbitrator.lockOrbit('drag', e.pointerType)) {
                return;
              }
              if (
                e.pointerType === 'mouse' &&
                useGameStore.getState().selectedEntityId !== entity.instanceId
              ) {
                selectEntity(entity.instanceId);
              }
              dragSessionRef.current = {
                entity,
                item,
                pointerId: e.pointerId,
                pointerType: e.pointerType,
                startClientX: e.clientX,
                startClientY: e.clientY,
                hasMoved: false,
                hasPreviewShown: false,
                latestCandidate: entity,
                latestValid: true,
              };
              return;
            }

            if (item.rotatable) {
              e.stopPropagation();
              pendingTapRef.current = {
                kind: 'select_entity',
                entityId: entity.instanceId,
                pointerId: e.pointerId,
                startX: e.clientX,
                startY: e.clientY,
              };
              return;
            }
          }

          const wrongToolMessage = getWrongToolHint(entity, item, activeTool);
          if (wrongToolMessage) {
            // Do NOT stopPropagation or lock orbit so dragging off this entity still orbits smoothly!
            pendingTapRef.current = {
              kind: 'wrong_tool_hint',
              entityId: entity.instanceId,
              pointerId: e.pointerId,
              startX: e.clientX,
              startY: e.clientY,
              hintMessage: wrongToolMessage,
            };
          }
        };

        const handlePointerEnter = (e: ThreeEvent<PointerEvent>) => {
          if (!visible) {
            return;
          }
          if (
            activeTool === 'trash_bag' &&
            item.removableWith === 'trash_bag' &&
            trashSweepRef.current?.confirmed
          ) {
            e.stopPropagation();
            removeEntity(entity.instanceId);
            return;
          }
          if (actionable && e.pointerType === 'mouse') {
            e.stopPropagation();
            setHoveredId(entity.instanceId);
          }
        };

        const handlePointerLeave = () => {
          setHoveredId((prev) => (prev === entity.instanceId ? null : prev));
        };

        const highlightW = item.footprint.width * room.cellSizeMeters + 0.06;
        const highlightD = item.footprint.depth * room.cellSizeMeters + 0.06;
        const pryStage = pryProgressByEntityId[entity.instanceId] ?? 0;
        const highlightY =
          entity.mountType === 'floor' &&
          (item.category === 'rug' ||
            doesFootprintOverlapAnyRug(entity, item, rugRects))
            ? RUG_TOP_ELEVATION_METERS + 0.006
            : 0.007;

        return (
          <AnimatedEntityGroup
            key={entity.instanceId}
            instanceId={entity.instanceId}
            name={`entity-${entity.instanceId}`}
            visible={visible}
            position={transform.position}
            rotY={transform.rotY}
            hovered={isHovered}
            selected={isSelected}
            isDraggingThis={isDraggingThis}
            spawnedAtMs={recentlySpawnedIds[entity.instanceId]}
            pryPulseAtMs={pryPulseAtMsByEntityId[entity.instanceId]}
            animRegistryRef={animRegistryRef}
            onPointerDown={handlePointerDown}
            onPointerEnter={handlePointerEnter}
            onPointerLeave={handlePointerLeave}
          >
            {/* Warm selection / hover affordance indicator (elevated above rug top when needed) */}
            {(isSelected || isHovered) && !isWall && (
              <mesh
                position={[0, highlightY, 0]}
                rotation={[-Math.PI / 2, 0, 0]}
                raycast={SKIP_RAYCAST}
              >
                <planeGeometry args={[highlightW, highlightD]} />
                <meshBasicMaterial
                  color={
                    isSelected
                      ? '#FBBF24'
                      : activeTool === 'trash_bag'
                        ? '#FB7185'
                        : activeTool === 'crowbar'
                          ? '#F59E0B'
                          : '#FEF3C7'
                  }
                  transparent
                  opacity={isSelected ? 0.34 : 0.22}
                  depthWrite={false}
                />
              </mesh>
            )}

            {(isSelected || isHovered) && isWall && (
              <mesh position={[0, 0, 0.003]} raycast={SKIP_RAYCAST}>
                <planeGeometry
                  args={[
                    item.footprint.width * room.cellSizeMeters + 0.08,
                    item.footprint.heightMeters + 0.08,
                  ]}
                />
                <meshBasicMaterial
                  color={isSelected ? '#FBBF24' : '#F59E0B'}
                  transparent
                  opacity={isSelected ? 0.3 : 0.24}
                  depthWrite={false}
                />
              </mesh>
            )}

            {item.visual.modelUrl ? (
              <ModelAssetMesh
                item={item}
                mountType={entity.mountType}
                cellSizeMeters={room.cellSizeMeters}
                mood={mood}
              />
            ) : (
              <ProceduralItemMesh
                item={item}
                mountType={entity.mountType}
                cellSizeMeters={room.cellSizeMeters}
                mood={mood}
                pryStage={pryStage}
              />
            )}

            {/* Tactile 3-pip crowbar pry tension indicator once loosening begins */}
            {pryStage > 0 && item.removableWith === 'crowbar' && (
              <group
                position={
                  isWall
                    ? [0, item.footprint.heightMeters * 0.5 + 0.09, 0.08]
                    : [0, item.footprint.heightMeters + 0.14, 0]
                }
                raycast={SKIP_RAYCAST}
              >
                {Array.from({ length: CROWBAR_PRY_HITS_REQUIRED }).map(
                  (_, pipIdx) => {
                    const filled = pipIdx < pryStage;
                    return (
                      <mesh
                        key={pipIdx}
                        position={[(pipIdx - 1) * 0.085, 0, 0]}
                      >
                        <sphereGeometry args={[0.026, 10, 10]} />
                        <meshStandardMaterial
                          color={filled ? '#FBBF24' : '#57534E'}
                          emissive={filled ? '#F59E0B' : '#000000'}
                          emissiveIntensity={filled ? 1.1 : 0}
                          roughness={0.35}
                        />
                      </mesh>
                    );
                  },
                )}
              </group>
            )}
          </AnimatedEntityGroup>
        );
      })}

      {/* Mobile touch trash-sweep pickup radius ring */}
      <group ref={sweepReticleRef} visible={false} raycast={SKIP_RAYCAST}>
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry
            args={[
              TRASH_SWEEP_RADIUS_METERS * 0.86,
              TRASH_SWEEP_RADIUS_METERS,
              28,
            ]}
          />
          <meshBasicMaterial
            color="#FDE68A"
            transparent
            opacity={0.78}
            depthWrite={false}
            side={THREE.DoubleSide}
          />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[TRASH_SWEEP_RADIUS_METERS * 0.86, 28]} />
          <meshBasicMaterial
            color="#FEF3C7"
            transparent
            opacity={0.14}
            depthWrite={false}
          />
        </mesh>
      </group>

      {/* Cozy 3D animated artisan sweeping broom (1 draw call when sweeping, 0 when hidden) */}
      <group
        ref={broomGroupRef}
        name="trash-sweeping-broom"
        visible={false}
        raycast={SKIP_RAYCAST}
      >
        <mesh geometry={broomGeometry} castShadow raycast={SKIP_RAYCAST}>
          <meshStandardMaterial
            vertexColors
            roughness={0.78}
            metalness={0.05}
          />
        </mesh>
      </group>

      {/* True-silhouette translucent placement ghost preview while dragging an item */}
      {dragPreview && ghostTransform && (
        <group
          name="drag-ghost-preview"
          position={[
            ghostTransform.position[0],
            ghostTransform.position[1],
            ghostTransform.position[2],
          ]}
          rotation={[0, ghostTransform.rotY, 0]}
          raycast={SKIP_RAYCAST}
        >
          {isWallMount(dragPreview.candidate.mountType) ? (
            <>
              <mesh position={[0, 0, 0.008]}>
                <planeGeometry
                  args={[
                    dragPreview.item.footprint.width * room.cellSizeMeters +
                      0.06,
                    dragPreview.item.footprint.heightMeters + 0.06,
                  ]}
                />
                <meshBasicMaterial
                  color={dragPreview.valid ? '#4ade80' : '#f87171'}
                  transparent
                  opacity={0.32}
                  depthWrite={false}
                />
              </mesh>
              <GhostItemSilhouette
                item={dragPreview.item}
                mountType={dragPreview.candidate.mountType}
                cellSizeMeters={room.cellSizeMeters}
                valid={dragPreview.valid}
              />
            </>
          ) : (
            <>
              <mesh
                position={[
                  0,
                  dragPreview.candidate.mountType === 'floor'
                    ? RUG_TOP_ELEVATION_METERS + 0.005
                    : 0.012,
                  0,
                ]}
                rotation={[-Math.PI / 2, 0, 0]}
              >
                <planeGeometry
                  args={[
                    dragPreview.item.footprint.width * room.cellSizeMeters,
                    dragPreview.item.footprint.depth * room.cellSizeMeters,
                  ]}
                />
                <meshBasicMaterial
                  color={dragPreview.valid ? '#4ade80' : '#f87171'}
                  transparent
                  opacity={0.48}
                  depthWrite={false}
                />
              </mesh>
              {/* Non-color-only cross indicator when placement is blocked (always visible above rugs!) */}
              {!dragPreview.valid && (
                <group
                  position={[
                    0,
                    dragPreview.candidate.mountType === 'floor'
                      ? RUG_TOP_ELEVATION_METERS + 0.009
                      : 0.016,
                    0,
                  ]}
                  rotation={[-Math.PI / 2, 0, 0]}
                >
                  <mesh rotation={[0, 0, Math.PI / 4]}>
                    <planeGeometry
                      args={[
                        Math.min(
                          dragPreview.item.footprint.width,
                          dragPreview.item.footprint.depth,
                        ) *
                          room.cellSizeMeters *
                          0.85,
                        0.04,
                      ]}
                    />
                    <meshBasicMaterial
                      color="#fee2e2"
                      transparent
                      opacity={0.85}
                      depthWrite={false}
                    />
                  </mesh>
                  <mesh rotation={[0, 0, -Math.PI / 4]}>
                    <planeGeometry
                      args={[
                        Math.min(
                          dragPreview.item.footprint.width,
                          dragPreview.item.footprint.depth,
                        ) *
                          room.cellSizeMeters *
                          0.85,
                        0.04,
                      ]}
                    />
                    <meshBasicMaterial
                      color="#fee2e2"
                      transparent
                      opacity={0.85}
                      depthWrite={false}
                    />
                  </mesh>
                </group>
              )}
              <GhostItemSilhouette
                item={dragPreview.item}
                mountType={dragPreview.candidate.mountType}
                cellSizeMeters={room.cellSizeMeters}
                valid={dragPreview.valid}
              />
            </>
          )}
        </group>
      )}
    </group>
  );
});
