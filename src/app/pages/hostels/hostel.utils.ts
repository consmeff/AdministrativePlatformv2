import { HallRef, Room } from './hostel-api.types';

/** Share of beds in use, 0..1; 0 for a hall or room with no beds. */
export function occupancy(item: {
  occupied_beds: number;
  total_beds?: number;
  bed_count?: number;
}): number {
  const total = item.total_beds ?? item.bed_count ?? 0;
  return total > 0 ? Math.min(1, item.occupied_beds / total) : 0;
}

/** A room names its hall by id or as a nested object. */
export function roomHallId(room: Room): number {
  return typeof room.hostel === 'number'
    ? room.hostel
    : (room.hostel as HallRef).id;
}
