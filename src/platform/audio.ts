import type { LightingMood } from '../core';
import {
  readNativePreferenceFlag,
  readPreferenceFlag,
  writePreferenceFlag,
} from './storage';

export type SfxKind =
  | 'ui_tap'
  | 'tool_select'
  | 'mood_switch'
  | 'trash_pop'
  | 'wood_creak'
  | 'wood_pry'
  | 'box_unpack'
  | 'place_thud'
  | 'rotate_click'
  | 'stash_whoosh'
  | 'scrub_tick'
  | 'paint_roll'
  | 'zone_complete'
  | 'note_open'
  | 'room_complete'
  | 'hint_chime'
  | 'invalid_bump';

export const MUTE_STORAGE_KEY = 'cozy_room_audio_muted_v1';

const MASTER_GAIN_LEVEL = 0.72;
const SCRUB_THROTTLE_MS = 95;
const PAINT_THROTTLE_MS = 110;
const TRASH_POP_THROTTLE_MS = 55;
const SUSPEND_RAMP_DELAY_MS = 65;

interface AudioRuntime {
  ctx: AudioContext | null;
  masterGain: GainNode | null;
  compressor: DynamicsCompressorNode | null;
  ambientGain: GainNode | null;
  ambientFilter: BiquadFilterNode | null;
  ambientSource: AudioBufferSourceNode | null;
  rainPlinkTimer: ReturnType<typeof setInterval> | null;
  suspendTimer: ReturnType<typeof setTimeout> | null;
  noiseBuffer: AudioBuffer | null;
  muted: boolean;
  appPaused: boolean;
  currentMood: LightingMood;
  lastScrubMs: number;
  lastPaintMs: number;
  lastTrashPopMs: number;
}

const runtime: AudioRuntime = {
  ctx: null,
  masterGain: null,
  compressor: null,
  ambientGain: null,
  ambientFilter: null,
  ambientSource: null,
  rainPlinkTimer: null,
  suspendTimer: null,
  noiseBuffer: null,
  muted: readPreferenceFlag(MUTE_STORAGE_KEY, false),
  appPaused: false,
  currentMood: 'morning',
  lastScrubMs: 0,
  lastPaintMs: 0,
  lastTrashPopMs: 0,
};

function getAudioContextCtor(): (new () => AudioContext) | null {
  if (typeof window === 'undefined') {
    return null;
  }
  const win = window as Window & {
    webkitAudioContext?: new () => AudioContext;
  };
  return window.AudioContext ?? win.webkitAudioContext ?? null;
}

function createPinkNoiseBuffer(ctx: AudioContext): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = sampleRate * 3;
  const buffer = ctx.createBuffer(1, length, sampleRate);
  const data = buffer.getChannelData(0);

  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let b3 = 0;
  let b4 = 0;
  let b5 = 0;
  let b6 = 0;

  for (let i = 0; i < length; i++) {
    const white = Math.random() * 2 - 1;
    b0 = 0.99886 * b0 + white * 0.0555179;
    b1 = 0.99332 * b1 + white * 0.0750759;
    b2 = 0.969 * b2 + white * 0.153852;
    b3 = 0.8665 * b3 + white * 0.3104856;
    b4 = 0.55 * b4 + white * 0.5329522;
    b5 = -0.7616 * b5 - white * 0.016898;
    const sample =
      (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.09;
    b6 = white * 0.115926;
    data[i] = Math.max(-1, Math.min(1, sample));
  }

  return buffer;
}

function cancelPendingSuspend(): void {
  if (runtime.suspendTimer !== null) {
    clearTimeout(runtime.suspendTimer);
    runtime.suspendTimer = null;
  }
}

function stopAtmosphereAccentLoop(): void {
  if (runtime.rainPlinkTimer !== null) {
    clearInterval(runtime.rainPlinkTimer);
    runtime.rainPlinkTimer = null;
  }
}

