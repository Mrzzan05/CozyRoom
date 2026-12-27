/**
 * Deterministic simulation engine modules (dynamic masks, spatial grid & placement,
 * weighted room progress, and immutable session state with Undo/Redo & persistence).
 */
export const CORE_ENGINE_READY = true;

export * from './mask';
export * from './placement';
export * from './progress';
export * from './roomState';
