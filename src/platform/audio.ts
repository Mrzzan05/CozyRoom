import type { LightingMood } from '../core';
import {
  readNativePreferenceFlag,
  readNativePreferenceString,
  readPreferenceFlag,
  readPreferenceString,
  writePreferenceFlag,
  writePreferenceString,
} from './storage';

export type SfxKind =
  | 'ui_tap'
  | 'tool_select'
  | 'mood_switch'
  | 'trash_pop'
  | 'broom_swish'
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

export type AudioMaterialFamily =
  | 'wood'
  | 'fabric'
  | 'ceramic'
  | 'metal'
  | 'paper';

export interface PlaySfxOptions {
  /** Normalized drag speed [0..1] used to modulate wet scrubbing pitch & brightness. */
  readonly speed?: number;
  /** Surface material family for multi-variant recorded placement & interaction foley. */
  readonly material?: AudioMaterialFamily;
}

export interface AudioMixSettings {
  readonly musicVolume: number;
  readonly sfxVolume: number;
  readonly ambienceVolume: number;
}

export const MUTE_STORAGE_KEY = 'cozy_room_audio_muted_v1';
export const AUDIO_MIX_STORAGE_KEY = 'cozy_room_audio_mix_v1';

export const DEFAULT_AUDIO_MIX: AudioMixSettings = {
  musicVolume: 0.45,
  sfxVolume: 0.85,
  ambienceVolume: 0.65,
};

const MASTER_GAIN_LEVEL = 0.78;
const SCRUB_THROTTLE_MS = 90;
const PAINT_THROTTLE_MS = 110;
const TRASH_POP_THROTTLE_MS = 55;
const BROOM_SWISH_THROTTLE_MS = 165;
const SUSPEND_RAMP_DELAY_MS = 65;

/**
 * Curated offline CC0 1.0 recorded audio sample bank bundled under `public/audio/`.
 * Every file is verified Ogg Vorbis (CC0 1.0 Universal, Kenney.nl & garsipal) and
 * catalogued in `docs/ASSET_LICENSES.md`.
 */
export const CC0_AUDIO_SAMPLE_BANK: Readonly<
  Record<string, readonly string[]>
> = {
  wood: ['wood_01.ogg', 'wood_02.ogg', 'wood_03.ogg'],
  fabric: ['soft_01.ogg', 'soft_02.ogg', 'soft_03.ogg'],
  ceramic: ['ceramic_01.ogg', 'ceramic_02.ogg', 'ceramic_03.ogg'],
  metal: ['metal_01.ogg', 'metal_02.ogg'],
  paper: ['paper_01.ogg', 'paper_02.ogg'],
  book_place: ['book_place_01.ogg', 'wood_01.ogg'],
  creak: ['creak_01.ogg', 'creak_02.ogg', 'creak_03.ogg'],
  pry: ['pry_01.ogg', 'pry_02.ogg'],
  cloth: ['cloth_01.ogg', 'cloth_02.ogg', 'cloth_03.ogg'],
  ui_click: ['ui_click_01.ogg', 'ui_click_02.ogg'],
  ui_switch: ['ui_switch_01.ogg', 'ui_switch_02.ogg'],
  pop: ['pop_01.ogg', 'pop_02.ogg'],
  chime: ['chime_01.ogg', 'chime_02.ogg'],
  error: ['error_01.ogg'],
  rain_drops: ['rain_drops.ogg'],
};

interface AudioRuntime {
  ctx: AudioContext | null;
  masterGain: GainNode | null;
  musicGain: GainNode | null;
  sfxGain: GainNode | null;
  ambienceBusGain: GainNode | null;
  compressor: DynamicsCompressorNode | null;
  ambientGain: GainNode | null;
  ambientFilter: BiquadFilterNode | null;
  ambientSource: AudioBufferSourceNode | null;
  rainLoopSource: AudioBufferSourceNode | null;
  rainLoopGain: GainNode | null;
  rainPlinkTimer: ReturnType<typeof setInterval> | null;
  musicStepTimer: ReturnType<typeof setInterval> | null;
  suspendTimer: ReturnType<typeof setTimeout> | null;
  noiseBuffer: AudioBuffer | null;
  decodedSamples: Map<string, AudioBuffer>;
  sampleLoadStarted: boolean;
  lastVariantByGroup: Map<string, number>;
  musicChordIndex: number;
  completionRatio: number;
  muted: boolean;
  mix: AudioMixSettings;
  appPaused: boolean;
  currentMood: LightingMood;
  lastScrubMs: number;
  lastPaintMs: number;
  lastTrashPopMs: number;
  lastBroomSwishMs: number;
}

