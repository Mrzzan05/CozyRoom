import { PaintSwatchSchema, type PaintSwatch } from '../../core';
import { deepFreeze } from '../freeze';

const RAW_PAINT_SWATCHES: readonly PaintSwatch[] = [
  {
    id: 'oat_cream',
    name: 'Oat Cream',
    color: '#F3EAE0',
    undertone: 'warm',
  },
  {
    id: 'warm_sand',
    name: 'Warm Sand',
    color: '#E5DEC9',
    undertone: 'warm',
  },
  {
    id: 'sage_mist',
    name: 'Sage Mist',
    color: '#CFD9C8',
    undertone: 'botanical',
  },
  {
    id: 'terracotta_blush',
    name: 'Terracotta Blush',
    color: '#DFB39E',
    undertone: 'clay',
  },
  {
    id: 'butter_linen',
    name: 'Butter Linen',
    color: '#EFE1BE',
    undertone: 'sunlit',
  },
  {
    id: 'dusty_sky',
    name: 'Morning Sky',
    color: '#C7D6DF',
    undertone: 'cool',
  },
  {
    id: 'lavender_fog',
    name: 'Lavender Fog',
    color: '#D8CFE0',
    undertone: 'soft',
  },
  {
    id: 'olive_clay',
    name: 'Olive Clay',
    color: '#B7BEA4',
    undertone: 'earthy',
  },
];

export const PAINT_SWATCHES: readonly PaintSwatch[] = deepFreeze(
  RAW_PAINT_SWATCHES.map((swatch) => PaintSwatchSchema.parse(swatch)),
);
