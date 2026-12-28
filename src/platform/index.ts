/**
 * Capacitor & web platform adapters (storage, cozy procedural audio, haptics, lifecycle).
 */
export const PLATFORM_READY = true;

export {
  CORRUPT_BACKUP_KEY,
  STORAGE_KEY,
  backupIncompatibleRoomSave,
  clearPlayerSave,
  getCachedPlayerSave,
  hydrateNativePlayerSave,
  loadPlayerSave,
  loadPlayerSaveDetailed,
  parseAndRecoverPlayerSave,
  readNativePreferenceFlag,
  readNativePreferenceString,
  readPreferenceFlag,
  readPreferenceString,
  reconcilePlayerSaves,
  resetStorageCacheForTesting,
  savePlayerSave,
  writePreferenceFlag,
  writePreferenceString,
  type ReconcileSavesResult,
  type SaveLoadResult,
  type SaveWriteResult,
} from './storage';

export {
  AUDIO_MIX_STORAGE_KEY,
  CC0_AUDIO_SAMPLE_BANK,
  DEFAULT_AUDIO_MIX,
  MUTE_STORAGE_KEY,
  getAudioMix,
  hydrateAudioPreference,
  inferMaterialAudioFamily,
  isAudioMuted,
  parseAudioMix,
  playSfx,
  resetAudioForTesting,
  setAmbientMood,
  setAudioAppPaused,
  setAudioMix,
  setAudioMuted,
  setMusicProgressRatio,
  unlockCozyAudio,
  type AudioMaterialFamily,
  type AudioMixSettings,
  type PlaySfxOptions,
  type SfxKind,
} from './audio';

export {
  HAPTICS_ENABLED_STORAGE_KEY,
  hapticHeavy,
  hapticPop,
  hapticSelection,
  hapticSuccess,
  hapticTap,
  hapticWarning,
  hydrateHapticsPreference,
  isHapticsEnabled,
  resetHapticsForTesting,
  setHapticsEnabled,
} from './haptics';

export {
  subscribeAndroidBackButton,
  subscribeAppActiveState,
  type LifecycleSubscription,
} from './lifecycle';

export {
  INITIAL_PERF_METRICS,
  PERF_HUD_STORAGE_KEY,
  QUALITY_TIER_STORAGE_KEY,
  REDUCED_MOTION_STORAGE_KEY,
  detectSystemReducedMotion,
  hydratePerfHudPreference,
  hydrateQualityTierPreference,
  hydrateReducedMotionPreference,
  parseQualityTier,
  readPerfHudPreference,
  readQualityTierPreference,
  readReducedMotionPreference,
  writePerfHudPreference,
  writeQualityTierPreference,
  writeReducedMotionPreference,
  type PerfMetricsSnapshot,
  type QualityTier,
} from './preferences';

export {
  buildSnapshotFilename,
  captureCozySnapshot,
  exportPngSnapshotDataUrl,
  registerCanvasSnapshotCapturer,
  type CanvasSnapshotCapturer,
  type SnapshotPlatformDeps,
  type SnapshotResult,
} from './snapshot';
