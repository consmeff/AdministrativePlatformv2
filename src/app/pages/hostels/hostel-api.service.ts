import {
  HttpClient,
  HttpContext,
  HttpParams,
  HttpResponse,
} from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../../../environments/environment';
import { SKIP_ERROR_TOAST } from '../../core/http.interceptor';
import {
  AddBedsPayload,
  Allocation,
  AllocationQuery,
  AllocationUploadResult,
  AssignStudentsPayload,
  BedQuery,
  BedUploadResult,
  CreateRoomPayload,
  Hall,
  HallPayload,
  HostelBed,
  Paginated,
  RandomAssignRequest,
  RandomAssignResult,
  ReallocationQuery,
  ReallocationRequest,
  Room,
  UpdateAllocationPayload,
  UpdateRoomPayload,
} from './hostel-api.types';

interface Message {
  message: string;
}

/** Callers that show the error inline pass this so no toast repeats it. */
const SILENT = { context: new HttpContext().set(SKIP_ERROR_TOAST, true) };

/**
 * Halls, rooms, beds, allocations, uploads, random assignment and
 * reallocation under /api/v1/hostels (angular-hostel-guide.md). Components
 * don't build URLs.
 */
@Injectable({
  providedIn: 'root',
})
export class HostelApiService {
  private readonly http = inject(HttpClient);
  private readonly root = `${environment.apiURL}/api/v1/hostels`;

  /* ---------- Halls ---------- */

  /** Every hall, sorted by name. Accepts a paginated or bare-array response. */
  listHalls(): Observable<Hall[]> {
    return this.http
      .get<Paginated<Hall> | Hall[]>(this.root, {
        params: toParams({ page_size: 200 }),
      })
      .pipe(
        map((res) => unwrap(res)),
        map((halls) => [...halls].sort((a, b) => a.name.localeCompare(b.name))),
      );
  }

  getHall(id: number): Observable<Hall> {
    return this.http.get<Hall>(`${this.root}/${id}`);
  }

  /**
   * `gender`: Male, Female or null (mixed). Setting a gender on a hall that
   * already has residents of the other gender returns 400.
   */
  createHall(payload: HallPayload): Observable<Hall> {
    return this.http.post<Hall>(this.root, payload);
  }

  updateHall(id: number, payload: HallPayload): Observable<Hall> {
    return this.http.patch<Hall>(`${this.root}/${id}`, payload);
  }

  /** Fails with 400 while students are allocated in the hall. */
  deleteHall(id: number): Observable<Message> {
    return this.http.delete<Message>(`${this.root}/${id}`);
  }

  /* ---------- Rooms ---------- */

  listRooms(hostel: number): Observable<Room[]> {
    return this.http
      .get<Paginated<Room> | Room[]>(`${this.root}/rooms`, {
        params: toParams({ hostel, page_size: 500 }),
      })
      .pipe(
        map((res) => unwrap(res)),
        map((rooms) =>
          [...rooms].sort((a, b) =>
            a.room_number.localeCompare(b.room_number, undefined, {
              numeric: true,
            }),
          ),
        ),
      );
  }

  /** Generates beds 1..bed_count. */
  createRoom(payload: CreateRoomPayload): Observable<Room> {
    return this.http.post<Room>(`${this.root}/rooms`, payload);
  }

  /** Rename, or change the bed count (shrinking removes free beds only). */
  updateRoom(id: number, payload: UpdateRoomPayload): Observable<Room> {
    return this.http.patch<Room>(`${this.root}/rooms/${id}`, payload);
  }

  deleteRoom(id: number): Observable<Message> {
    return this.http.delete<Message>(`${this.root}/rooms/${id}`);
  }

  /* ---------- Beds ---------- */

  listBeds(query: BedQuery): Observable<HostelBed[]> {
    return this.http
      .get<Paginated<HostelBed> | HostelBed[]>(`${this.root}/beds`, {
        params: toParams({ page_size: 200, ...query }),
      })
      .pipe(
        map((res) => unwrap(res)),
        map((beds) =>
          [...beds].sort((a, b) =>
            a.bed_number.localeCompare(b.bed_number, undefined, {
              numeric: true,
            }),
          ),
        ),
      );
  }

  addBeds(roomId: number, payload: AddBedsPayload): Observable<Room> {
    return this.http.post<Room>(`${this.root}/rooms/${roomId}/beds`, payload);
  }

