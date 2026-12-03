import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../../environments/environment';
import { SKIP_ERROR_TOAST } from '../core/http.interceptor';

/** The student fields pickers need, as the attendance and hostel APIs nest them. */
export interface StudentRef {
  id: number;
  matriculation_number: string;
  first_name: string;
  last_name: string;
  other_names: string | null;
  email: string;
}

interface StudentPage {
  data?: Partial<StudentRef>[];
}

/**
 * Type-ahead student search over /api/v1/students for pickers (roll call
 * history, hostel allocation). Failures, such as no permission to list
 * students, return no suggestions instead of a toast on every keystroke.
 */
@Injectable({
  providedIn: 'root',
})
export class StudentLookupService {
  private readonly http = inject(HttpClient);

  search(term: string): Observable<StudentRef[]> {
    return this.http
      .get<StudentPage>(`${environment.apiURL}/api/v1/students`, {
        params: new HttpParams().set('search', term),
        context: new HttpContext().set(SKIP_ERROR_TOAST, true),
      })
      .pipe(
        map((page) =>
          (page?.data ?? [])
            .filter((s): s is Partial<StudentRef> & { id: number } => !!s.id)
            .map((s) => ({
              id: s.id,
              matriculation_number: s.matriculation_number ?? '',
              first_name: s.first_name ?? '',
              last_name: s.last_name ?? '',
              other_names: s.other_names ?? null,
              email: s.email ?? '',
            })),
        ),
      );
  }
}

export function studentRefLabel(student: StudentRef): string {
  const name = [student.first_name, student.other_names, student.last_name]
    .filter((part) => !!part?.trim())
    .join(' ');
  return student.matriculation_number
    ? `${name} · ${student.matriculation_number}`
    : name;
}
