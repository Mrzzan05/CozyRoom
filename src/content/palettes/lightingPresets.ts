import {
  MoodLightingPresetMapSchema,
  type MoodLightingPresetMap,
} from '../../core';
import { deepFreeze } from '../freeze';

const RAW_MOOD_LIGHTING_PRESETS: MoodLightingPresetMap = {
  morning: {
    backdropGradient:
      'radial-gradient(ellipse at 50% 34%, #FFF9EE 0%, #F1E6D2 48%, #CEDCD2 100%)',
    envIntensity: 0.56,
    hemiSky: '#F4F9FF',
    hemiGround: '#D9B186',
    hemiIntensity: 1.05,
    // Crisp morning sun streaming IN through the North window (z < 0 -> +Z)
    keyColor: '#FFF3DA',
    keyIntensity: 2.35,
    keyPosition: [2.85, 5.1, -4.6],
    // Retained in schema for compatibility; baked lightmaps + studio IBL replace legacy extra live lights
    fillColor: '#FFF0D9',
    fillIntensity: 0,
    fillPosition: [4.6, 4.8, 5.4],
    windowBounceColor: '#FFF3D6',
    windowBounceIntensity: 0,
    bounceLightColor: '#FFEAD0',
    bounceLightIntensity: 0,
    windowGlowColor: '#F3FAFF',
    windowGlowIntensity: 1.15,
    sunbeamColor: '#FFF3CE',
    sunbeamOpacity: 0.22,
  },
  golden_hour: {
    // Rich honey-apricot sunset backdrop (warm amber -> peach -> cinnamon rose, zero muddy olive)
    backdropGradient:
      'radial-gradient(ellipse at 50% 34%, #F8CB92 0%, #D98B5E 48%, #77443B 100%)',
    envIntensity: 0.62,
    hemiSky: '#FFD4A0',
    hemiGround: '#A5613E',
    hemiIntensity: 0.96,
    // Low warm amber sunset streaming deeply through the North window
    keyColor: '#FFA647',
    keyIntensity: 2.95,
    keyPosition: [3.85, 3.05, -5.2],
    fillColor: '#FFBD80',
    fillIntensity: 0,
    fillPosition: [4.4, 3.6, 5.2],
    windowBounceColor: '#FFB35C',
    windowBounceIntensity: 0,
    bounceLightColor: '#FFBC70',
    bounceLightIntensity: 0,
    windowGlowColor: '#FFD18C',
    windowGlowIntensity: 1.45,
    sunbeamColor: '#FFB552',
    sunbeamOpacity: 0.30,
  },
  rainy_night: {
    backdropGradient:
      'radial-gradient(ellipse at 50% 36%, #283859 0%, #17223B 54%, #0D1323 100%)',
    envIntensity: 0.36,
    hemiSky: '#6483C2',
    hemiGround: '#323144',
    hemiIntensity: 0.64,
    // Soft cool moonlight angling softly through the rainy North window
    keyColor: '#8FB8F4',
    keyIntensity: 1.0,
    keyPosition: [1.35, 5.0, -4.4],
    fillColor: '#5670A3',
    fillIntensity: 0,
    fillPosition: [4.2, 4.0, 5.4],
    windowBounceColor: '#7EA8EB',
    windowBounceIntensity: 0,
    bounceLightColor: '#4E6899',
    bounceLightIntensity: 0,
    windowGlowColor: '#5074B0',
    windowGlowIntensity: 0.92,
    sunbeamColor: '#8CB8FF',
    sunbeamOpacity: 0.13,
  },
};

export const MOOD_LIGHTING_PRESETS: MoodLightingPresetMap = deepFreeze(
  MoodLightingPresetMapSchema.parse(RAW_MOOD_LIGHTING_PRESETS),
);