  updateBed(
    id: number,
    payload: Partial<Pick<HostelBed, 'bed_number' | 'is_available'>>,
  ): Observable<HostelBed> {
    return this.http.patch<HostelBed>(`${this.root}/beds/${id}`, payload);
  }

  /** Fails if the bed is occupied. */
  deleteBed(id: number): Observable<Message> {
    return this.http.delete<Message>(`${this.root}/beds/${id}`);
  }

  /* ---------- Uploads ---------- */

  /** Errors are shown on the upload page, not as a toast. */
  uploadBeds(file: File, dryRun: boolean): Observable<BedUploadResult> {
    return this.http.post<BedUploadResult>(
      `${this.root}/beds/upload`,
      uploadForm(file, { dry_run: dryRun }),
      SILENT,
    );
  }

  downloadBedTemplate(): Observable<HttpResponse<Blob>> {
    return this.http.get(`${this.root}/beds/upload-template`, {
      observe: 'response',
      responseType: 'blob',
    });
  }

  uploadAllocations(
    file: File,
    dryRun: boolean,
    replaceExisting: boolean,
  ): Observable<AllocationUploadResult> {
    return this.http.post<AllocationUploadResult>(
      `${this.root}/allocations/upload`,
      uploadForm(file, {
        dry_run: dryRun,
        replace_existing: replaceExisting,
      }),
      SILENT,
    );
  }

  downloadAllocationTemplate(): Observable<HttpResponse<Blob>> {
    return this.http.get(`${this.root}/allocations/upload-template`, {
      observe: 'response',
      responseType: 'blob',
    });
  }

  /* ---------- Allocations ---------- */

  listAllocations(
    query: AllocationQuery = {},
  ): Observable<Paginated<Allocation>> {
    return this.http.get<Paginated<Allocation>>(`${this.root}/allocations`, {
      params: toParams(query),
    });
  }

  allocate(studentId: number, bedId: number): Observable<Allocation> {
    return this.http.post<Allocation>(`${this.root}/allocations`, {
      student_id: studentId,
      bed_id: bedId,
    });
  }

  updateAllocation(
    id: number,
    payload: UpdateAllocationPayload,
  ): Observable<Allocation> {
    return this.http.patch<Allocation>(
      `${this.root}/allocations/${id}`,
      payload,
    );
  }

  /** Each student gets a different free bed, or nobody is assigned. */
  assignStudents(hallId: number, payload: AssignStudentsPayload) {
    return this.http.post<unknown>(
      `${this.root}/${hallId}/assign-students`,
      payload,
    );
  }

  /**
   * Preview with `dry_run: true`; commit with `dry_run: false` and the
   * preview's `seed` to save exactly what was previewed. Errors are shown on
   * the page.
   */
  randomAssign(body: RandomAssignRequest): Observable<RandomAssignResult> {
    return this.http.post<RandomAssignResult>(
      `${this.root}/allocations/random`,
      body,
      SILENT,
    );
  }

  /* ---------- Reallocation ---------- */

  listReallocations(
    query: ReallocationQuery = {},
  ): Observable<Paginated<ReallocationRequest>> {
    return this.http.get<Paginated<ReallocationRequest>>(
      `${this.root}/reallocation-requests`,
      { params: toParams(query) },
    );
  }

  /**
   * The server picks the bed: `bedId`, else the bed the student asked for,
   * else the first free bed in the room they asked for.
   */
  approveReallocation(
    id: number,
    bedId: number | null,
    note: string,
  ): Observable<ReallocationRequest> {
    return this.http.post<ReallocationRequest>(
      `${this.root}/reallocation-requests/${id}/approve`,
      {
        ...(bedId !== null ? { bed_id: bedId } : {}),
        ...(note ? { note } : {}),
      },
      SILENT,
    );
  }

  /** The note is required and shown to the student. */
  rejectReallocation(
    id: number,
    note: string,
  ): Observable<ReallocationRequest> {
    return this.http.post<ReallocationRequest>(
      `${this.root}/reallocation-requests/${id}/reject`,
      { note },
      SILENT,
    );
  }
}

function unwrap<T>(res: Paginated<T> | T[] | null): T[] {
  return Array.isArray(res) ? res : (res?.data ?? []);
}

function uploadForm(file: File, flags: Record<string, boolean>): FormData {
  const form = new FormData();
  form.append('file', file);
  for (const [key, value] of Object.entries(flags)) {
    form.append(key, String(value));
  }
  return form;
}

/** Drops empty values so the backend never receives `room=` or `page=0`. */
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
