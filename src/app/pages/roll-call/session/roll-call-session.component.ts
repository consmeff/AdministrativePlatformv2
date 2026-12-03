import { CommonModule } from '@angular/common';
import {
  Component,
  DestroyRef,
  OnDestroy,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { DialogModule } from 'primeng/dialog';
import { SelectModule } from 'primeng/select';
import { TableModule } from 'primeng/table';
import {
  EMPTY,
  Subject,
  catchError,
  concatMap,
  finalize,
  map,
  merge,
  of,
  switchMap,
  timer,
} from 'rxjs';
import {
  APP_PERMISSIONS,
  EXEAT_PERMISSIONS,
  ROLL_CALL_TAKE_PERMISSIONS,
} from '../../../constants/permissions.constants';
import { HasPermissionDirective } from '../../../directives/has-permission.directive';
import { NotificationService } from '../../../services/notification.service';
import { PermissionService } from '../../../services/permission.service';
import { ButtonComponent } from '../../../widgets/button/button.component';
import { SearchInputComponent } from '../../../widgets/search-input/search-input.component';
import { StatusIndicatorComponent } from '../../../widgets/status-indicator/status-indicator.component';
import { FingerprintReaderService } from '../fingerprint/fingerprint-reader.service';
import { RollCallApiService } from '../roll-call-api.service';
import {
  CurrentDevice,
  EntryStatus,
  NightRollCall,
  RollCallEntry,
  RollCallStudentRow,
  RowStatus,
} from '../roll-call-api.types';
import {
  CAPTURE_SAMPLE_FORMAT,
  apiErrorMessage,
  formatNight,
  formatTime,
  methodLabel,
  playScanTone,
  statusLabel,
  statusTone,
  studentName,
} from '../roll-call.utils';
import { StationKeyService } from '../station/station-key.service';

/** Live list refresh while open, so a second station's scans show up. */
const REFRESH_MS = 15_000;
/** How long a scan result stays highlighted. */
const FLASH_MS = 2_500;

type ListTab = RowStatus | 'all';

type ScanFeedback =
  | { kind: 'success'; entry: RollCallEntry; alreadyMarked: boolean }
  | { kind: 'error'; message: string };

/** Why this PC can or can't scan for this roll call. */
type StationState =
  | { kind: 'checking' }
  | { kind: 'ready'; device: CurrentDevice }
  | { kind: 'unavailable'; message: string };

@Component({
  selector: 'app-roll-call-session',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterModule,
    TableModule,
    SelectModule,
    DialogModule,
    HasPermissionDirective,
    ButtonComponent,
    SearchInputComponent,
    StatusIndicatorComponent,
  ],
  templateUrl: './roll-call-session.component.html',
  styleUrl: './roll-call-session.component.scss',
})
export class RollCallSessionComponent implements OnDestroy {
  private readonly api = inject(RollCallApiService);
  private readonly notification = inject(NotificationService);
  private readonly permissionService = inject(PermissionService);
  private readonly stationKey = inject(StationKeyService);
  private readonly destroyRef = inject(DestroyRef);
  readonly reader = inject(FingerprintReaderService);

  private readonly refresh$ = new Subject<void>();
  private readonly samples$ = new Subject<string>();
  private flashTimer: ReturnType<typeof setTimeout> | null = null;

  readonly rollCallId = Number(
    inject(ActivatedRoute).snapshot.paramMap.get('id'),
  );

  readonly takePermissions = ROLL_CALL_TAKE_PERMISSIONS;
  readonly managePermission = APP_PERMISSIONS.MANAGE_NIGHT_ROLL_CALL;
  readonly reportsPermission = APP_PERMISSIONS.VIEW_NIGHT_ROLL_CALL_REPORTS;
  readonly exeatPermissions = EXEAT_PERMISSIONS;
  readonly canTake = this.permissionService.hasAny(ROLL_CALL_TAKE_PERMISSIONS);
  readonly canManage = this.permissionService.has(
    APP_PERMISSIONS.MANAGE_NIGHT_ROLL_CALL,
  );

  readonly studentName = studentName;
  readonly statusTone = statusTone;
  readonly statusLabel = statusLabel;
  readonly methodLabel = methodLabel;
  readonly formatTime = formatTime;
  readonly formatNight = formatNight;