function scheduleContextSuspend(): void {
  const ctx = runtime.ctx;
  if (!ctx) {
    return;
  }
  cancelPendingSuspend();

  if (runtime.masterGain) {
    const now = ctx.currentTime;
    runtime.masterGain.gain.setTargetAtTime(0.0001, now, 0.016);
  }

  runtime.suspendTimer = setTimeout(() => {
    runtime.suspendTimer = null;
    if ((runtime.muted || runtime.appPaused) && runtime.ctx) {
      void runtime.ctx.suspend().catch(() => undefined);
    }
  }, SUSPEND_RAMP_DELAY_MS);
}

function resumeActiveContext(): void {
  cancelPendingSuspend();
  const ctx = runtime.ctx;
  if (!ctx || runtime.muted || runtime.appPaused) {
    return;
  }
  if (ctx.state !== 'running') {
    void ctx.resume().catch(() => undefined);
  }
  if (runtime.masterGain) {
    runtime.masterGain.gain.setTargetAtTime(
      MASTER_GAIN_LEVEL,
      ctx.currentTime,
      0.03,
    );
  }
  applyAmbientPreset(runtime.currentMood);
  startAtmosphereAccentLoop();
}

function ensureAudioContext(): AudioContext | null {
  // Never allocate AudioContext or steal OS audio focus while muted or backgrounded!
  if (runtime.muted || runtime.appPaused) {
    return null;
  }

  if (runtime.ctx) {
    if (runtime.ctx.state !== 'running') {
      resumeActiveContext();
    }
    return runtime.ctx;
  }

  const Ctor = getAudioContextCtor();
  if (!Ctor) {
    return null;
  }

  try {
    const ctx = new Ctor();
    const masterGain = ctx.createGain();
    masterGain.gain.value = MASTER_GAIN_LEVEL;

    // Master dynamics compressor prevents clipping when celebration chimes or fast sweeps overlap.
    let compressor: DynamicsCompressorNode | null = null;
    if (typeof ctx.createDynamicsCompressor === 'function') {
      compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -14;
      compressor.knee.value = 18;
      compressor.ratio.value = 6;
      compressor.attack.value = 0.005;
      compressor.release.value = 0.15;
      masterGain.connect(compressor);
      compressor.connect(ctx.destination);
    } else {
      masterGain.connect(ctx.destination);
    }

    const ambientFilter = ctx.createBiquadFilter();
    ambientFilter.type = 'lowpass';
    ambientFilter.frequency.value = 600;
    ambientFilter.Q.value = 0.7;

    const ambientGain = ctx.createGain();
    ambientGain.gain.value = 0.0001;

    ambientFilter.connect(ambientGain);
    ambientGain.connect(masterGain);

    const noiseBuffer = createPinkNoiseBuffer(ctx);
    const ambientSource = ctx.createBufferSource();
    ambientSource.buffer = noiseBuffer;
    ambientSource.loop = true;
    ambientSource.connect(ambientFilter);
    ambientSource.start();

    runtime.ctx = ctx;
    runtime.masterGain = masterGain;
    runtime.compressor = compressor;
    runtime.ambientFilter = ambientFilter;
    runtime.ambientGain = ambientGain;
    runtime.ambientSource = ambientSource;
    runtime.noiseBuffer = noiseBuffer;

    // Handle Android/iOS OS audio interruptions (calls, notifications, focus changes).
    if (typeof ctx.addEventListener === 'function') {
      ctx.addEventListener('statechange', () => {
        if (runtime.ctx !== ctx) {
          return;
        }
        const state = ctx.state as string;
        if (state === 'interrupted' || state === 'suspended' || state === 'closed') {
          stopAtmosphereAccentLoop();
        } else if (state === 'running' && !runtime.muted && !runtime.appPaused) {
          applyAmbientPreset(runtime.currentMood);
          startAtmosphereAccentLoop();
        }
      });
    }

    // Immediately resume newly created AudioContext on mobile WebViews so queued SFX never burst.
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => undefined);
    }

    applyAmbientPreset(runtime.currentMood);
    startAtmosphereAccentLoop();

    return ctx;
  } catch {
    return null;
  }
}

