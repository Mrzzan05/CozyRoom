import { ROOM_LIST } from '../content';
import { useGameStore } from '../store/useGameStore';
import {
  formatNumber,
  formatPercent,
  getLocalizedRoomName,
  getLocalizedRoomSubtitle,
  getUiCopy,
} from './i18n';
import { EnvelopeIcon, GearIcon } from './NotebookIcons';

const ROOM_CARD_ACCENTS: Readonly<
  Record<
    string,
    {
      readonly bg: string;
      readonly iconColor: string;
      readonly tapeClass: string;
    }
  >
> = {
  room_01_attic_nook: {
    bg: 'linear-gradient(145deg, #f3d8b8 0%, #d89b6d 60%, #7d4e38 100%)',
    iconColor: '#fff4e0',
    tapeClass: 'nb-washi-tape',
  },
  room_02_sunroom_studio: {
    bg: 'linear-gradient(145deg, #dce8d4 0%, #9ab596 58%, #4d6b50 100%)',
    iconColor: '#f5fbf0',
    tapeClass: 'nb-washi-sage',
  },
};

/**
 * Full-screen dot-grid Renovation Notebook Neighborhood Hub & Room Selector.
 * Presents every room as a taped architectural postcard with live completion
 * rubber stamps, preview imagery, bilingual EN/FA RTL support, and Memory Notes.
 */