  readonly rollCall = signal<NightRollCall | null>(null);
  readonly students = signal<RollCallStudentRow[]>([]);
  readonly loading = signal(true);
  readonly loadError = signal<string | null>(null);
  readonly tab = signal<ListTab>('pending');
  readonly searchTerm = signal('');

  readonly station = signal<StationState>({ kind: 'checking' });
  readonly stationDevice = computed(() => {
    const station = this.station();
    return station.kind === 'ready' ? station.device : null;
  });
  readonly stationMessage = computed(() => {
    const station = this.station();
    return station.kind === 'unavailable' ? station.message : null;
  });
  readonly scanning = signal(false);
  readonly feedback = signal<ScanFeedback | null>(null);
  readonly flashing = signal(false);

  readonly counts = computed(() => {
    const rows = this.students();
    const count = (status: RowStatus) =>
      rows.filter((row) => row.status === status).length;
    return {
      all: rows.length,
      pending: count('pending'),
      present: count('present'),
      absent: count('absent'),
      excused: count('excused'),
    };
  });

  readonly visibleRows = computed(() => {
    const tab = this.tab();
    const term = this.searchTerm().trim().toLowerCase();
    return this.students().filter((row) => {
      if (tab !== 'all' && row.status !== tab) {
        return false;
      }
      if (!term) {
        return true;
      }
      return [
        studentName(row.student),
        row.student.matriculation_number,
        row.room_number ?? '',
        row.bed_number ?? '',
      ].some((value) => value.toLowerCase().includes(term));
    });
  });

  readonly tabs: { value: ListTab; label: string }[] = [
    { value: 'pending', label: 'Pending' },
    { value: 'present', label: 'Present' },
    { value: 'absent', label: 'Absent' },
    { value: 'excused', label: 'Excused' },
    { value: 'all', label: 'All' },
  ];

  /**
   * Who close will mark absent. The server's pending_count already leaves
   * out students on exeat.
   */
  readonly closePendingCount = computed(
    () => this.rollCall()?.pending_count ?? this.counts().pending,
  );

  readonly scanAvailable = computed(() => {
    const rollCall = this.rollCall();
    return !!rollCall?.is_open && this.canTake;
  });

  /* Manual mark */
  readonly markVisible = signal(false);
  readonly marking = signal(false);
  markStudentId: number | null = null;
  markStatus: EntryStatus = 'present';
  markNote = '';
  readonly markOptions = computed(() =>
    this.students().map((row) => ({
      value: row.student_id,
      label: `${studentName(row.student)} · ${row.student.matriculation_number}`,
    })),
  );

  /* Close / reopen */
  readonly confirmAction = signal<'close' | 'reopen' | null>(null);
  readonly actionSaving = signal(false);

