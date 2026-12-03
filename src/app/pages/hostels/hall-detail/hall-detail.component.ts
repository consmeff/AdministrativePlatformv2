import { CommonModule } from '@angular/common';
import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { DialogModule } from 'primeng/dialog';
import { TableModule } from 'primeng/table';
import { Observable, catchError, finalize, of } from 'rxjs';
import { APP_PERMISSIONS } from '../../../constants/permissions.constants';
import { NotificationService } from '../../../services/notification.service';
import { PermissionService } from '../../../services/permission.service';
import { ButtonComponent } from '../../../widgets/button/button.component';
import { SearchInputComponent } from '../../../widgets/search-input/search-input.component';
import { StatusIndicatorComponent } from '../../../widgets/status-indicator/status-indicator.component';
import { HostelApiService } from '../hostel-api.service';
import { Hall, HostelBed, Room } from '../hostel-api.types';
import { genderLabel, occupancy } from '../hostel.utils';

type RoomDialog = 'create' | 'resize' | 'delete' | 'beds';

/** One hall's rooms, and the beds of each room. */
@Component({
  selector: 'app-hall-detail',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterModule,
    DialogModule,
    TableModule,
    ButtonComponent,
    SearchInputComponent,
    StatusIndicatorComponent,
  ],
  templateUrl: './hall-detail.component.html',
  styleUrl: './hall-detail.component.scss',
})
export class HallDetailComponent {
  private readonly api = inject(HostelApiService);
  private readonly notification = inject(NotificationService);
  private readonly destroyRef = inject(DestroyRef);

  readonly hallId = Number(inject(ActivatedRoute).snapshot.paramMap.get('id'));
  readonly occupancy = occupancy;
  readonly genderLabel = genderLabel;
  readonly canManage = inject(PermissionService).has(
    APP_PERMISSIONS.MANAGE_HOSTELS,
  );

  readonly hall = signal<Hall | null>(null);
  readonly rooms = signal<Room[]>([]);
  readonly loading = signal(true);
  readonly searchTerm = signal('');

  readonly visibleRooms = computed(() => {
    const term = this.searchTerm().trim().toLowerCase();
    return term
      ? this.rooms().filter((r) => r.room_number.toLowerCase().includes(term))
      : this.rooms();
  });

  /* Room dialogs */
  readonly dialog = signal<RoomDialog | null>(null);
  readonly target = signal<Room | null>(null);
  readonly saving = signal(false);
  formRoomNumber = '';
  formBedCount = 4;

  /* Beds of `target` */
  readonly beds = signal<HostelBed[]>([]);
  readonly bedsLoading = signal(false);
  readonly bedBusy = signal<number | null>(null);
  readonly confirmDeleteBed = signal<number | null>(null);
  readonly renamingBed = signal<number | null>(null);
  renameValue = '';
  addMode: 'count' | 'named' = 'count';
  addCount = 1;
  addBedNumber = '';
  readonly adding = signal(false);

  constructor() {
    this.loadHall();
    this.loadRooms();
  }

  /* ---------- Rooms ---------- */

  openCreate(): void {
    this.target.set(null);
    this.formRoomNumber = '';
    this.formBedCount = 4;
    this.dialog.set('create');
  }

  openResize(room: Room): void {
    this.target.set(room);
    this.formRoomNumber = room.room_number;
    this.formBedCount = room.bed_count;
    this.dialog.set('resize');
  }

  askDelete(room: Room): void {
    this.target.set(room);
    this.dialog.set('delete');
  }

  openBeds(room: Room): void {
    this.target.set(room);
    this.confirmDeleteBed.set(null);
    this.renamingBed.set(null);
    this.addMode = 'count';
    this.addCount = 1;
    this.addBedNumber = '';
    this.dialog.set('beds');
    this.loadBeds();
  }

  closeDialog(): void {
    if (!this.saving() && !this.adding()) {
      this.dialog.set(null);
    }
  }

  get createValid(): boolean {
    return (
      this.formRoomNumber.trim().length > 0 &&
      Number.isInteger(this.formBedCount) &&
      this.formBedCount >= 1
    );
  }

  saveCreate(): void {
    if (!this.createValid || this.saving()) {
      return;
    }
    this.run(
      this.api.createRoom({
        hostel: this.hallId,
        room_number: this.formRoomNumber.trim(),
        bed_count: this.formBedCount,
      }),
      `Room ${this.formRoomNumber.trim()} added.`,
    );
  }

  get editChanged(): boolean {
    const room = this.target();
    if (!room) {
      return false;
    }
    const number = this.formRoomNumber.trim();
    return (
      (number.length > 0 && number !== room.room_number) ||
      (Number.isInteger(this.formBedCount) &&
        this.formBedCount >= 0 &&
        this.formBedCount !== room.bed_count)
    );
  }