function applyAmbientPreset(mood: LightingMood): void {
  const { ctx, ambientFilter, ambientGain } = runtime;
  if (!ctx || !ambientFilter || !ambientGain) {
    return;
  }

  const now = ctx.currentTime;
  const targetFreq =
    mood === 'rainy_night' ? 1150 : mood === 'morning' ? 520 : 340;
  const targetGain =
    runtime.muted || runtime.appPaused
      ? 0.0001
      : mood === 'rainy_night'
        ? 0.068
        : mood === 'morning'
          ? 0.022
          : 0.018;

  ambientFilter.frequency.setTargetAtTime(targetFreq, now, 0.35);
  ambientGain.gain.setTargetAtTime(targetGain, now, 0.45);
}

function startAtmosphereAccentLoop(): void {
  if (
    runtime.rainPlinkTimer !== null ||
    runtime.muted ||
    runtime.appPaused ||
    typeof window === 'undefined'
  ) {
    return;
  }
  runtime.rainPlinkTimer = setInterval(() => {
    const { ctx, masterGain } = runtime;
    if (
      !ctx ||
      !masterGain ||
      runtime.muted ||
      runtime.appPaused ||
      ctx.state !== 'running'
    ) {
      return;
    }

    if (runtime.currentMood === 'rainy_night' && Math.random() < 0.48) {
      // Gentle raindrop tap on attic glass pane.
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const baseFreq = 780 + Math.random() * 680;
      osc.frequency.setValueAtTime(baseFreq, now);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.62, now + 0.06);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.014, now + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.075);
      osc.connect(gain);
      gain.connect(masterGain);
      osc.onended = () => {
        try {
          osc.disconnect();
          gain.disconnect();
        } catch {
          // Node already detached.
        }
      };
      osc.start(now);
      osc.stop(now + 0.085);
    } else if (runtime.currentMood === 'morning' && Math.random() < 0.14) {
      // Soft distant wind chime note.
      const pentatonic = [523.25, 587.33, 659.25, 783.99, 880];
      const freq =
        pentatonic[Math.floor(Math.random() * pentatonic.length)] ?? 659.25;
      playTone(ctx, masterGain, freq, 'sine', 0.012, 0.55, 0.015);
    }
  }, 950);
}

function playTone(
  ctx: AudioContext,
  dest: AudioNode,
  freq: number,
  type: OscillatorType,
  peakGain: number,
  durationSec: number,
  attackSec = 0.008,
  endFreq?: number,
  delaySec = 0,
): void {
  const start = ctx.currentTime + delaySec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  if (endFreq !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(
      Math.max(20, endFreq),
      start + durationSec,
    );
  }

  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.linearRampToValueAtTime(peakGain, start + attackSec);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + durationSec);

  osc.connect(gain);
  gain.connect(dest);
  osc.onended = () => {
    try {
      osc.disconnect();
      gain.disconnect();
    } catch {
      // Node already detached.
    }
  };
  osc.start(start);
  osc.stop(start + durationSec + 0.02);
}

function playFilteredNoise(
  ctx: AudioContext,
  dest: AudioNode,
  filterType: BiquadFilterType,
  freq: number,
  q: number,
  peakGain: number,
  durationSec: number,
  delaySec = 0,
): void {
  if (!runtime.noiseBuffer) {
    return;
  }
  const start = ctx.currentTime + delaySec;
  const source = ctx.createBufferSource();
  source.buffer = runtime.noiseBuffer;

  const filter = ctx.createBiquadFilter();
  filter.type = filterType;
  filter.frequency.setValueAtTime(freq, start);
  filter.Q.setValueAtTime(q, start);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.linearRampToValueAtTime(
    peakGain,
    start + Math.min(0.02, durationSec * 0.3),
  );
  gain.gain.exponentialRampToValueAtTime(0.0001, start + durationSec);

  source.connect(filter);
  filter.connect(gain);
  gain.connect(dest);
  source.onended = () => {
    try {
      source.disconnect();
      filter.disconnect();
      gain.disconnect();
    } catch {
      // Nodes already detached.
    }
  };

  const randomOffset = Math.random() * 1.8;
  source.start(start, randomOffset, durationSec + 0.04);
}

/**
 * Unlocks WebAudio safely from a user gesture and starts subtle mood ambiance
 * (strictly a no-op while muted or backgrounded so OS audio focus stays free).
 */
