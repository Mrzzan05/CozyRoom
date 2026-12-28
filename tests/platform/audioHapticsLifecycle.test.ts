import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_AUDIO_MIX,
  getAudioMix,
  inferMaterialAudioFamily,
  isAudioMuted,
  parseAudioMix,
  playSfx,
  resetAudioForTesting,
  setAudioAppPaused,
  setAudioMix,
  setAudioMuted,
  unlockCozyAudio,
} from '../../src/platform/audio';
import {
  hapticHeavy,
  hapticPop,
  hapticSelection,
  hapticSuccess,
  hapticTap,
  hapticWarning,
  isHapticsEnabled,
  resetHapticsForTesting,
  setHapticsEnabled,
} from '../../src/platform/haptics';
import { subscribeAppActiveState } from '../../src/platform/lifecycle';

class FakeAudioParam {
  value = 0;
  setValueAtTime = vi.fn();
  linearRampToValueAtTime = vi.fn();
  exponentialRampToValueAtTime = vi.fn();
  setTargetAtTime = vi.fn();
}

class FakeNode {
  connect = vi.fn();
  disconnect = vi.fn();
}

class FakeGainNode extends FakeNode {
  gain = new FakeAudioParam();
}

class FakeFilterNode extends FakeNode {
  type: BiquadFilterType = 'lowpass';
  frequency = new FakeAudioParam();
  Q = new FakeAudioParam();
}

class FakeCompressorNode extends FakeNode {
  threshold = new FakeAudioParam();
  knee = new FakeAudioParam();
  ratio = new FakeAudioParam();
  attack = new FakeAudioParam();
  release = new FakeAudioParam();
}

class FakeOscillator extends FakeNode {
  type: OscillatorType = 'sine';
  frequency = new FakeAudioParam();
  onended: (() => void) | null = null;
  start = vi.fn();
  stop = vi.fn(() => {
    this.onended?.();
  });
}

class FakeBufferSource extends FakeNode {
  buffer: AudioBuffer | null = null;
  loop = false;
  onended: (() => void) | null = null;
  start = vi.fn();
  stop = vi.fn(() => {
    this.onended?.();
  });
}

class FakeAudioContext {
  state: AudioContextState = 'suspended';
  currentTime = 0;
  sampleRate = 48000;
  destination = new FakeNode();
  resume = vi.fn(async () => {
    this.state = 'running';
  });
  suspend = vi.fn(async () => {
    this.state = 'suspended';
  });
  close = vi.fn(async () => {
    this.state = 'closed';
  });
  addEventListener = vi.fn();

  constructor(private readonly tracker: {
    contexts: FakeAudioContext[];
    oscillators: FakeOscillator[];
    bufferSources: FakeBufferSource[];
    compressors: number;
  }) {
    tracker.contexts.push(this);
  }

  createGain() {
    return new FakeGainNode();
  }
  createBiquadFilter() {
    return new FakeFilterNode();
  }
  createDynamicsCompressor() {
    this.tracker.compressors += 1;
    return new FakeCompressorNode();
  }
  createBuffer(_channels: number, length: number) {
    const channelData = new Float32Array(length);
    return {
      getChannelData: () => channelData,
    } as unknown as AudioBuffer;
  }
  createOscillator() {
    const osc = new FakeOscillator();
    this.tracker.oscillators.push(osc);
    return osc;
  }
  createBufferSource() {
    const src = new FakeBufferSource();
    this.tracker.bufferSources.push(src);
    return src;
  }
}

