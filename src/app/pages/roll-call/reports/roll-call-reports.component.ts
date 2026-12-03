import { CommonModule } from '@angular/common';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import {
  AutoCompleteCompleteEvent,
  AutoCompleteModule,
  AutoCompleteSelectEvent,
} from 'primeng/autocomplete';
import { PaginatorState } from 'primeng/paginator';
import { SelectModule } from 'primeng/select';
import { TableModule } from 'primeng/table';
import {
  Observable,
  Subject,
  catchError,
  finalize,
  of,
  switchMap,
  tap,
} from 'rxjs';
import { AppPaginationComponent } from '../../../widgets/app-pagination/app-pagination.component';
import { StatusIndicatorComponent } from '../../../widgets/status-indicator/status-indicator.component';
import { StudentLookupService } from '../../../services/student-lookup.service';
import { RollCallApiService } from '../roll-call-api.service';
import {
  AbsenteeRow,
  EntryStatus,
  NightRollCall,
  SimpleHostel,
  SimpleStudent,
  StudentRollCallHistoryRow,
} from '../roll-call-api.types';
import {
  daysAgoIsoDate,
  formatNight,
  formatTime,
  methodLabel,
  statusLabel,
  statusTone,
  studentName,
  toIsoDate,
} from '../roll-call.utils';

type ReportView = 'absentees' | 'nights' | 'history';

const HISTORY_PAGE_SIZE = 20;
/** Enough nights for a term on one screen. */
const NIGHTS_PAGE_SIZE = 120;

interface StudentOption {
  id: number;
  label: string;
}

function toOption(student: SimpleStudent): StudentOption {
  return {
    id: student.id,
    label: `${studentName(student)} · ${student.matriculation_number}`,
  };
}

