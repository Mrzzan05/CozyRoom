/**
 * Data-driven room definitions (Room 01: Cozy Attic Nook, Room 02: Botanical Sunroom Studio),
 * curated wall paint swatches, and furniture/decor catalogs.
 */
export const CONTENT_READY = true;

export { BASE_CATALOG_ITEMS } from './catalog/baseCatalog';
export { MOOD_LIGHTING_PRESETS } from './palettes/lightingPresets';
export { PAINT_SWATCHES } from './palettes/paintSwatches';
export { ROOM_01_ATTIC_NOOK } from './rooms/room01AtticNook';
export { ROOM_02_SUNROOM_STUDIO } from './rooms/room02SunroomStudio';
export {
  BASE_CATALOG,
  ROOM_LIST,
  ROOM_REGISTRY,
  getCatalogItemById,
  getRoomById,
} from './registry';
