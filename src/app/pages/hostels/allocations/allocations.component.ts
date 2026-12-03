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
  of,
  switchMap,
} from 'rxjs';
import { APP_PERMISSIONS } from '../../../constants/permissions.constants';
import { PermissionService } from '../../../services/permission.service';
import { SearchInputComponent } from '../../../widgets/search-input/search-input.component';
import { NotificationService } from '../../../services/notification.service';
import {
  StudentLookupService,
  StudentRef,
  studentRefLabel,
} from '../../../services/student-lookup.service';
import { AppPaginationComponent } from '../../../widgets/app-pagination/app-pagination.component';
import { ButtonComponent } from '../../../widgets/button/button.component';
import { StatusIndicatorComponent } from '../../../widgets/status-indicator/status-indicator.component';
import { HostelApiService } from '../hostel-api.service';
import { Allocation, Hall, Room } from '../hostel-api.types';
import { BedPickerComponent } from './bed-picker/bed-picker.component';

const PAGE_SIZE = 15;

type ActiveFilter = 'active' | 'ended' | 'all';

interface StudentOption {
  id: number;
  label: string;
}

function toOption(student: StudentRef): StudentOption {
  return { id: student.id, label: studentRefLabel(student) };
}

/**
 * Who sleeps where. Allocate one student to a bed, assign several to free
 * beds in a hall at once, move a student to another bed, or end an
 * allocation.
 */
