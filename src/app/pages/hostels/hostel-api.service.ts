import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  AddBedsPayload,
  Allocation,
  AllocationQuery,
  AssignStudentsPayload,
  BedQuery,
  CreateRoomPayload,
  Hall,
  HostelBed,
  Paginated,
  Room,
  UpdateAllocationPayload,
} from './hostel-api.types';

interface Message {
  message: string;
}

/**
 * Halls, rooms, beds and allocations under /api/v1/hostels. Components don't
 * build URLs. Two paths are inferred rather than documented in the guide:
 * `GET /hostels/rooms?hostel=` and `DELETE /hostels/{id}` /
 * `DELETE /hostels/rooms/{id}`; adjust them here if the backend differs.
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
        map((res) => (Array.isArray(res) ? res : (res?.data ?? []))),
        map((halls) => [...halls].sort((a, b) => a.name.localeCompare(b.name))),
      );
  }

  getHall(id: number): Observable<Hall> {
    return this.http.get<Hall>(`${this.root}/${id}`);
  }

  createHall(name: string): Observable<Hall> {
    return this.http.post<Hall>(this.root, { name });
  }

  renameHall(id: number, name: string): Observable<Hall> {
    return this.http.patch<Hall>(`${this.root}/${id}`, { name });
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
        map((res) => (Array.isArray(res) ? res : (res?.data ?? []))),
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

  /** Adds or removes beds; removing fails if too many beds are occupied. */
  resizeRoom(id: number, bedCount: number): Observable<Room> {
    return this.http.patch<Room>(`${this.root}/rooms/${id}`, {
      bed_count: bedCount,
    });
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
        map((res) => (Array.isArray(res) ? res : (res?.data ?? []))),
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
