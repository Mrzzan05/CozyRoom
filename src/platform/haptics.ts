import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import {
  readNativePreferenceFlag,
  readPreferenceFlag,
  writePreferenceFlag,
} from './storage';

export const HAPTICS_ENABLED_STORAGE_KEY = 'cozy_room_haptics_enabled_v1';

let hapticsEnabled = readPreferenceFlag(HAPTICS_ENABLED_STORAGE_KEY, true);
let lastTapMs = 0;
let lastSelectionMs = 0;
let lastPopMs = 0;

function vibrateFallback(pattern: number | number[]): void {
  try {
    if (
      typeof navigator !== 'undefined' &&
      typeof navigator.vibrate === 'function'
    ) {
      navigator.vibrate(pattern);
    }
  } catch {
    // Ignore unsupported vibration environments.
  }
}

function hasNativeHaptics(): boolean {
  try {
    return (
      Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('Haptics')
    );
  } catch {
    return false;
  }
}

export function isHapticsEnabled(): boolean {
  return hapticsEnabled;
}

export function setHapticsEnabled(enabled: boolean): void {
  hapticsEnabled = enabled;
  writePreferenceFlag(HAPTICS_ENABLED_STORAGE_KEY, enabled);
}

export async function hydrateHapticsPreference(): Promise<boolean | null> {
  const nativeEnabled = await readNativePreferenceFlag(
    HAPTICS_ENABLED_STORAGE_KEY,
  );
  if (nativeEnabled !== null) {
    hapticsEnabled = nativeEnabled;
    writePreferenceFlag(HAPTICS_ENABLED_STORAGE_KEY, nativeEnabled);
  }
  return nativeEnabled;
}

/**
 * Feather-light selection tick using `Haptics.selectionChanged()` for continuous
 * scrubbing and wall rolling (avoids harsh 50ms Android Light-impact buzzing).
 */
export function hapticSelection(throttleMs = 0): void {
  if (!hapticsEnabled) {
    return;
  }
  if (throttleMs > 0) {
    const now = Date.now();
    if (now - lastSelectionMs < throttleMs) {
      return;
    }
    lastSelectionMs = now;
  }

  if (hasNativeHaptics()) {
    void Haptics.selectionChanged().catch(() => undefined);
    return;
  }
  vibrateFallback(4);
}

/**
 * Light tactile tick for button taps, rotations, and swatch switches.
 */
export function hapticTap(throttleMs = 0): void {
  if (!hapticsEnabled) {
    return;
  }
  if (throttleMs > 0) {
    const now = Date.now();
    if (now - lastTapMs < throttleMs) {
      return;
    }
    lastTapMs = now;
  }

  if (hasNativeHaptics()) {
    void Haptics.impact({ style: ImpactStyle.Light }).catch(() => undefined);
    return;
  }
  vibrateFallback(8);
}

/**
 * Crisp medium pop for trash collection, furniture placement, and stashing
 * with optional throttling so multi-item trash sweeps never flood the native bridge.
 */
export function hapticPop(throttleMs = 0): void {
  if (!hapticsEnabled) {
    return;
  }
  if (throttleMs > 0) {
    const now = Date.now();
    if (now - lastPopMs < throttleMs) {
      return;
    }
    lastPopMs = now;
  }

  if (hasNativeHaptics()) {
    void Haptics.impact({ style: ImpactStyle.Medium }).catch(() => undefined);
    return;
  }
  vibrateFallback(16);
}

/**
 * Solid heavy thump for prying nailed window planks or loose floorboards.
 */
export function hapticHeavy(): void {
  if (!hapticsEnabled) {
    return;
  }
  if (hasNativeHaptics()) {
    void Haptics.impact({ style: ImpactStyle.Heavy }).catch(() => undefined);
    return;
  }
  vibrateFallback(28);
}

/**
 * Celebratory tactile pulse for 95% auto-snap completions, box unpacking, and 100% rooms.
 */
export function hapticSuccess(): void {
  if (!hapticsEnabled) {
    return;
  }
  if (hasNativeHaptics()) {
    void Haptics.notification({ type: NotificationType.Success }).catch(
      () => undefined,
    );
    return;
  }
  vibrateFallback([16, 40, 24]);
}

/**
 * Gentle warning vibration when dropping an item on an invalid cell.
 */
export function hapticWarning(): void {
  if (!hapticsEnabled) {
    return;
  }
  if (hasNativeHaptics()) {
    void Haptics.notification({ type: NotificationType.Warning }).catch(
      () => undefined,
    );
    return;
  }
  vibrateFallback([12, 30, 12]);
}

/**
 * Resets haptics state cleanly for isolated unit tests.
 */
export function resetHapticsForTesting(initialEnabled = true): void {
  hapticsEnabled = initialEnabled;
  lastTapMs = 0;
  lastSelectionMs = 0;
  lastPopMs = 0;
}
