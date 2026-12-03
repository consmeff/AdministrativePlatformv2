import { CommonModule } from '@angular/common';
import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { DialogModule } from 'primeng/dialog';
import { PaginatorState } from 'primeng/paginator';
import { SelectModule } from 'primeng/select';
import { TableModule } from 'primeng/table';
import { Subject, catchError, finalize, of, switchMap } from 'rxjs';
import {
  APP_PERMISSIONS,
  ROLL_CALL_TAKE_PERMISSIONS,
} from '../../../constants/permissions.constants';
import { HasPermissionDirective } from '../../../directives/has-permission.directive';
import { NotificationService } from '../../../services/notification.service';
import { AppPaginationComponent } from '../../../widgets/app-pagination/app-pagination.component';
import { ButtonComponent } from '../../../widgets/button/button.component';
import { StatusIndicatorComponent } from '../../../widgets/status-indicator/status-indicator.component';
import { RollCallApiService } from '../roll-call-api.service';
import {
  CurrentDevice,
  NightRollCall,
  SimpleHostel,
} from '../roll-call-api.types';
import {
  apiErrorMessage,
  currentNightDate,
  formatNight,
  formatTime,
} from '../roll-call.utils';
import { StationKeyService } from '../station/station-key.service';

const PAGE_SIZE = 10;

type StationCheck =
  | { kind: 'none' }
  | { kind: 'checking' }
  | { kind: 'ok'; device: CurrentDevice }
  | { kind: 'invalid'; message: string };

/** Every roll call, newest first, and the entry point for tonight's. */
@Component({
  selector: 'app-roll-calls',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterModule,
    TableModule,
    SelectModule,
    DialogModule,
    HasPermissionDirective,
    AppPaginationComponent,
    ButtonComponent,
    StatusIndicatorComponent,
  ],
  templateUrl: './roll-calls.component.html',
  styleUrl: './roll-calls.component.scss',
})
export class RollCallsComponent {
  private readonly api = inject(RollCallApiService);
  private readonly stationKey = inject(StationKeyService);
  private readonly notification = inject(NotificationService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly reload$ = new Subject<void>();

  readonly takePermissions = ROLL_CALL_TAKE_PERMISSIONS;
  readonly managePermission = APP_PERMISSIONS.MANAGE_NIGHT_ROLL_CALL;
  readonly pageSize = PAGE_SIZE;
  readonly formatNight = formatNight;
  readonly formatTime = formatTime;

  readonly hostels = signal<SimpleHostel[]>([]);
  readonly hostelOptions = signal<{ label: string; value: number | null }[]>(
    [],
  );
  readonly rollCalls = signal<NightRollCall[]>([]);
  readonly totalRecords = signal(0);
  readonly first = signal(0);
  readonly loading = signal(true);
  readonly station = signal<StationCheck>({ kind: 'none' });
  readonly stationDevice = computed(() => {
    const station = this.station();
    return station.kind === 'ok' ? station.device : null;
  });
  readonly stationError = computed(() => {
    const station = this.station();
    return station.kind === 'invalid' ? station.message : null;
  });

  selectedHostel: number | null = null;
  openOnly = false;
  fromDate = '';
  toDate = '';

  readonly openDialogVisible = signal(false);
  readonly opening = signal(false);
  openHostel: number | null = null;
  openDate = currentNightDate();

  constructor() {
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

    this.reload$
      .pipe(
        switchMap(() => {
          this.loading.set(true);
          return this.api
            .getRollCalls({
              hostel: this.selectedHostel ?? undefined,
              from_date: this.fromDate || undefined,
              to_date: this.toDate || undefined,
              is_active: this.openOnly || undefined,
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
        this.rollCalls.set(page?.data ?? []);
        this.totalRecords.set(page?.total ?? 0);
      });

    this.checkStation();
    this.reload$.next();
  }

  onFilterChange(): void {
    this.first.set(0);
    this.reload$.next();
  }

  clearDates(): void {
    this.fromDate = '';
    this.toDate = '';
    this.onFilterChange();
  }

  onPageChange(event: PaginatorState): void {
    this.first.set(event.first ?? 0);
    this.reload$.next();
  }

  /** Opens the dialog, pre-filled with this station's hall when there is one. */
  showOpenDialog(): void {
    const station = this.station();
    this.openHostel =
      station.kind === 'ok' ? station.device.hostel.id : this.selectedHostel;
    this.openDate = currentNightDate();
    this.openDialogVisible.set(true);
  }

  closeOpenDialog(): void {
    if (!this.opening()) {
      this.openDialogVisible.set(false);
    }
  }

  confirmOpen(): void {
    if (this.openHostel === null || this.opening()) {
      return;
    }
    this.opening.set(true);
    this.api
      .openRollCall(this.openHostel, this.openDate || undefined)
      .pipe(
        finalize(() => this.opening.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (rollCall) => {
          this.notification.success(
            `Roll call opened for ${rollCall.hostel.name}.`,
          );
          this.openDialogVisible.set(false);
          void this.router.navigate(['/pages/roll-call/sessions', rollCall.id]);
        },
        // The interceptor shows the reason (e.g. already open for that night).
        error: () => undefined,
      });
  }

  openStationRollCall(device: CurrentDevice): void {
    this.openHostel = device.hostel.id;
    this.openDate = currentNightDate();
    this.confirmOpen();
  }

  statusText(rollCall: NightRollCall): string {
    return rollCall.is_open ? 'Open' : 'Closed';
  }

  private checkStation(): void {
    if (!this.stationKey.get()) {
      this.station.set({ kind: 'none' });
      return;
    }
    this.station.set({ kind: 'checking' });
    this.api
      .getCurrentDevice()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (device) => this.station.set({ kind: 'ok', device }),
        error: (error) =>
          this.station.set({
            kind: 'invalid',
            message: apiErrorMessage(
              error,
              'This PC’s station key was not accepted.',
            ),
          }),
      });
  }
}