function clampUnit(value: number, fallback: number): number {
  if (!Number.isFinite(value)) {
    return fallback;
  }
  return Math.max(0, Math.min(1, Math.round(value * 100) / 100));
}

export function parseAudioMix(raw: string | null | undefined): AudioMixSettings {
  if (!raw) {
    return { ...DEFAULT_AUDIO_MIX };
  }
  try {
    const parsed = JSON.parse(raw) as Partial<Record<keyof AudioMixSettings, unknown>>;
    return {
      musicVolume: clampUnit(
        typeof parsed.musicVolume === 'number'
          ? parsed.musicVolume
          : DEFAULT_AUDIO_MIX.musicVolume,
        DEFAULT_AUDIO_MIX.musicVolume,
      ),
      sfxVolume: clampUnit(
        typeof parsed.sfxVolume === 'number'
          ? parsed.sfxVolume
          : DEFAULT_AUDIO_MIX.sfxVolume,
        DEFAULT_AUDIO_MIX.sfxVolume,
      ),
      ambienceVolume: clampUnit(
        typeof parsed.ambienceVolume === 'number'
          ? parsed.ambienceVolume
          : DEFAULT_AUDIO_MIX.ambienceVolume,
        DEFAULT_AUDIO_MIX.ambienceVolume,
      ),
    };
  } catch {
    return { ...DEFAULT_AUDIO_MIX };
  }
}

function resolveOfflineAudioUrl(filename: string): string {
  const base =
    typeof import.meta !== 'undefined' &&
    typeof import.meta.env?.BASE_URL === 'string'
      ? import.meta.env.BASE_URL
      : './';
  const normalized = base.endsWith('/') ? base : `${base}/`;
  return `${normalized}audio/${filename}`;
}

