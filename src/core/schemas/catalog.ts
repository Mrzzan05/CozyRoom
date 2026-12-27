import { z } from 'zod';
import { FootprintSchema, HexColorSchema, MountTypeSchema } from './common';

export const ItemCategorySchema = z.enum([
  'furniture',
  'decor',
  'plant',
  'lighting',
  'rug',
  'wall_art',
  'trash',
  'broken_fixture',
  'box',
]);

export const ProceduralShapeSchema = z.enum([
  'box',
  'cylinder',
  'chair',
  'desk',
  'plant',
  'lamp',
  'rug',
  'frame',
  'plank',
  'trash_pile',
  'cardboard_box',
  'bookshelf',
  'vinyl_player',
  'sofa',
  'coffee_table',
  'floor_lamp',
  'teapot_set',
  'candle_cluster',
  'cushion_pile',
  'wall_shelf',
  'cat_bed',
  'easel',
]);

export const ProceduralVisualSchema = z.object({
  shape: ProceduralShapeSchema,
  primaryColor: HexColorSchema,
  accentColor: HexColorSchema.optional(),
  variant: z.string().min(1).optional(),
  modelUrl: z.string().min(1).optional(),
});

export const RemovableWithSchema = z.enum(['trash_bag', 'crowbar']).nullable();

export const CatalogItemSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    category: ItemCategorySchema,
    mountType: MountTypeSchema,
    footprint: FootprintSchema,
    canStackOnTop: z.boolean(),
    surfaceTopHeightMeters: z.number().finite().positive().optional(),
    blocksPlacement: z.boolean(),
    removableWith: RemovableWithSchema,
    movable: z.boolean(),
    rotatable: z.boolean(),
    visual: ProceduralVisualSchema,
  })
  .superRefine((item, ctx) => {
    if (item.canStackOnTop && item.surfaceTopHeightMeters === undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['surfaceTopHeightMeters'],
        message: 'surfaceTopHeightMeters is required when canStackOnTop is true',
      });
    }
    if (!item.canStackOnTop && item.surfaceTopHeightMeters !== undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['surfaceTopHeightMeters'],
        message: 'surfaceTopHeightMeters must be omitted when canStackOnTop is false',
      });
    }
    if (
      item.surfaceTopHeightMeters !== undefined &&
      item.surfaceTopHeightMeters > item.footprint.heightMeters
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['surfaceTopHeightMeters'],
        message: 'surfaceTopHeightMeters cannot exceed footprint.heightMeters',
      });
    }
  });

export type ItemCategory = z.infer<typeof ItemCategorySchema>;
export type ProceduralShape = z.infer<typeof ProceduralShapeSchema>;
export type ProceduralVisual = z.infer<typeof ProceduralVisualSchema>;
export type RemovableWith = z.infer<typeof RemovableWithSchema>;
export type CatalogItem = z.infer<typeof CatalogItemSchema>;