  constructor() {
    const periodic = timer(REFRESH_MS, REFRESH_MS).pipe(
      // Only poll while open; a closed list doesn't change on its own.
      switchMap(() => (this.rollCall()?.is_open ? of(undefined) : EMPTY)),
    );

    merge(this.refresh$, periodic)
      .pipe(
        switchMap(() =>
          this.api.getRollCallStudents(this.rollCallId).pipe(
            map((res) => ({ ok: true as const, res })),
            catchError((error) =>
              of({ ok: false as const, message: apiErrorMessage(error) }),
            ),
          ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((result) => {
        this.loading.set(false);
        if (!result.ok) {
          // Keep the last good list on a failed background refresh.
          if (!this.rollCall()) {
            this.loadError.set(result.message);
          }
          return;
        }
        this.loadError.set(null);
        const wasOpen = this.rollCall()?.is_open;
        this.rollCall.set(result.res.roll_call);
        this.students.set(result.res.students);
        if (wasOpen !== result.res.roll_call.is_open) {
          this.syncReader();
        }
      });

    // One request per capture, in order, so quick scans don't race.
    this.samples$
      .pipe(
        concatMap((sample) => {
          this.scanning.set(true);
          return this.api
            .scan(this.rollCallId, sample, CAPTURE_SAMPLE_FORMAT)
            .pipe(
              map((result) => ({ ok: true as const, result })),
              catchError((error) =>
                of({ ok: false as const, message: apiErrorMessage(error) }),
              ),
              finalize(() => this.scanning.set(false)),
            );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((outcome) => {
        if (outcome.ok) {
          this.showFeedback({
            kind: 'success',
            entry: outcome.result.entry,
            alreadyMarked: outcome.result.already_marked,
          });
          playScanTone('success');
          this.refresh$.next();
        } else {
          this.showFeedback({ kind: 'error', message: outcome.message });
          playScanTone('error');
        }
      });

    this.refresh$.next();
  }

  ngOnDestroy(): void {
    if (this.flashTimer) {
      clearTimeout(this.flashTimer);
    }
    void this.reader.stop();
  }

  setTab(tab: ListTab): void {
    this.tab.set(tab);
  }

  retryReader(): void {
    this.syncReader(true);
  }

  /* ---------- Manual mark ---------- */

  openMark(row?: RollCallStudentRow): void {
    this.markStudentId = row?.student_id ?? null;
    this.markStatus = row?.status === 'present' ? 'absent' : 'present';
    this.markNote = '';
    this.markVisible.set(true);
  }

  closeMark(): void {
    if (!this.marking()) {
      this.markVisible.set(false);
    }
  }

  get markValid(): boolean {
    return this.markStudentId !== null && this.markNote.trim().length > 0;
  }

  submitMark(): void {
    if (!this.markValid || this.marking() || this.markStudentId === null) {
      return;
    }
    this.marking.set(true);
    this.api
      .manualMark(this.rollCallId, {
        student_id: this.markStudentId,
        status: this.markStatus,
        note: this.markNote.trim(),
      })
      .pipe(
        finalize(() => this.marking.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (entry) => {
          this.notification.success(
            `${studentName(entry.student)} marked ${entry.status}.`,
          );
          this.markVisible.set(false);
          this.refresh$.next();
        },
        error: () => undefined,
      });
  }

  /* ---------- Close / reopen ---------- */

  askClose(): void {
    this.confirmAction.set('close');
  }

  askReopen(): void {
    this.confirmAction.set('reopen');
  }

  cancelAction(): void {
    if (!this.actionSaving()) {
      this.confirmAction.set(null);
    }
  }

  confirmPendingAction(): void {
    const action = this.confirmAction();
    if (!action || this.actionSaving()) {
      return;
    }
    const request =
      action === 'close'
        ? this.api.closeRollCall(this.rollCallId)
        : this.api.reopenRollCall(this.rollCallId);

    this.actionSaving.set(true);
    request
      .pipe(
        finalize(() => this.actionSaving.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (rollCall) => {
          this.notification.success(
            action === 'close' ? 'Roll call closed.' : 'Roll call reopened.',
          );
          this.confirmAction.set(null);
          this.rollCall.set(rollCall);
          this.syncReader();
          this.refresh$.next();
        },
        error: () => undefined,
      });
  }

  /* ---------- Scanning ---------- */

  /**
   * Starts the reader when this PC is the hall's station and the roll call is
   * open, and stops it otherwise. Checks the station once (or on retry).
   */
  private syncReader(recheck = false): void {
    const rollCall = this.rollCall();
    if (!rollCall?.is_open || !this.canTake) {
      void this.reader.stop();
      return;
    }

    const current = this.station();
    if (current.kind === 'ready' && !recheck) {
      this.startReader();
      return;
    }

    if (!this.stationKey.get()) {
      this.station.set({
        kind: 'unavailable',
        message:
          'This PC is not set up as a hall station, so it can’t scan. Mark students manually, or set the station up first.',
      });
      return;
    }

    this.station.set({ kind: 'checking' });
    this.api
      .getCurrentDevice()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (device) => {
          if (device.hostel.id !== rollCall.hostel.id) {
            this.station.set({
              kind: 'unavailable',
              message: `This PC is the station for ${device.hostel.name}. It can only scan for its own hall.`,
            });
            return;
          }
          this.station.set({ kind: 'ready', device });
          this.startReader();
        },
        error: (error) =>
          this.station.set({
            kind: 'unavailable',
            message: apiErrorMessage(
              error,
              'This PC’s station key was not accepted.',
            ),
          }),
      });
  }

  private startReader(): void {
    void this.reader.start((sample) => this.samples$.next(sample));
  }

  private showFeedback(feedback: ScanFeedback): void {
    this.feedback.set(feedback);
    this.flashing.set(true);
    if (this.flashTimer) {
      clearTimeout(this.flashTimer);
    }
    this.flashTimer = setTimeout(() => this.flashing.set(false), FLASH_MS);
  }
}
