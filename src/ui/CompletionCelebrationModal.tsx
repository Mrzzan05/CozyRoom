import { useCallback, useEffect, useRef, useState } from 'react';
import { ROOM_LIST } from '../content';
import { useGameStore } from '../store/useGameStore';
import { getLocalizedRoomName, getUiCopy } from './i18n';
import { CameraIcon } from './NotebookIcons';
import { useDialogAccessibility } from './useDialogAccessibility';

/**
 * Room Restored Celebration Folio (Screen 10):
 * Pressed terracotta wax seal, interactive Before / After Polaroid comparison
 * slider & toggle, souvenir Postcard Share, and smooth Next Room / Neighborhood CTA.
 */
export function CompletionCelebrationModal() {
  const isOpen = useGameStore((s) => s.showCompletionBanner);
  const roomDef = useGameStore((s) => s.roomDef);
  const locale = useGameStore((s) => s.locale);
  const beforeSnapshot = useGameStore(
    (s) => s.beforeSnapshotByRoomId[s.roomDef.id] ?? null,
  );
  const afterSnapshot = useGameStore((s) => s.afterSnapshotDataUrl);

  const dismissCompletionBanner = useGameStore(
    (s) => s.dismissCompletionBanner,
  );
  const captureAfterSnapshot = useGameStore((s) => s.captureAfterSnapshot);
  const capturePhotoSnapshot = useGameStore((s) => s.capturePhotoSnapshot);
  const enterRoom = useGameStore((s) => s.enterRoom);
  const openNeighborhood = useGameStore((s) => s.openNeighborhood);

  const [comparePercent, setComparePercent] = useState(100);
  const [isSharing, setIsSharing] = useState(false);

  const dialogRef = useRef<HTMLDivElement>(null);
  const closeModal = useCallback(() => {
    dismissCompletionBanner();
  }, [dismissCompletionBanner]);

  useDialogAccessibility(isOpen, dialogRef, closeModal);

  // Refresh the live "After" Polaroid frame whenever celebration opens.
  useEffect(() => {
    if (!isOpen) {
      return;
    }
    setComparePercent(100);
    if (!afterSnapshot) {
      captureAfterSnapshot();
    }
  }, [isOpen, afterSnapshot, captureAfterSnapshot]);

  if (!isOpen) {
    return null;
  }

  const copy = getUiCopy(locale);
  const localizedRoomName = getLocalizedRoomName(roomDef, locale);
  const nextRoom = ROOM_LIST.find((r) => r.id !== roomDef.id);
  const hasBeforeAfter = Boolean(beforeSnapshot && afterSnapshot);

  const handleSharePostcard = async () => {
    if (isSharing) {
      return;
    }
    setIsSharing(true);
    try {
      await capturePhotoSnapshot({
        postcardFrame: {
          title: localizedRoomName,
          footerNote: copy.photoStampFooter,
          badgeText: copy.celebrationStamp,
        },
      });
    } finally {
      setIsSharing(false);
    }
  };

  return (
    <div
      onClick={closeModal}
      className="nb-anim-fade pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-[var(--nb-scrim-modal-strong)] pt-[max(0.75rem,env(safe-area-inset-top))] pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-xs"
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="celebration-folio-title"
        onClick={(e) => e.stopPropagation()}
        className="nb-paper-sheet nb-anim-pop relative flex max-h-[90dvh] w-full max-w-sm flex-col gap-3 overflow-y-auto touch-pan-y rounded-3xl p-4 sm:p-5"
      >
        {/* Header plaque */}
        <div className="flex flex-col items-center gap-1.5 text-center">
          <span className="nb-wood-rail inline-flex items-center rounded-full px-3 py-1 text-[11px] font-bold text-[var(--nb-brass-soft)]">
            ✦ {localizedRoomName} ✦
          </span>
          <h2
            id="celebration-folio-title"
            className="font-serif text-xl font-bold text-[var(--nb-ink)]"
          >
            {copy.celebrationTitle(localizedRoomName)}
          </h2>
        </div>

        {/* Framed Polaroid with Before / After interactive slider + Crimson Wax Seal */}
        <div className="nb-paper-card relative flex flex-col gap-2.5 rounded-2xl p-2.5">
          <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl border border-[var(--nb-paper-border)] bg-[var(--nb-paper-recessed)]">
            {afterSnapshot ? (
              <>
                {/* Base layer: Restored After */}
                <img
                  src={afterSnapshot}
                  alt={copy.celebrationAfter}
                  className="h-full w-full object-cover"
                />

                {/* Clipped Before overlay when comparing */}
                {hasBeforeAfter && beforeSnapshot && (
                  <div
                    className="pointer-events-none absolute inset-0 overflow-hidden"
                    style={{
                      clipPath: `inset(0 ${comparePercent}% 0 0)`,
                    }}
                  >
                    <img
                      src={beforeSnapshot}
                      alt={copy.celebrationBefore}
                      className="h-full w-full object-cover"
                    />
                  </div>
                )}
              </>
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center gap-2 p-4 text-center text-xs font-semibold text-[var(--nb-ink-muted)]">
                <img
                  src="./textures/thumbnails/lamp_desk_warm.webp"
                  alt=""
                  aria-hidden="true"
                  className="h-20 w-20 object-contain"
                />
                <span>{copy.celebrationBeforeUnavailable}</span>
              </div>
            )}

            {/* Pressed Crimson-Terracotta Wax Seal */}
            <div
              aria-hidden="true"
              className="nb-wax-seal pointer-events-none absolute -bottom-2 end-2 flex h-14 w-14 -rotate-6 flex-col items-center justify-center rounded-full text-center text-[9px] font-bold leading-tight text-[var(--nb-ink-on-seal)]"
            >
              <span>100%</span>
              <span>✦</span>
            </div>
          </div>

          {/* Interactive Before / After Toggle & Slider */}
          {hasBeforeAfter && (
            <div className="flex items-center gap-2 px-1">
              <button
                type="button"
                onClick={() => setComparePercent(0)}
                className={`nb-tactile min-h-12 rounded-xl px-2.5 text-xs font-bold ${
                  comparePercent <= 15
                    ? 'bg-[var(--nb-walnut-dark)] text-[var(--nb-brass-soft)]'
                    : 'text-[var(--nb-ink-muted)] hover:bg-[var(--nb-ink-hover)]'
                }`}
              >
                {copy.celebrationBefore}
              </button>
              <input
                type="range"
                min={0}
                max={100}
                value={comparePercent}
                aria-label={`${copy.celebrationBefore} / ${copy.celebrationAfter}`}
                onChange={(e) =>
                  setComparePercent(Number(e.currentTarget.value))
                }
                className="nb-range-slider h-8 flex-1 cursor-pointer"
              />
              <button
                type="button"
                onClick={() => setComparePercent(100)}
                className={`nb-tactile min-h-12 rounded-xl px-2.5 text-xs font-bold ${
                  comparePercent >= 85
                    ? 'bg-[var(--nb-walnut-dark)] text-[var(--nb-brass-soft)]'
                    : 'text-[var(--nb-ink-muted)] hover:bg-[var(--nb-ink-hover)]'
                }`}
              >
                {copy.celebrationAfter}
              </button>
            </div>
          )}
        </div>

        {/* Handwritten Memory Caption */}
        <p className="rounded-2xl border border-[var(--nb-paper-border)] bg-[var(--nb-paper-card-tint)] px-3.5 py-2.5 text-center font-serif text-xs leading-relaxed text-[var(--nb-ink-secondary)]">
          {copy.celebrationBody}
        </p>

        {/* Actions */}
        <div className="flex flex-col gap-2">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={isSharing}
              onClick={() => void handleSharePostcard()}
              className="nb-wood-rail nb-tactile flex min-h-12 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-bold text-[var(--nb-ink-on-wood)] disabled:opacity-60"
            >
              <CameraIcon className="h-4 w-4" />
              <span>
                {isSharing ? copy.photoSaving : copy.celebrationSharePostcard}
              </span>
            </button>

            {nextRoom ? (
              <button
                type="button"
                onClick={() => enterRoom(nextRoom.id)}
                className="nb-brass-btn nb-tactile flex min-h-12 items-center justify-center rounded-xl px-3 text-xs font-bold"
              >
                {copy.celebrationNextRoom}
              </button>
            ) : (
              <button
                type="button"
                onClick={openNeighborhood}
                className="nb-brass-btn nb-tactile flex min-h-12 items-center justify-center rounded-xl px-3 text-xs font-bold"
              >
                {copy.celebrationToNeighborhood}
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={closeModal}
            className="nb-paper-card nb-tactile min-h-12 w-full rounded-xl px-4 text-xs font-bold text-[var(--nb-walnut-dark)]"
          >
            {copy.celebrationKeepDecorating}
          </button>
        </div>
      </div>
    </div>
  );
}
