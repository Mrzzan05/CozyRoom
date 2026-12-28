import { useState } from 'react';
import { useGameStore } from '../store/useGameStore';
import {
  getLocalizedRoomName,
  getMoodLabel,
  getUiCopy,
} from './i18n';
import { ALL_MOOD_IDS, CameraIcon, MOOD_ICONS } from './NotebookIcons';

/**
 * Unobstructed Photo Showcase & Polaroid Postcard Exporter.
 * Lets players frame any mood cleanly and optionally stamp a cream cotton
 * Polaroid border with room title before native Android Share / web save.
 */
export function PhotoModeOverlay() {
  const roomDef = useGameStore((s) => s.roomDef);
  const activeMood = useGameStore((s) => s.session.activeMood);
  const locale = useGameStore((s) => s.locale);
  const toast = useGameStore((s) => s.toast);
  const setMood = useGameStore((s) => s.setMood);
  const setShowcaseMode = useGameStore((s) => s.setShowcaseMode);
  const capturePhotoSnapshot = useGameStore((s) => s.capturePhotoSnapshot);

  const [includePostcardFrame, setIncludePostcardFrame] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  const copy = getUiCopy(locale);
  const localizedRoomName = getLocalizedRoomName(roomDef, locale);

  const handleSave = async () => {
    if (isSaving) {
      return;
    }
    setIsSaving(true);
    try {
      await capturePhotoSnapshot(
        includePostcardFrame
          ? {
              postcardFrame: {
                title: localizedRoomName,
                footerNote: copy.photoStampFooter,
                badgeText: copy.photoStampBadge,
              },
            }
          : undefined,
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between pt-[max(0.75rem,env(safe-area-inset-top))] pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      {/* Subtle Polaroid corner framing marks when Polaroid Frame is active */}
      {includePostcardFrame ? (
        <div
          aria-hidden="true"
          className="flex w-full items-start justify-between px-1 pt-1"
        >
          <span className="h-5 w-5 border-t-2 border-s-2 border-[#f6efe2]/75" />
          <span className="nb-paper-card rounded-full px-3 py-1 text-[11px] font-bold text-[#2c1f16] opacity-90">
            {localizedRoomName}
          </span>
          <span className="h-5 w-5 border-t-2 border-e-2 border-[#f6efe2]/75" />
        </div>
      ) : (
        <div />
      )}

      <div className="flex flex-col items-end gap-2">
        {toast && (
          <div
            role="status"
            aria-live="polite"
            className="nb-paper-card pointer-events-auto rounded-2xl px-4 py-2 text-xs font-bold text-[#2c1f16]"
          >
            {toast.text}
          </div>
        )}

        <div className="nb-wood-rail pointer-events-auto flex w-full max-w-md flex-wrap items-center justify-between gap-1.5 rounded-2xl p-1.5 text-[#f7efe2]">
          <div
            role="group"
            aria-label={copy.moodGroupLabel}
            className="flex items-center gap-0.5"
          >
            {ALL_MOOD_IDS.map((moodId) => {
              const active = activeMood === moodId;
              const moodLabel = getMoodLabel(moodId, locale);
              return (
                <button
                  key={moodId}
                  type="button"
                  onClick={() => setMood(moodId)}
                  aria-pressed={active}
                  aria-label={copy.moodCycleLabel(moodLabel)}
                  title={moodLabel}
                  className={`flex h-12 min-w-12 items-center justify-center rounded-xl border px-2 text-xs font-semibold transition active:scale-95 ${
                    active
                      ? 'nb-wood-slot-active text-[#fce8be]'
                      : 'border-transparent text-[#e8dcc8] hover:bg-white/10'
                  }`}
                >
                  {MOOD_ICONS[moodId]}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setIncludePostcardFrame((prev) => !prev)}
            aria-pressed={includePostcardFrame}
            className={`min-h-12 rounded-xl border px-3 text-xs font-semibold transition active:scale-95 ${
              includePostcardFrame
                ? 'border-[#f0cf89]/70 bg-[#f6efe2] text-[#2c1f16]'
                : 'border-white/15 bg-white/10 text-[#efe4d0]'
            }`}
          >
            {copy.photoPostcardFrame}
          </button>

          <div className="flex flex-1 items-center justify-end gap-1.5">
            <button
              type="button"
              disabled={isSaving}
              onClick={() => void handleSave()}
              className="nb-brass-btn flex min-h-12 items-center gap-1.5 rounded-xl px-3.5 text-xs font-bold transition active:scale-95 disabled:opacity-60"
            >
              <CameraIcon className="h-4 w-4" />
              <span>{isSaving ? copy.photoSaving : copy.photoSave}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowcaseMode(false)}
              className="flex min-h-12 items-center rounded-xl border border-white/15 bg-white/10 px-3 text-xs font-semibold text-[#f7efe2] transition active:scale-95 hover:bg-white/20"
            >
              {copy.photoExit}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
