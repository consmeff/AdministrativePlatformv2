import { CommonModule } from '@angular/common';
import {
  Component,
  DestroyRef,
  EventEmitter,
  Input,
  OnChanges,
  OnDestroy,
  Output,
  SimpleChanges,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { DialogModule } from 'primeng/dialog';
import { SelectModule } from 'primeng/select';
import { finalize } from 'rxjs';
import { NotificationService } from '../../../../services/notification.service';
import { ButtonComponent } from '../../../../widgets/button/button.component';
import { FingerprintReaderService } from '../../fingerprint/fingerprint-reader.service';
import { RollCallApiService } from '../../roll-call-api.service';
import {
  EnrollmentRow,
  Finger,
  StudentFingerprint,
} from '../../roll-call-api.types';
import {
  CAPTURE_SAMPLE_FORMAT,
  ENROLL_CAPTURES,
  FINGER_OPTIONS,
  apiErrorMessage,
  formatDateTime,
  playScanTone,
  studentName,
} from '../../roll-call.utils';

/** Two fingers per student, so one injured finger doesn't block roll call. */
const TARGET_FINGERS = 2;

type CaptureStep = 'choose' | 'capturing' | 'submitting';

/**
 * A student's enrolled fingers (with delete) and the capture flow for a new
 * one: four captures of the same finger, then one POST. After a success the
 * next suggested finger is selected straight away.
 */
@Component({
  selector: 'app-enroll-dialog',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    DialogModule,
    SelectModule,
    ButtonComponent,
  ],
  templateUrl: './enroll-dialog.component.html',
  styleUrl: './enroll-dialog.component.scss',
})
export class EnrollDialogComponent implements OnChanges, OnDestroy {
  private readonly api = inject(RollCallApiService);
  private readonly notification = inject(NotificationService);
  private readonly destroyRef = inject(DestroyRef);
  readonly reader = inject(FingerprintReaderService);

  @Input() visible = false;
  @Input() row: EnrollmentRow | null = null;
  @Input() canEnroll = true;

  @Output() closed = new EventEmitter<void>();
  /** The student's enrolled finger count changed. */
  @Output() changed = new EventEmitter<number>();

  readonly captures = ENROLL_CAPTURES;
  readonly captureSlots = Array.from({ length: ENROLL_CAPTURES }, (_, i) => i);
  readonly studentName = studentName;
  readonly formatDateTime = formatDateTime;

  readonly fingerprints = signal<StudentFingerprint[]>([]);
  readonly loadingList = signal(false);
  readonly step = signal<CaptureStep>('choose');
  readonly samples = signal<string[]>([]);
  readonly error = signal<string | null>(null);
  readonly confirmDeleteId = signal<number | null>(null);
  readonly deletingId = signal<number | null>(null);

  finger: Finger = 'right_index';
  consent = false;
  private loadedFor: number | null = null;

  readonly fingerOptions = computed(() => {
    const enrolled = new Set(this.fingerprints().map((f) => f.finger));
    return FINGER_OPTIONS.map((option) => ({
      ...option,
      label: enrolled.has(option.value)
        ? `${option.label} (re-enroll)`
        : option.label,
    }));
  });

  readonly remainingTarget = computed(() =>
    Math.max(0, TARGET_FINGERS - this.fingerprints().length),
  );

  ngOnChanges(changes: SimpleChanges): void {
    if (!changes['visible'] && !changes['row']) {
      return;
    }
    if (!this.visible || !this.row) {
      this.loadedFor = null;
      void this.reader.stop();
      return;
    }
    // The parent passes an updated row after each enrollment; only a
    // different student starts the dialog over.
    if (this.loadedFor === this.row.student.id) {
      return;
    }
    this.loadedFor = this.row.student.id;
    this.reset();
    this.loadFingerprints();
  }

  ngOnDestroy(): void {
    void this.reader.stop();
  }

  onClose(): void {
    if (this.step() === 'submitting') {
      return;
    }
    void this.reader.stop();
    this.step.set('choose');
    this.closed.emit();
  }

  startCapture(): void {
    if (!this.consent || this.step() !== 'choose') {
      return;
    }
    this.error.set(null);
    this.samples.set([]);
    this.step.set('capturing');
    void this.reader.start((sample) => this.onSample(sample));
  }

  cancelCapture(): void {
    void this.reader.stop();
    this.samples.set([]);
    this.step.set('choose');
  }

  askDelete(id: number): void {
    this.confirmDeleteId.set(id);
  }

  cancelDelete(): void {
    this.confirmDeleteId.set(null);
  }

  deleteFingerprint(print: StudentFingerprint): void {
    if (this.deletingId() !== null) {
      return;
    }
    this.deletingId.set(print.id);
    this.api
      .deleteFingerprint(print.id)
      .pipe(
        finalize(() => this.deletingId.set(null)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: () => {
          this.notification.success(`${print.finger_display} removed.`);
          this.confirmDeleteId.set(null);
          this.fingerprints.update((list) =>
            list.filter((f) => f.id !== print.id),
          );
          this.changed.emit(this.fingerprints().length);
          this.suggestNextFinger();
        },
        error: () => undefined,
      });
  }

  private onSample(sample: string): void {
    if (this.step() !== 'capturing') {
      return;
    }
    const samples = [...this.samples(), sample];
    this.samples.set(samples);
    playScanTone('success');
    if (samples.length >= ENROLL_CAPTURES) {
      void this.reader.stop();
      this.submit(samples);
    }
  }

  private submit(samples: string[]): void {
    const row = this.row;
    if (!row) {
      return;
    }
    this.step.set('submitting');
    this.api
      .enrollFingerprint({
        student_id: row.student.id,
        finger: this.finger,
        sample_format: CAPTURE_SAMPLE_FORMAT,
        samples,
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (print) => {
          this.notification.success(`${print.finger_display} enrolled.`);
          // Re-enrolling a finger replaces its old template.
          this.fingerprints.update((list) => [
            ...list.filter((f) => f.finger !== print.finger),
            print,
          ]);
          this.changed.emit(this.fingerprints().length);
          this.samples.set([]);
          this.step.set('choose');
          this.suggestNextFinger();
        },
        error: (error) => {
          // Shown as-is: "Not enough good captures", "already enrolled for …".
          this.error.set(apiErrorMessage(error));
          playScanTone('error');
          this.samples.set([]);
          this.step.set('choose');
        },
      });
  }

  private loadFingerprints(): void {
    const row = this.row;
    if (!row) {
      return;
    }
    this.loadingList.set(true);
    this.api
      .getStudentFingerprints(row.student.id)
      .pipe(
        finalize(() => this.loadingList.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (page) => {
          this.fingerprints.set(page.data ?? []);
          this.suggestNextFinger();
        },
        error: () => this.fingerprints.set([]),
      });
  }

  /** Index fingers first, then whatever isn't enrolled yet. */
  private suggestNextFinger(): void {
    const enrolled = new Set(this.fingerprints().map((f) => f.finger));
    const next = FINGER_OPTIONS.find((option) => !enrolled.has(option.value));
    if (next) {
      this.finger = next.value;
    }
  }

  private reset(): void {
    void this.reader.stop();
    this.fingerprints.set([]);
    this.samples.set([]);
    this.error.set(null);
    this.confirmDeleteId.set(null);
    this.step.set('choose');
    this.consent = false;
    this.finger = 'right_index';
  }
}