export function unlockCozyAudio(): void {
  if (runtime.muted || runtime.appPaused) {
    return;
  }
  ensureAudioContext();
}

export function isAudioMuted(): boolean {
  return runtime.muted;
}

export function setAudioMuted(muted: boolean): void {
  runtime.muted = muted;
  writePreferenceFlag(MUTE_STORAGE_KEY, muted);

  if (muted) {
    stopAtmosphereAccentLoop();
    applyAmbientPreset(runtime.currentMood);
    scheduleContextSuspend();
  } else if (!runtime.appPaused) {
    if (runtime.ctx) {
      resumeActiveContext();
    } else {
      ensureAudioContext();
    }
  }
}

export async function hydrateAudioPreference(): Promise<boolean | null> {
  const nativeMuted = await readNativePreferenceFlag(MUTE_STORAGE_KEY);
  if (nativeMuted !== null && nativeMuted !== runtime.muted) {
    setAudioMuted(nativeMuted);
  }
  return nativeMuted;
}

export function setAmbientMood(mood: LightingMood): void {
  runtime.currentMood = mood;
  applyAmbientPreset(mood);
}

export function setAudioAppPaused(paused: boolean): void {
  if (runtime.appPaused === paused) {
    return;
  }
  runtime.appPaused = paused;
  if (paused) {
    stopAtmosphereAccentLoop();
    applyAmbientPreset(runtime.currentMood);
    scheduleContextSuspend();
  } else if (!runtime.muted && runtime.ctx) {
    resumeActiveContext();
  }
}

/**
 * Plays a cozy procedural tactile sound effect with built-in throttling for
 * continuous strokes and rapid trash sweeps.
 */
