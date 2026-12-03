import {
  HttpClient,
  HttpContext,
  HttpHeaders,
  HttpParams,
} from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../../../environments/environment';
import { SKIP_ERROR_TOAST } from '../../core/http.interceptor';
import { HostelApiService } from '../hostels/hostel-api.service';
import {
  AbsenteeQuery,
  AbsenteeReport,
  CreateDevicePayload,
  CurrentDevice,
  EnrollFingerprintPayload,
  EnrollmentStatus,
  HistoryQuery,
  ManualMarkPayload,
  NightRollCall,
  Paginated,
  RollCallDevice,
  RollCallEntry,
  RollCallListQuery,
  RollCallStudents,
  RollCallStudentsQuery,
  SampleFormat,
  ScanResult,
  SimpleHostel,
  StudentFingerprint,
  StudentRollCallHistoryRow,
  UpdateDevicePayload,
} from './roll-call-api.types';

/** Callers that show the error inline pass this so no toast repeats it. */
const SILENT = { context: new HttpContext().set(SKIP_ERROR_TOAST, true) };

/**
 * Every endpoint of the night roll call module, under /api/v1/attendance,
 * plus the hall list from /api/v1/hostels. Components don't build URLs.
 * The device key header is added by deviceKeyInterceptor.
 */
@Injectable({
  providedIn: 'root',
})
export class RollCallApiService {
  private readonly http = inject(HttpClient);
  private readonly root = `${environment.apiURL}/api/v1/attendance`;
  private readonly hostels = inject(HostelApiService);

  /* ---------- Halls ---------- */

  /** All halls, for pickers. */
  getHostels(): Observable<SimpleHostel[]> {
    return this.hostels
      .listHalls()
      .pipe(map((halls) => halls.map(({ id, name }) => ({ id, name }))));
  }

  /* ---------- Stations ---------- */

  getDevices(hostel?: number): Observable<Paginated<RollCallDevice>> {
    return this.http.get<Paginated<RollCallDevice>>(`${this.root}/devices`, {
      params: toParams({ hostel, page_size: 100 }),
    });
  }

  createDevice(payload: CreateDevicePayload): Observable<RollCallDevice> {
    return this.http.post<RollCallDevice>(`${this.root}/devices`, payload);
  }

  updateDevice(
    id: number,
    payload: UpdateDevicePayload,
  ): Observable<RollCallDevice> {
    return this.http.patch<RollCallDevice>(
      `${this.root}/devices/${id}`,
      payload,
    );
  }

  rotateDeviceKey(id: number): Observable<RollCallDevice> {
    return this.http.post<RollCallDevice>(
      `${this.root}/devices/${id}/rotate-key`,
      {},
    );
  }

  deleteDevice(id: number): Observable<{ message: string }> {
    return this.http.delete<{ message: string }>(`${this.root}/devices/${id}`);
  }

  /**
   * The station this PC is registered as. A 400 means the key is missing,
   * wrong or deactivated; callers handle it, so it is not toasted. An
   * explicit key can be passed to test one before storing it.
   */
  getCurrentDevice(deviceKey?: string): Observable<CurrentDevice> {
    return this.http.get<CurrentDevice>(`${this.root}/devices/current`, {
      ...SILENT,
      ...(deviceKey
        ? { headers: new HttpHeaders({ 'X-Device-Key': deviceKey }) }
        : {}),
    });
  }

  /* ---------- Fingerprints ---------- */

  getEnrollmentStatus(hostel: number): Observable<EnrollmentStatus> {
    return this.http.get<EnrollmentStatus>(
      `${this.root}/fingerprints/enrollment-status`,
      { params: toParams({ hostel }) },
    );
  }

  getStudentFingerprints(
    student: number,
  ): Observable<Paginated<StudentFingerprint>> {
    return this.http.get<Paginated<StudentFingerprint>>(
      `${this.root}/fingerprints`,
      { params: toParams({ student, page_size: 20 }) },
    );
  }

  /** Errors such as "Not enough good captures" are shown in the dialog. */
  enrollFingerprint(
    payload: EnrollFingerprintPayload,
  ): Observable<StudentFingerprint> {
    return this.http.post<StudentFingerprint>(
      `${this.root}/fingerprints`,
      payload,
      SILENT,
    );
  }

  deleteFingerprint(id: number): Observable<{ message: string }> {
    return this.http.delete<{ message: string }>(
      `${this.root}/fingerprints/${id}`,
    );
  }

  /* ---------- Roll calls ---------- */

  getRollCalls(
    query: RollCallListQuery = {},
  ): Observable<Paginated<NightRollCall>> {
    return this.http.get<Paginated<NightRollCall>>(`${this.root}/roll-calls`, {
      params: toParams(query),
    });
  }

  /** `date` defaults to tonight on the server. */
  openRollCall(hostelId: number, date?: string): Observable<NightRollCall> {
    return this.http.post<NightRollCall>(`${this.root}/roll-calls`, {
      hostel_id: hostelId,
      ...(date ? { date } : {}),
    });
  }

  getRollCall(id: number): Observable<NightRollCall> {
    return this.http.get<NightRollCall>(`${this.root}/roll-calls/${id}`);
  }

  getRollCallStudents(
    id: number,
    query: RollCallStudentsQuery = {},
  ): Observable<RollCallStudents> {
    return this.http.get<RollCallStudents>(
      `${this.root}/roll-calls/${id}/students`,
      { params: toParams(query) },
    );
  }

  /** A 400 ("not recognised", "not configured") is shown on the scan panel. */
  scan(
    id: number,
    sample: string,
    sampleFormat: SampleFormat,
  ): Observable<ScanResult> {
    return this.http.post<ScanResult>(
      `${this.root}/roll-calls/${id}/scan`,
      { sample, sample_format: sampleFormat },
      SILENT,
    );
  }

  manualMark(
    id: number,
    payload: ManualMarkPayload,
  ): Observable<RollCallEntry> {
    return this.http.post<RollCallEntry>(
      `${this.root}/roll-calls/${id}/manual-mark`,
      payload,
    );
  }

  closeRollCall(id: number): Observable<NightRollCall> {
    return this.http.post<NightRollCall>(
      `${this.root}/roll-calls/${id}/close`,
      {},
    );
  }

  reopenRollCall(id: number): Observable<NightRollCall> {
    return this.http.post<NightRollCall>(
      `${this.root}/roll-calls/${id}/reopen`,
      {},
    );
  }

  /* ---------- Reports ---------- */

  getAbsentees(query: AbsenteeQuery = {}): Observable<AbsenteeReport> {
    return this.http.get<AbsenteeReport>(`${this.root}/reports/absentees`, {
      params: toParams(query),
    });
  }

  getStudentHistory(
    query: HistoryQuery = {},
  ): Observable<Paginated<StudentRollCallHistoryRow>> {
    return this.http.get<Paginated<StudentRollCallHistoryRow>>(
      `${this.root}/reports/history`,
      { params: toParams(query) },
    );
  }
}

/** Drops empty values so the backend never receives `hostel=` or `page=0`. */
function toParams(query: object): HttpParams {
  let params = new HttpParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '') {
      continue;
    }
    params = params.set(key, String(value));
  }
  return params;
}
