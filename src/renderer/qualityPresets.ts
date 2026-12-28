import { parseQualityTier, type QualityTier } from '../platform';

export { parseQualityTier, type QualityTier };

export interface QualityTierConfig {
  readonly tier: QualityTier;
  readonly label: string;
  readonly description: string;
  readonly dpr: readonly [number, number];
  readonly shadowMapSize: 512 | 1024;
  readonly particleMultiplier: number;
  readonly dustMoteCount: number;
  readonly raindropCount: number;
  readonly wetTrailMaxDecals: number;
  readonly idleFps: number;
}

export const QUALITY_TIER_ORDER: readonly QualityTier[] = [
  'low',
  'medium',
  'high',
];

/**
 * Configurable mobile performance tiers targeting:
 * - `low`: 30 FPS steady on entry-level Android GPUs (DPR 1.0, 512px shadows, 45% particles, 15 FPS idle)
 * - `medium`: 60 FPS steady on mid-range Android GPUs (DPR <= 1.5, 1024px shadows, 85% particles, 20 FPS idle)
 * - `high`: Crisp flagship experience (DPR <= 1.75, 1024px shadows, 100% particles, 24 FPS idle)
 */
export const QUALITY_TIER_CONFIGS: Readonly<
  Record<QualityTier, QualityTierConfig>
> = {
  low: {
    tier: 'low',
    label: 'Low',
    description: 'Battery saver (1× DPR, 512px shadows)',
    dpr: [1, 1],
    shadowMapSize: 512,
    particleMultiplier: 0.45,
    dustMoteCount: 16,
    raindropCount: 12,
    wetTrailMaxDecals: 20,
    idleFps: 15,
  },
  medium: {
    tier: 'medium',
    label: 'Medium',
    description: 'Balanced 60 FPS mobile default',
    dpr: [1, 1.5],
    shadowMapSize: 1024,
    particleMultiplier: 0.85,
    dustMoteCount: 32,
    raindropCount: 20,
    wetTrailMaxDecals: 36,
    idleFps: 20,
  },
  high: {
    tier: 'high',
    label: 'High',
    description: 'Crisp flagship detail (1.75× DPR)',
    dpr: [1, 1.75],
    shadowMapSize: 1024,
    particleMultiplier: 1.0,
    dustMoteCount: 46,
    raindropCount: 26,
    wetTrailMaxDecals: 48,
    idleFps: 24,
  },
};

export function getQualityTierConfig(tier: QualityTier): QualityTierConfig {
  return QUALITY_TIER_CONFIGS[tier];
}
