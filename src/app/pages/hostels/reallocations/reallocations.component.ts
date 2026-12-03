import { CommonModule } from '@angular/common';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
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
  of,
  switchMap,
} from 'rxjs';
import { apiErrorMessage } from '../../../core/api-error';
import { APP_PERMISSIONS } from '../../../constants/permissions.constants';
import { NotificationService } from '../../../services/notification.service';
import { PermissionService } from '../../../services/permission.service';
import { studentRefLabel } from '../../../services/student-lookup.service';
import { AppPaginationComponent } from '../../../widgets/app-pagination/app-pagination.component';
import { ButtonComponent } from '../../../widgets/button/button.component';
import { SearchInputComponent } from '../../../widgets/search-input/search-input.component';
import {
  StatusIndicatorComponent,
  StatusTone,
} from '../../../widgets/status-indicator/status-indicator.component';
import { formatDateTime } from '../../roll-call/roll-call.utils';
import { BedPickerComponent } from '../allocations/bed-picker/bed-picker.component';
import { HostelApiService } from '../hostel-api.service';
import {
  BedLocation,
  Hall,
  ReallocationRequest,
  ReallocationStatus,
} from '../hostel-api.types';

const PAGE_SIZE = 15;

const STATUS_LABELS: Record<ReallocationStatus, string> = {
  pending: 'Pending',
  approved: 'Approved',
  rejected: 'Rejected',
  cancelled: 'Cancelled',
};

const STATUS_TONES: Record<ReallocationStatus, StatusTone> = {
  pending: 'pending',
  approved: 'admitted',
  rejected: 'rejected',
  cancelled: 'neutral',
};

export function bedLocationLabel(place: BedLocation | null): string {
  return place
    ? `${place.hostel_name} · Room ${place.room_number} · Bed ${place.bed_number}`
    : '—';
}

/** What the student asked for; any part may be missing. */
export function preferenceLabel(request: ReallocationRequest): string {
  const room = request.room?.room_number ?? request.room_number;
  const bed = request.bed?.bed_number ?? request.bed_number;
  const out = [
    request.hostel?.name,
    room ? `Room ${room}` : null,
    bed ? `Bed ${bed}` : null,
  ].filter(Boolean);
  return out.length ? out.join(' · ') : 'Any bed';
}

/**
 * Students asking to move. Approve gives them a bed (staff's pick, else the
 * one they asked for, else a free bed in the room they asked for); reject
 * needs a note, which the student sees.
 */
@Component({
  selector: 'app-reallocations',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterModule,
    DialogModule,
    SelectModule,
    TableModule,
    AppPaginationComponent,
    ButtonComponent,
    SearchInputComponent,
    StatusIndicatorComponent,
    BedPickerComponent,
  ],
  templateUrl: './reallocations.component.html',
  styleUrl: './reallocations.component.scss',
})
export class ReallocationsComponent {
  private readonly api = inject(HostelApiService);
  private readonly notification = inject(NotificationService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly reload$ = new Subject<void>();
  private readonly keyword$ = new Subject<string>();

  readonly canManage = inject(PermissionService).has(
    APP_PERMISSIONS.MANAGE_HOSTELS,
  );
  readonly pageSize = PAGE_SIZE;
  readonly studentRefLabel = studentRefLabel;
  readonly bedLocationLabel = bedLocationLabel;
  readonly preferenceLabel = preferenceLabel;
  readonly formatDateTime = formatDateTime;
  readonly statusLabels: Record<string, string> = STATUS_LABELS;
  readonly statusTabs: ReallocationStatus[] = [
    'pending',
    'approved',
    'rejected',
    'cancelled',
  ];

  readonly status = signal<ReallocationStatus>('pending');
  readonly keyword = signal('');
  readonly halls = signal<Hall[]>([]);
  readonly hallOptions = signal<{ label: string; value: number | null }[]>([]);
  filterHall: number | null = null;

  readonly requests = signal<ReallocationRequest[]>([]);
  readonly total = signal(0);
  readonly first = signal(0);
  readonly loading = signal(true);

  /* Approve / reject */
  readonly target = signal<ReallocationRequest | null>(null);
  readonly mode = signal<'approve' | 'reject'>('approve');
  readonly saving = signal(false);
  readonly dialogError = signal<string | null>(null);
  readonly pickerReset = signal(0);
  pickedBed: number | null = null;
  note = '';

  constructor() {
    this.api
      .listHalls()
      .pipe(
        catchError(() => of([])),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((halls) => {
        this.halls.set(halls);
        this.hallOptions.set([
          { label: 'All halls', value: null },
          ...halls.map((h) => ({ label: h.name, value: h.id })),
        ]);
      });

    this.reload$
      .pipe(
        switchMap(() => {
          this.loading.set(true);
          return this.api
            .listReallocations({
              status: this.status(),
              hostel: this.filterHall ?? undefined,
              keyword: this.keyword().trim() || undefined,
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
        this.requests.set(page?.data ?? []);
        this.total.set(page?.total ?? 0);
      });

    this.keyword$
      .pipe(
        debounceTime(400),
        distinctUntilChanged(),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => this.resetToFirstPage());

    this.reload$.next();
  }

  toneOf(request: ReallocationRequest): StatusTone {
    return STATUS_TONES[request.status] ?? 'neutral';
  }

  setStatus(status: ReallocationStatus): void {
    if (status !== this.status()) {
      this.status.set(status);
      this.resetToFirstPage();
    }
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

  open(request: ReallocationRequest, mode: 'approve' | 'reject'): void {
    this.mode.set(mode);
    this.note = '';
    this.pickedBed = null;
    this.dialogError.set(null);
    this.pickerReset.update((n) => n + 1);
    this.target.set(request);
  }

  close(): void {
    if (!this.saving()) {
      this.target.set(null);
    }
  }

  /** With no room named by the student, staff must pick the bed. */
  get needsBed(): boolean {
    const t = this.target();
    return !!t && !t.room && !t.bed && !t.room_number;
  }

  get valid(): boolean {
    return this.mode() === 'reject'
      ? this.note.trim().length > 0
      : !this.needsBed || this.pickedBed !== null;
  }

  submit(): void {
    const t = this.target();
    if (!t || !this.valid || this.saving()) {
      return;
    }
    const note = this.note.trim();
    const request =
      this.mode() === 'approve'
        ? this.api.approveReallocation(t.id, this.pickedBed, note)
        : this.api.rejectReallocation(t.id, note);

    this.saving.set(true);
    this.dialogError.set(null);
    request
      .pipe(
        finalize(() => this.saving.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (done) => {
          this.notification.success(
            done.status === 'approved'
              ? `${studentRefLabel(done.student)} moved to ${bedLocationLabel(done.allocated)}.`
              : 'Request rejected.',
          );
          this.target.set(null);
          this.reload$.next();
        },
        // e.g. bed taken, other-gender hall, no room named.
        error: (error) => this.dialogError.set(apiErrorMessage(error)),
      });
  }

  private resetToFirstPage(): void {
    this.first.set(0);
    this.reload$.next();
  }
}
