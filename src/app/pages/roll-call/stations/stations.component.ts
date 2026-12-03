import { CommonModule } from '@angular/common';
import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { DialogModule } from 'primeng/dialog';
import { SelectModule } from 'primeng/select';
import { TableModule } from 'primeng/table';
import { Subject, catchError, finalize, of, switchMap } from 'rxjs';
import { NotificationService } from '../../../services/notification.service';
import { ButtonComponent } from '../../../widgets/button/button.component';
import { StatusIndicatorComponent } from '../../../widgets/status-indicator/status-indicator.component';
import { RollCallApiService } from '../roll-call-api.service';
import {
  CurrentDevice,
  RollCallDevice,
  SimpleHostel,
} from '../roll-call-api.types';
import { apiErrorMessage, formatDateTime } from '../roll-call.utils';
import { StationKeyService } from '../station/station-key.service';

type ThisPc =
  | { kind: 'none' }
  | { kind: 'checking' }
  | { kind: 'ok'; device: CurrentDevice }
  | { kind: 'invalid'; message: string };

type ConfirmKind = 'rotate' | 'delete';

/**
 * Registers hall PCs as roll call stations (Manage night roll call) and sets
 * this PC up with its key. The server only keeps a hash, so a key is shown
 * once, on create or rotate.
 */
