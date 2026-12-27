import type { CatalogItem, RoomDefinition } from '../schemas';
import type { ZoneMask } from './mask';

export interface CategoryProgress {
  readonly completed: number;
  readonly total: number;
  readonly ratio: number;
  readonly weight: number;
}

export interface ProgressBreakdown {
  readonly trash: CategoryProgress;
  readonly fixtures: CategoryProgress;
  readonly cleaning: CategoryProgress;
  readonly painting: CategoryProgress;
  readonly unpacking: CategoryProgress;
  readonly overallRatio: number;
  readonly completionPercent: number;
  readonly isRoomComplete: boolean;
}

export interface ProgressInputs {
  readonly room: RoomDefinition;
  readonly catalog: Readonly<Record<string, CatalogItem>>;
  readonly removedEntityIds: readonly string[];
  readonly openedBoxIds: readonly string[];
  readonly masks: Readonly<Record<string, ZoneMask>>;
}

function getCatalogItemSafe(
  catalog: Readonly<Record<string, CatalogItem>>,
  id: string,
): CatalogItem | undefined {
  if (!Object.prototype.hasOwnProperty.call(catalog, id)) {
    return undefined;
  }
  return catalog[id];
}

function clamp01(value: number): number {
  if (!Number.isFinite(value) || value <= 0) {
    return 0;
  }
  if (value >= 1) {
    return 1;
  }
  return value;
}

/**
 * Deterministically computes per-category and weighted overall restoration progress.
 * Categories with 0 required tasks evaluate to ratio 1.0 so future procedural rooms
 * that omit a task type can still reach 100% completion cleanly.
 */
export function calculateRoomProgress(
  inputs: ProgressInputs,
): ProgressBreakdown {
  const { room, catalog, removedEntityIds, openedBoxIds, masks } = inputs;
  const removedSet = new Set(removedEntityIds);
  const openedSet = new Set(openedBoxIds);

  let trashTotal = 0;
  let trashCompleted = 0;
  let fixturesTotal = 0;
  let fixturesCompleted = 0;
  let unpackingTotal = 0;
  let unpackingCompleted = 0;

  for (const entity of room.initialEntities) {
    const item = getCatalogItemSafe(catalog, entity.catalogItemId);
    if (!item) {
      continue;
    }

    if (item.removableWith === 'trash_bag') {
      trashTotal++;
      if (removedSet.has(entity.instanceId)) {
        trashCompleted++;
      }
    } else if (item.removableWith === 'crowbar') {
      fixturesTotal++;
      if (removedSet.has(entity.instanceId)) {
        fixturesCompleted++;
      }
    }

    if (item.category === 'box' && (entity.containsItemIds?.length ?? 0) > 0) {
      unpackingTotal++;
      if (openedSet.has(entity.instanceId)) {
        unpackingCompleted++;
      }
    }
  }

  let cleaningTotal = 0;
  let cleaningCompleted = 0;
  let cleaningCoverageSum = 0;

  let paintingTotal = 0;
  let paintingCompleted = 0;
  let paintingCoverageSum = 0;

  for (const zone of room.cleanableZones) {
    if (!zone.required) {
      continue;
    }
    const mask = Object.prototype.hasOwnProperty.call(masks, zone.id)
      ? masks[zone.id]
      : undefined;
    const coverage = mask ? clamp01(mask.coverageRatio) : 0;
    const done = mask?.isComplete === true;

    if (zone.kind === 'dirt_stain') {
      cleaningTotal++;
      cleaningCoverageSum += coverage;
      if (done) {
        cleaningCompleted++;
      }
    } else {
      paintingTotal++;
      paintingCoverageSum += coverage;
      if (done) {
        paintingCompleted++;
      }
    }
  }

  const weights = room.progressWeights;

  const trash: CategoryProgress = {
    completed: trashCompleted,
    total: trashTotal,
    ratio: trashTotal === 0 ? 1 : trashCompleted / trashTotal,
    weight: weights.trash,
  };

  const fixtures: CategoryProgress = {
    completed: fixturesCompleted,
    total: fixturesTotal,
    ratio: fixturesTotal === 0 ? 1 : fixturesCompleted / fixturesTotal,
    weight: weights.fixtures,
  };

  const cleaning: CategoryProgress = {
    completed: cleaningCompleted,
    total: cleaningTotal,
    ratio: cleaningTotal === 0 ? 1 : cleaningCoverageSum / cleaningTotal,
    weight: weights.cleaning,
  };

  const painting: CategoryProgress = {
    completed: paintingCompleted,
    total: paintingTotal,
    ratio: paintingTotal === 0 ? 1 : paintingCoverageSum / paintingTotal,
    weight: weights.painting,
  };

  const unpacking: CategoryProgress = {
    completed: unpackingCompleted,
    total: unpackingTotal,
    ratio: unpackingTotal === 0 ? 1 : unpackingCompleted / unpackingTotal,
    weight: weights.unpacking,
  };

  const isRoomComplete =
    trashCompleted >= trashTotal &&
    fixturesCompleted >= fixturesTotal &&
    cleaningCompleted >= cleaningTotal &&
    paintingCompleted >= paintingTotal &&
    unpackingCompleted >= unpackingTotal;

  // Normalize overall progress strictly across active (total > 0) categories so rooms
  // omitting some task types still start cleanly at 0% instead of partial credit.
  const categories = [trash, fixtures, cleaning, painting, unpacking];
  let activeWeightSum = 0;
  let activeWeightedProgress = 0;
  let activeCategoryCount = 0;
  let activeUniformSum = 0;
  for (const cat of categories) {
    if (cat.total > 0) {
      activeCategoryCount++;
      activeUniformSum += cat.ratio;
      if (cat.weight > 0) {
        activeWeightSum += cat.weight;
        activeWeightedProgress += cat.ratio * cat.weight;
      }
    }
  }

  const rawOverall =
    activeWeightSum > 0
      ? activeWeightedProgress / activeWeightSum
      : activeCategoryCount > 0
        ? activeUniformSum / activeCategoryCount
        : 1;

  const overallRatio = isRoomComplete ? 1 : clamp01(rawOverall);
  const completionPercent = isRoomComplete
    ? 100
    : Math.min(99, Math.round(overallRatio * 100));

  return {
    trash,
    fixtures,
    cleaning,
    painting,
    unpacking,
    overallRatio,
    completionPercent,
    isRoomComplete,
  };
}