function installFakeBrowserGlobals(): {
  audioTracker: {
    contexts: FakeAudioContext[];
    oscillators: FakeOscillator[];
    bufferSources: FakeBufferSource[];
    compressors: number;
  };
  vibrateSpy: ReturnType<typeof vi.fn>;
  windowListeners: Map<string, Set<EventListener>>;
  docListeners: Map<string, Set<EventListener>>;
  setDocVisibility: (state: DocumentVisibilityState) => void;
  restore: () => void;
} {
  const prevWindow = globalThis.window;
  const prevDocument = globalThis.document;
  const prevNavigator = globalThis.navigator;

  const audioTracker = {
    contexts: [] as FakeAudioContext[],
    oscillators: [] as FakeOscillator[],
    bufferSources: [] as FakeBufferSource[],
    compressors: 0,
  };
  const vibrateSpy = vi.fn();
  const windowListeners = new Map<string, Set<EventListener>>();
  const docListeners = new Map<string, Set<EventListener>>();
  const storageMap = new Map<string, string>();
  let visibilityState: DocumentVisibilityState = 'visible';

  const AudioCtor = function (this: unknown) {
    return new FakeAudioContext(audioTracker);
  } as unknown as typeof AudioContext;

  const fakeWindow = {
    AudioContext: AudioCtor,
    localStorage: {
      getItem: (k: string) => storageMap.get(k) ?? null,
      setItem: (k: string, v: string) => {
        storageMap.set(k, v);
      },
      removeItem: (k: string) => {
        storageMap.delete(k);
      },
    },
    addEventListener: (type: string, cb: EventListener) => {
      let set = windowListeners.get(type);
      if (!set) {
        set = new Set();
        windowListeners.set(type, set);
      }
      set.add(cb);
    },
    removeEventListener: (type: string, cb: EventListener) => {
      windowListeners.get(type)?.delete(cb);
    },
  };

  const fakeDocument = {
    get visibilityState() {
      return visibilityState;
    },
    addEventListener: (type: string, cb: EventListener) => {
      let set = docListeners.get(type);
      if (!set) {
        set = new Set();
        docListeners.set(type, set);
      }
      set.add(cb);
    },
    removeEventListener: (type: string, cb: EventListener) => {
      docListeners.get(type)?.delete(cb);
    },
  };

  Object.defineProperty(globalThis, 'window', {
    value: fakeWindow,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(globalThis, 'document', {
    value: fakeDocument,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(globalThis, 'navigator', {
    value: { vibrate: vibrateSpy },
    configurable: true,
    writable: true,
  });

  return {
    audioTracker,
    vibrateSpy,
    windowListeners,
    docListeners,
    setDocVisibility: (state) => {
      visibilityState = state;
    },
    restore: () => {
      Object.defineProperty(globalThis, 'window', {
        value: prevWindow,
        configurable: true,
        writable: true,
      });
      Object.defineProperty(globalThis, 'document', {
        value: prevDocument,
        configurable: true,
        writable: true,
      });
      Object.defineProperty(globalThis, 'navigator', {
        value: prevNavigator,
        configurable: true,
        writable: true,
      });
    },
  };
}

describe('Platform Audio, Haptics & Lifecycle (Task 15 & 16)', () => {
  let env: ReturnType<typeof installFakeBrowserGlobals>;

  beforeEach(() => {
    vi.useFakeTimers();
    env = installFakeBrowserGlobals();
    resetAudioForTesting(false);
    resetHapticsForTesting(true);
  });

  afterEach(() => {
    resetAudioForTesting(false);
    resetHapticsForTesting(true);
    env.restore();
    vi.useRealTimers();
  });

  it('never allocates AudioContext when muted, and suspends an active context cleanly on mute', () => {
    setAudioMuted(true);
    expect(isAudioMuted()).toBe(true);

    unlockCozyAudio();
    playSfx('ui_tap');
    expect(env.audioTracker.contexts).toHaveLength(0);

    // Unmute -> creates AudioContext with DynamicsCompressorNode and resumes immediately!
    setAudioMuted(false);
    expect(env.audioTracker.contexts).toHaveLength(1);
    expect(env.audioTracker.compressors).toBe(1);
    const ctx = env.audioTracker.contexts[0]!;
    expect(ctx.resume).toHaveBeenCalledTimes(1);

    // Muting again ramps smoothly and suspends AudioContext to release Android OS audio focus!
    setAudioMuted(true);
    vi.advanceTimersByTime(100);
    expect(ctx.suspend).toHaveBeenCalledTimes(1);
  });

  it('throttles rapid trash_pop SFX and disconnects finished oscillator nodes', () => {
    playSfx('trash_pop');
    const firstOscCount = env.audioTracker.oscillators.length;
    expect(firstOscCount).toBe(1);
    // Ended oscillator disconnected cleanly to prevent WebAudio node leaks
    expect(env.audioTracker.oscillators[0]!.disconnect).toHaveBeenCalledTimes(1);

    // Immediate second trash_pop within 55ms window is throttled
    playSfx('trash_pop');
    expect(env.audioTracker.oscillators.length).toBe(1);

    // After throttle window passes, next trash_pop fires
    vi.advanceTimersByTime(60);
    playSfx('trash_pop');
    expect(env.audioTracker.oscillators.length).toBe(2);
  });

  it('suspends AudioContext on background pause and resumes only when unmuted', () => {
    unlockCozyAudio();
    const ctx = env.audioTracker.contexts[0]!;
    expect(ctx.resume).toHaveBeenCalledTimes(1);

    setAudioAppPaused(true);
    vi.advanceTimersByTime(100);
    expect(ctx.suspend).toHaveBeenCalledTimes(1);

    // Returning while unmuted resumes audio cleanly
    setAudioAppPaused(false);
    expect(ctx.resume).toHaveBeenCalledTimes(2);

    // Pausing, muting, then returning stays suspended (does not steal OS focus)
    setAudioAppPaused(true);
    vi.advanceTimersByTime(100);
    setAudioMuted(true);
    setAudioAppPaused(false);
    expect(ctx.resume).toHaveBeenCalledTimes(2);
  });

  it('honors haptics toggle, uses gentle selection pulse, and throttles rapid trash pops', () => {
    expect(isHapticsEnabled()).toBe(true);

    // Gentle selection pulse uses 4ms (distinct from 8ms tap and 16ms pop)
    hapticSelection(120);
    expect(env.vibrateSpy).toHaveBeenLastCalledWith(4);
    hapticSelection(120); // throttled
    expect(env.vibrateSpy).toHaveBeenCalledTimes(1);

    // Throttled trash pop prevents flooding native bridge during sweeps
    hapticPop(75);
    hapticPop(75);
    expect(env.vibrateSpy).toHaveBeenCalledTimes(2);
    expect(env.vibrateSpy).toHaveBeenLastCalledWith(16);

    vi.advanceTimersByTime(80);
    hapticPop(75);
    expect(env.vibrateSpy).toHaveBeenCalledTimes(3);

    // Disabling haptics silences EVERY haptic function cleanly
    setHapticsEnabled(false);
    expect(isHapticsEnabled()).toBe(false);
    const countBefore = env.vibrateSpy.mock.calls.length;
    hapticSelection();
    hapticTap();
    hapticPop();
    hapticHeavy();
    hapticSuccess();
    hapticWarning();
    expect(env.vibrateSpy).toHaveBeenCalledTimes(countBefore);
  });

  it('deduplicates consecutive background/foreground lifecycle transitions (visibilitychange + pagehide)', () => {
    const transitions: boolean[] = [];
    const sub = subscribeAppActiveState((active) => {
      transitions.push(active);
    });

    // Both visibilitychange(hidden) AND pagehide fire back-to-back on backgrounding
    env.setDocVisibility('hidden');
    for (const cb of env.docListeners.get('visibilitychange') ?? []) {
      cb({} as Event);
    }
    for (const cb of env.windowListeners.get('pagehide') ?? []) {
      cb({} as Event);
    }

    // Must emit `false` ONLY ONCE!
    expect(transitions).toEqual([false]);

    // Foreground emits `true` ONLY ONCE even if both visibilitychange and pageshow fire
    env.setDocVisibility('visible');
    for (const cb of env.docListeners.get('visibilitychange') ?? []) {
      cb({} as Event);
    }
    for (const cb of env.windowListeners.get('pageshow') ?? []) {
      cb({} as Event);
    }
    expect(transitions).toEqual([false, true]);

    // Disposing removes all listeners cleanly
    sub.dispose();
    expect(env.docListeners.get('visibilitychange')?.size ?? 0).toBe(0);
    expect(env.windowListeners.get('pagehide')?.size ?? 0).toBe(0);
    expect(env.windowListeners.get('pageshow')?.size ?? 0).toBe(0);
  });

  it('persists separate Music / SFX / Ambience volumes, clamps invalid payloads, and honors SFX=0 & material inference', () => {
    expect(getAudioMix()).toEqual(DEFAULT_AUDIO_MIX);

    const updated = setAudioMix({
      musicVolume: 0.25,
      sfxVolume: 0.0,
      ambienceVolume: 0.9,
    });
    expect(updated).toEqual({
      musicVolume: 0.25,
      sfxVolume: 0,
      ambienceVolume: 0.9,
    });

    // When SFX volume is 0, playSfx exits cleanly without spawning new nodes
    playSfx('ui_tap');
    expect(env.audioTracker.oscillators).toHaveLength(0);

    // Restoring SFX volume allows velocity-mapped scrub_tick playback
    setAudioMix({ sfxVolume: 0.8 });
    playSfx('scrub_tick', { speed: 0.85 });
    expect(env.audioTracker.bufferSources.length).toBeGreaterThanOrEqual(1);

    // Malformed or out-of-range mix strings clamp safely
    expect(parseAudioMix('not-json')).toEqual(DEFAULT_AUDIO_MIX);
    expect(
      parseAudioMix(
        JSON.stringify({ musicVolume: 4.5, sfxVolume: -2, ambienceVolume: 0.5 }),
      ),
    ).toEqual({
      musicVolume: 1,
      sfxVolume: 0,
      ambienceVolume: 0.5,
    });

    // Material family inference covers all 5 foley families
    expect(inferMaterialAudioFamily('furniture', 'desk')).toBe('wood');
    expect(inferMaterialAudioFamily('rug', 'rug')).toBe('fabric');
    expect(inferMaterialAudioFamily('decor', 'mug')).toBe('ceramic');
    expect(inferMaterialAudioFamily('lighting', 'lamp')).toBe('metal');
    expect(inferMaterialAudioFamily('box', 'box')).toBe('paper');
  });
});
