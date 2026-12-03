/**
 * Wire shapes for halls, rooms, beds, allocations, uploads, random assignment
 * and reallocation under /api/v1/hostels, from angular-hostel-guide.md
 * (section 9). Datetimes are ISO 8601 with an offset.
 */
import { StudentRef } from '../../services/student-lookup.service';

export type Gender = 'Male' | 'Female';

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
  gender?: Gender | null;
}

/** `gender` null = mixed. Counts are read-only and computed by the server. */
export interface Hall {
  id: number;
  name: string;
  gender: Gender | null;
  number_of_rooms: number;
  total_beds: number;
  occupied_beds: number;
  available_beds: number;
  created_at?: string;
  updated_at?: string;
  deleted_at?: string | null;
}

export interface HallPayload {
  name?: string;
  gender?: Gender | null;
}

export interface Room {
  id: number;
  hostel: number;
  hostel_name: string;
  room_number: string;
  bed_count: number;
  occupied_beds: number;
  available_beds: number;
  created_at?: string;
  updated_at?: string;
  deleted_at?: string | null;
}

export interface CreateRoomPayload {
  hostel: number;
  room_number: string;
  bed_count: number;
}

/** Shrinking removes free beds only. */
export interface UpdateRoomPayload {
  room_number?: string;
  bed_count?: number;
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
  /** true = free and usable only. */
  available?: boolean;
  page_size?: number;
}

/* ---------- Allocations ---------- */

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
  deleted_at?: string | null;
}

export interface AllocationQuery {
  hostel?: number;
  room?: number;
  student?: number;
  is_active?: boolean;
  keyword?: string;
  page?: number;
  page_size?: number;
}

/** `is_active: false` vacates the bed and keeps the record as history. */
export interface UpdateAllocationPayload {
  bed_id?: number;
  is_active?: boolean;
}

export interface AssignStudentsPayload {
  student_ids: number[];
  /** Optional: keep everyone in one room. Each student gets a different bed. */
  room_id?: number;
}

/* ---------- Uploads ---------- */

export interface UploadFailure {
  row: number;
  error: string;
}

export interface UploadResultBase {
  total_rows: number;
  created: number;
  updated: number;
  failed_count: number;
  failed: UploadFailure[];
  dry_run: boolean;
  message: string;
}

export interface BedUploadResult extends UploadResultBase {
  rooms: {
    hostel: string;
    room: string;
    beds_added: number;
    total_beds: number;
  }[];
}

export type AllocationUploadAction = 'assigned' | 'moved' | 'unchanged';

export interface AllocationUploadResult extends UploadResultBase {
  allocations: {
    matric_number: string;
    name: string;
    hostel: string;
    room: string;
    bed: string;
    action: AllocationUploadAction;
  }[];
}

/* ---------- Random assignment ---------- */

export interface RandomAssignRequest {
  department_ids?: number[];
  level_ids?: number[];
  program_ids?: number[];
  gender?: Gender | null;
  hostel_ids?: number[];
  room_ids?: number[];
  max_students?: number | null;
  seed?: number | null;
  dry_run: boolean;
}

export interface RandomAssignment {
  student: StudentRef;
  department: string | null;
  level: string | null;
  gender: Gender;
  hostel: string;
  room_number: string;
  bed_number: string;
  bed_id: number;
}

export interface RandomAssignResult {
  dry_run: boolean;
  seed: number;
  matched_students: number;
  assigned_count: number;
  unassigned_count: number;
  by_hostel: { hostel: string; count: number }[];
  assignments: RandomAssignment[];
  unassigned: { student: StudentRef; reason: string }[];
  message: string;
}

/* ---------- Reallocation ---------- */

export interface BedLocation {
  bed_id: number;
  bed_number: string;
  room_id: number;
  room_number: string;
  hostel_id: number;
  hostel_name: string;
}

export type ReallocationStatus =
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'cancelled';

export interface ReallocationRequest {
  id: number;
  student: StudentRef;
  /** Where they were when they asked. */
  current: BedLocation | null;
  /** Preference; all three may be null. */
  hostel: HallRef | null;
  room: { id: number; room_number: string } | null;
  bed: { id: number; bed_number: string } | null;
  room_number: string | null;
  bed_number: string | null;
  reason: string;
  status: ReallocationStatus;
  review_note: string;
  reviewed_by_name: string | null;
  reviewed_at: string | null;
  /** The bed actually given on approval. */
  allocated: BedLocation | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface ReallocationQuery {
  status?: ReallocationStatus;
  hostel?: number;
  student?: number;
  keyword?: string;
  page?: number;
  page_size?: number;
}
