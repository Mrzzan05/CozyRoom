import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CatalogItem, ItemCategory } from '../core';
import { useGameStore } from '../store/useGameStore';
import { formatFriendlyActionError } from './hudHelpers';
import {
  formatNumber,
  getCatalogThumbnailUrl,
  getLocalizedItemName,
  getMountLabel,
  getUiCopy,
} from './i18n';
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

const PLACEABLE_CATEGORIES = new Set<ItemCategory>([
  'furniture',
  'decor',
  'plant',
  'lighting',
  'wall_art',
  'rug',
]);

/**
 * Tactile Cream Sketchbook & Kraft-Clipped Decor Catalog Drawer displaying
 * real pre-rendered Cycles WebP 3D thumbnails on Polaroid cards (zero extra
 * WebGL contexts!), localized EN/FA names, and 2-column mobile ergonomics.
 */
export function DecorDrawer() {
  const isOpen = useGameStore((s) => s.isDecorDrawerOpen);
  const catalog = useGameStore((s) => s.catalog);
  const unlockedCatalogIds = useGameStore((s) => s.unlockedCatalogIds);
  const stashedIds = useGameStore((s) => s.session.stashedCatalogIds);
  const locale = useGameStore((s) => s.locale);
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

  const copy = getUiCopy(locale);

  const categoryTabs: readonly {
    readonly id: CategoryFilter;
    readonly label: string;
  }[] = [
    { id: 'all', label: copy.catalogCategoryAll },
    { id: 'furniture', label: copy.catalogCategoryFurniture },
    { id: 'decor', label: copy.catalogCategoryDecor },
    { id: 'plant', label: copy.catalogCategoryPlants },
    { id: 'lighting', label: copy.catalogCategoryLighting },
    { id: 'wall_art', label: copy.catalogCategoryWalls },
    { id: 'rug', label: copy.catalogCategoryRugs },
  ];

  const handlePlace = (catalogItemId: string, consumeFromStash: boolean) => {
    const res = placeFromCatalog(catalogItemId, consumeFromStash);
    if (!res.changed) {
      setStatusMessage(
        formatFriendlyActionError(res.error, catalog[catalogItemId], locale),
      );
    } else {
      setStatusMessage(null);
    }
  };

  return (
    <div
      onClick={closeDrawer}
      className="nb-anim-fade pointer-events-auto fixed inset-0 z-30 flex items-end justify-center bg-[var(--nb-scrim-drawer)] pt-[max(0.75rem,env(safe-area-inset-top))] pl-[max(0.5rem,env(safe-area-inset-left))] pr-[max(0.5rem,env(safe-area-inset-right))] pb-[max(0.5rem,env(safe-area-inset-bottom))] backdrop-blur-[2px] sm:px-3 sm:pb-3"
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={copy.catalogTabCatalog}
        onClick={(e) => e.stopPropagation()}
        className="nb-paper-sheet nb-anim-sheet-up relative flex max-h-[72dvh] w-full max-w-xl flex-col overflow-hidden rounded-3xl [@media(max-height:460px)]:max-h-[90dvh]"
      >
        {/* Decorative Antique-Brass Clipboard Clamp Strip */}
        <div
          aria-hidden="true"
          className="nb-kraft-strip flex h-4 w-full shrink-0 items-center justify-center gap-3"
        >
          <span className="h-1.5 w-1.5 rounded-full bg-[var(--nb-walnut-dark)] opacity-55" />
          <span className="h-1.5 w-16 rounded-full bg-[var(--nb-wood-clamp)]" />
          <span className="h-1.5 w-1.5 rounded-full bg-[var(--nb-walnut-dark)] opacity-55" />
        </div>

        {/* Header Tabs: Decor Catalog & Item Tray */}
        <div className="flex shrink-0 items-center justify-between border-b border-[var(--nb-paper-border)] bg-[var(--nb-paper-warm-soft)] px-3 py-2">
          <div
            role="tablist"
            aria-label={copy.catalogTabCatalog}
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
              className={`nb-tactile min-h-12 rounded-xl border px-3.5 text-xs font-bold ${
                activeTab === 'catalog'
                  ? 'border-[var(--nb-walnut-dark)] bg-[var(--nb-walnut-dark)] text-[var(--nb-ink-on-wood)] shadow-xs'
                  : 'border-[var(--nb-paper-border)] bg-[var(--nb-paper-card-tint)] text-[var(--nb-walnut-dark)] hover:bg-[var(--nb-paper-bright)]'
              }`}
            >
              {copy.catalogTabCatalog}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'tray'}
              onClick={() => {
                setActiveTab('tray');
                setStatusMessage(null);
              }}
              className={`nb-tactile flex min-h-12 items-center gap-1.5 rounded-xl border px-3.5 text-xs font-bold ${
                activeTab === 'tray'
                  ? 'border-[var(--nb-walnut-dark)] bg-[var(--nb-walnut-dark)] text-[var(--nb-ink-on-wood)] shadow-xs'
                  : 'border-[var(--nb-paper-border)] bg-[var(--nb-paper-card-tint)] text-[var(--nb-walnut-dark)] hover:bg-[var(--nb-paper-bright)]'
              }`}
            >
              <span>{copy.catalogTabTray}</span>
              {stashedIds.length > 0 && (
                <span className="rounded-full bg-[var(--nb-terracotta)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--nb-ink-on-seal)]">
                  {formatNumber(stashedIds.length, locale)}
                </span>
              )}
            </button>
          </div>

          <button
            type="button"
            onClick={closeDrawer}
            aria-label={copy.catalogCloseLabel}
            className="nb-tactile flex h-12 w-12 items-center justify-center rounded-xl text-base font-bold text-[var(--nb-walnut-dark)] hover:bg-[var(--nb-ink-hover-strong)]"
          >
            ✕
          </button>
        </div>

        {/* Category Filter Tabs (>= 48px height) */}
        {activeTab === 'catalog' && (
          <div
            role="tablist"
            aria-label={copy.catalogCategoryAll}
            className="no-scrollbar flex shrink-0 gap-1.5 overflow-x-auto touch-pan-x border-b border-[var(--nb-paper-border-subtle)] px-3 py-2"
          >
            {categoryTabs.map((tab) => {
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
                  className={`nb-tactile min-h-[48px] min-w-[48px] shrink-0 rounded-full border px-3.5 text-xs font-bold ${
                    active
                      ? 'border-[var(--nb-ink-copper)] bg-[var(--nb-terracotta)] text-[var(--nb-ink-on-seal)]'
                      : 'border-[var(--nb-paper-border)] bg-[var(--nb-paper-card-tint)] text-[var(--nb-ink-secondary)] hover:bg-[var(--nb-paper-bright)]'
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
            className="mx-3 mt-2.5 rounded-xl border border-[var(--nb-terracotta-border)] bg-[var(--nb-terracotta-soft)] px-3 py-2 text-xs font-semibold leading-snug text-[var(--nb-terracotta-ink)]"
          >
            {statusMessage}
          </div>
        )}

        {/* Polaroid 2-Column Mobile Grid (3-Column Tablet) with REAL 3D WebP Thumbnails */}
        <div
          role="tabpanel"
          className="no-scrollbar grid min-h-0 flex-1 auto-rows-max content-start grid-cols-2 gap-2.5 overflow-y-auto touch-pan-y p-3 sm:grid-cols-3 sm:p-4"
        >
          {activeTab === 'catalog' ? (
            catalogItems.map((item) => {
              const thumbUrl = getCatalogThumbnailUrl(item.id);
              const localizedName = getLocalizedItemName(item, locale);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handlePlace(item.id, false)}
                  className="nb-paper-card nb-tactile group relative flex flex-col gap-2 rounded-2xl p-2.5 text-start hover:border-[var(--nb-terracotta-border)]"
                >
                  {/* Subtle top corner masking tape accent */}
                  <span
                    aria-hidden="true"
                    className="nb-washi-tape pointer-events-none absolute -top-1.5 start-3 h-2.5 w-8 -rotate-6 rounded-[1px]"
                  />

                  <div className="relative flex h-24 w-full items-center justify-center overflow-hidden rounded-xl bg-[var(--nb-paper-card-well)] p-1">
                    {thumbUrl ? (
                      <img
                        src={thumbUrl}
                        alt={localizedName}
                        loading="lazy"
                        className="h-full w-full object-contain transition-transform duration-200 group-hover:scale-105"
                      />
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <span
                          className="h-6 w-6 rounded-full border border-[var(--nb-ink-ring)] shadow-inner"
                          style={{ backgroundColor: item.visual.primaryColor }}
                        />
                        {item.visual.accentColor && (
                          <span
                            className="h-4 w-4 rounded-full border border-[var(--nb-ink-ring)]"
                            style={{ backgroundColor: item.visual.accentColor }}
                          />
                        )}
                      </div>
                    )}

                    <span className="absolute bottom-1 end-1 rounded-md border border-[var(--nb-paper-border)] bg-[var(--nb-paper-surface-frosted)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--nb-ink-heading)]">
                      {getMountLabel(item.mountType, locale)}
                    </span>
                  </div>

                  <span className="px-0.5 text-xs font-bold leading-snug text-[var(--nb-ink)]">
                    {localizedName}
                  </span>
                </button>
              );
            })
          ) : stashedEntries.length > 0 ? (
            stashedEntries.map(({ item, count }) => {
              const thumbUrl = getCatalogThumbnailUrl(item.id);
              const localizedName = getLocalizedItemName(item, locale);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handlePlace(item.id, true)}
                  className="nb-paper-card nb-tactile relative flex flex-col gap-2 rounded-2xl border-[var(--nb-brass-border-muted)] p-2.5 text-start hover:border-[var(--nb-terracotta)]"
                >
                  <div className="relative flex h-24 w-full items-center justify-center overflow-hidden rounded-xl bg-[var(--nb-paper-card-well)] p-1">
                    {thumbUrl ? (
                      <img
                        src={thumbUrl}
                        alt={localizedName}
                        loading="lazy"
                        className="h-full w-full object-contain"
                      />
                    ) : (
                      <span
                        className="h-6 w-6 rounded-full border border-[var(--nb-ink-ring)]"
                        style={{ backgroundColor: item.visual.primaryColor }}
                      />
                    )}
                    <span className="absolute top-1 end-1 rounded-full bg-[var(--nb-terracotta)] px-2 py-0.5 text-[10px] font-bold text-[var(--nb-ink-on-seal)]">
                      ×{formatNumber(count, locale)}
                    </span>
                  </div>
                  <span className="px-0.5 text-xs font-bold leading-snug text-[var(--nb-ink)]">
                    {localizedName}
                  </span>
                </button>
              );
            })
          ) : (
            <div className="col-span-full py-10 text-center text-xs font-medium leading-relaxed text-[var(--nb-ink-muted)]">
              {copy.catalogTrayEmpty}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
