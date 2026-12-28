import { useGameStore } from '../store/useGameStore';
import {
  formatPercent,
  getLocalizedRoomName,
  getUiCopy,
} from './i18n';
import { HomeIcon } from './NotebookIcons';

/**
 * Cozy Renovation Notebook Cover (Splash Screen) floating cleanly over the
 * live illuminated 3D diorama with 1-tap play, Neighborhood access, and
 * instant EN / فارسی (RTL) language switching.
 */
export function SplashScreen() {
  const roomDef = useGameStore((s) => s.roomDef);
  const completionPercent = useGameStore(
    (s) => s.session.progress.completionPercent,
  );
  const locale = useGameStore((s) => s.locale);
  const enterRoom = useGameStore((s) => s.enterRoom);
  const openNeighborhood = useGameStore((s) => s.openNeighborhood);
  const toggleLocale = useGameStore((s) => s.toggleLocale);

  const copy = getUiCopy(locale);
  const activeRoomName = getLocalizedRoomName(roomDef, locale);
  const hasProgress = completionPercent > 0;

  return (
    <div className="pointer-events-auto fixed inset-0 z-30 flex flex-col justify-between bg-gradient-to-b from-[#23160e]/55 via-[#23160e]/25 to-[#23160e]/75 pt-[max(1rem,env(safe-area-inset-top))] pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pb-[max(1.25rem,env(safe-area-inset-bottom))] backdrop-blur-[1.5px]">
      {/* Top Safe Margin: Offline stamp + instant EN / فارسی switcher */}
      <div className="flex items-center justify-between gap-2">
        <span className="nb-wood-rail inline-flex min-h-10 items-center rounded-full px-3.5 text-[11px] font-semibold text-[#f0cf89]">
          ✦ {copy.splashOfflineBadge}
        </span>

        <button
          type="button"
          onClick={toggleLocale}
          aria-label={`${copy.settingsLanguage}: ${copy.languageToggleLabel}`}
          className="nb-paper-card flex min-h-12 min-w-12 items-center justify-center rounded-2xl px-4 text-xs font-bold text-[#2c1f16] transition active:scale-95 hover:bg-[#fffaf0]"
        >
          {copy.languageToggleLabel}
        </button>
      </div>

      {/* Bottom-Centered Notebook Cover Card (leaves upper/mid room glowing clearly!) */}
      <div className="nb-paper-sheet relative mx-auto flex w-full max-w-sm flex-col items-center gap-3 rounded-3xl px-5 pt-6 pb-5 text-center">
        {/* Decorative crossed masking tape */}
        <div
          aria-hidden="true"
          className="nb-washi-tape pointer-events-none absolute -top-2.5 start-1/2 h-4 w-24 -translate-x-1/2 -rotate-2 rounded-[2px]"
        />

        {/* Brass & Walnut House Emblem */}
        <div
          aria-hidden="true"
          className="nb-wood-rail flex h-12 w-12 items-center justify-center rounded-2xl text-[#f0cf89]"
        >
          <HomeIcon className="h-6 w-6" />
        </div>

        <div className="flex flex-col gap-1">
          <h1 className="font-serif text-2xl font-bold tracking-tight text-[#2c1f16]">
            {copy.appTitle}
          </h1>
          <p className="text-xs leading-relaxed text-[#5c4736]">
            {copy.appTagline}
          </p>
        </div>

        {/* Active Room Preview Pill */}
        <div className="flex items-center gap-2 rounded-full border border-[#7a5838]/25 bg-[#ebe0ce]/80 px-3 py-1 text-[11px] font-semibold text-[#4d3522]">
          <span>{activeRoomName}</span>
          <span aria-hidden="true">·</span>
          <span className="font-bold tabular-nums text-[#a94732]">
            {formatPercent(completionPercent, locale)}
          </span>
        </div>

        {/* Primary & Secondary Actions (>= 48px CSS touch height) */}
        <div className="mt-1 flex w-full flex-col gap-2">
          <button
            type="button"
            onClick={() => enterRoom()}
            className="nb-wood-rail flex min-h-12 w-full items-center justify-center rounded-2xl px-5 text-sm font-bold text-[#f7efe2] transition active:scale-[0.98]"
          >
            {hasProgress ? copy.splashContinue : copy.splashStart}
          </button>

          <button
            type="button"
            onClick={openNeighborhood}
            className="nb-paper-card flex min-h-12 w-full items-center justify-center rounded-2xl px-5 text-xs font-bold text-[#3d281b] transition active:scale-[0.98] hover:bg-[#fffaf0]"
          >
            {copy.splashNeighborhood}
          </button>
        </div>
      </div>
    </div>
  );
}
