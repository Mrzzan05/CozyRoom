import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CatalogItem, ItemCategory } from '../core';
import { useGameStore } from '../store/useGameStore';
import { formatFriendlyActionError } from './hudHelpers';
import { useDialogAccessibility } from './useDialogAccessibility';

type DrawerTab = 'catalog' | 'tray';
type CategoryFilter =
  | 'all'
  | 'furniture'
  | 'decor'
  | 'plant'
  | 'lighting'
  | 'wall_art'
  | 'rug';

const CATEGORY_TABS: readonly {
  readonly id: CategoryFilter;
  readonly label: string;
}[] = [
  { id: 'all', label: 'All' },
  { id: 'furniture', label: 'Furniture' },
  { id: 'decor', label: 'Decor' },
  { id: 'plant', label: 'Plants' },
  { id: 'lighting', label: 'Lighting' },
  { id: 'wall_art', label: 'Walls' },
  { id: 'rug', label: 'Rugs' },
];

const PLACEABLE_CATEGORIES = new Set<ItemCategory>([
  'furniture',
  'decor',
  'plant',
  'lighting',
  'wall_art',
  'rug',
]);

function formatMountLabel(item: CatalogItem): string {
  switch (item.mountType) {
    case 'floor':
      return 'Floor';
    case 'surface_top':
      return 'Tabletop';
    case 'wall_north':
    case 'wall_west':
    case 'wall_east':
    case 'wall_south':
      return 'Wall';
  }
}

/**
 * Mobile-first frosted bottom drawer for free decorating: driven directly by
 * the store's `catalog` & `unlockedCatalogIds`, with backdrop dismissal,
 * full ARIA dialog/tablist semantics, >=44px touch targets, and smooth scrolling.
 */
