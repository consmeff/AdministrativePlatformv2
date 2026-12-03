import { CommonModule } from '@angular/common';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import {
  AutoCompleteCompleteEvent,
  AutoCompleteModule,
} from 'primeng/autocomplete';
import { DialogModule } from 'primeng/dialog';
import { PaginatorState } from 'primeng/paginator';
import { SelectModule } from 'primeng/select';
import { TableModule } from 'primeng/table';
import {
  Subject,
  catchError,
  debounceTime,
  distinctUntilChanged,
  finalize,
  forkJoin,
  map,
  of,
  switchMap,
} from 'rxjs';
import { apiErrorMessage } from '../../core/api-error';
import { APP_PERMISSIONS } from '../../constants/permissions.constants';
import { NotificationService } from '../../services/notification.service';
import { PermissionService } from '../../services/permission.service';
import {
  StudentLookupService,
  StudentRef,
  studentRefLabel,
} from '../../services/student-lookup.service';
import { AppPaginationComponent } from '../../widgets/app-pagination/app-pagination.component';
import { ButtonComponent } from '../../widgets/button/button.component';
import { SearchInputComponent } from '../../widgets/search-input/search-input.component';
import { StatusIndicatorComponent } from '../../widgets/status-indicator/status-indicator.component';
import { HostelApiService } from '../hostels/hostel-api.service';
import { formatDateTime, formatNight } from '../roll-call/roll-call.utils';
import { Hall } from '../hostels/hostel-api.types';
import { ExeatApiService } from './exeat-api.service';
import { Exeat, ExeatAction, ExeatQuery, ExeatType } from './exeat-api.types';
import {
  EXEAT_TYPE_OPTIONS,
  localInputToIso,
  nightsAway,
  stageLabel,
  stageTone,
} from './exeat.utils';

const PAGE_SIZE = 15;

type Tab = 'inbox' | 'approved' | 'away' | 'overdue' | 'all';

interface TabDef {
  key: Tab;
  label: string;
  query: ExeatQuery;
}

const TABS: TabDef[] = [
  { key: 'inbox', label: 'Inbox', query: { stage: 'pending' } },
  { key: 'approved', label: 'Ready to leave', query: { stage: 'approved' } },
  { key: 'away', label: 'Away now', query: { away_now: true } },
  { key: 'overdue', label: 'Overdue', query: { stage: 'overdue' } },
  { key: 'all', label: 'All', query: {} },
];

const ACTION_COPY: Record<ExeatAction, { title: string; button: string }> = {
  approve: { title: 'Approve exeat', button: 'Approve' },
  reject: { title: 'Reject exeat', button: 'Reject' },
  cancel: { title: 'Cancel exeat', button: 'Cancel exeat' },
  'sign-out': { title: 'Sign out at the gate', button: 'Sign out' },
  'sign-in': { title: 'Sign back in', button: 'Sign in' },
};

interface StudentOption {
  id: number;
  label: string;
}

/**
 * Warden inbox, gate (sign out / away now / sign in) and overdue follow-up
 * in one page. An approved exeat excuses the student from night roll call
 * whether or not the gate signs them out.
 */
