import {
  validateRoomIntegrity,
  type CatalogItem,
  type RoomDefinition,
} from '../core';
import { BASE_CATALOG } from './catalog/baseCatalog';
import { ROOM_01_ATTIC_NOOK } from './rooms/room01AtticNook';
import { ROOM_02_SUNROOM_STUDIO } from './rooms/room02SunroomStudio';

const RAW_ROOMS: readonly RoomDefinition[] = [
  ROOM_01_ATTIC_NOOK,
  ROOM_02_SUNROOM_STUDIO,
];

const roomMap: Record<string, RoomDefinition> = {};
for (const room of RAW_ROOMS) {
  if (Object.prototype.hasOwnProperty.call(roomMap, room.id)) {
    throw new Error(`Duplicate room id "${room.id}" in ROOM_REGISTRY.`);
  }
  const report = validateRoomIntegrity(room, BASE_CATALOG);
  if (!report.valid) {
    const details = report.errors.map((err) => err.message).join('; ');
    throw new Error(`Room "${room.id}" failed integrity validation: ${details}`);
  }
  roomMap[room.id] = room;
}

export { BASE_CATALOG };

export const ROOM_LIST: readonly RoomDefinition[] = Object.freeze([
  ...RAW_ROOMS,
]);

export const ROOM_REGISTRY: Readonly<Record<string, RoomDefinition>> =
  Object.freeze(roomMap);

export function getRoomById(id: string): RoomDefinition | undefined {
  if (!Object.prototype.hasOwnProperty.call(ROOM_REGISTRY, id)) {
    return undefined;
  }
  return ROOM_REGISTRY[id];
}

export function getCatalogItemById(id: string): CatalogItem | undefined {
  if (!Object.prototype.hasOwnProperty.call(BASE_CATALOG, id)) {
    return undefined;
  }
  return BASE_CATALOG[id];
}
