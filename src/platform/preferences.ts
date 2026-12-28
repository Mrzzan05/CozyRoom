import {
  readNativePreferenceFlag,
  readNativePreferenceString,
  readPreferenceFlag,
  readPreferenceString,
  writePreferenceFlag,
  writePreferenceString,
} from './storage';

export type QualityTier = 'low' | 'medium' | 'high';
export type LocaleCode = 'en' | 'fa';
export type TextScale = 'normal' | 'large' | 'xlarge';

export const QUALITY_TIER_STORAGE_KEY = 'cozy_room_quality_tier_v1';
export const REDUCED_MOTION_STORAGE_KEY = 'cozy_room_reduced_motion_v1';
export const PERF_HUD_STORAGE_KEY = 'cozy_room_perf_hud_v1';
export const LOCALE_STORAGE_KEY = 'cozy_room_locale_v1';
export const TEXT_SCALE_STORAGE_KEY = 'cozy_room_text_scale_v1';
export const ONBOARDING_DISMISSED_STORAGE_KEY = 'cozy_room_onboarding_v1';
export const ROOM_BEFORE_SNAP_STORAGE_PREFIX = 'cozy_room_before_snap_v1_';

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

export function parseLocaleCode(raw: string | null | undefined): LocaleCode {
  return raw === 'fa' ? 'fa' : 'en';
}

export function readLocalePreference(): LocaleCode {
  return parseLocaleCode(readPreferenceString(LOCALE_STORAGE_KEY, 'en'));
}

export function writeLocalePreference(locale: LocaleCode): void {
  writePreferenceString(LOCALE_STORAGE_KEY, locale);
}

export async function hydrateLocalePreference(): Promise<LocaleCode | null> {
  const nativeVal = await readNativePreferenceString(LOCALE_STORAGE_KEY);
  return nativeVal !== null ? parseLocaleCode(nativeVal) : null;
}

export function parseTextScale(raw: string | null | undefined): TextScale {
  if (raw === 'large' || raw === 'xlarge') {
    return raw;
  }
  return 'normal';
}

export function readTextScalePreference(): TextScale {
  return parseTextScale(readPreferenceString(TEXT_SCALE_STORAGE_KEY, 'normal'));
}

export function writeTextScalePreference(scale: TextScale): void {
  writePreferenceString(TEXT_SCALE_STORAGE_KEY, scale);
}

export async function hydrateTextScalePreference(): Promise<TextScale | null> {
  const nativeVal = await readNativePreferenceString(TEXT_SCALE_STORAGE_KEY);
  return nativeVal !== null ? parseTextScale(nativeVal) : null;
}

export function readOnboardingDismissedPreference(): boolean {
  return readPreferenceFlag(ONBOARDING_DISMISSED_STORAGE_KEY, false);
}

export function writeOnboardingDismissedPreference(dismissed: boolean): void {
  writePreferenceFlag(ONBOARDING_DISMISSED_STORAGE_KEY, dismissed);
}

export async function hydrateOnboardingDismissedPreference(): Promise<
  boolean | null
> {
  return readNativePreferenceFlag(ONBOARDING_DISMISSED_STORAGE_KEY);
}

export function readRoomBeforeSnapshot(roomId: string): string | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return null;
    }
    const raw = window.localStorage.getItem(
      `${ROOM_BEFORE_SNAP_STORAGE_PREFIX}${roomId}`,
    );
    return raw && raw.startsWith('data:image/') ? raw : null;
  } catch {
    return null;
  }
}

export function writeRoomBeforeSnapshot(roomId: string, dataUrl: string): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return;
    }
    if (!dataUrl.startsWith('data:image/')) {
      return;
    }
    window.localStorage.setItem(
      `${ROOM_BEFORE_SNAP_STORAGE_PREFIX}${roomId}`,
      dataUrl,
    );
  } catch {
    // Ignore quota errors for optional before/after preview cache.
  }
}

export function clearRoomBeforeSnapshot(roomId: string): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return;
    }
    window.localStorage.removeItem(
      `${ROOM_BEFORE_SNAP_STORAGE_PREFIX}${roomId}`,
    );
  } catch {
    // Ignore restricted storage environments.
  }
}