@Component({
  selector: 'app-exeats',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterModule,
    AutoCompleteModule,
    DialogModule,
    SelectModule,
    TableModule,
    AppPaginationComponent,
    ButtonComponent,
    SearchInputComponent,
    StatusIndicatorComponent,
  ],
  templateUrl: './exeats.component.html',
  styleUrl: './exeats.component.scss',
})
export class ExeatsComponent {
  private readonly api = inject(ExeatApiService);
  private readonly hostelApi = inject(HostelApiService);
  private readonly studentLookup = inject(StudentLookupService);
  private readonly notification = inject(NotificationService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly reload$ = new Subject<void>();
  private readonly keyword$ = new Subject<string>();

  private readonly permissions = inject(PermissionService);
  readonly canApprove = this.permissions.has(APP_PERMISSIONS.APPROVE_EXEATS);
  readonly canSign =
    this.canApprove || this.permissions.has(APP_PERMISSIONS.SIGN_EXEATS);

  readonly tabs = TABS;
  readonly pageSize = PAGE_SIZE;
  readonly typeOptions = EXEAT_TYPE_OPTIONS;
  readonly studentRefLabel = studentRefLabel;
  readonly stageTone = stageTone;
  readonly stageLabel = stageLabel;
  readonly nightsAway = nightsAway;
  readonly formatDateTime = formatDateTime;
  readonly formatNight = formatNight;
  readonly actionCopy = ACTION_COPY;

  readonly tab = signal<Tab>('inbox');
  readonly counts = signal<Partial<Record<Tab, number>>>({});
  readonly keyword = signal('');
  readonly halls = signal<Hall[]>([]);
  filterHall: number | null = null;
  filterType: ExeatType | null = null;

  readonly exeats = signal<Exeat[]>([]);
  readonly total = signal(0);
  readonly first = signal(0);
  readonly loading = signal(true);

  /* Detail */
  readonly detail = signal<Exeat | null>(null);
  readonly detailLoading = signal(false);

  /* Approve / reject / cancel / sign out / sign in */
  readonly action = signal<{ exeat: Exeat; kind: ExeatAction } | null>(null);
  readonly acting = signal(false);
  readonly actionError = signal<string | null>(null);
  note = '';

  /* File an exeat for a student */
  readonly fileVisible = signal(false);
  readonly filing = signal(false);
  readonly fileError = signal<string | null>(null);
  readonly studentSuggestions = signal<StudentOption[]>([]);
  form = this.emptyForm();

  constructor() {
    const tab = this.route.snapshot.queryParamMap.get('tab') as Tab | null;
    if (tab && TABS.some((t) => t.key === tab)) {
      this.tab.set(tab);
    }

    this.hostelApi
      .listHalls()
      .pipe(
        catchError(() => of([])),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((halls) => this.halls.set(halls));

    this.reload$
      .pipe(
        switchMap(() => {
          this.loading.set(true);
          this.loadCounts();
          return this.api
            .list({
              ...this.filters(),
              ...TABS.find((t) => t.key === this.tab())!.query,
              page: Math.floor(this.first() / PAGE_SIZE) + 1,
              page_size: PAGE_SIZE,
            })
            .pipe(
              catchError(() => of(null)),
              finalize(() => this.loading.set(false)),
            );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((page) => {
        this.exeats.set(page?.data ?? []);
        this.total.set(page?.total ?? 0);
      });

    this.keyword$
      .pipe(
        debounceTime(400),
        distinctUntilChanged(),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => this.resetToFirstPage());

    // `?id=` opens one exeat, e.g. from an excused roll call row.
    this.route.queryParamMap
      .pipe(
        map((params) => Number(params.get('id'))),
        distinctUntilChanged(),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((id) => {
        if (id > 0) {
          this.loadDetail(id);
        } else {
          this.detail.set(null);
        }
      });

    this.reload$.next();
  }

  /* ---------- List ---------- */

  setTab(tab: Tab): void {
    if (tab === this.tab()) {
      return;
    }
    this.tab.set(tab);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { tab },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
    this.resetToFirstPage();
  }

  onKeywordChange(term: string): void {
    this.keyword.set(term);
    this.keyword$.next(term.trim());
  }

  onFilterChange(): void {
    this.resetToFirstPage();
  }

  onPageChange(event: PaginatorState): void {
    this.first.set(event.first ?? 0);
    this.reload$.next();
  }

  /* ---------- Detail ---------- */

  openDetail(exeat: Exeat): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { id: exeat.id },
      queryParamsHandling: 'merge',
    });
  }

  closeDetail(): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { id: null },
      queryParamsHandling: 'merge',
    });
  }

  /* ---------- Actions ---------- */

  /** Which actions this user may take on an exeat in its current stage. */
  actionsFor(exeat: Exeat): ExeatAction[] {
    const out: ExeatAction[] = [];
    if (exeat.stage === 'pending' && this.canApprove) {
      out.push('approve', 'reject');
    }
    if (exeat.stage === 'approved' && this.canSign) {
      out.push('sign-out');
    }
    if (
      ['out', 'overdue', 'expired'].includes(exeat.stage) &&
      !exeat.returned_at &&
      this.canSign
    ) {
      out.push('sign-in');
    }
    if (
      this.canApprove &&
      (exeat.stage === 'pending' ||
        (exeat.stage === 'approved' && !exeat.signed_out_at))
    ) {
      out.push('cancel');
    }
    return out;
  }

