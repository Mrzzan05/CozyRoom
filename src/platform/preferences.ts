import {
  readNativePreferenceFlag,
  readNativePreferenceString,
  readPreferenceFlag,
  readPreferenceString,
  writePreferenceFlag,
  writePreferenceString,
} from './storage';

export type QualityTier = 'low' | 'medium' | 'high';

export const QUALITY_TIER_STORAGE_KEY = 'cozy_room_quality_tier_v1';
export const REDUCED_MOTION_STORAGE_KEY = 'cozy_room_reduced_motion_v1';
export const PERF_HUD_STORAGE_KEY = 'cozy_room_perf_hud_v1';

export interface PerfMetricsSnapshot {
  readonly fps: number;
  readonly frameTimeMs: number;
  readonly drawCalls: number;
  readonly triangles: number;
  readonly geometries: number;
  readonly textures: number;
  readonly dpr: number;
  readonly isIdleThrottled: boolean;
}

export const INITIAL_PERF_METRICS: PerfMetricsSnapshot = {
  fps: 60,
  frameTimeMs: 16.7,
  drawCalls: 0,
  triangles: 0,
  geometries: 0,
  textures: 0,
  dpr: 1,
  isIdleThrottled: false,
};

export function parseQualityTier(raw: string | null | undefined): QualityTier {
  if (raw === 'low' || raw === 'medium' || raw === 'high') {
    return raw;
  }
  return 'medium';
}

export function detectSystemReducedMotion(): boolean {
  try {
    if (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function'
    ) {
      return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }
  } catch {
    // Ignore restricted media-query environments.
  }
  return false;
}

export function readQualityTierPreference(): QualityTier {
  return parseQualityTier(readPreferenceString(QUALITY_TIER_STORAGE_KEY, 'medium'));
}

export function writeQualityTierPreference(tier: QualityTier): void {
  writePreferenceString(QUALITY_TIER_STORAGE_KEY, tier);
}

export async function hydrateQualityTierPreference(): Promise<QualityTier | null> {
  const nativeVal = await readNativePreferenceString(QUALITY_TIER_STORAGE_KEY);
  return nativeVal !== null ? parseQualityTier(nativeVal) : null;
}

export function readReducedMotionPreference(): boolean {
  return readPreferenceFlag(
    REDUCED_MOTION_STORAGE_KEY,
    detectSystemReducedMotion(),
  );
}

export function writeReducedMotionPreference(enabled: boolean): void {
  writePreferenceFlag(REDUCED_MOTION_STORAGE_KEY, enabled);
}

export async function hydrateReducedMotionPreference(): Promise<boolean | null> {
  return readNativePreferenceFlag(REDUCED_MOTION_STORAGE_KEY);
}

export function readPerfHudPreference(): boolean {
  return readPreferenceFlag(PERF_HUD_STORAGE_KEY, false);
}

export function writePerfHudPreference(enabled: boolean): void {
  writePreferenceFlag(PERF_HUD_STORAGE_KEY, enabled);
}

export async function hydratePerfHudPreference(): Promise<boolean | null> {
  return readNativePreferenceFlag(PERF_HUD_STORAGE_KEY);
}
