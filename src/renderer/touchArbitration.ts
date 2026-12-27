import {
  getRotatedFootprint,
  gridToWorldCenter,
  type CatalogItem,
  type RoomDefinition,
  type RoomEntitySpawn,
} from '../core';

export const TAP_SLOP_PX = 10;
export const DRAG_CONFIRM_PX = 6;
export const STROKE_CONFIRM_PX = 6;

export type PointerKind = 'touch' | 'mouse' | 'pen';

export interface OrbitControlsHandle {
  enabled: boolean;
  enableRotate: boolean;
  enablePan: boolean;
  enableZoom: boolean;
}

export interface TrackedPointer {
  readonly pointerId: number;
  readonly pointerType: PointerKind;
  readonly startX: number;
  readonly startY: number;
  currentX: number;
  currentY: number;
}

export interface TouchArbitratorOptions {
  readonly onLockChange?: (locked: boolean) => void;
}

function normalizePointerKind(rawType: string): PointerKind {
  if (rawType === 'mouse' || rawType === 'pen') {
    return rawType;
  }
  return 'touch';
}

/**
 * Synchronous multi-touch gesture arbitrator shared across DioramaCanvas,
 * SurfaceBrushLayer, and RoomEntities.
 *
 * Key design invariant:
 * - On touchscreens, single-finger tool locks set `controls.enableRotate = false`
 *   while keeping `controls.enabled = true`, `enableZoom = true`, and `enablePan = true`.
 *   This allows OrbitControls to keep tracking Finger #1 silently in STATE.NONE so the
 *   exact millisecond Finger #2 touches down, OrbitControls upgrades seamlessly into
 *   two-finger TOUCH_DOLLY_PAN with zero dropped pointers and zero camera jumps.
 * - On mouse locks, `controls.enabled = false` prevents rotate/pan/wheel interference
 *   during mouse scrubbing or furniture dragging.
 */
export class TouchArbitrator {
  private readonly pointers = new Map<number, TrackedPointer>();
  private readonly locks = new Map<string, PointerKind>();
  private readonly multiTouchListeners = new Set<() => void>();
  private controls: OrbitControlsHandle | null = null;
  private gestureHadMultiTouch = false;
  private lastReportedLocked = false;
  private readonly onLockChange?: (locked: boolean) => void;

  constructor(options?: TouchArbitratorOptions) {
    this.onLockChange = options?.onLockChange;
  }

  get activePointerCount(): number {
    return this.pointers.size;
  }

  get isOrbitLocked(): boolean {
    return this.locks.size > 0 && this.pointers.size < 2;
  }

  didGestureHaveMultiTouch(): boolean {
    return this.gestureHadMultiTouch;
  }

  registerOrbitControls(controls: OrbitControlsHandle | null): void {
    this.controls = controls;
    this.syncControls();
  }

  subscribeMultiTouchCancel(listener: () => void): () => void {
    this.multiTouchListeners.add(listener);
    return () => {
      this.multiTouchListeners.delete(listener);
    };
  }

  handlePointerDown(
    pointerId: number,
    rawPointerType: string,
    clientX: number,
    clientY: number,
  ): void {
    if (this.pointers.size === 0) {
      this.gestureHadMultiTouch = false;
    }

    const pointerType = normalizePointerKind(rawPointerType);
    this.pointers.set(pointerId, {
      pointerId,
      pointerType,
      startX: clientX,
      startY: clientY,
      currentX: clientX,
      currentY: clientY,
    });

    if (this.pointers.size >= 2) {
      this.gestureHadMultiTouch = true;
      this.locks.clear();
      this.syncControls();
      this.notifyCancelListeners();
    }
  }

  handlePointerMove(pointerId: number, clientX: number, clientY: number): void {
    const tracked = this.pointers.get(pointerId);
    if (tracked) {
      tracked.currentX = clientX;
      tracked.currentY = clientY;
    }
  }

  handlePointerUp(pointerId: number): void {
    this.pointers.delete(pointerId);
    if (this.pointers.size === 0 && this.locks.size > 0) {
      // Safety net: never leave OrbitControls stuck locked once all pointers lift.
      this.locks.clear();
      this.syncControls();
    }
  }

