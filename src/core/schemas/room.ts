import { z } from 'zod';
import {
  HexColorSchema,
  LightingMoodSchema,
  MountTypeSchema,
  RotationQuarterSchema,
  SurfaceIdSchema,
} from './common';

export const PROGRESS_WEIGHT_SUM_TOLERANCE = 1e-6;

export const WallSurfaceIdSchema = z.enum([
  'wall_north',
  'wall_west',
  'wall_east',
  'wall_south',
]);

export const WallOpeningKindSchema = z.enum(['window', 'doorway', 'archway']);

export const WallOpeningSchema = z.object({
  id: z.string().min(1),
  wallId: WallSurfaceIdSchema,
  kind: WallOpeningKindSchema.default('window'),
  gridStart: z.number().int().min(0),
  widthCells: z.number().int().positive(),
  elevationMeters: z.number().finite().min(0),
  heightMeters: z.number().finite().positive(),
});

export const SurfaceDefinitionSchema = z.object({
  id: SurfaceIdSchema,
  cleanable: z.boolean(),
  paintable: z.boolean(),
  baseColor: HexColorSchema,
  dirtyColor: HexColorSchema.optional(),
  targetPaintColor: HexColorSchema.optional(),
});

export const MaskResolutionSchema = z.union([
  z.literal(32),
  z.literal(64),
  z.literal(128),
]);

export const CleanableZoneKindSchema = z.enum(['dirt_stain', 'wall_paint']);

export const CleanableZonePatternSchema = z.enum([
  'spill',
  'dust_corners',
  'footsteps',
  'wall_peel',
  'full_wall',
]);

export const NormalizedUvBoundsSchema = z
  .object({
    u0: z.number().finite().min(0).max(1),
    v0: z.number().finite().min(0).max(1),
    u1: z.number().finite().min(0).max(1),
    v1: z.number().finite().min(0).max(1),
  })
  .superRefine((bounds, ctx) => {
    if (bounds.u0 >= bounds.u1) {
      ctx.addIssue({
        code: 'custom',
        path: ['u1'],
        message: 'UV bounds must satisfy u0 < u1',
      });
    }
    if (bounds.v0 >= bounds.v1) {
      ctx.addIssue({
        code: 'custom',
        path: ['v1'],
        message: 'UV bounds must satisfy v0 < v1',
      });
    }
  });

export const CleanableZoneSchema = z.object({
  id: z.string().min(1),
  surfaceId: SurfaceIdSchema,
  kind: CleanableZoneKindSchema,
  bounds: NormalizedUvBoundsSchema,
  maskResolution: MaskResolutionSchema.default(64),
  pattern: CleanableZonePatternSchema,
  completionThreshold: z.number().finite().gt(0).lte(1).default(0.95),
  required: z.boolean(),
});

export const RoomEntitySpawnSchema = z.object({
  instanceId: z.string().min(1),
  catalogItemId: z.string().min(1),
  mountType: MountTypeSchema,
  gridX: z.number().int().min(0),
  gridZ: z.number().int().min(0),
  wallElevationMeters: z.number().finite().min(0).optional(),
  parentInstanceId: z.string().min(1).optional(),
  rotation: RotationQuarterSchema,
  containsItemIds: z.array(z.string().min(1)).optional(),
  secretNoteId: z.string().min(1).optional(),
});

export const SecretNoteUnlockConditionSchema = z.enum([
  'on_unpack',
  'on_clean_zone',
  'on_room_complete',
]);

export const SecretNoteSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  body: z.string().min(1),
  unlockCondition: SecretNoteUnlockConditionSchema,
  targetId: z.string().min(1).optional(),
});

export const ProgressWeightsSchema = z
  .object({
    trash: z.number().finite().min(0).max(1),
    fixtures: z.number().finite().min(0).max(1),
    cleaning: z.number().finite().min(0).max(1),
    painting: z.number().finite().min(0).max(1),
    unpacking: z.number().finite().min(0).max(1),
  })
  .refine(
    (weights) => {
      const sum =
        weights.trash +
        weights.fixtures +
        weights.cleaning +
        weights.painting +
        weights.unpacking;
      return Math.abs(sum - 1) <= PROGRESS_WEIGHT_SUM_TOLERANCE;
    },
    { error: 'progressWeights must sum to 1.0' },
  );

export const RoomModeSchema = z.enum(['handcrafted', 'procedural', 'sandbox']);

export const RoomArchitectureStyleSchema = z.enum([
  'attic_eaves',
  'sunroom_conservatory',
  'cozy_bedroom',
  'cafe_library',
  'balcony_greenhouse',
]);

export const RoomDefinitionSchema = z.object({
  id: z.string().min(1),
  version: z.number().int().positive(),
  name: z.string().min(1),
  subtitle: z.string().min(1),
  mode: RoomModeSchema,
  architectureStyle: RoomArchitectureStyleSchema.default('attic_eaves'),
  roomSeed: z.string().min(1).optional(),
  gridWidth: z.number().int().positive(),
  gridDepth: z.number().int().positive(),
  wallHeightMeters: z.number().finite().positive(),
  cellSizeMeters: z.number().finite().positive(),
  defaultMood: LightingMoodSchema,
  surfaces: z.array(SurfaceDefinitionSchema).min(1),
  wallOpenings: z.array(WallOpeningSchema).default([]),
  cleanableZones: z.array(CleanableZoneSchema),
  initialEntities: z.array(RoomEntitySpawnSchema),
  secretNotes: z.array(SecretNoteSchema),
  progressWeights: ProgressWeightsSchema,
});

export type WallSurfaceId = z.infer<typeof WallSurfaceIdSchema>;
export type WallOpeningKind = z.infer<typeof WallOpeningKindSchema>;
export type WallOpening = z.infer<typeof WallOpeningSchema>;
export type WallOpeningInput = z.input<typeof WallOpeningSchema>;
export type SurfaceDefinition = z.infer<typeof SurfaceDefinitionSchema>;
export type MaskResolution = z.infer<typeof MaskResolutionSchema>;
export type CleanableZoneKind = z.infer<typeof CleanableZoneKindSchema>;
export type CleanableZonePattern = z.infer<typeof CleanableZonePatternSchema>;
export type NormalizedUvBounds = z.infer<typeof NormalizedUvBoundsSchema>;
export type CleanableZone = z.infer<typeof CleanableZoneSchema>;
export type RoomEntitySpawn = z.infer<typeof RoomEntitySpawnSchema>;
export type SecretNoteUnlockCondition = z.infer<
  typeof SecretNoteUnlockConditionSchema
>;
export type SecretNote = z.infer<typeof SecretNoteSchema>;
export type ProgressWeights = z.infer<typeof ProgressWeightsSchema>;
export type RoomMode = z.infer<typeof RoomModeSchema>;
export type RoomArchitectureStyle = z.infer<typeof RoomArchitectureStyleSchema>;
export type RoomDefinition = z.infer<typeof RoomDefinitionSchema>;
export type RoomDefinitionInput = z.input<typeof RoomDefinitionSchema>;
