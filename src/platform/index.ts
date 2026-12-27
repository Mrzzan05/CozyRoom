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
  readPreferenceFlag,
  reconcilePlayerSaves,
  resetStorageCacheForTesting,
  savePlayerSave,
  writePreferenceFlag,
  type ReconcileSavesResult,
  type SaveLoadResult,
  type SaveWriteResult,
} from './storage';

export {
  MUTE_STORAGE_KEY,
  hydrateAudioPreference,
  isAudioMuted,
  playSfx,
  resetAudioForTesting,
  setAmbientMood,
  setAudioAppPaused,
  setAudioMuted,
  unlockCozyAudio,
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
  buildSnapshotFilename,
  captureCozySnapshot,
  exportPngSnapshotDataUrl,
  registerCanvasSnapshotCapturer,
  type CanvasSnapshotCapturer,
  type SnapshotPlatformDeps,
  type SnapshotResult,
} from './snapshot';
