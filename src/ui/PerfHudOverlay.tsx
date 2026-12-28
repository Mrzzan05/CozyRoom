import { useGameStore } from '../store/useGameStore';

/**
 * Compact optional live performance telemetry HUD (toggled in Settings -> Performance HUD)
 * locked to LTR so numeric telemetry (FPS, ms, DC, tris, DPR) stays readable in both EN & FA.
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
      dir="ltr"
      aria-label="Performance metrics"
      className="nb-wood-rail pointer-events-none mt-1 inline-flex flex-wrap items-center gap-x-2 gap-y-0.5 self-start rounded-xl px-2.5 py-1 font-mono text-[10px] leading-tight text-[#f3e7d3]"
    >
      <span className="font-bold text-[#f0cf89] tabular-nums">
        {perfStats.fps} FPS
      </span>
      <span className="text-[#ded0bc] tabular-nums">
        {perfStats.frameTimeMs.toFixed(1)}ms
      </span>
      <span className="text-[#ded0bc] tabular-nums">
        DC {perfStats.drawCalls}
      </span>
      <span className="text-[#ded0bc] tabular-nums">{trisK}k tris</span>
      <span className="text-[#cbb9a0] tabular-nums">
        {perfStats.dpr.toFixed(2)}× · {tierShort}
      </span>
      {perfStats.isIdleThrottled && (
        <span className="rounded bg-[#3f6647]/45 px-1 py-0.5 text-[9px] font-semibold tracking-wider text-[#d8f3dc]">
          IDLE
        </span>
      )}
    </aside>
  );
}
