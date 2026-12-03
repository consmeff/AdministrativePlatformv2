import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, map, of } from 'rxjs';
import { environment } from '../../environments/environment';
import { SKIP_ERROR_TOAST } from '../core/http.interceptor';

export interface AcademicOption {
  id: number;
  name: string;
}

export type AcademicList = 'departments' | 'levels' | 'programs';

/**
 * ASSUMED PATHS: nothing in this app reads departments, levels or programs
 * yet, and the hostel guide doesn't name the list endpoints. Change them here
 * once confirmed. A list that fails to load resolves to `null` so the page
 * can fall back to typed ids.
 */
const PATHS: Record<AcademicList, string> = {
  departments: '/api/v1/setup/departments',
  levels: '/api/v1/setup/levels',
  programs: '/api/v1/setup/programs',
};

type Row = Partial<AcademicOption> & {
  title?: string;
  code?: string;
  level?: string;
};

@Injectable({
  providedIn: 'root',
})
export class AcademicLookupService {
  private readonly http = inject(HttpClient);

  list(kind: AcademicList): Observable<AcademicOption[] | null> {
    return this.http
      .get<{ data?: Row[] } | Row[]>(`${environment.apiURL}${PATHS[kind]}`, {
        params: new HttpParams().set('page_size', 500),
        context: new HttpContext().set(SKIP_ERROR_TOAST, true),
      })
      .pipe(
        map((res) => (Array.isArray(res) ? res : (res?.data ?? []))),
        map((rows) =>
          rows
            .filter((r): r is Row & { id: number } => typeof r.id === 'number')
            .map((r) => ({
              id: r.id,
              name: r.name ?? r.title ?? r.level ?? r.code ?? `#${r.id}`,
            })),
        ),
        catchError(() => of(null)),
      );
  }
}