  handleBlur(): void {
    this.pointers.clear();
    this.locks.clear();
    this.gestureHadMultiTouch = false;
    this.syncControls();
    this.notifyCancelListeners();
  }

  /**
   * Synchronously locks single-finger camera orbit for the given tool owner.
   * Returns `false` if 2+ pointers are currently active (Priority 1 camera wins).
   */
  lockOrbit(owner: string, rawPointerType: string): boolean {
    if (this.pointers.size >= 2) {
      return false;
    }
    this.locks.set(owner, normalizePointerKind(rawPointerType));
    this.syncControls();
    return true;
  }

  unlockOrbit(owner: string): void {
    if (!this.locks.delete(owner)) {
      return;
    }
    this.syncControls();
  }

  private notifyCancelListeners(): void {
    for (const listener of this.multiTouchListeners) {
      listener();
    }
  }

  private syncControls(): void {
    const locked = this.isOrbitLocked;
    const controls = this.controls;

    if (controls) {
      if (!locked) {
        controls.enabled = true;
        controls.enableRotate = true;
        controls.enablePan = true;
        controls.enableZoom = true;
      } else {
        let hasMouseLock = false;
        for (const kind of this.locks.values()) {
          if (kind === 'mouse') {
            hasMouseLock = true;
            break;
          }
        }
        if (hasMouseLock) {
          controls.enabled = false;
        } else {
          // Touch / pen: keep OrbitControls tracking pointer #1 in STATE.NONE so a 2nd finger
          // instantly transitions into smooth 2-finger pinch-zoom + pan!
          controls.enabled = true;
          controls.enableRotate = false;
          controls.enablePan = true;
          controls.enableZoom = true;
        }
      }
    }

    if (locked !== this.lastReportedLocked) {
      this.lastReportedLocked = locked;
      this.onLockChange?.(locked);
    }
  }
}

export function isWithinTapSlop(
  startX: number,
  startY: number,
  currentX: number,
  currentY: number,
  slopPx = TAP_SLOP_PX,
): boolean {
  return Math.hypot(currentX - startX, currentY - startY) <= slopPx;
}

export function hasDragCandidateChanged(
  prevCandidate: RoomEntitySpawn,
  prevValid: boolean,
  nextCandidate: RoomEntitySpawn,
  nextValid: boolean,
): boolean {
  return (
    prevValid !== nextValid ||
    prevCandidate.gridX !== nextCandidate.gridX ||
    prevCandidate.gridZ !== nextCandidate.gridZ ||
    prevCandidate.mountType !== nextCandidate.mountType ||
    prevCandidate.wallElevationMeters !== nextCandidate.wallElevationMeters ||
    prevCandidate.parentInstanceId !== nextCandidate.parentInstanceId ||
    prevCandidate.rotation !== nextCandidate.rotation
  );
}

/**
 * Returns instance IDs of all floor trash items within `radiusMeters` of `(worldX, worldZ)`,
 * ordered nearest-first for forgiving mobile tap and sweep pickup.
 */
export function findFloorTrashWithinRadius(
  worldX: number,
  worldZ: number,
  entities: readonly RoomEntitySpawn[],
  catalog: Readonly<Record<string, CatalogItem>>,
  room: RoomDefinition,
  radiusMeters: number,
): string[] {
  const hits: Array<{ id: string; dist: number }> = [];

  for (const entity of entities) {
    if (entity.mountType !== 'floor') {
      continue;
    }
    if (!Object.prototype.hasOwnProperty.call(catalog, entity.catalogItemId)) {
      continue;
    }
    const item = catalog[entity.catalogItemId];
    if (!item || item.removableWith !== 'trash_bag') {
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
    const dist = Math.hypot(center.x - worldX, center.z - worldZ);
    if (dist <= radiusMeters) {
      hits.push({ id: entity.instanceId, dist });
    }
  }

  hits.sort((a, b) => a.dist - b.dist);
  return hits.map((h) => h.id);
}