const runtime: AudioRuntime = {
  ctx: null,
  masterGain: null,
  musicGain: null,
  sfxGain: null,
  ambienceBusGain: null,
  compressor: null,
  ambientGain: null,
  ambientFilter: null,
  ambientSource: null,
  rainLoopSource: null,
  rainLoopGain: null,
  rainPlinkTimer: null,
  musicStepTimer: null,
  suspendTimer: null,
  noiseBuffer: null,
  decodedSamples: new Map(),
  sampleLoadStarted: false,
  lastVariantByGroup: new Map(),
  musicChordIndex: 0,
  completionRatio: 0,
  muted: readPreferenceFlag(MUTE_STORAGE_KEY, false),
  mix: parseAudioMix(readPreferenceString(AUDIO_MIX_STORAGE_KEY, '')),
  appPaused: false,
  currentMood: 'morning',
  lastScrubMs: 0,
  lastPaintMs: 0,
  lastTrashPopMs: 0,
  lastBroomSwishMs: 0,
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

function stopScheduledLoops(): void {
  if (runtime.rainPlinkTimer !== null) {
    clearInterval(runtime.rainPlinkTimer);
    runtime.rainPlinkTimer = null;
  }
  if (runtime.musicStepTimer !== null) {
    clearInterval(runtime.musicStepTimer);
    runtime.musicStepTimer = null;
  }
}

function applyBusVolumes(): void {
  const ctx = runtime.ctx;
  if (!ctx) {
    return;
  }
  const now = ctx.currentTime;
  if (runtime.musicGain) {
    runtime.musicGain.gain.setTargetAtTime(
      Math.max(0.0001, runtime.mix.musicVolume),
      now,
      0.04,
    );
  }
  if (runtime.sfxGain) {
    runtime.sfxGain.gain.setTargetAtTime(
      Math.max(0.0001, runtime.mix.sfxVolume),
      now,
      0.03,
    );
  }
  if (runtime.ambienceBusGain) {
    runtime.ambienceBusGain.gain.setTargetAtTime(
      Math.max(0.0001, runtime.mix.ambienceVolume),
      now,
      0.05,
    );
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

function attachRainDropAmbienceLoop(ctx: AudioContext, buffer: AudioBuffer): void {
  if (runtime.ctx !== ctx || runtime.rainLoopSource || !runtime.ambienceBusGain) {
    return;
  }
  try {
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1850;

    const gain = ctx.createGain();
    gain.gain.value =
      !runtime.muted && !runtime.appPaused && runtime.currentMood === 'rainy_night'
        ? 0.085
        : 0.0001;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(runtime.ambienceBusGain);
    src.start();

    runtime.rainLoopSource = src;
    runtime.rainLoopGain = gain;
  } catch {
    // Fallback ambience stays active.
  }
}

/**
 * Lazily decodes our offline bundled CC0 `.ogg` foley samples once after the first
 * user gesture (strictly local assets, zero network calls; skipped cleanly in Node tests).
 */
function preloadOfflineCc0Samples(ctx: AudioContext): void {
  if (
    runtime.sampleLoadStarted ||
    typeof fetch !== 'function' ||
    typeof ctx.decodeAudioData !== 'function'
  ) {
    return;
  }
  runtime.sampleLoadStarted = true;

  const uniqueFiles = new Set<string>();
  for (const list of Object.values(CC0_AUDIO_SAMPLE_BANK)) {
    for (const filename of list) {
      uniqueFiles.add(filename);
    }
  }

  for (const filename of uniqueFiles) {
    const url = resolveOfflineAudioUrl(filename);
    void fetch(url)
      .then((res) => (res.ok ? res.arrayBuffer() : null))
      .then((buf) => {
        if (!buf || runtime.ctx !== ctx) {
          return null;
        }
        return ctx.decodeAudioData(buf);
      })
      .then((decoded) => {
        if (decoded && runtime.ctx === ctx) {
          runtime.decodedSamples.set(filename, decoded);
          if (filename === 'rain_drops.ogg') {
            attachRainDropAmbienceLoop(ctx, decoded);
          }
        }
      })
      .catch(() => {
        // Offline decode fallback: procedural synthesis remains seamless.
      });
  }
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
  applyBusVolumes();
  applyAmbientPreset(runtime.currentMood);
  startAtmosphereAccentLoop();
  startCozyMusicLoop();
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

    // 3 Independent Volume Buses: Music, SFX, Ambience
    const musicGain = ctx.createGain();
    musicGain.gain.value = Math.max(0.0001, runtime.mix.musicVolume);
    musicGain.connect(masterGain);

    const sfxGain = ctx.createGain();
    sfxGain.gain.value = Math.max(0.0001, runtime.mix.sfxVolume);
    sfxGain.connect(masterGain);

    const ambienceBusGain = ctx.createGain();
    ambienceBusGain.gain.value = Math.max(0.0001, runtime.mix.ambienceVolume);
    ambienceBusGain.connect(masterGain);

    const ambientFilter = ctx.createBiquadFilter();
    ambientFilter.type = 'lowpass';
    ambientFilter.frequency.value = 600;
    ambientFilter.Q.value = 0.7;

    const ambientGain = ctx.createGain();
    ambientGain.gain.value = 0.0001;

    ambientFilter.connect(ambientGain);
    ambientGain.connect(ambienceBusGain);

    const noiseBuffer = createPinkNoiseBuffer(ctx);
    const ambientSource = ctx.createBufferSource();
    ambientSource.buffer = noiseBuffer;
    ambientSource.loop = true;
    ambientSource.connect(ambientFilter);
    ambientSource.start();

    runtime.ctx = ctx;
    runtime.masterGain = masterGain;
    runtime.musicGain = musicGain;
    runtime.sfxGain = sfxGain;
    runtime.ambienceBusGain = ambienceBusGain;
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
          stopScheduledLoops();
        } else if (state === 'running' && !runtime.muted && !runtime.appPaused) {
          applyBusVolumes();
          applyAmbientPreset(runtime.currentMood);
          startAtmosphereAccentLoop();
          startCozyMusicLoop();
        }
      });
    }

    // Immediately resume newly created AudioContext on mobile WebViews so queued SFX never burst.
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => undefined);
    }

    applyAmbientPreset(runtime.currentMood);
    startAtmosphereAccentLoop();
    startCozyMusicLoop();
    preloadOfflineCc0Samples(ctx);

    return ctx;
  } catch {
    return null;
  }
}

