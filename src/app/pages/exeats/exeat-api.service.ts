import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { SKIP_ERROR_TOAST } from '../../core/http.interceptor';
import {
  CreateExeat,
  Exeat,
  ExeatAction,
  ExeatQuery,
  Paginated,
} from './exeat-api.types';

/** Actions and filing show their errors inline, so no toast. */
const SILENT = { context: new HttpContext().set(SKIP_ERROR_TOAST, true) };

/** Staff and gate endpoints under /api/v1/exeats (hostel guide §8.3). */
@Injectable({
  providedIn: 'root',
})
export class ExeatApiService {
  private readonly http = inject(HttpClient);
  private readonly root = `${environment.apiURL}/api/v1/exeats`;

  list(query: ExeatQuery = {}): Observable<Paginated<Exeat>> {
    let params = new HttpParams();
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== null && value !== '') {
        params = params.set(key, String(value));
      }
    }
    return this.http.get<Paginated<Exeat>>(this.root, { params });
  }

  /** Adds `nights_excused`. */
  get(id: number): Observable<Exeat> {
    return this.http.get<Exeat>(`${this.root}/${id}`);
  }

  create(body: CreateExeat): Observable<Exeat> {
    return this.http.post<Exeat>(this.root, body, SILENT);
  }

  /**
   * approve `{ note? }`, reject `{ note }` (required); cancel, sign-out and
   * sign-in take no body.
   */
  act(id: number, action: ExeatAction, note = ''): Observable<Exeat> {
    const body =
      action === 'reject' || (action === 'approve' && note) ? { note } : {};
    return this.http.post<Exeat>(`${this.root}/${id}/${action}`, body, SILENT);
  }
}