@Component({
  selector: 'app-allocations',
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
    StatusIndicatorComponent,
    BedPickerComponent,
    SearchInputComponent,
  ],
  templateUrl: './allocations.component.html',
  styleUrl: './allocations.component.scss',
})
export class AllocationsComponent {
  private readonly api = inject(HostelApiService);
  private readonly studentLookup = inject(StudentLookupService);
  private readonly notification = inject(NotificationService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly reload$ = new Subject<void>();

  private readonly keyword$ = new Subject<string>();
  readonly canManage = inject(PermissionService).has(
    APP_PERMISSIONS.MANAGE_HOSTELS,
  );
  readonly pageSize = PAGE_SIZE;
  readonly keyword = signal('');
  readonly studentRefLabel = studentRefLabel;

  readonly halls = signal<Hall[]>([]);
  readonly hallOptions = signal<{ label: string; value: number | null }[]>([]);
  readonly filterRooms = signal<Room[]>([]);
  readonly allocations = signal<Allocation[]>([]);
  readonly total = signal(0);
  readonly first = signal(0);
  readonly loading = signal(true);

  filterHall: number | null = null;
  filterRoom: number | null = null;
  filterActive: ActiveFilter = 'active';
  readonly activeOptions: { label: string; value: ActiveFilter }[] = [
    { label: 'Current', value: 'active' },
    { label: 'Vacated', value: 'ended' },
    { label: 'All', value: 'all' },
  ];

  readonly studentSuggestions = signal<StudentOption[]>([]);

  /* Allocate one / move */
  readonly allocateVisible = signal(false);
  readonly moving = signal<Allocation | null>(null);
  readonly saving = signal(false);
  readonly pickerReset = signal(0);
  allocStudent: StudentOption | null = null;
  pickedBed: number | null = null;

  /* Bulk assign */
  readonly bulkVisible = signal(false);
  readonly bulkSaving = signal(false);
  readonly bulkRooms = signal<Room[]>([]);
  bulkHall: number | null = null;
  bulkRoom: number | null = null;
  bulkStudents: StudentOption[] = [];

  /* End / reactivate */
  readonly statusTarget = signal<Allocation | null>(null);
  readonly statusSaving = signal(false);

  constructor() {
    const fromUrl = Number(this.route.snapshot.queryParamMap.get('hostel'));
    if (fromUrl > 0) {
      this.filterHall = fromUrl;
      this.loadFilterRooms();
    }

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
            .listAllocations({
              hostel: this.filterHall ?? undefined,
              room: this.filterRoom ?? undefined,
              keyword: this.keyword().trim(),
              is_active:
                this.filterActive === 'all'
                  ? undefined
                  : this.filterActive === 'active',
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
        this.allocations.set(page?.data ?? []);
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

  /* ---------- Filters ---------- */

  onKeywordChange(term: string): void {
    this.keyword.set(term);
    this.keyword$.next(term.trim());
  }

  onHallFilterChange(): void {
    this.filterRoom = null;
    this.loadFilterRooms();
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { hostel: this.filterHall },
      replaceUrl: true,
    });
    this.resetToFirstPage();
  }

  onFilterChange(): void {
    this.resetToFirstPage();
  }

  onPageChange(event: PaginatorState): void {
    this.first.set(event.first ?? 0);
    this.reload$.next();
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

  /* ---------- Allocate one / move ---------- */

  openAllocate(): void {
    this.moving.set(null);
    this.allocStudent = null;
    this.pickedBed = null;
    this.pickerReset.update((n) => n + 1);
    this.allocateVisible.set(true);
  }

  openMove(allocation: Allocation): void {
    this.moving.set(allocation);
    this.allocStudent = toOption(allocation.student);
    this.pickedBed = null;
    this.pickerReset.update((n) => n + 1);
    this.allocateVisible.set(true);
  }

  closeAllocate(): void {
    if (!this.saving()) {
      this.allocateVisible.set(false);
    }
  }

  get allocateValid(): boolean {
    return this.pickedBed !== null && this.allocStudent?.id != null;
  }

  saveAllocate(): void {
    const bed = this.pickedBed;
    const student = this.allocStudent;
    if (bed === null || !student?.id || this.saving()) {
      return;
    }
    const moving = this.moving();
    const request = moving
      ? this.api.updateAllocation(moving.id, { bed_id: bed })
      : this.api.allocate(student.id, bed);

    this.saving.set(true);
    request
      .pipe(
        finalize(() => this.saving.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (allocation) => {
          this.notification.success(
            `${studentRefLabel(allocation.student)} ${moving ? 'moved to' : 'allocated'} room ${allocation.room_number}, bed ${allocation.bed_number}.`,
          );
          this.allocateVisible.set(false);
          this.reload$.next();
        },
        // e.g. bed occupied, student already allocated: shown by the interceptor.
        error: () => undefined,
      });
  }

  /* ---------- Bulk assign ---------- */

  openBulk(): void {
    this.bulkHall = this.filterHall;
    this.bulkRoom = null;
    this.bulkStudents = [];
    this.bulkRooms.set([]);
    if (this.bulkHall !== null) {
      this.loadBulkRooms();
    }
    this.bulkVisible.set(true);
  }

  closeBulk(): void {
    if (!this.bulkSaving()) {
      this.bulkVisible.set(false);
    }
  }

  onBulkHallChange(): void {
    this.bulkRoom = null;
    this.loadBulkRooms();
  }

  get bulkValid(): boolean {
    return this.bulkHall !== null && this.bulkStudents.length > 0;
  }

  saveBulk(): void {
    if (!this.bulkValid || this.bulkHall === null || this.bulkSaving()) {
      return;
    }
    const count = this.bulkStudents.length;
    this.bulkSaving.set(true);
    this.api
      .assignStudents(this.bulkHall, {
        student_ids: this.bulkStudents.map((s) => s.id),
        ...(this.bulkRoom !== null ? { room_id: this.bulkRoom } : {}),
      })
      .pipe(
        finalize(() => this.bulkSaving.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: () => {
          this.notification.success(
            `${count} ${count === 1 ? 'student' : 'students'} assigned.`,
          );
          this.bulkVisible.set(false);
          this.resetToFirstPage();
        },
        // All or nothing: if there aren't enough free beds, nobody moves.
        error: () => undefined,
      });
  }

  roomOptionLabel(room: Room): string {
    return `Room ${room.room_number} · ${room.available_beds} free`;
  }

  /* ---------- End / reactivate ---------- */

  askToggle(allocation: Allocation): void {
    this.statusTarget.set(allocation);
  }

  cancelToggle(): void {
    if (!this.statusSaving()) {
      this.statusTarget.set(null);
    }
  }

  confirmToggle(): void {
    const target = this.statusTarget();
    if (!target || this.statusSaving()) {
      return;
    }
    this.statusSaving.set(true);
    this.api
      .updateAllocation(target.id, { is_active: !target.is_active })
      .pipe(
        finalize(() => this.statusSaving.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: () => {
          this.notification.success(
            target.is_active ? 'Bed vacated.' : 'Allocation restored.',
          );
          this.statusTarget.set(null);
          this.reload$.next();
        },
        error: () => undefined,
      });
  }

  private resetToFirstPage(): void {
    this.first.set(0);
    this.reload$.next();
  }

  private loadFilterRooms(): void {
    if (this.filterHall === null) {
      this.filterRooms.set([]);
      return;
    }
    this.api
      .listRooms(this.filterHall)
      .pipe(
        catchError(() => of([])),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((rooms) => this.filterRooms.set(rooms));
  }

  private loadBulkRooms(): void {
    if (this.bulkHall === null) {
      this.bulkRooms.set([]);
      return;
    }
    this.api
      .listRooms(this.bulkHall)
      .pipe(
        catchError(() => of([])),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((rooms) =>
        this.bulkRooms.set(rooms.filter((r) => r.available_beds > 0)),
      );
  }
}