function applyAmbientPreset(mood: LightingMood): void {
  const { ctx, ambientFilter, ambientGain, rainLoopGain } = runtime;
  if (!ctx || !ambientFilter || !ambientGain) {
    return;
  }

  const now = ctx.currentTime;
  const targetFreq =
    mood === 'rainy_night' ? 1150 : mood === 'morning' ? 540 : 360;
  const targetGain =
    runtime.muted || runtime.appPaused
      ? 0.0001
      : mood === 'rainy_night'
        ? 0.088
        : mood === 'morning'
          ? 0.028
          : 0.022;

  ambientFilter.frequency.setTargetAtTime(targetFreq, now, 0.35);
  ambientGain.gain.setTargetAtTime(targetGain, now, 0.45);

  if (rainLoopGain) {
    const rainTarget =
      runtime.muted || runtime.appPaused || mood !== 'rainy_night'
        ? 0.0001
        : 0.085;
    rainLoopGain.gain.setTargetAtTime(rainTarget, now, 0.55);
  }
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
    const { ctx, ambienceBusGain } = runtime;
    if (
      !ctx ||
      !ambienceBusGain ||
      runtime.muted ||
      runtime.appPaused ||
      runtime.mix.ambienceVolume <= 0.005 ||
      ctx.state !== 'running'
    ) {
      return;
    }

    if (runtime.currentMood === 'rainy_night' && Math.random() < 0.44) {
      // Gentle raindrop tap on attic glass pane.
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const baseFreq = 780 + Math.random() * 680;
      osc.frequency.setValueAtTime(baseFreq, now);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.62, now + 0.06);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.015, now + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.075);
      osc.connect(gain);
      gain.connect(ambienceBusGain);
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
    } else if (runtime.currentMood === 'morning' && Math.random() < 0.16) {
      // Soft distant wind chime note.
      const pentatonic = [523.25, 587.33, 659.25, 783.99, 880];
      const freq =
        pentatonic[Math.floor(Math.random() * pentatonic.length)] ?? 659.25;
      playTone(ctx, ambienceBusGain, freq, 'sine', 0.014, 0.55, 0.015);
    } else if (runtime.currentMood === 'golden_hour' && Math.random() < 0.12) {
      // Warm soft evening breeze sigh
      playFilteredNoise(ctx, ambienceBusGain, 'bandpass', 420, 1.4, 0.016, 0.65);
    }
  }, 1050);
}

// Layered cozy ambient chord voicings (Hz) tailored to each of the 3 moods
const MOOD_MUSIC_CHORDS: Readonly<
  Record<LightingMood, readonly (readonly number[])[]>
> = {
  morning: [
    [261.63, 329.63, 392.0, 493.88], // Cmaj7
    [220.0, 261.63, 329.63, 392.0], // Am7
    [174.61, 220.0, 261.63, 329.63], // Fmaj7
    [196.0, 246.94, 293.66, 392.0], // G6
  ],
  golden_hour: [
    [293.66, 369.99, 440.0, 554.37], // Dmaj7 warm sunset
    [246.94, 293.66, 369.99, 440.0], // Bm7
    [196.0, 246.94, 293.66, 369.99], // Gmaj7
    [220.0, 277.18, 329.63, 440.0], // Aadd9
  ],
  rainy_night: [
    [220.0, 261.63, 329.63, 493.88], // Am9 cozy lo-fi rain
    [174.61, 220.0, 261.63, 392.0], // Fmaj9
    [196.0, 246.94, 293.66, 440.0], // G6/9
    [164.81, 196.0, 246.94, 329.63], // Em7
  ],
};

/**
 * Calm layered cozy acoustic/Rhodes ambient music bed routed strictly through `musicGain`.
 * Adds a delicate high bell/kalimba overtone layer gently as room completion progresses!
 */
