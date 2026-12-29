import type { ToolId } from '../core';
import { useGameStore } from '../store/useGameStore';
import { formatNumber, formatPercent, getUiCopy } from './i18n';

interface ChecklistRowDef {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly total: number;
  readonly done: boolean;
  readonly tool: ToolId;
}

/**
 * Hand-checked cream sketchbook page for tracking room restoration milestones,
 * with 1-tap jump to the matching tool and a brass Spot-Finder button.
 */
export function ChecklistPopover() {
  const isChecklistOpen = useGameStore((s) => s.isChecklistOpen);
  const progress = useGameStore((s) => s.session.progress);
  const locale = useGameStore((s) => s.locale);
  const selectTool = useGameStore((s) => s.selectTool);
  const setChecklistOpen = useGameStore((s) => s.setChecklistOpen);
  const triggerSurfaceHint = useGameStore((s) => s.triggerSurfaceHint);

  if (!isChecklistOpen) {
    return null;
  }

  const copy = getUiCopy(locale);

  const rows: readonly ChecklistRowDef[] = (
    [
      {
        id: 'trash',
        label: copy.checklistTrash,
        value: `${formatNumber(progress.trash.completed, locale)}/${formatNumber(progress.trash.total, locale)}`,
        total: progress.trash.total,
        done: progress.trash.completed >= progress.trash.total,
        tool: 'trash_bag' as ToolId,
      },
      {
        id: 'fixtures',
        label: copy.checklistFixtures,
        value: `${formatNumber(progress.fixtures.completed, locale)}/${formatNumber(progress.fixtures.total, locale)}`,
        total: progress.fixtures.total,
        done: progress.fixtures.completed >= progress.fixtures.total,
        tool: 'crowbar' as ToolId,
      },
      {
        id: 'boxes',
        label: copy.checklistBoxes,
        value: `${formatNumber(progress.unpacking.completed, locale)}/${formatNumber(progress.unpacking.total, locale)}`,
        total: progress.unpacking.total,
        done: progress.unpacking.completed >= progress.unpacking.total,
        tool: 'hand' as ToolId,
      },
      {
        id: 'cleaning',
        label: copy.checklistCleaning,
        value: formatPercent(progress.cleaning.ratio * 100, locale),
        total: progress.cleaning.total,
        done: progress.cleaning.completed >= progress.cleaning.total,
        tool: 'mop_sponge' as ToolId,
      },
      {
        id: 'painting',
        label: copy.checklistPainting,
        value: formatPercent(progress.painting.ratio * 100, locale),
        total: progress.painting.total,
        done: progress.painting.completed >= progress.painting.total,
        tool: 'paint_roller' as ToolId,
      },
    ] as const
  ).filter((row) => row.total > 0);

  const hasRemainingSurface =
    progress.cleaning.completed < progress.cleaning.total ||
    progress.painting.completed < progress.painting.total;

  return (
    <div
      role="region"
      aria-label={copy.checklistTitle}
      className="nb-paper-sheet nb-anim-pop pointer-events-auto absolute top-full start-0 z-30 mt-2.5 w-[17.5rem] max-w-[calc(100vw-1rem)] rounded-2xl"
    >
      {/* Decorative angled masking tape (outside scroll container so top edge never clips) */}
      <div
        aria-hidden="true"
        className="nb-washi-tape pointer-events-none absolute -top-2 inset-x-0 mx-auto h-3.5 w-20 -rotate-2 rounded-[2px]"
      />

      <div className="max-h-[60dvh] overflow-y-auto touch-pan-y p-3.5 pt-4">
        <div className="mb-2 flex items-center justify-between border-b border-[var(--nb-paper-border)] pb-1.5">
        <span className="text-xs font-bold tracking-wide text-[var(--nb-ink-heading)]">
          {copy.checklistTitle}
        </span>
        <span className="nb-rubber-stamp rounded-md px-1.5 py-0.5 text-[11px] font-bold tabular-nums text-[var(--nb-terracotta)]">
          {formatPercent(progress.completionPercent, locale)}
        </span>
      </div>

      <ul className="divide-y divide-[var(--nb-paper-border-subtle)]">
        {rows.map((row) => (
          <li key={row.id}>
            <button
              type="button"
              onClick={() => {
                selectTool(row.tool);
                setChecklistOpen(false);
              }}
              className="nb-tactile flex min-h-12 w-full items-center justify-between gap-2 rounded-xl px-2 text-start text-xs hover:bg-[var(--nb-ink-hover)]"
            >
              <span className="flex items-center gap-2.5 text-[var(--nb-ink)]">
                <span
                  aria-hidden="true"
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border text-[11px] font-bold ${
                    row.done
                      ? 'border-[var(--nb-sage)] bg-[var(--nb-sage-soft)] text-[var(--nb-sage-ink)]'
                      : 'border-[var(--nb-paper-border-strong)] bg-[var(--nb-paper-card-tint)] text-[var(--nb-ink-warm-accent)]'
                  }`}
                >
                  {row.done ? '✓' : '•'}
                </span>
                <span
                  className={
                    row.done
                      ? 'font-medium text-[var(--nb-ink-muted)] line-through'
                      : 'font-semibold text-[var(--nb-ink)]'
                  }
                >
                  {row.label}
                </span>
              </span>
              <span
                className={`shrink-0 text-xs font-bold tabular-nums ${
                  row.done
                    ? 'text-[var(--nb-sage-ink)]'
                    : 'text-[var(--nb-ink-copper)]'
                }`}
              >
                {row.value}
              </span>
            </button>
          </li>
        ))}
      </ul>

      {hasRemainingSurface ? (
        <button
          type="button"
          onClick={() => {
            triggerSurfaceHint();
            setChecklistOpen(false);
          }}
          className="nb-brass-btn nb-tactile mt-2.5 flex min-h-12 w-full items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-bold"
        >
          <span aria-hidden="true">✦</span>
          <span>{copy.checklistHighlightSpots}</span>
        </button>
      ) : (
        <div className="mt-2.5 rounded-xl border border-[var(--nb-sage-border)] bg-[var(--nb-sage-soft)] px-3 py-2 text-center text-xs font-semibold text-[var(--nb-sage-ink)]">
          ✓ {copy.checklistAllDone}
        </div>
      )}
      </div>
    </div>
  );
}
