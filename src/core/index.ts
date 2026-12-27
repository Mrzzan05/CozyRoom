/**
 * Pure TypeScript deterministic game engine entrypoint.
 *
 * Architectural boundary: ZERO imports from react, three, @react-three/*,
 * zustand, @capacitor/*, or browser DOM globals (window, document, etc.).
 */
export * from './schemas';
export * from './engine';
export * from './tools';