function startCozyMusicLoop(): void {
  if (
    runtime.musicStepTimer !== null ||
    runtime.muted ||
    runtime.appPaused ||
    typeof window === 'undefined'
  ) {
    return;
  }

  runtime.musicStepTimer = setInterval(() => {
    const { ctx, musicGain } = runtime;
    if (
      !ctx ||
      !musicGain ||
      runtime.muted ||
      runtime.appPaused ||
      runtime.mix.musicVolume <= 0.005 ||
      ctx.state !== 'running'
    ) {
      return;
    }

    const progression = MOOD_MUSIC_CHORDS[runtime.currentMood];
    const chord = progression[runtime.musicChordIndex % progression.length];
    runtime.musicChordIndex = (runtime.musicChordIndex + 1) % progression.length;
    if (!chord) {
      return;
    }

    // Soft warm Rhodes/pad swell (arpeggiated gently over ~3.4s)
    chord.forEach((freq, idx) => {
      playTone(
        ctx,
        musicGain,
        freq,
        idx === 0 ? 'triangle' : 'sine',
        idx === 0 ? 0.032 : 0.022,
        2.9,
        0.22,
        undefined,
        idx * 0.14,
      );
    });

    // Progress-reactive calm melody shimmer layer once room crosses 35% restoration
    if (runtime.completionRatio >= 0.35 && chord[2]) {
      const shimmerFreq = chord[2] * 2;
      const shimmerGain = 0.011 + runtime.completionRatio * 0.01;
      playTone(ctx, musicGain, shimmerFreq, 'sine', shimmerGain, 1.35, 0.03, undefined, 1.15);
    }
  }, 3600);
}

