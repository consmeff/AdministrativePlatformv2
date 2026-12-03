import { CommonModule } from '@angular/common';
import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { DialogModule } from 'primeng/dialog';
import { TableModule } from 'primeng/table';
import { catchError, finalize, of } from 'rxjs';
import { NotificationService } from '../../../services/notification.service';
import { ButtonComponent } from '../../../widgets/button/button.component';
import { MetricCardComponent } from '../../../widgets/metric-card/metric-card.component';
import { SearchInputComponent } from '../../../widgets/search-input/search-input.component';
import { HostelApiService } from '../hostel-api.service';
import { Hall } from '../hostel-api.types';
import { occupancy } from '../hostel.utils';

/** Every hall with its computed room and bed counts. */
@Component({
  selector: 'app-halls',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterModule,
    DialogModule,
    TableModule,
    ButtonComponent,
    MetricCardComponent,
    SearchInputComponent,
  ],
  templateUrl: './halls.component.html',
  styleUrl: './halls.component.scss',
})
export class HallsComponent {
  private readonly api = inject(HostelApiService);
  private readonly notification = inject(NotificationService);
  private readonly destroyRef = inject(DestroyRef);

  readonly occupancy = occupancy;

  readonly halls = signal<Hall[]>([]);
  readonly loading = signal(true);
  readonly searchTerm = signal('');

  readonly visibleHalls = computed(() => {
    const term = this.searchTerm().trim().toLowerCase();
    return term
      ? this.halls().filter((h) => h.name.toLowerCase().includes(term))
      : this.halls();
  });

  readonly totals = computed(() =>
    this.halls().reduce(
      (sum, h) => ({
        rooms: sum.rooms + (h.number_of_rooms ?? 0),
        beds: sum.beds + (h.total_beds ?? 0),
        occupied: sum.occupied + (h.occupied_beds ?? 0),
        available: sum.available + (h.available_beds ?? 0),
      }),
      { rooms: 0, beds: 0, occupied: 0, available: 0 },
    ),
  );

  /* Create / rename */
  readonly formVisible = signal(false);
  readonly editing = signal<Hall | null>(null);
  readonly saving = signal(false);
  formName = '';

  /* Delete */
  readonly deleteTarget = signal<Hall | null>(null);
  readonly deleting = signal(false);

  constructor() {
    this.load();
  }

  openCreate(): void {
    this.editing.set(null);
    this.formName = '';
    this.formVisible.set(true);
  }

  openRename(hall: Hall): void {
    this.editing.set(hall);
    this.formName = hall.name;
    this.formVisible.set(true);
  }

  closeForm(): void {
    if (!this.saving()) {
      this.formVisible.set(false);
    }
  }

  saveForm(): void {
    const name = this.formName.trim();
    if (!name || this.saving()) {
      return;
    }
    const editing = this.editing();
    const request = editing
      ? this.api.renameHall(editing.id, name)
      : this.api.createHall(name);
    this.saving.set(true);
    request
      .pipe(
        finalize(() => this.saving.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: () => {
          this.notification.success(editing ? 'Hall renamed.' : 'Hall added.');
          this.formVisible.set(false);
          this.load();
        },
        error: () => undefined,
      });
  }

  askDelete(hall: Hall): void {
    this.deleteTarget.set(hall);
  }

  cancelDelete(): void {
    if (!this.deleting()) {
      this.deleteTarget.set(null);
    }
  }

  confirmDelete(): void {
    const hall = this.deleteTarget();
    if (!hall || this.deleting()) {
      return;
    }
    this.deleting.set(true);
    this.api
      .deleteHall(hall.id)
      .pipe(
        finalize(() => this.deleting.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: () => {
          this.notification.success(`${hall.name} deleted.`);
          this.deleteTarget.set(null);
          this.load();
        },
        // e.g. students still allocated; the interceptor shows why.
        error: () => undefined,
      });
  }

  private load(): void {
    this.loading.set(true);
    this.api
      .listHalls()
      .pipe(
        catchError(() => of([])),
        finalize(() => this.loading.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((halls) => this.halls.set(halls));
  }
}
