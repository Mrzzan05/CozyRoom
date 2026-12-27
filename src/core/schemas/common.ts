import { z } from 'zod';

const HEX_COLOR_REGEX = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

export const HexColorSchema = z
  .string()
  .regex(HEX_COLOR_REGEX, { error: 'Expected a valid hex color (#RGB or #RRGGBB)' });

export const ToolIdSchema = z.enum([
  'orbit',
  'hand',
  'trash_bag',
  'mop_sponge',
  'paint_roller',
  'crowbar',
]);

export const PaintSwatchSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  color: HexColorSchema,
  undertone: z.string().min(1),
});

export const LightingMoodSchema = z.enum([
  'morning',
  'golden_hour',
  'rainy_night',
]);

export const SurfaceIdSchema = z.enum([
  'floor',
  'wall_north',
  'wall_west',
  'wall_east',
  'wall_south',
]);

export const MountTypeSchema = z.enum([
  'floor',
  'wall_north',
  'wall_west',
  'wall_east',
  'wall_south',
  'surface_top',
]);

export const RotationQuarterSchema = z.union([
  z.literal(0),
  z.literal(90),
  z.literal(180),
  z.literal(270),
]);

export const GridCoordSchema = z.object({
  x: z.number().int(),
  z: z.number().int(),
  y: z.number().finite().min(0).optional(),
});

export const FootprintSchema = z.object({
  width: z.number().int().positive(),
  depth: z.number().int().positive(),
  heightMeters: z.number().finite().positive(),
});

export type HexColor = z.infer<typeof HexColorSchema>;
export type ToolId = z.infer<typeof ToolIdSchema>;
export type PaintSwatch = z.infer<typeof PaintSwatchSchema>;
export type LightingMood = z.infer<typeof LightingMoodSchema>;
export type SurfaceId = z.infer<typeof SurfaceIdSchema>;
export type MountType = z.infer<typeof MountTypeSchema>;
export type RotationQuarter = z.infer<typeof RotationQuarterSchema>;
export type GridCoord = z.infer<typeof GridCoordSchema>;
export type Footprint = z.infer<typeof FootprintSchema>;

/**
 * Returns effective (width, depth) grid dimensions after a quarter-turn rotation around +Y.
 */
export function getRotatedFootprint(
  footprint: Pick<Footprint, 'width' | 'depth'>,
  rotation: RotationQuarter,
): { width: number; depth: number } {
  if (rotation === 90 || rotation === 270) {
    return { width: footprint.depth, depth: footprint.width };
  }
  return { width: footprint.width, depth: footprint.depth };
}