export function playSfx(kind: SfxKind): void {
  if (runtime.muted || runtime.appPaused) {
    return;
  }

  const nowMs = Date.now();
  if (kind === 'scrub_tick') {
    if (nowMs - runtime.lastScrubMs < SCRUB_THROTTLE_MS) {
      return;
    }
    runtime.lastScrubMs = nowMs;
  } else if (kind === 'paint_roll') {
    if (nowMs - runtime.lastPaintMs < PAINT_THROTTLE_MS) {
      return;
    }
    runtime.lastPaintMs = nowMs;
  } else if (kind === 'trash_pop') {
    if (nowMs - runtime.lastTrashPopMs < TRASH_POP_THROTTLE_MS) {
      return;
    }
    runtime.lastTrashPopMs = nowMs;
  }

  const ctx = ensureAudioContext();
  const dest = runtime.masterGain;
  if (!ctx || !dest) {
    return;
  }

  switch (kind) {
    case 'ui_tap':
      playTone(ctx, dest, 520, 'sine', 0.055, 0.04, 0.004, 380);
      break;

    case 'tool_select':
      playTone(ctx, dest, 440, 'triangle', 0.065, 0.065, 0.005, 587);
      break;

    case 'mood_switch':
      playTone(ctx, dest, 392, 'sine', 0.05, 0.28, 0.03);
      playTone(ctx, dest, 523.25, 'sine', 0.045, 0.34, 0.04, undefined, 0.06);
      break;

    case 'trash_pop':
      playTone(ctx, dest, 310, 'sine', 0.12, 0.09, 0.006, 680);
      playFilteredNoise(ctx, dest, 'bandpass', 1800, 1.4, 0.09, 0.08);
      break;

    case 'wood_creak':
      playTone(ctx, dest, 195, 'sawtooth', 0.055, 0.14, 0.015, 132);
      playFilteredNoise(ctx, dest, 'bandpass', 920, 3.2, 0.095, 0.11, 0.01);
      playTone(ctx, dest, 1180, 'sine', 0.032, 0.07, 0.008, 920, 0.035);
      break;

    case 'wood_pry':
      playTone(ctx, dest, 165, 'triangle', 0.16, 0.12, 0.005, 78);
      playFilteredNoise(ctx, dest, 'bandpass', 720, 2.2, 0.14, 0.14, 0.02);
      playTone(ctx, dest, 260, 'sine', 0.09, 0.09, 0.005, 420, 0.07);
      break;

    case 'box_unpack':
      playFilteredNoise(ctx, dest, 'bandpass', 1200, 1.1, 0.12, 0.12);
      playTone(ctx, dest, 523.25, 'triangle', 0.09, 0.22, 0.008, undefined, 0.04);
      playTone(ctx, dest, 659.25, 'triangle', 0.09, 0.24, 0.008, undefined, 0.11);
      playTone(ctx, dest, 783.99, 'sine', 0.1, 0.34, 0.008, undefined, 0.18);
      break;

    case 'place_thud':
      playTone(ctx, dest, 148, 'sine', 0.18, 0.11, 0.004, 62);
      playFilteredNoise(ctx, dest, 'lowpass', 580, 0.8, 0.08, 0.055);
      break;

    case 'rotate_click':
      playTone(ctx, dest, 680, 'triangle', 0.065, 0.045, 0.003, 460);
      break;

    case 'stash_whoosh':
      playFilteredNoise(ctx, dest, 'bandpass', 950, 1.2, 0.085, 0.12);
      playTone(ctx, dest, 460, 'sine', 0.065, 0.12, 0.006, 260);
      break;

    case 'scrub_tick': {
      const pitchJitter = 1100 + Math.random() * 450;
      playFilteredNoise(ctx, dest, 'bandpass', pitchJitter, 1.9, 0.075, 0.095);
      break;
    }

    case 'paint_roll': {
      const pitchJitter = 520 + Math.random() * 240;
      playFilteredNoise(ctx, dest, 'bandpass', pitchJitter, 1.3, 0.08, 0.11);
      break;
    }

    case 'zone_complete':
      playTone(ctx, dest, 659.25, 'sine', 0.1, 0.32, 0.008, undefined, 0);
      playTone(ctx, dest, 830.61, 'sine', 0.095, 0.36, 0.008, undefined, 0.08);
      playTone(ctx, dest, 987.77, 'sine', 0.1, 0.42, 0.008, undefined, 0.16);
      playTone(ctx, dest, 1318.5, 'triangle', 0.08, 0.55, 0.01, undefined, 0.24);
      break;

    case 'note_open':
      playFilteredNoise(ctx, dest, 'highpass', 2000, 0.8, 0.055, 0.1);
      playTone(ctx, dest, 587.33, 'sine', 0.075, 0.32, 0.01, undefined, 0.03);
      break;

    case 'room_complete': {
      const notes = [523.25, 659.25, 783.99, 987.77, 1174.66];
      notes.forEach((freq, idx) => {
        playTone(
          ctx,
          dest,
          freq,
          idx % 2 === 0 ? 'sine' : 'triangle',
          0.095,
          0.75,
          0.015,
          undefined,
          idx * 0.09,
        );
      });
      break;
    }

    case 'hint_chime':
      playTone(ctx, dest, 783.99, 'sine', 0.055, 0.28, 0.01);
      playTone(ctx, dest, 1046.5, 'sine', 0.048, 0.36, 0.012, undefined, 0.075);
      break;

    case 'invalid_bump':
      playTone(ctx, dest, 140, 'sine', 0.09, 0.07, 0.005, 95);
      playTone(ctx, dest, 115, 'sine', 0.075, 0.08, 0.005, 80, 0.07);
      break;
  }
}

/**
 * Resets audio runtime cleanly for isolated unit tests.
 */
export function resetAudioForTesting(initialMuted = false): void {
  cancelPendingSuspend();
  stopAtmosphereAccentLoop();
  if (runtime.ctx && typeof runtime.ctx.close === 'function') {
    void runtime.ctx.close().catch(() => undefined);
  }
  runtime.ctx = null;
  runtime.masterGain = null;
  runtime.compressor = null;
  runtime.ambientGain = null;
  runtime.ambientFilter = null;
  runtime.ambientSource = null;
  runtime.noiseBuffer = null;
  runtime.muted = initialMuted;
  runtime.appPaused = false;
  runtime.currentMood = 'morning';
  runtime.lastScrubMs = 0;
  runtime.lastPaintMs = 0;
  runtime.lastTrashPopMs = 0;
}
