/**
 * React Three Fiber 3D diorama view, procedural PBR materials, incremental dirtyRect
 * dirt/paint masking, cutaway walls, offline IBL lighting, ambient dust/rain, offline
 * GLB/Draco asset pipeline, interactive tools, particle FX, and camera rig.
 */
export { DioramaCanvas } from './DioramaCanvas';
export { LightingRig, MOOD_LIGHTING_PRESETS } from './LightingRig';
export { RoomShell } from './RoomShell';
export { SurfaceMaskOverlay } from './SurfaceMaskOverlay';
export { SurfaceBrushLayer } from './SurfaceBrushLayer';
export { RoomEntities } from './RoomEntities';
export { ProceduralItemMesh } from './ProceduralItemMesh';
export {
  ModelAssetMesh,
  resolveAssetUrl,
  computeNormalizedModelTransform,
} from './ModelAssetMesh';
export { ParticleFxLayer } from './ParticleFxLayer';
export { DustMotesLayer } from './DustMotesLayer';
export {
  createHerringboneParquetTextures,
  createLimePlasterTextures,
  createTerracottaBrickTextures,
  getCachedHerringboneParquetTextures,
  getCachedLimePlasterTextures,
  getCachedTerracottaBrickTextures,
  markSharedPbrTexturesNeedsUpdate,
  disposeSharedPbrCache,
  type PbrTextureSet,
} from './pbrMaterials';
export {
  WallVisibilityProvider,
  useWallVisibility,
  type WallVisibilityMap,
} from './cutawayContext';
export {
  getRoomWallOpenings,
  getRoomWindowOpenings,
  type WallOpeningLayout,
  type WallSurfaceId,
  type WindowOpening,
} from './windowLayout';
export {
  worldPointToSurfaceUv,
  surfaceUvToWorldPoint,
} from './surfaceCoords';
