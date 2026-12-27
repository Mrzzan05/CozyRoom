import { z } from 'zod';
import { HexColorSchema } from './common';

export const Vec3TupleSchema = z.tuple([
  z.number().finite(),
  z.number().finite(),
  z.number().finite(),
]);

export const MoodLightingPresetSchema = z.object({
  backdropGradient: z.string().min(1),
  envIntensity: z.number().finite().min(0).max(4),
  hemiSky: HexColorSchema,
  hemiGround: HexColorSchema,
  hemiIntensity: z.number().finite().min(0).max(5),
  keyColor: HexColorSchema,
  keyIntensity: z.number().finite().min(0).max(10),
  keyPosition: Vec3TupleSchema,
  fillColor: HexColorSchema,
  fillIntensity: z.number().finite().min(0).max(5),
  fillPosition: Vec3TupleSchema,
  windowBounceColor: HexColorSchema,
  windowBounceIntensity: z.number().finite().min(0).max(5),
  bounceLightColor: HexColorSchema,
  bounceLightIntensity: z.number().finite().min(0).max(5),
  windowGlowColor: HexColorSchema,
  windowGlowIntensity: z.number().finite().min(0).max(5),
  sunbeamColor: HexColorSchema,
  sunbeamOpacity: z.number().finite().min(0).max(1),
});

export const MoodLightingPresetMapSchema = z.object({
  morning: MoodLightingPresetSchema,
  golden_hour: MoodLightingPresetSchema,
  rainy_night: MoodLightingPresetSchema,
});

export type MoodLightingPreset = z.infer<typeof MoodLightingPresetSchema>;
export type MoodLightingPresetMap = z.infer<typeof MoodLightingPresetMapSchema>;
