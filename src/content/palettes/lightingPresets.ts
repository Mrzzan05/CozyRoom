import {
  MoodLightingPresetMapSchema,
  type MoodLightingPresetMap,
} from '../../core';
import { deepFreeze } from '../freeze';

const RAW_MOOD_LIGHTING_PRESETS: MoodLightingPresetMap = {
  morning: {
    backdropGradient:
      'radial-gradient(ellipse at 50% 34%, #FFF9EE 0%, #F1E6D2 48%, #CEDCD2 100%)',
    envIntensity: 0.46,
    hemiSky: '#F6FAFF',
    hemiGround: '#DFBC96',
    hemiIntensity: 1.0,
    // Crisp morning sun streaming IN through the North window (z < 0 -> +Z)
    keyColor: '#FFF4DC',
    keyIntensity: 2.55,
    keyPosition: [2.85, 5.1, -4.6],
    // Gentle non-shadow front-right readability lift so camera-facing woodwork glows warmly
    fillColor: '#FFF0D9',
    fillIntensity: 0.62,
    fillPosition: [4.6, 4.8, 5.4],
    // Warm sunlit sky bounce pouring directly inside the North window opening
    windowBounceColor: '#FFF3D6',
    windowBounceIntensity: 1.05,
    bounceLightColor: '#FFEAD0',
    bounceLightIntensity: 0.42,
    windowGlowColor: '#F3FAFF',
    windowGlowIntensity: 1.15,
    sunbeamColor: '#FFF3CE',
    sunbeamOpacity: 0.24,
  },
  golden_hour: {
    // Rich honey-apricot sunset backdrop (warm amber -> peach -> cinnamon rose, zero muddy olive)
    backdropGradient:
      'radial-gradient(ellipse at 50% 34%, #F8CB92 0%, #D98B5E 48%, #77443B 100%)',
    envIntensity: 0.52,
    hemiSky: '#FFD8A8',
    hemiGround: '#A96643',
    hemiIntensity: 0.88,
    // Low warm amber sunset streaming deeply through the North window
    keyColor: '#FFA94D',
    keyIntensity: 3.15,
    keyPosition: [3.85, 3.05, -5.2],
    fillColor: '#FFBD80',
    fillIntensity: 0.52,
    fillPosition: [4.4, 3.6, 5.2],
    windowBounceColor: '#FFB35C',
    windowBounceIntensity: 1.55,
    bounceLightColor: '#FFBC70',
    bounceLightIntensity: 0.68,
    windowGlowColor: '#FFD18C',
    windowGlowIntensity: 1.45,
    sunbeamColor: '#FFB552',
    sunbeamOpacity: 0.34,
  },
  rainy_night: {
    backdropGradient:
      'radial-gradient(ellipse at 50% 36%, #283859 0%, #17223B 54%, #0D1323 100%)',
    envIntensity: 0.24,
    hemiSky: '#5C79B5',
    hemiGround: '#24293D',
    hemiIntensity: 0.54,
    // Soft cool moonlight angling softly through the rainy North window
    keyColor: '#91B8F2',
    keyIntensity: 1.05,
    keyPosition: [1.35, 5.0, -4.4],
    fillColor: '#5670A3',
    fillIntensity: 0.32,
    fillPosition: [4.2, 4.0, 5.4],
    windowBounceColor: '#7EA8EB',
    windowBounceIntensity: 0.42,
    bounceLightColor: '#4E6899',
    bounceLightIntensity: 0.22,
    windowGlowColor: '#5074B0',
    windowGlowIntensity: 0.88,
    sunbeamColor: '#8CB8FF',
    sunbeamOpacity: 0.14,
  },
};

export const MOOD_LIGHTING_PRESETS: MoodLightingPresetMap = deepFreeze(
  MoodLightingPresetMapSchema.parse(RAW_MOOD_LIGHTING_PRESETS),
);
