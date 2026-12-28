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
      className="nb-paper-sheet pointer-events-auto absolute top-full start-0 z-30 mt-2 max-h-[60dvh] w-[17.5rem] max-w-[calc(100vw-1rem)] overflow-y-auto touch-pan-y rounded-2xl p-3.5"
    >
      {/* Decorative angled masking tape */}
      <div
        aria-hidden="true"
        className="nb-washi-tape pointer-events-none mx-auto -mt-5 mb-2 h-3.5 w-20 -rotate-2 rounded-[2px]"
      />

      <div className="mb-2 flex items-center justify-between border-b border-[#7a5838]/20 pb-1.5">
        <span className="text-xs font-bold tracking-wide text-[#5a3b22]">
          {copy.checklistTitle}
        </span>
        <span className="nb-rubber-stamp rounded-md px-1.5 py-0.5 text-[11px] font-bold tabular-nums text-[#a94732]">
          {formatPercent(progress.completionPercent, locale)}
        </span>
      </div>

      <ul className="divide-y divide-[#7a5838]/12">
        {rows.map((row) => (
          <li key={row.id}>
            <button
              type="button"
              onClick={() => {
                selectTool(row.tool);
                setChecklistOpen(false);
              }}
              className="flex min-h-12 w-full items-center justify-between gap-2 rounded-xl px-2 text-start text-xs transition active:scale-[0.98] hover:bg-[#8a603a]/10"
            >
              <span className="flex items-center gap-2.5 text-[#2c1f16]">
                <span
                  aria-hidden="true"
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border text-[11px] font-bold ${
                    row.done
                      ? 'border-[#3f6647] bg-[#3f6647]/15 text-[#2f5436]'
                      : 'border-[#7a5838]/40 bg-white/70 text-[#8a5d32]'
                  }`}
                >
                  {row.done ? '✓' : '•'}
                </span>
                <span
                  className={
                    row.done
                      ? 'font-medium text-[#6f5b4a] line-through'
                      : 'font-semibold text-[#2c1f16]'
                  }
                >
                  {row.label}
                </span>
              </span>
              <span
                className={`shrink-0 text-xs font-bold tabular-nums ${
                  row.done ? 'text-[#2f5436]' : 'text-[#8a4526]'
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
          className="nb-brass-btn mt-2.5 flex min-h-12 w-full items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-bold transition active:scale-95"
        >
          <span aria-hidden="true">✦</span>
          <span>{copy.checklistHighlightSpots}</span>
        </button>
      ) : (
        <div className="mt-2.5 rounded-xl border border-[#3f6647]/30 bg-[#3f6647]/10 px-3 py-2 text-center text-xs font-semibold text-[#2b4d31]">
          ✓ {copy.checklistAllDone}
        </div>
      )}
    </div>
  );
}
