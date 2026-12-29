import { useCallback, useRef } from 'react';
import { useGameStore } from '../store/useGameStore';
import {
  formatNumber,
  getLocalizedNote,
  getUiCopy,
} from './i18n';
import { EnvelopeIcon } from './NotebookIcons';
import { useDialogAccessibility } from './useDialogAccessibility';

/**
 * Tactile warm cotton stationery letter modal displaying all discovered
 * SecretNotes in the active room with localized EN/FA copy, note tabs,
 * wax-seal accents, and full keyboard/focus-trap accessibility.
 */
export function SecretNoteModal() {
  const activeNoteId = useGameStore((s) => s.activeNoteId);
  const secretNotes = useGameStore((s) => s.roomDef.secretNotes);
  const unlockedNoteIds = useGameStore((s) => s.session.unlockedNoteIds);
  const locale = useGameStore((s) => s.locale);
  const openNote = useGameStore((s) => s.openNote);

  const dialogRef = useRef<HTMLDivElement>(null);
  const closeModal = useCallback(() => {
    openNote(null);
  }, [openNote]);

  useDialogAccessibility(activeNoteId !== null, dialogRef, closeModal);

  if (activeNoteId === null) {
    return null;
  }

  const note = secretNotes.find((n) => n.id === activeNoteId);
  if (!note) {
    return null;
  }

  const copy = getUiCopy(locale);
  const localized = getLocalizedNote(note, locale);
  const unlockedNotes = secretNotes.filter((n) =>
    unlockedNoteIds.includes(n.id),
  );
  const currentIndex = unlockedNotes.findIndex((n) => n.id === activeNoteId);
  const hasMultiple = unlockedNotes.length > 1 && currentIndex >= 0;

  const stepNote = (delta: number) => {
    if (!hasMultiple) {
      return;
    }
    const nextIdx =
      (currentIndex + delta + unlockedNotes.length) % unlockedNotes.length;
    const nextNote = unlockedNotes[nextIdx];
    if (nextNote) {
      openNote(nextNote.id);
    }
  };

  return (
    <div
      onClick={closeModal}
      className="nb-anim-fade pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-[var(--nb-scrim-modal)] pt-[max(1rem,env(safe-area-inset-top))] pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pb-[max(1rem,env(safe-area-inset-bottom))] backdrop-blur-xs"
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="secret-note-title"
        onClick={(e) => e.stopPropagation()}
        className="nb-paper-sheet nb-anim-pop relative flex max-h-[88dvh] w-full max-w-sm flex-col rounded-3xl"
      >
        {/* Subtle angled stationery tape (outside scroll area so it never clips) */}
        <div
          className="nb-washi-tape pointer-events-none absolute -top-2 inset-x-0 mx-auto h-4 w-24 -rotate-2 rounded-[2px]"
          aria-hidden="true"
        />

        <div className="flex flex-col overflow-y-auto touch-pan-y p-6 pt-7">

        <div className="mb-2 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--nb-ink-copper)]">
            <EnvelopeIcon className="h-3.5 w-3.5" />
            <span>{copy.noteFoundBadge}</span>
          </span>

          {hasMultiple && (
            <span className="text-xs font-bold tabular-nums text-[var(--nb-ink-muted)]">
              {formatNumber(currentIndex + 1, locale)} /{' '}
              {formatNumber(unlockedNotes.length, locale)}
            </span>
          )}
        </div>

        {hasMultiple && (
          <div
            role="tablist"
            aria-label={copy.neighborhoodMemoryJournal}
            className="no-scrollbar mb-3 flex gap-1.5 overflow-x-auto touch-pan-x pb-0.5"
          >
            {unlockedNotes.map((entry, idx) => {
              const selected = entry.id === activeNoteId;
              return (
                <button
                  key={entry.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => openNote(entry.id)}
                  className={`nb-tactile min-h-12 shrink-0 rounded-xl border px-3 text-xs font-bold ${
                    selected
                      ? 'border-[var(--nb-walnut-dark)] bg-[var(--nb-walnut-dark)] text-[var(--nb-ink-on-wood)]'
                      : 'border-[var(--nb-paper-border)] bg-[var(--nb-paper-card-tint)] text-[var(--nb-walnut-dark)] hover:bg-[var(--nb-paper-highlight)]'
                  }`}
                >
                  {copy.noteTabLabel(formatNumber(idx + 1, locale))}
                </button>
              );
            })}
          </div>
        )}

        <h2
          id="secret-note-title"
          className="mb-3 font-serif text-lg font-bold leading-snug text-[var(--nb-ink)]"
        >
          {localized.title}
        </h2>

        <p className="mb-5 whitespace-pre-line border-s-2 border-[var(--nb-brass-border-soft)] ps-3.5 font-serif text-sm leading-relaxed text-[var(--nb-ink-secondary)]">
          {localized.body}
        </p>

        <div className="mt-auto flex items-center justify-between gap-2 pt-1">
          {hasMultiple ? (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => stepNote(-1)}
                aria-label={copy.notePrev}
                className="nb-paper-card nb-tactile flex h-12 w-12 items-center justify-center rounded-xl text-base font-bold text-[var(--nb-ink)]"
              >
                &lsaquo;
              </button>
              <button
                type="button"
                onClick={() => stepNote(1)}
                aria-label={copy.noteNext}
                className="nb-paper-card nb-tactile flex h-12 w-12 items-center justify-center rounded-xl text-base font-bold text-[var(--nb-ink)]"
              >
                &rsaquo;
              </button>
            </div>
          ) : (
            <span
              aria-hidden="true"
              className="nb-wax-seal flex h-8 w-8 items-center justify-center rounded-full text-[11px] font-bold text-[var(--nb-ink-on-seal)]"
            >
              ✦
            </span>
          )}

          <button
            type="button"
            onClick={closeModal}
            className="nb-wood-rail nb-tactile min-h-12 rounded-xl px-6 text-sm font-bold text-[var(--nb-ink-on-wood)]"
          >
            {copy.keep}
          </button>
        </div>
        </div>
      </div>
    </div>
  );
}