export function NeighborhoodScreen() {
  const activeRoomId = useGameStore((s) => s.roomDef.id);
  const completionMap = useGameStore((s) => s.roomCompletionMap);
  const beforeSnapshotByRoomId = useGameStore((s) => s.beforeSnapshotByRoomId);
  const unlockedNoteIds = useGameStore((s) => s.session.unlockedNoteIds);
  const locale = useGameStore((s) => s.locale);

  const enterRoom = useGameStore((s) => s.enterRoom);
  const toggleLocale = useGameStore((s) => s.toggleLocale);
  const setSettingsOpen = useGameStore((s) => s.setSettingsOpen);
  const openNote = useGameStore((s) => s.openNote);

  const copy = getUiCopy(locale);

  const restoredRoomsCount = ROOM_LIST.filter(
    (room) => Math.round(completionMap[room.id] ?? 0) >= 100,
  ).length;

  const latestNoteId = unlockedNoteIds[unlockedNoteIds.length - 1] ?? null;

  return (
    <div className="nb-dot-grid pointer-events-auto fixed inset-0 z-30 flex flex-col pt-[max(0.75rem,env(safe-area-inset-top))] pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      {/* Notebook Top Header */}
      <header className="mx-auto flex w-full max-w-lg shrink-0 items-start justify-between gap-2 border-b border-[#7a5838]/20 pb-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-serif text-xl font-bold text-[#2c1f16]">
              {copy.neighborhoodTitle}
            </h1>
            <span className="nb-rubber-stamp rounded-md px-2 py-0.5 text-[10px] font-bold text-[#3f6647]">
              {copy.neighborhoodRoomsRestored(
                restoredRoomsCount,
                ROOM_LIST.length,
              )}
            </span>
          </div>
          <p className="mt-0.5 text-xs leading-snug text-[#5e4937]">
            {copy.neighborhoodSubtitle}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={toggleLocale}
            aria-label={`${copy.settingsLanguage}: ${copy.languageToggleLabel}`}
            className="nb-paper-card flex h-12 min-w-12 items-center justify-center rounded-xl px-3 text-xs font-bold text-[#2c1f16] transition active:scale-95 hover:bg-white"
          >
            {copy.languageToggleLabel}
          </button>

          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            aria-label={copy.settingsTitle}
            className="nb-wood-rail flex h-12 w-12 items-center justify-center rounded-xl text-[#f0cf89] transition active:scale-95"
          >
            <GearIcon className="h-5 w-5" />
          </button>
        </div>
      </header>

      {/* Scrollable Taped Postcard Room Stack */}
      <div className="no-scrollbar mx-auto flex min-h-0 w-full max-w-lg flex-1 flex-col gap-4 overflow-y-auto touch-pan-y py-4">
        {ROOM_LIST.map((room, index) => {
          const percent = Math.round(completionMap[room.id] ?? 0);
          const isDone = percent >= 100;
          const isCurrent = room.id === activeRoomId;
          const roomName = getLocalizedRoomName(room, locale);
          const roomSubtitle = getLocalizedRoomSubtitle(room, locale);
          const previewSnap = beforeSnapshotByRoomId[room.id];
          const accent = ROOM_CARD_ACCENTS[room.id] ?? {
            bg: 'linear-gradient(145deg, #ead8bf 0%, #c19a74 100%)',
            iconColor: '#fff6e8',
            tapeClass: 'nb-washi-tape',
          };

          const statusBadge = isDone
            ? copy.roomStatusRestored
            : percent > 0
              ? copy.roomStatusInProgress(formatPercent(percent, locale))
              : copy.roomStatusNew;

          const ctaLabel = isDone
            ? copy.roomActionVisit
            : percent > 0 || isCurrent
              ? copy.roomActionContinue
              : copy.roomActionStart;

          return (
            <article
              key={room.id}
              className="nb-paper-card relative flex flex-col gap-3 rounded-3xl p-3.5"
            >
              {/* Angled top corner masking tapes */}
              <div
                aria-hidden="true"
                className={`${accent.tapeClass} pointer-events-none absolute -top-2 start-6 h-3.5 w-16 -rotate-3 rounded-[2px]`}
              />
              <div
                aria-hidden="true"
                className={`${accent.tapeClass} pointer-events-none absolute -top-2 end-6 h-3.5 w-16 rotate-3 rounded-[2px]`}
              />

              {/* Polaroid Photo Window */}
              <div
                className="relative h-36 w-full overflow-hidden rounded-2xl border border-[#7a5838]/25 sm:h-44"
                style={{ background: accent.bg }}
              >
                {previewSnap ? (
                  <img
                    src={previewSnap}
                    alt={roomName}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center gap-3 p-3">
                    <div className="-rotate-3 rounded-xl border border-[#7a5838]/25 bg-[#f6efe2] p-1.5 pb-3 shadow-md">
                      <img
                        src={
                          room.id === 'room_01_attic_nook'
                            ? './textures/thumbnails/desk_oak.webp'
                            : './textures/thumbnails/sofa_boucle.webp'
                        }
                        alt=""
                        aria-hidden="true"
                        className="h-20 w-20 object-contain"
                      />
                    </div>
                    <div className="rotate-3 rounded-xl border border-[#7a5838]/25 bg-[#f6efe2] p-1.5 pb-3 shadow-md">
                      <img
                        src={
                          room.id === 'room_01_attic_nook'
                            ? './textures/thumbnails/armchair_mustard.webp'
                            : './textures/thumbnails/plant_monstera.webp'
                        }
                        alt=""
                        aria-hidden="true"
                        className="h-20 w-20 object-contain"
                      />
                    </div>
                  </div>
                )}

                {/* Room Index Plate */}
                <span className="nb-wood-rail absolute top-2.5 start-2.5 rounded-lg px-2 py-0.5 text-[11px] font-bold text-[#f0cf89]">
                  #{formatNumber(index + 1, locale)}
                </span>

                {/* Status Rubber Stamp */}
                <span
                  className={`nb-rubber-stamp absolute bottom-2.5 end-2.5 rounded-lg bg-[#f8f2e7]/92 px-2.5 py-0.5 text-[11px] font-bold shadow-xs ${
                    isDone
                      ? 'text-[#2e5735]'
                      : percent > 0
                        ? 'text-[#a94732]'
                        : 'text-[#5a3b22]'
                  }`}
                >
                  {statusBadge}
                </span>
              </div>

              {/* Room Info & Progress Groove */}
              <div className="flex flex-col gap-1.5 px-1">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-serif text-base font-bold text-[#2c1f16]">
                    {roomName}
                  </h2>
                  {isCurrent && (
                    <span className="rounded-full bg-[#3d281b] px-2.5 py-0.5 text-[10px] font-bold text-[#f0cf89]">
                      {copy.roomStatusCurrent}
                    </span>
                  )}
                </div>

                <p className="text-xs leading-relaxed text-[#5c4736]">
                  {roomSubtitle}
                </p>

                <div className="mt-1 flex items-center gap-2.5">
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-[#dfd2be]">
                    <div
                      className={`h-full rounded-full transition-[width] duration-300 ${
                        isDone ? 'bg-[#3f6647]' : 'bg-[#c5843b]'
                      }`}
                      style={{ width: `${percent}%` }}
                    />
                  </div>
                  <span className="min-w-[2.5rem] text-end text-xs font-bold tabular-nums text-[#3d281b]">
                    {formatPercent(percent, locale)}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => enterRoom(room.id)}
                className={`flex min-h-12 w-full items-center justify-center rounded-2xl px-4 text-xs font-bold transition active:scale-[0.98] ${
                  isCurrent ? 'nb-wood-rail text-[#f7efe2]' : 'nb-brass-btn'
                }`}
              >
                {ctaLabel}
              </button>
            </article>
          );
        })}
      </div>

      {/* Bottom Notebook Margin: Wax-sealed Memory Notes + Auto-save notice */}
      <footer className="mx-auto flex w-full max-w-lg shrink-0 items-center justify-between gap-2 border-t border-[#7a5838]/20 pt-2.5">
        {latestNoteId ? (
          <button
            type="button"
            onClick={() => openNote(latestNoteId)}
            className="nb-paper-card flex min-h-12 items-center gap-2 rounded-2xl px-3.5 text-xs font-bold text-[#2c1f16] transition active:scale-95 hover:bg-white"
          >
            <span
              aria-hidden="true"
              className="nb-wax-seal flex h-6 w-6 items-center justify-center rounded-full text-[10px] text-[#fdf6eb]"
            >
              <EnvelopeIcon className="h-3.5 w-3.5" />
            </span>
            <span>
              {copy.neighborhoodMemoryJournal} (
              {formatNumber(unlockedNoteIds.length, locale)})
            </span>
          </button>
        ) : (
          <span className="text-[11px] font-medium text-[#675240]">
            {copy.roomAutoSaveHint}
          </span>
        )}

        <button
          type="button"
          onClick={() => enterRoom()}
          className="nb-paper-card flex min-h-12 items-center rounded-2xl px-4 text-xs font-bold text-[#3d281b] transition active:scale-95 hover:bg-white"
        >
          {copy.roomActionContinue}
        </button>
      </footer>
    </div>
  );
}
