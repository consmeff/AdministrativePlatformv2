/**
 * Shapes from angular-hostel-guide.md §8 and §9 (exeat). `stage` is where an
 * exeat is now and is what the UI shows; `status` is only the decision.
 */
import { StudentRef } from '../../services/student-lookup.service';
import { HallRef, Paginated } from '../hostels/hostel-api.types';

export type { Paginated };

export type ExeatType =
  | 'weekend'
  | 'holiday'
  | 'medical'
  | 'emergency'
  | 'academic'
  | 'other';

export type ExeatStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';

export type ExeatStage =
  | 'pending'
  | 'approved'
  | 'out'
  | 'overdue'
  | 'returned'
  | 'expired'
  | 'rejected'
  | 'cancelled';

export interface Exeat {
  id: number;
  student: StudentRef;
  hostel: HallRef | null;
  exeat_type: ExeatType;
  exeat_type_display: string;
  reason: string;
  destination: string;
  contact_phone: string;
  guardian_name: string;
  guardian_phone: string;
  depart_at: string;
  return_at: string;
  status: ExeatStatus;
  stage: ExeatStage;
  review_note: string;
  reviewed_by_name: string | null;
  reviewed_at: string | null;
  signed_out_at: string | null;
  signed_out_by_name: string | null;
  returned_at: string | null;
  returned_by_name: string | null;
  created_at: string;
  updated_at: string;
  /** Detail endpoint only, e.g. ["2026-12-04", "2026-12-05"]. */
  nights_excused?: string[];
}

/** Staff filing for a student send `student_id`; past departures are allowed. */
export interface CreateExeat {
  student_id?: number;
  exeat_type: ExeatType;
  reason: string;
  destination: string;
  contact_phone: string;
  guardian_name?: string;
  guardian_phone?: string;
  /** ISO with an offset, or UTC. */
  depart_at: string;
  return_at: string;
}

export interface ExeatQuery {
  status?: ExeatStatus;
  stage?: ExeatStage;
  away_now?: boolean;
  hostel?: number;
  student?: number;
  exeat_type?: ExeatType;
  keyword?: string;
  from_date?: string;
  to_date?: string;
  page?: number;
  page_size?: number;
}

export type ExeatAction =
  | 'approve'
  | 'reject'
  | 'cancel'
  | 'sign-out'
  | 'sign-in';