  askAction(exeat: Exeat, kind: ExeatAction): void {
    this.note = '';
    this.actionError.set(null);
    this.action.set({ exeat, kind });
  }

  closeAction(): void {
    if (!this.acting()) {
      this.action.set(null);
    }
  }

  get actionValid(): boolean {
    return this.action()?.kind !== 'reject' || this.note.trim().length > 0;
  }

  confirmAction(): void {
    const pending = this.action();
    if (!pending || !this.actionValid || this.acting()) {
      return;
    }
    this.acting.set(true);
    this.actionError.set(null);
    this.api
      .act(pending.exeat.id, pending.kind, this.note.trim())
      .pipe(
        finalize(() => this.acting.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (exeat) => {
          this.notification.success(
            `${studentRefLabel(exeat.student)}: ${stageLabel(exeat.stage).toLowerCase()}.`,
          );
          this.action.set(null);
          if (this.detail()?.id === exeat.id) {
            this.loadDetail(exeat.id);
          }
          this.reload$.next();
        },
        error: (error) => this.actionError.set(apiErrorMessage(error)),
      });
  }

  /* ---------- File an exeat ---------- */

  openFile(): void {
    this.form = this.emptyForm();
    this.fileError.set(null);
    this.fileVisible.set(true);
  }

  closeFile(): void {
    if (!this.filing()) {
      this.fileVisible.set(false);
    }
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
        catchError(() => of([] as StudentRef[])),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((students) =>
        this.studentSuggestions.set(
          students.map((s) => ({ id: s.id, label: studentRefLabel(s) })),
        ),
      );
  }

  get fileValid(): boolean {
    const f = this.form;
    return (
      !!f.student?.id &&
      !!f.reason.trim() &&
      !!f.destination.trim() &&
      !!f.contact_phone.trim() &&
      !!f.depart_at &&
      !!f.return_at &&
      f.return_at > f.depart_at
    );
  }

  submitFile(): void {
    const f = this.form;
    if (!this.fileValid || !f.student || this.filing()) {
      return;
    }
    this.filing.set(true);
    this.fileError.set(null);
    this.api
      .create({
        student_id: f.student.id,
        exeat_type: f.exeat_type,
        reason: f.reason.trim(),
        destination: f.destination.trim(),
        contact_phone: f.contact_phone.trim(),
        guardian_name: f.guardian_name.trim() || undefined,
        guardian_phone: f.guardian_phone.trim() || undefined,
        depart_at: localInputToIso(f.depart_at),
        return_at: localInputToIso(f.return_at),
      })
      .pipe(
        finalize(() => this.filing.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (exeat) => {
          this.notification.success(
            `Exeat filed for ${studentRefLabel(exeat.student)}. It still needs approval.`,
          );
          this.fileVisible.set(false);
          this.reload$.next();
        },
        // e.g. no bed, overlapping exeat, return before departure.
        error: (error) => this.fileError.set(apiErrorMessage(error)),
      });
  }

  /* ---------- Helpers ---------- */

  private filters(): ExeatQuery {
    return {
      hostel: this.filterHall ?? undefined,
      exeat_type: this.filterType ?? undefined,
      keyword: this.keyword().trim() || undefined,
    };
  }

  /** Tab badges; failures just leave the badge off. */
  private loadCounts(): void {
    const tabs = TABS.filter((t) => t.key !== 'all');
    forkJoin(
      tabs.map((t) =>
        this.api.list({ ...this.filters(), ...t.query, page_size: 1 }).pipe(
          map((page) => page.total),
          catchError(() => of(undefined)),
        ),
      ),
    )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((totals) =>
        this.counts.set(
          Object.fromEntries(tabs.map((t, i) => [t.key, totals[i]])),
        ),
      );
  }

  private loadDetail(id: number): void {
    this.detailLoading.set(true);
    this.api
      .get(id)
      .pipe(
        finalize(() => this.detailLoading.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (exeat) => this.detail.set(exeat),
        error: () => this.closeDetail(),
      });
  }

  private resetToFirstPage(): void {
    this.first.set(0);
    this.reload$.next();
  }

  private emptyForm() {
    return {
      student: null as StudentOption | null,
      exeat_type: 'weekend' as ExeatType,
      reason: '',
      destination: '',
      contact_phone: '',
      guardian_name: '',
      guardian_phone: '',
      depart_at: '',
      return_at: '',
    };
  }
}