  saveResize(): void {
    const room = this.target();
    if (!room || this.saving() || !this.editChanged) {
      return;
    }
    const number = this.formRoomNumber.trim();
    this.run(
      this.api.updateRoom(room.id, {
        ...(number && number !== room.room_number
          ? { room_number: number }
          : {}),
        ...(this.formBedCount !== room.bed_count
          ? { bed_count: this.formBedCount }
          : {}),
      }),
      `Room ${number || room.room_number} updated.`,
    );
  }

  confirmDelete(): void {
    const room = this.target();
    if (!room || this.saving()) {
      return;
    }
    this.run(this.api.deleteRoom(room.id), `Room ${room.room_number} deleted.`);
  }

  /* ---------- Beds ---------- */

  toggleService(bed: HostelBed): void {
    this.bedAction(
      bed,
      this.api.updateBed(bed.id, { is_available: !bed.is_available }),
      bed.is_available
        ? `Bed ${bed.bed_number} taken out of service.`
        : `Bed ${bed.bed_number} back in service.`,
    );
  }

  startRename(bed: HostelBed): void {
    this.renamingBed.set(bed.id);
    this.renameValue = bed.bed_number;
  }

  cancelRename(): void {
    this.renamingBed.set(null);
  }

  saveRename(bed: HostelBed): void {
    const value = this.renameValue.trim();
    if (!value || value === bed.bed_number) {
      this.renamingBed.set(null);
      return;
    }
    this.bedAction(
      bed,
      this.api.updateBed(bed.id, { bed_number: value }),
      `Bed renamed to ${value}.`,
    );
  }

  deleteBed(bed: HostelBed): void {
    this.bedAction(
      bed,
      this.api.deleteBed(bed.id),
      `Bed ${bed.bed_number} deleted.`,
    );
  }

  get addValid(): boolean {
    return this.addMode === 'count'
      ? Number.isInteger(this.addCount) && this.addCount >= 1
      : this.addBedNumber.trim().length > 0;
  }

  addBeds(): void {
    const room = this.target();
    if (!room || !this.addValid || this.adding()) {
      return;
    }
    this.adding.set(true);
    this.api
      .addBeds(
        room.id,
        this.addMode === 'count'
          ? { count: this.addCount }
          : { bed_number: this.addBedNumber.trim() },
      )
      .pipe(
        finalize(() => this.adding.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (updated) => {
          this.notification.success('Beds added.');
          this.target.set(updated);
          this.addBedNumber = '';
          this.loadBeds();
          this.refreshCounts();
        },
        error: () => undefined,
      });
  }

  bedStatus(bed: HostelBed): {
    text: string;
    tone: 'approved' | 'pending' | 'neutral';
  } {
    if (bed.is_occupied) {
      return { text: 'Occupied', tone: 'pending' };
    }
    return bed.is_available
      ? { text: 'Free', tone: 'approved' }
      : { text: 'Out of service', tone: 'neutral' };
  }

  /* ---------- Loading ---------- */

  private run(request: Observable<unknown>, success: string): void {
    this.saving.set(true);
    request
      .pipe(
        finalize(() => this.saving.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: () => {
          this.notification.success(success);
          this.dialog.set(null);
          this.refreshCounts();
        },
        // Shown by the interceptor, e.g. too many beds occupied to shrink.
        error: () => undefined,
      });
  }

  private bedAction(
    bed: HostelBed,
    request: Observable<unknown>,
    success: string,
  ): void {
    if (this.bedBusy() !== null) {
      return;
    }
    this.bedBusy.set(bed.id);
    request
      .pipe(
        finalize(() => this.bedBusy.set(null)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: () => {
          this.notification.success(success);
          this.confirmDeleteBed.set(null);
          this.renamingBed.set(null);
          this.loadBeds();
          this.refreshCounts();
        },
        error: () => undefined,
      });
  }

  /** Room and hall counts are computed by the server; fetch them again. */
  private refreshCounts(): void {
    this.loadHall();
    this.loadRooms();
  }

  private loadHall(): void {
    this.api
      .getHall(this.hallId)
      .pipe(
        catchError(() => of(null)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((hall) => {
        if (hall) {
          this.hall.set(hall);
        }
      });
  }

  private loadRooms(): void {
    this.api
      .listRooms(this.hallId)
      .pipe(
        catchError(() => of([])),
        finalize(() => this.loading.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((rooms) => {
        this.rooms.set(rooms);
        const target = this.target();
        if (target) {
          this.target.set(rooms.find((r) => r.id === target.id) ?? target);
        }
      });
  }

  private loadBeds(): void {
    const room = this.target();
    if (!room) {
      return;
    }
    this.bedsLoading.set(true);
    this.api
      .listBeds({ room: room.id })
      .pipe(
        catchError(() => of([])),
        finalize(() => this.bedsLoading.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((beds) => this.beds.set(beds));
  }
}
