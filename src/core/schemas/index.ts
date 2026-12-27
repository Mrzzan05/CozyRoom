/**
 * Zod runtime + compile-time schemas for rooms, catalogs, grids, masks, saves,
 * and deterministic content referential integrity checks.
 */
export const CORE_SCHEMAS_READY = true;

export * from './common';
export * from './catalog';
export * from './lighting';
export * from './room';
export * from './save';
export * from './integrity';