function playDecodedSample(
  ctx: AudioContext,
  dest: AudioNode,
  group: keyof typeof CC0_AUDIO_SAMPLE_BANK,
  options: {
    readonly gain?: number;
    readonly playbackRate?: number;
    readonly lowpassHz?: number;
    readonly bandpassHz?: number;
    readonly q?: number;
    readonly delaySec?: number;
  } = {},
): boolean {
  const candidates = CC0_AUDIO_SAMPLE_BANK[group];
  if (!candidates || candidates.length === 0) {
    return false;
  }

  // Pick a decoded variant avoiding immediate back-to-back repetition.
  const available: number[] = [];
  for (let i = 0; i < candidates.length; i++) {
    const name = candidates[i];
    if (name && runtime.decodedSamples.has(name)) {
      available.push(i);
    }
  }
  if (available.length === 0) {
    return false;
  }

  const lastIdx = runtime.lastVariantByGroup.get(group) ?? -1;
  const filtered =
    available.length > 1
      ? available.filter((idx) => idx !== lastIdx)
      : available;
  const chosenIdx =
    filtered[Math.floor(Math.random() * filtered.length)] ?? available[0]!;
  runtime.lastVariantByGroup.set(group, chosenIdx);

  const filename = candidates[chosenIdx];
  const buffer = filename ? runtime.decodedSamples.get(filename) : undefined;
  if (!buffer) {
    return false;
  }

  const start = ctx.currentTime + (options.delaySec ?? 0);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const jitter = 0.96 + Math.random() * 0.08;
  const rate = Math.max(0.45, Math.min(2.2, (options.playbackRate ?? 1.0) * jitter));
  if (src.playbackRate) {
    src.playbackRate.setValueAtTime(rate, start);
  }

  const gainNode = ctx.createGain();
  gainNode.gain.setValueAtTime(options.gain ?? 0.55, start);

  let tail: AudioNode = src;
  let filterNode: BiquadFilterNode | null = null;
  if (options.lowpassHz !== undefined || options.bandpassHz !== undefined) {
    filterNode = ctx.createBiquadFilter();
    filterNode.type = options.bandpassHz !== undefined ? 'bandpass' : 'lowpass';
    filterNode.frequency.setValueAtTime(
      options.bandpassHz ?? options.lowpassHz ?? 2400,
      start,
    );
    filterNode.Q.setValueAtTime(options.q ?? 0.9, start);
    tail.connect(filterNode);
    tail = filterNode;
  }

  tail.connect(gainNode);
  gainNode.connect(dest);
  src.onended = () => {
    try {
      src.disconnect();
      filterNode?.disconnect();
      gainNode.disconnect();
    } catch {
      // Nodes already detached.
    }
  };
  src.start(start);
  return true;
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
 * Maps a Cozy Room catalog material/category to its recorded CC0 audio family.
 */
export function inferMaterialAudioFamily(
  category?: string,
  shape?: string,
): AudioMaterialFamily {
  if (category === 'rug' || shape === 'armchair' || shape === 'sofa' || shape === 'cat_bed') {
    return 'fabric';
  }
  if (
    shape === 'mug' ||
    shape === 'vase' ||
    shape === 'teapot' ||
    shape === 'plant_monstera' ||
    shape === 'plant_pothos' ||
    shape === 'candle_cluster'
  ) {
    return 'ceramic';
  }
  if (category === 'lighting' || shape === 'lamp' || shape === 'floor_lamp') {
    return 'metal';
  }
  if (category === 'box' || shape === 'books_stack' || shape === 'frame') {
    return 'paper';
  }
  return 'wood';
}

/**
 * Unlocks WebAudio safely from a user gesture and starts mood ambience & calm music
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

export function getAudioMix(): AudioMixSettings {
  return { ...runtime.mix };
}

export function setAudioMix(partial: Partial<AudioMixSettings>): AudioMixSettings {
  runtime.mix = {
    musicVolume:
      partial.musicVolume !== undefined
        ? clampUnit(partial.musicVolume, runtime.mix.musicVolume)
        : runtime.mix.musicVolume,
    sfxVolume:
      partial.sfxVolume !== undefined
        ? clampUnit(partial.sfxVolume, runtime.mix.sfxVolume)
        : runtime.mix.sfxVolume,
    ambienceVolume:
      partial.ambienceVolume !== undefined
        ? clampUnit(partial.ambienceVolume, runtime.mix.ambienceVolume)
        : runtime.mix.ambienceVolume,
  };
  writePreferenceString(AUDIO_MIX_STORAGE_KEY, JSON.stringify(runtime.mix));
  applyBusVolumes();
  return { ...runtime.mix };
}

export function setMusicProgressRatio(ratio: number): void {
  runtime.completionRatio = Math.max(0, Math.min(1, Number.isFinite(ratio) ? ratio : 0));
}

export function setAudioMuted(muted: boolean): void {
  runtime.muted = muted;
  writePreferenceFlag(MUTE_STORAGE_KEY, muted);

  if (muted) {
    stopScheduledLoops();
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
  const [nativeMuted, nativeMix] = await Promise.all([
    readNativePreferenceFlag(MUTE_STORAGE_KEY),
    readNativePreferenceString(AUDIO_MIX_STORAGE_KEY),
  ]);
  if (nativeMix !== null) {
    runtime.mix = parseAudioMix(nativeMix);
    applyBusVolumes();
  }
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
    stopScheduledLoops();
    applyAmbientPreset(runtime.currentMood);
    scheduleContextSuspend();
  } else if (!runtime.muted && runtime.ctx) {
    resumeActiveContext();
  }
}

/**
 * Plays a multi-variant recorded CC0 foley sound (with seamless procedural fallback
 * prior to async decode or in Node tests), honoring mute, background pause, SFX volume,
 * material family, and continuous scrub velocity pitch-mapping.
 */
export function playSfx(kind: SfxKind, options?: PlaySfxOptions): void {
  if (runtime.muted || runtime.appPaused || runtime.mix.sfxVolume <= 0.005) {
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
  } else if (kind === 'broom_swish') {
    if (nowMs - runtime.lastBroomSwishMs < BROOM_SWISH_THROTTLE_MS) {
      return;
    }
    runtime.lastBroomSwishMs = nowMs;
  }

  const ctx = ensureAudioContext();
  const dest = runtime.sfxGain ?? runtime.masterGain;
  if (!ctx || !dest) {
    return;
  }

  const speed = Math.max(0, Math.min(1, options?.speed ?? 0.45));
  const material = options?.material ?? 'wood';

  switch (kind) {
    case 'ui_tap':
      if (!playDecodedSample(ctx, dest, 'ui_click', { gain: 0.34, playbackRate: 1.05 })) {
        playTone(ctx, dest, 520, 'sine', 0.055, 0.04, 0.004, 380);
      }
      break;

    case 'tool_select':
      if (!playDecodedSample(ctx, dest, 'ui_switch', { gain: 0.4, playbackRate: 1.04 })) {
        playTone(ctx, dest, 440, 'triangle', 0.065, 0.065, 0.005, 587);
      }
      break;

    case 'mood_switch':
      playDecodedSample(ctx, dest, 'chime', { gain: 0.25, playbackRate: 0.92 });
      playTone(ctx, dest, 392, 'sine', 0.045, 0.28, 0.03);
      playTone(ctx, dest, 523.25, 'sine', 0.04, 0.34, 0.04, undefined, 0.06);
      break;

    case 'trash_pop':
      if (!playDecodedSample(ctx, dest, 'pop', { gain: 0.48, playbackRate: 1.08 })) {
        playTone(ctx, dest, 310, 'sine', 0.12, 0.09, 0.006, 680);
        playFilteredNoise(ctx, dest, 'bandpass', 1800, 1.4, 0.09, 0.08);
      }
      break;

    case 'broom_swish': {
      // Warm straw bristle sweep foley mapped to drag speed (CC0 cloth sample + dry brush noise fallback)
      const rate = 0.92 + speed * 0.44;
      const cutoff = 1150 + speed * 850;
      const played = playDecodedSample(ctx, dest, 'cloth', {
        gain: 0.22 + speed * 0.2,
        playbackRate: rate,
        bandpassHz: cutoff,
        q: 1.25,
      });
      if (!played) {
        const freq = 1280 + speed * 720 + Math.random() * 220;
        playFilteredNoise(
          ctx,
          dest,
          'bandpass',
          freq,
          1.4,
          0.055 + speed * 0.04,
          0.11,
        );
      }
      break;
    }

    case 'wood_creak':
      if (!playDecodedSample(ctx, dest, 'creak', { gain: 0.56, playbackRate: 1.0 })) {
        playTone(ctx, dest, 195, 'sawtooth', 0.055, 0.14, 0.015, 132);
        playFilteredNoise(ctx, dest, 'bandpass', 920, 3.2, 0.095, 0.11, 0.01);
        playTone(ctx, dest, 1180, 'sine', 0.032, 0.07, 0.008, 920, 0.035);
      }
      break;

    case 'wood_pry':
      if (!playDecodedSample(ctx, dest, 'pry', { gain: 0.65, playbackRate: 0.96 })) {
        playTone(ctx, dest, 165, 'triangle', 0.16, 0.12, 0.005, 78);
        playFilteredNoise(ctx, dest, 'bandpass', 720, 2.2, 0.14, 0.14, 0.02);
        playTone(ctx, dest, 260, 'sine', 0.09, 0.09, 0.005, 420, 0.07);
      }
      break;

    case 'box_unpack':
      playDecodedSample(ctx, dest, 'paper', { gain: 0.5, playbackRate: 0.95 });
      playTone(ctx, dest, 523.25, 'triangle', 0.085, 0.22, 0.008, undefined, 0.04);
      playTone(ctx, dest, 659.25, 'triangle', 0.085, 0.24, 0.008, undefined, 0.11);
      playTone(ctx, dest, 783.99, 'sine', 0.095, 0.34, 0.008, undefined, 0.18);
      break;

    case 'place_thud': {
      const sampleGroup =
        material === 'fabric'
          ? 'fabric'
          : material === 'ceramic'
            ? 'ceramic'
            : material === 'metal'
              ? 'metal'
              : material === 'paper'
                ? 'book_place'
                : 'wood';
      const played = playDecodedSample(ctx, dest, sampleGroup, {
        gain: material === 'ceramic' || material === 'metal' ? 0.44 : 0.62,
        playbackRate: material === 'fabric' ? 0.92 : 1.0,
      });
      if (!played) {
        playTone(ctx, dest, 148, 'sine', 0.18, 0.11, 0.004, 62);
        playFilteredNoise(ctx, dest, 'lowpass', 580, 0.8, 0.08, 0.055);
      }
      break;
    }

    case 'rotate_click':
      if (!playDecodedSample(ctx, dest, 'ui_click', { gain: 0.38, playbackRate: 1.28 })) {
        playTone(ctx, dest, 680, 'triangle', 0.065, 0.045, 0.003, 460);
      }
      break;

    case 'stash_whoosh':
      if (!playDecodedSample(ctx, dest, 'cloth', { gain: 0.46, playbackRate: 1.18 })) {
        playFilteredNoise(ctx, dest, 'bandpass', 950, 1.2, 0.085, 0.12);
        playTone(ctx, dest, 460, 'sine', 0.065, 0.12, 0.006, 260);
      }
      break;

    case 'scrub_tick': {
      // Velocity-mapped wet mop/sponge sound: speed raises playbackRate & filter cutoff + bubbly sparkle!
      const rate = 0.82 + speed * 0.62;
      const cutoff = 900 + speed * 1400;
      const played = playDecodedSample(ctx, dest, 'cloth', {
        gain: 0.24 + speed * 0.24,
        playbackRate: rate,
        bandpassHz: cutoff,
        q: 1.15,
      });
      if (!played) {
        const pitchJitter = 920 + speed * 980 + Math.random() * 240;
        playFilteredNoise(
          ctx,
          dest,
          'bandpass',
          pitchJitter,
          1.8,
          0.055 + speed * 0.045,
          0.095,
        );
      }
      // Delicate wet soap-bubble pop accent on brisk strokes
      if (speed > 0.32 && Math.random() < 0.42) {
        const bubbleFreq = 640 + speed * 420 + Math.random() * 220;
        playTone(ctx, dest, bubbleFreq, 'sine', 0.018, 0.045, 0.003, bubbleFreq * 1.38);
      }
      break;
    }

    case 'paint_roll': {
      const rate = 0.72 + speed * 0.45;
      const played = playDecodedSample(ctx, dest, 'cloth', {
        gain: 0.22 + speed * 0.16,
        playbackRate: rate,
        lowpassHz: 750 + speed * 520,
      });
      if (!played) {
        const pitchJitter = 480 + speed * 320 + Math.random() * 180;
        playFilteredNoise(ctx, dest, 'bandpass', pitchJitter, 1.3, 0.08, 0.11);
      }
      break;
    }

    case 'zone_complete':
      playDecodedSample(ctx, dest, 'chime', { gain: 0.35, playbackRate: 1.1 });
      playTone(ctx, dest, 659.25, 'sine', 0.095, 0.32, 0.008, undefined, 0);
      playTone(ctx, dest, 830.61, 'sine', 0.09, 0.36, 0.008, undefined, 0.08);
      playTone(ctx, dest, 987.77, 'sine', 0.095, 0.42, 0.008, undefined, 0.16);
      playTone(ctx, dest, 1318.5, 'triangle', 0.075, 0.55, 0.01, undefined, 0.24);
      break;

    case 'note_open':
      if (!playDecodedSample(ctx, dest, 'paper', { gain: 0.55, playbackRate: 1.0 })) {
        playFilteredNoise(ctx, dest, 'highpass', 2000, 0.8, 0.055, 0.1);
      }
      playTone(ctx, dest, 587.33, 'sine', 0.065, 0.32, 0.01, undefined, 0.03);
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
      playDecodedSample(ctx, dest, 'chime', { gain: 0.28, playbackRate: 1.25 });
      playTone(ctx, dest, 783.99, 'sine', 0.05, 0.28, 0.01);
      playTone(ctx, dest, 1046.5, 'sine', 0.045, 0.36, 0.012, undefined, 0.075);
      break;

    case 'invalid_bump':
      if (!playDecodedSample(ctx, dest, 'error', { gain: 0.42, playbackRate: 0.94 })) {
        playTone(ctx, dest, 140, 'sine', 0.09, 0.07, 0.005, 95);
        playTone(ctx, dest, 115, 'sine', 0.075, 0.08, 0.005, 80, 0.07);
      }
      break;
  }
}

/**
 * Resets audio runtime cleanly for isolated unit tests.
 */
export function resetAudioForTesting(initialMuted = false): void {
  cancelPendingSuspend();
  stopScheduledLoops();
  if (runtime.ctx && typeof runtime.ctx.close === 'function') {
    void runtime.ctx.close().catch(() => undefined);
  }
  runtime.ctx = null;
  runtime.masterGain = null;
  runtime.musicGain = null;
  runtime.sfxGain = null;
  runtime.ambienceBusGain = null;
  runtime.compressor = null;
  runtime.ambientGain = null;
  runtime.ambientFilter = null;
  runtime.ambientSource = null;
  runtime.rainLoopSource = null;
  runtime.rainLoopGain = null;
  runtime.noiseBuffer = null;
  runtime.decodedSamples.clear();
  runtime.sampleLoadStarted = false;
  runtime.lastVariantByGroup.clear();
  runtime.musicChordIndex = 0;
  runtime.completionRatio = 0;
  runtime.muted = initialMuted;
  runtime.mix = { ...DEFAULT_AUDIO_MIX };
  runtime.appPaused = false;
  runtime.currentMood = 'morning';
  runtime.lastScrubMs = 0;
  runtime.lastPaintMs = 0;
  runtime.lastTrashPopMs = 0;
  runtime.lastBroomSwishMs = 0;
}
