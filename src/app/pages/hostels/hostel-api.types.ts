/**
 * Wire shapes for halls, rooms, beds and allocations under /api/v1/hostels,
 * from the "Hostel bed API changes" section of angular-roll-call-guide.md.
 * Fields the guide doesn't spell out (timestamps, how a room names its hall)
 * are typed loosely or optional.
 */
import { StudentRef } from '../../services/student-lookup.service';

export interface Paginated<T> {
  page_size: number;
  current_page: number;
  last_page: number;
  total: number;
  next_page_url: string | null;
  prev_page_url: string | null;
  data: T[];
}

export interface HallRef {
  id: number;
  name: string;
}

/** Counts are read-only and computed by the server. */
export interface Hall extends HallRef {
  number_of_rooms: number;
  total_beds: number;
  occupied_beds: number;
  available_beds: number;
  created_at?: string;
  updated_at?: string;
}

export interface Room {
  id: number;
  /** The hall's id on create; some responses may nest it. */
  hostel: number | HallRef;
  room_number: string;
  bed_count: number;
  occupied_beds: number;
  available_beds: number;
  created_at?: string;
  updated_at?: string;
}

export interface CreateRoomPayload {
  hostel: number;
  room_number: string;
  bed_count: number;
}

export interface HostelBed {
  id: number;
  room: number;
  room_number: string;
  bed_number: string;
  /** false = out of service. */
  is_available: boolean;
  is_occupied: boolean;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

/** Either add `count` numbered beds, or one bed with a given number. */
export type AddBedsPayload = { count: number } | { bed_number: string };

export interface BedQuery {
  hostel?: number;
  room?: number;
  /** true = free and allocatable only. */
  available?: boolean;
  page_size?: number;
}

export interface Allocation {
  id: number;
  student: StudentRef;
  hostel: HallRef;
  room: { id: number; room_number: string };
  bed: { id: number; bed_number: string };
  room_number: string;
  bed_number: string;
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface AllocationQuery {
  hostel?: number;
  room?: number;
  student?: number;
  is_active?: boolean;
  page?: number;
  page_size?: number;
}

export interface UpdateAllocationPayload {
  student_id?: number;
  bed_id?: number;
  is_active?: boolean;
}

export interface AssignStudentsPayload {
  student_ids: number[];
  /** Optional: keep everyone in one room. Each student gets a different bed. */
  room_id?: number;
}
