import { useGameStore } from '../store/useGameStore';

/**
 * Compact optional live performance telemetry HUD (toggled in Settings -> Performance HUD)
 * for benchmarking real Android device FPS, draw calls, triangle counts, and idle throttling.
 */
export function PerfHudOverlay() {
  const showPerfHud = useGameStore((s) => s.showPerfHud);
  const perfStats = useGameStore((s) => s.perfStats);
  const qualityTier = useGameStore((s) => s.qualityTier);

  if (!showPerfHud) {
    return null;
  }

  const trisK = (perfStats.triangles / 1000).toFixed(1);
  const tierShort =
    qualityTier === 'low' ? 'LOW' : qualityTier === 'high' ? 'HIGH' : 'MED';

  return (
    <aside
      aria-label="Performance metrics"
      className="pointer-events-none mt-1.5 inline-flex flex-wrap items-center gap-x-2.5 gap-y-0.5 self-start rounded-xl border border-emerald-300/30 bg-stone-950/82 px-2.5 py-1 font-mono text-[10px] leading-tight text-emerald-100 shadow-lg backdrop-blur-md"
    >
      <span className="font-bold text-amber-200 tabular-nums">
        {perfStats.fps} FPS
      </span>
      <span className="text-stone-300 tabular-nums">
        {perfStats.frameTimeMs.toFixed(1)}ms
      </span>
      <span className="text-stone-300 tabular-nums">
        DC {perfStats.drawCalls}
      </span>
      <span className="text-stone-300 tabular-nums">{trisK}k tris</span>
      <span className="text-stone-400 tabular-nums">
        {perfStats.dpr.toFixed(2)}× · {tierShort}
      </span>
      {perfStats.isIdleThrottled && (
        <span className="rounded bg-emerald-400/20 px-1 py-0.5 text-[9px] font-semibold tracking-wider text-emerald-200">
          IDLE
        </span>
      )}
    </aside>
  );
}