/** Absentee report, night-by-night summary and one student's history. */
@Component({
  selector: 'app-roll-call-reports',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterModule,
    AutoCompleteModule,
    SelectModule,
    TableModule,
    AppPaginationComponent,
    StatusIndicatorComponent,
  ],
  templateUrl: './roll-call-reports.component.html',
  styleUrl: './roll-call-reports.component.scss',
})
export class RollCallReportsComponent {
  private readonly api = inject(RollCallApiService);
  private readonly studentLookup = inject(StudentLookupService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly load$ = new Subject<void>();

  readonly studentName = studentName;
  readonly formatNight = formatNight;
  readonly formatTime = formatTime;
  readonly statusTone = statusTone;
  readonly statusLabel = statusLabel;
  readonly methodLabel = methodLabel;
  readonly historyPageSize = HISTORY_PAGE_SIZE;

  readonly views: { value: ReportView; label: string }[] = [
    { value: 'absentees', label: 'Absentees' },
    { value: 'nights', label: 'Night by night' },
    { value: 'history', label: 'Student history' },
  ];
  readonly historyStatusOptions = [
    { label: 'All marks', value: null },
    { label: 'Present', value: 'present' },
    { label: 'Absent', value: 'absent' },
    { label: 'Excused', value: 'excused' },
  ];

  readonly view = signal<ReportView>('absentees');
  readonly hostels = signal<SimpleHostel[]>([]);
  readonly hostelOptions = signal<{ label: string; value: number | null }[]>(
    [],
  );
  readonly loading = signal(false);

  hostel: number | null = null;
  fromDate = daysAgoIsoDate(30);
  toDate = toIsoDate(new Date());

  readonly absentees = signal<AbsenteeRow[]>([]);
  readonly nights = signal<NightRollCall[]>([]);

  readonly history = signal<StudentRollCallHistoryRow[]>([]);
  readonly historyTotal = signal(0);
  readonly historyFirst = signal(0);
  readonly studentSuggestions = signal<StudentOption[]>([]);
  student: StudentOption | null = null;
  historyStatus: EntryStatus | null = null;

  constructor() {
    const params = this.route.snapshot.queryParamMap;
    const view = params.get('view') as ReportView | null;
    if (view && this.views.some((v) => v.value === view)) {
      this.view.set(view);
    }
    const studentId = Number(params.get('student'));
    if (studentId > 0) {
      // The name is filled in from the first history row.
      this.student = { id: studentId, label: `Student #${studentId}` };
      this.view.set('history');
    }

    this.api
      .getHostels()
      .pipe(
        catchError(() => of([])),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((halls) => {
        this.hostels.set(halls);
        this.hostelOptions.set([
          { label: 'All halls', value: null },
          ...halls.map((h) => ({ label: h.name, value: h.id })),
        ]);
      });

    this.load$
      .pipe(
        switchMap(() => {
          this.loading.set(true);
          return this.request().pipe(
            catchError(() => of(undefined)),
            finalize(() => this.loading.set(false)),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe();

    this.load$.next();
  }

  setView(view: ReportView): void {
    if (this.view() === view) {
      return;
    }
    this.view.set(view);
    this.syncUrl();
    this.load$.next();
  }

  onFiltersChange(): void {
    this.historyFirst.set(0);
    this.load$.next();
  }

  /** From an absentee row straight to that student's record. */
  showHistory(student: SimpleStudent): void {
    this.student = toOption(student);
    this.historyStatus = null;
    this.historyFirst.set(0);
    this.view.set('history');
    this.syncUrl();
    this.load$.next();
  }

  searchStudents(event: AutoCompleteCompleteEvent): void {
    const term = event.query.trim();
    if (term.length < 2) {
      this.studentSuggestions.set([]);
      return;
    }
    this.studentLookup
      .search(term)
      .pipe(
        catchError(() => of([])),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((students) =>
        this.studentSuggestions.set(students.map(toOption)),
      );
  }

  onStudentSelect(event: AutoCompleteSelectEvent): void {
    this.student = event.value as StudentOption;
    this.historyFirst.set(0);
    this.syncUrl();
    this.load$.next();
  }

  onHistoryPage(event: PaginatorState): void {
    this.historyFirst.set(event.first ?? 0);
    this.load$.next();
  }

  /** Present out of those expected to sleep in: excused students don't count. */
  attendanceRate(night: NightRollCall): number {
    const due = night.expected_count - (night.excused_count ?? 0);
    return due > 0 ? Math.min(1, night.present_count / due) : 0;
  }

  private request(): Observable<unknown> {
    const range = {
      from_date: this.fromDate || undefined,
      to_date: this.toDate || undefined,
    };
    const hostel = this.hostel ?? undefined;

    switch (this.view()) {
      case 'absentees':
        return this.api.getAbsentees({ hostel, ...range }).pipe(
          tap((report) => {
            this.absentees.set(report.students ?? []);
          }),
        );
      case 'nights':
        return this.api
          .getRollCalls({ hostel, ...range, page_size: NIGHTS_PAGE_SIZE })
          .pipe(
            tap((page) => {
              this.nights.set(page.data ?? []);
            }),
          );
      case 'history': {
        const student = this.student;
        if (!student) {
          this.history.set([]);
          this.historyTotal.set(0);
          return of(undefined);
        }
        return this.api
          .getStudentHistory({
            student: student.id,
            status: this.historyStatus ?? undefined,
            ...range,
            page: Math.floor(this.historyFirst() / HISTORY_PAGE_SIZE) + 1,
            page_size: HISTORY_PAGE_SIZE,
          })
          .pipe(
            tap((page) => {
              const rows = page.data ?? [];
              this.history.set(rows);
              this.historyTotal.set(page.total ?? 0);
              if (rows[0] && this.student?.id === student.id) {
                this.student = toOption(rows[0].student);
              }
            }),
          );
      }
    }
  }

  private syncUrl(): void {
    const view = this.view();
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        view,
        student: view === 'history' ? (this.student?.id ?? null) : null,
      },
      replaceUrl: true,
    });
  }
}