@Component({
  selector: 'app-stations',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    DialogModule,
    SelectModule,
    TableModule,
    ButtonComponent,
    StatusIndicatorComponent,
  ],
  templateUrl: './stations.component.html',
  styleUrl: './stations.component.scss',
})
export class StationsComponent {
  private readonly api = inject(RollCallApiService);
  private readonly notification = inject(NotificationService);
  private readonly stationKey = inject(StationKeyService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly reload$ = new Subject<void>();

  readonly formatDateTime = formatDateTime;

  readonly hostels = signal<SimpleHostel[]>([]);
  readonly hostelFilterOptions = computed(() => [
    { label: 'All halls', value: null as number | null },
    ...this.hostels().map((h) => ({
      label: h.name,
      value: h.id as number | null,
    })),
  ]);
  readonly devices = signal<RollCallDevice[]>([]);
  readonly loading = signal(true);
  filterHostel: number | null = null;

  /* This PC */
  readonly thisPc = signal<ThisPc>({ kind: 'none' });
  readonly thisPcDevice = computed(() => {
    const pc = this.thisPc();
    return pc.kind === 'ok' ? pc.device : null;
  });
  readonly thisPcError = computed(() => {
    const pc = this.thisPc();
    return pc.kind === 'invalid' ? pc.message : null;
  });
  readonly editingKey = signal(false);
  readonly testingKey = signal(false);
  readonly keyError = signal<string | null>(null);
  pastedKey = '';

  /* Register / edit */
  readonly formVisible = signal(false);
  readonly editing = signal<RollCallDevice | null>(null);
  readonly saving = signal(false);
  formName = '';
  formHostel: number | null = null;
  formActive = true;

  /* Key shown once */
  readonly revealed = signal<RollCallDevice | null>(null);
  readonly copied = signal(false);
  readonly revealedIsStored = computed(() => {
    const key = this.revealed()?.device_key;
    return !!key && key === this.stationKey.deviceKey();
  });

  /* Rotate / delete */
  readonly confirm = signal<{
    kind: ConfirmKind;
    device: RollCallDevice;
  } | null>(null);
  readonly confirmSaving = signal(false);

  constructor() {
    this.api
      .getHostels()
      .pipe(
        catchError(() => of([])),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((halls) => this.hostels.set(halls));

    this.reload$
      .pipe(
        switchMap(() => {
          this.loading.set(true);
          return this.api.getDevices(this.filterHostel ?? undefined).pipe(
            catchError(() => of(null)),
            finalize(() => this.loading.set(false)),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((page) => this.devices.set(page?.data ?? []));

    this.reload$.next();
    this.checkThisPc();
  }

  onFilterChange(): void {
    this.reload$.next();
  }

  isThisPc(device: RollCallDevice): boolean {
    return this.thisPcDevice()?.id === device.id;
  }

  /* ---------- This PC ---------- */

  startEditKey(): void {
    this.pastedKey = '';
    this.keyError.set(null);
    this.editingKey.set(true);
  }

  cancelEditKey(): void {
    this.editingKey.set(false);
    this.keyError.set(null);
  }

  /** Checks the key with the server before storing it. */
  saveKey(key = this.pastedKey): void {
    const trimmed = key.trim();
    if (!trimmed || this.testingKey()) {
      return;
    }
    this.testingKey.set(true);
    this.keyError.set(null);
    this.api
      .getCurrentDevice(trimmed)
      .pipe(
        finalize(() => this.testingKey.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (device) => {
          this.stationKey.set(trimmed);
          this.thisPc.set({ kind: 'ok', device });
          this.editingKey.set(false);
          this.pastedKey = '';
          this.notification.success(
            `This PC is now ${device.name} for ${device.hostel.name}.`,
          );
          this.reload$.next();
        },
        error: (error) =>
          this.keyError.set(
            apiErrorMessage(error, 'That key was not accepted.'),
          ),
      });
  }

  forgetKey(): void {
    this.stationKey.clear();
    this.thisPc.set({ kind: 'none' });
    this.notification.info('This PC is no longer a roll call station.');
  }

  /* ---------- Register / edit ---------- */

  openCreate(): void {
    this.editing.set(null);
    this.formName = '';
    this.formHostel = this.filterHostel;
    this.formActive = true;
    this.formVisible.set(true);
  }

  openEdit(device: RollCallDevice): void {
    this.editing.set(device);
    this.formName = device.name;
    this.formHostel = device.hostel.id;
    this.formActive = device.is_active;
    this.formVisible.set(true);
  }

  closeForm(): void {
    if (!this.saving()) {
      this.formVisible.set(false);
    }
  }

  get formValid(): boolean {
    return this.formName.trim().length > 0 && this.formHostel !== null;
  }

  saveForm(): void {
    if (!this.formValid || this.saving() || this.formHostel === null) {
      return;
    }
    const editing = this.editing();
    const request = editing
      ? this.api.updateDevice(editing.id, {
          name: this.formName.trim(),
          hostel_id: this.formHostel,
          is_active: this.formActive,
        })
      : this.api.createDevice({
          name: this.formName.trim(),
          hostel_id: this.formHostel,
        });

    this.saving.set(true);
    request
      .pipe(
        finalize(() => this.saving.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (device) => {
          this.formVisible.set(false);
          if (editing) {
            this.notification.success('Station updated.');
            if (this.isThisPc(device)) {
              this.checkThisPc();
            }
          } else {
            this.reveal(device);
          }
          this.reload$.next();
        },
        error: () => undefined,
      });
  }

  /* ---------- Rotate / delete ---------- */

  askRotate(device: RollCallDevice): void {
    this.confirm.set({ kind: 'rotate', device });
  }

  askDelete(device: RollCallDevice): void {
    this.confirm.set({ kind: 'delete', device });
  }

  cancelConfirm(): void {
    if (!this.confirmSaving()) {
      this.confirm.set(null);
    }
  }

  runConfirm(): void {
    const pending = this.confirm();
    if (!pending || this.confirmSaving()) {
      return;
    }
    const { kind, device } = pending;
    const wasThisPc = this.isThisPc(device);
    this.confirmSaving.set(true);

    if (kind === 'rotate') {
      this.api
        .rotateDeviceKey(device.id)
        .pipe(
          finalize(() => this.confirmSaving.set(false)),
          takeUntilDestroyed(this.destroyRef),
        )
        .subscribe({
          next: (updated) => {
            this.confirm.set(null);
            if (wasThisPc && updated.device_key) {
              // The old key stopped working; keep this PC connected.
              this.stationKey.set(updated.device_key);
            }
            this.reveal(updated);
            this.reload$.next();
          },
          error: () => undefined,
        });
      return;
    }

    this.api
      .deleteDevice(device.id)
      .pipe(
        finalize(() => this.confirmSaving.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: () => {
          this.confirm.set(null);
          this.notification.success(`${device.name} removed.`);
          if (wasThisPc) {
            this.stationKey.clear();
            this.thisPc.set({ kind: 'none' });
          }
          this.reload$.next();
        },
        error: () => undefined,
      });
  }

  /* ---------- Key shown once ---------- */

  closeReveal(): void {
    this.revealed.set(null);
  }

  async copyKey(): Promise<void> {
    const key = this.revealed()?.device_key;
    if (!key) {
      return;
    }
    try {
      await navigator.clipboard.writeText(key);
      this.copied.set(true);
    } catch {
      this.notification.warn(
        'Copy failed. Select the key and copy it by hand.',
      );
    }
  }

  useRevealedOnThisPc(): void {
    const key = this.revealed()?.device_key;
    if (key) {
      this.saveKey(key);
      this.revealed.set(null);
    }
  }

  private reveal(device: RollCallDevice): void {
    this.copied.set(false);
    this.revealed.set(device);
  }

  private checkThisPc(): void {
    if (!this.stationKey.get()) {
      this.thisPc.set({ kind: 'none' });
      return;
    }
    this.thisPc.set({ kind: 'checking' });
    this.api
      .getCurrentDevice()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (device) => this.thisPc.set({ kind: 'ok', device }),
        error: (error) =>
          this.thisPc.set({
            kind: 'invalid',
            message: apiErrorMessage(
              error,
              'The key stored on this PC was not accepted.',
            ),
          }),
      });
  }
}
