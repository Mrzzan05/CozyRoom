import { App } from '@capacitor/app';
import { Capacitor, type PluginListenerHandle } from '@capacitor/core';

export interface LifecycleSubscription {
  readonly dispose: () => void;
}

function hasNativeAppPlugin(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('App');
  } catch {
    return false;
  }
}

/**
 * Subscribes to deduplicated foreground/background transitions across browser
 * Page Visibility (`visibilitychange`, `pagehide`, `pageshow`) and official
 * `@capacitor/app` (`appStateChange`, `pause`, `resume`).
 *
 * Guarantees each background or foreground transition invokes `onActiveChange`
 * at most once — eliminating duplicate synchronous saves on Android pause/stop.
 */
export function subscribeAppActiveState(
  onActiveChange: (isActive: boolean) => void,
): LifecycleSubscription {
  let disposed = false;
  let lastActive: boolean | null = null;
  const nativeHandles: PluginListenerHandle[] = [];

  const emit = (nextActive: boolean) => {
    if (disposed || lastActive === nextActive) {
      return;
    }
    lastActive = nextActive;
    onActiveChange(nextActive);
  };

  const handleVisibility = () => {
    if (typeof document !== 'undefined') {
      emit(document.visibilityState !== 'hidden');
    }
  };
  const handlePageHide = () => emit(false);
  const handlePageShow = () => emit(true);

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', handleVisibility);
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('pageshow', handlePageShow);
  }

  const registerNative = (promise: Promise<PluginListenerHandle>) => {
    void promise
      .then((handle) => {
        if (disposed) {
          void handle.remove();
        } else {
          nativeHandles.push(handle);
        }
      })
      .catch(() => undefined);
  };

  if (hasNativeAppPlugin()) {
    registerNative(
      App.addListener('appStateChange', ({ isActive }) => {
        emit(isActive);
      }),
    );
    registerNative(
      App.addListener('pause', () => {
        emit(false);
      }),
    );
    registerNative(
      App.addListener('resume', () => {
        emit(true);
      }),
    );
  }

  return {
    dispose: () => {
      disposed = true;
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibility);
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('pagehide', handlePageHide);
        window.removeEventListener('pageshow', handlePageShow);
      }
      while (nativeHandles.length > 0) {
        const handle = nativeHandles.pop();
        if (handle) {
          void handle.remove();
        }
      }
    },
  };
}

/**
 * Handles the Android hardware Back button using official `@capacitor/app`.
 * If `onBack()` returns `true`, the press was consumed in-app; otherwise minimizes the app.
 */
export function subscribeAndroidBackButton(
  onBack: () => boolean,
): LifecycleSubscription {
  let disposed = false;
  let nativeHandle: PluginListenerHandle | null = null;

  if (hasNativeAppPlugin()) {
    void App.addListener('backButton', () => {
      if (disposed) {
        return;
      }
      const handled = onBack();
      if (!handled) {
        void App.minimizeApp().catch(() => undefined);
      }
    })
      .then((handle) => {
        if (disposed) {
          void handle.remove();
        } else {
          nativeHandle = handle;
        }
      })
      .catch(() => undefined);
  }

  return {
    dispose: () => {
      disposed = true;
      if (nativeHandle) {
        void nativeHandle.remove();
        nativeHandle = null;
      }
    },
  };
}