export function DecorDrawer() {
  const isOpen = useGameStore((s) => s.isDecorDrawerOpen);
  const catalog = useGameStore((s) => s.catalog);
  const unlockedCatalogIds = useGameStore((s) => s.unlockedCatalogIds);
  const stashedIds = useGameStore((s) => s.session.stashedCatalogIds);
  const setDecorDrawerOpen = useGameStore((s) => s.setDecorDrawerOpen);
  const placeFromCatalog = useGameStore((s) => s.placeFromCatalog);

  const [activeTab, setActiveTab] = useState<DrawerTab>('catalog');
  const [category, setCategory] = useState<CategoryFilter>('all');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const dialogRef = useRef<HTMLDivElement>(null);
  const closeDrawer = useCallback(() => {
    setDecorDrawerOpen(false);
  }, [setDecorDrawerOpen]);

  useDialogAccessibility(isOpen, dialogRef, closeDrawer);

  // Clear stale error banners whenever the drawer closes cleanly.
  useEffect(() => {
    if (!isOpen) {
      setStatusMessage(null);
    }
  }, [isOpen]);

  const unlockedSet = useMemo(
    () => new Set(unlockedCatalogIds),
    [unlockedCatalogIds],
  );

  const catalogItems = useMemo(() => {
    const items: CatalogItem[] = [];
    for (const item of Object.values(catalog)) {
      if (
        unlockedSet.has(item.id) &&
        PLACEABLE_CATEGORIES.has(item.category) &&
        (category === 'all' || item.category === category)
      ) {
        items.push(item);
      }
    }
    return items;
  }, [catalog, unlockedSet, category]);

  const stashedEntries = useMemo(() => {
    const counts = new Map<string, number>();
    for (const id of stashedIds) {
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    const entries: Array<{ item: CatalogItem; count: number }> = [];
    for (const [id, count] of counts.entries()) {
      const item = catalog[id];
      if (item) {
        entries.push({ item, count });
      }
    }
    return entries;
  }, [stashedIds, catalog]);

  if (!isOpen) {
    return null;
  }

  const handlePlace = (catalogItemId: string, consumeFromStash: boolean) => {
    const res = placeFromCatalog(catalogItemId, consumeFromStash);
    if (!res.changed) {
      setStatusMessage(
        formatFriendlyActionError(res.error, catalog[catalogItemId]),
      );
    } else {
      setStatusMessage(null);
    }
  };

  return (
    <div
      onClick={closeDrawer}
      className="pointer-events-auto fixed inset-0 z-30 flex items-end justify-center bg-black/45 pt-[max(0.75rem,env(safe-area-inset-top))] pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-[2px]"
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Decor catalog and item tray"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[68dvh] w-full max-w-xl flex-col overflow-hidden rounded-3xl border border-white/15 bg-stone-950/92 text-stone-100 shadow-2xl shadow-black/50 backdrop-blur-xl"
      >
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-white/10 px-4 py-2.5">
          <div
            role="tablist"
            aria-label="Decor sections"
            className="flex items-center gap-1.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'catalog'}
              onClick={() => {
                setActiveTab('catalog');
                setStatusMessage(null);
              }}
              className={`min-h-12 rounded-xl px-3.5 text-xs font-semibold transition active:scale-95 ${
                activeTab === 'catalog'
                  ? 'border border-amber-300/50 bg-amber-400/20 text-amber-100'
                  : 'text-stone-200 hover:bg-white/10'
              }`}
            >
              Decor Catalog
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'tray'}
              onClick={() => {
                setActiveTab('tray');
                setStatusMessage(null);
              }}
              className={`flex min-h-12 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold transition active:scale-95 ${
                activeTab === 'tray'
                  ? 'border border-amber-300/50 bg-amber-400/20 text-amber-100'
                  : 'text-stone-200 hover:bg-white/10'
              }`}
            >
              <span>Item Tray</span>
              {stashedIds.length > 0 && (
                <span className="rounded-full bg-amber-300 px-1.5 py-0.5 text-[10px] font-bold text-stone-950">
                  {stashedIds.length}
                </span>
              )}
            </button>
          </div>

          <button
            type="button"
            onClick={closeDrawer}
            aria-label="Close decor drawer"
            className="flex h-12 w-12 items-center justify-center rounded-xl text-stone-200 transition active:scale-95 hover:bg-white/10 hover:text-white"
          >
            ✕
          </button>
        </div>

        {/* Category Filter Pills (Catalog tab only, >= 48px CSS touch height) */}
        {activeTab === 'catalog' && (
          <div
            role="tablist"
            aria-label="Decor categories"
            className="no-scrollbar flex shrink-0 gap-1.5 overflow-x-auto touch-pan-x border-b border-white/10 px-4 py-2"
          >
            {CATEGORY_TABS.map((tab) => {
              const active = category === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setCategory(tab.id);
                    setStatusMessage(null);
                  }}
                  className={`min-h-12 shrink-0 rounded-full border px-4 text-xs font-medium transition active:scale-95 ${
                    active
                      ? 'border-amber-300/55 bg-amber-400/25 text-amber-100'
                      : 'border-white/10 bg-white/5 text-stone-200 hover:bg-white/10'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        )}

        {statusMessage && (
          <div
            role="status"
            aria-live="polite"
            className="mx-4 mt-2.5 rounded-xl border border-amber-300/35 bg-amber-500/15 px-3 py-2 text-xs leading-snug text-amber-100"
          >
            {statusMessage}
          </div>
        )}

        {/* Item Grid (content-start + auto-rows-max prevents vertical row squashing & text clipping!) */}
        <div
          role="tabpanel"
          className="grid min-h-0 flex-1 auto-rows-max content-start grid-cols-2 gap-2.5 overflow-y-auto touch-pan-y p-4 sm:grid-cols-3"
        >
          {activeTab === 'catalog' ? (
            catalogItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handlePlace(item.id, false)}
                className="flex min-h-[5.5rem] flex-col justify-between gap-2.5 rounded-2xl border border-white/10 bg-white/5 p-3 text-left transition active:scale-[0.97] hover:border-amber-300/45 hover:bg-white/10"
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <div className="flex shrink-0 items-center gap-1.5">
                    <span
                      className="h-4 w-4 rounded-full border border-white/30 shadow-inner"
                      style={{ backgroundColor: item.visual.primaryColor }}
                    />
                    {item.visual.accentColor && (
                      <span
                        className="h-3 w-3 rounded-full border border-white/25"
                        style={{ backgroundColor: item.visual.accentColor }}
                      />
                    )}
                  </div>
                  <span className="shrink-0 rounded-md bg-white/10 px-1.5 py-0.5 text-[11px] font-medium text-stone-200">
                    {formatMountLabel(item)}
                  </span>
                </div>
                <span className="text-xs font-medium leading-snug text-stone-100">
                  {item.name}
                </span>
              </button>
            ))
          ) : stashedEntries.length > 0 ? (
            stashedEntries.map(({ item, count }) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handlePlace(item.id, true)}
                className="flex min-h-[5.5rem] flex-col justify-between gap-2.5 rounded-2xl border border-amber-300/25 bg-amber-400/10 p-3 text-left transition active:scale-[0.97] hover:border-amber-300/60 hover:bg-amber-400/20"
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span
                    className="h-4 w-4 rounded-full border border-white/30"
                    style={{ backgroundColor: item.visual.primaryColor }}
                  />
                  <span className="rounded-full bg-amber-300 px-2 py-0.5 text-[11px] font-bold text-stone-950">
                    ×{count}
                  </span>
                </div>
                <span className="text-xs font-medium leading-snug text-amber-50">
                  {item.name}
                </span>
              </button>
            ))
          ) : (
            <div className="col-span-full py-8 text-center text-xs text-stone-300">
              Select any furniture with Hand and tap <strong>Stash</strong> to
              store items in your tray.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
