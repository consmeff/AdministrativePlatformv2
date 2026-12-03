/**
 * Wire shapes for night roll call, copied from angular-roll-call-guide.md
 * ("TypeScript interfaces"), which matches the backend serializers exactly.
 * Datetimes are ISO 8601 strings with an offset; dates are YYYY-MM-DD.
 */

export interface Paginated<T> {
  page_size: number;
  current_page: number;
  last_page: number;
  total: number;
  next_page_url: string | null;
  prev_page_url: string | null;
  data: T[];
}

export interface SimpleHostel {
  id: number;
  name: string;
}

export interface SimpleStudent {
  id: number;
  matriculation_number: string;
  first_name: string;
  last_name: string;
  other_names: string | null;
  email: string;
}

/* ---------- Stations ---------- */

export interface RollCallDevice {
  id: number;
  name: string;
  hostel: SimpleHostel;
  key_hint: string;
  is_active: boolean;
  last_seen_at: string | null;
  created_at: string;
  updated_at: string;
  /** Only on create and rotate-key, shown once. */
  device_key?: string;
}

export interface CurrentDevice extends RollCallDevice {
  tonight: NightRollCall | null;
}

export interface CreateDevicePayload {
  name: string;
  hostel_id: number;
}

export type UpdateDevicePayload = Partial<
  CreateDevicePayload & { is_active: boolean }
>;

/* ---------- Fingerprints ---------- */

export type Finger =
  | 'right_thumb'
  | 'right_index'
  | 'right_middle'
  | 'right_ring'
  | 'right_little'
  | 'left_thumb'
  | 'left_index'
  | 'left_middle'
  | 'left_ring'
  | 'left_little';

export type SampleFormat =
  | 'ansi_381_fid'
  | 'iso_19794_4_fid'
  | 'ansi_378_fmd'
  | 'iso_19794_2_fmd';

export interface StudentFingerprint {
  id: number;
  student: SimpleStudent;
  finger: Finger;
  finger_display: string;
  quality: number | null;
  template_format: string;
  created_at: string;
}

export interface EnrollmentRow {
  student: SimpleStudent;
  room_number: string;
  bed_number: string;
  fingers_enrolled: number;
}

export interface EnrollmentStatus {
  total: number;
  enrolled: number;
  not_enrolled: number;
  students: EnrollmentRow[];
}

export interface EnrollFingerprintPayload {
  student_id: number;
  finger: Finger;
  sample_format: SampleFormat;
  /** 1 to 8 base64 captures of the same finger; send 4. */
  samples: string[];
}

/* ---------- Roll calls ---------- */

export interface NightRollCall {
  id: number;
  hostel: SimpleHostel;
  date: string;
  is_open: boolean;
  opened_at: string;
  closed_at: string | null;
  expected_count: number;
  present_count: number;
  absent_count: number;
  /** Always 0 once closed. */
  pending_count: number;
  created_at: string;
  updated_at: string;
}

export type EntryStatus = 'present' | 'absent';
/** `system` = marked absent when the roll call closed. */
export type EntryMethod = 'fingerprint' | 'manual' | 'system';
export type RowStatus = EntryStatus | 'pending';

export interface RollCallEntry {
  id: number;
  student: SimpleStudent;
  room_number: string | null;
  bed_number: string | null;
  status: EntryStatus;
  method: EntryMethod;
  marked_at: string;
  marked_by_name: string | null;
  device_name: string | null;
  note: string;
}

export interface RollCallStudentRow extends Omit<
  RollCallEntry,
  'id' | 'status' | 'method' | 'marked_at'
> {
  /** Null while pending. */
  id: number | null;
  student_id: number;
  status: RowStatus;
  method: EntryMethod | null;
  marked_at: string | null;
}

export interface RollCallStudents {
  roll_call: NightRollCall;
  count: number;
  students: RollCallStudentRow[];
}

export interface ScanResult {
  already_marked: boolean;
  entry: RollCallEntry;
}

export interface RollCallListQuery {
  hostel?: number;
  from_date?: string;
  to_date?: string;
  /** true = open roll calls only. */
  is_active?: boolean;
  page?: number;
  page_size?: number;
}

export interface RollCallStudentsQuery {
  status?: RowStatus;
  keyword?: string;
}

export interface ManualMarkPayload {
  student_id: number;
  status: EntryStatus;
  note: string;
}

/* ---------- Reports ---------- */

export interface StudentRollCallHistoryRow extends RollCallEntry {
  roll_call_id: number;
  date: string;
  hostel: SimpleHostel;
}

export interface AbsenteeRow {
  student: SimpleStudent;
  absences: number;
  last_absent: string;
}

export interface AbsenteeReport {
  count: number;
  students: AbsenteeRow[];
}

export interface AbsenteeQuery {
  hostel?: number;
  from_date?: string;
  to_date?: string;
}

export interface HistoryQuery {
  student?: number;
  status?: EntryStatus;
  from_date?: string;
  to_date?: string;
  page?: number;
  page_size?: number;
}

/** The three error bodies the attendance API returns. */
export interface ApiErrorBody {
  non_field_errors?: string[];
  errors?: Record<string, string[]>;
  detail?: string;
}
