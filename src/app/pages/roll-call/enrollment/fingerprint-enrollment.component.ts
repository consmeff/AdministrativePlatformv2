import { CommonModule } from '@angular/common';
import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { SelectModule } from 'primeng/select';
import { TableModule } from 'primeng/table';
import { catchError, finalize, of } from 'rxjs';
import { APP_PERMISSIONS } from '../../../constants/permissions.constants';
import { PermissionService } from '../../../services/permission.service';
import { MetricCardComponent } from '../../../widgets/metric-card/metric-card.component';
import { SearchInputComponent } from '../../../widgets/search-input/search-input.component';
import { RollCallApiService } from '../roll-call-api.service';
import {
  EnrollmentRow,
  EnrollmentStatus,
  SimpleHostel,
} from '../roll-call-api.types';
import { studentName } from '../roll-call.utils';
import { EnrollDialogComponent } from './enroll-dialog/enroll-dialog.component';

type EnrolledFilter = 'all' | 'not_enrolled' | 'enrolled';

/** The enrollment drive: a hall's allocated students and their fingers. */
@Component({
  selector: 'app-fingerprint-enrollment',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    SelectModule,
    TableModule,
    MetricCardComponent,
    SearchInputComponent,
    EnrollDialogComponent,
  ],
  templateUrl: './fingerprint-enrollment.component.html',
  styleUrl: './fingerprint-enrollment.component.scss',
})
export class FingerprintEnrollmentComponent {
  private readonly api = inject(RollCallApiService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);

  readonly canEnroll = inject(PermissionService).has(
    APP_PERMISSIONS.ENROLL_STUDENT_FINGERPRINTS,
  );
  readonly studentName = studentName;

  readonly hostels = signal<SimpleHostel[]>([]);
  readonly status = signal<EnrollmentStatus | null>(null);
  readonly loading = signal(false);
  readonly filter = signal<EnrolledFilter>('not_enrolled');
  readonly searchTerm = signal('');
  selectedHostel: number | null = null;

  readonly dialogRow = signal<EnrollmentRow | null>(null);

  readonly filterOptions: { label: string; value: EnrolledFilter }[] = [
    { label: 'Not enrolled', value: 'not_enrolled' },
    { label: 'Enrolled', value: 'enrolled' },
    { label: 'All students', value: 'all' },
  ];

  readonly rows = computed(() => {
    const filter = this.filter();
    const term = this.searchTerm().trim().toLowerCase();
    return (this.status()?.students ?? []).filter((row) => {
      if (filter === 'enrolled' && row.fingers_enrolled === 0) {
        return false;
      }
      if (filter === 'not_enrolled' && row.fingers_enrolled > 0) {
        return false;
      }
      if (!term) {
        return true;
      }
      return [
        studentName(row.student),
        row.student.matriculation_number,
        row.room_number,
      ].some((value) => value?.toLowerCase().includes(term));
    });
  });

  constructor() {
    const fromUrl = Number(this.route.snapshot.queryParamMap.get('hostel'));
    this.api
      .getHostels()
      .pipe(
        catchError(() => of([])),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((halls) => {
        this.hostels.set(halls);
        const initial =
          halls.find((h) => h.id === fromUrl)?.id ?? halls[0]?.id ?? null;
        if (initial !== null) {
          this.selectedHostel = initial;
          this.load();
        }
      });
  }

  onHostelChange(): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { hostel: this.selectedHostel },
      replaceUrl: true,
    });
    this.load();
  }

  openRow(row: EnrollmentRow): void {
    this.dialogRow.set(row);
  }

  closeDialog(): void {
    this.dialogRow.set(null);
  }

  /** Keeps the table and totals in step without reloading the hall. */
  onFingersChanged(count: number): void {
    const row = this.dialogRow();
    const current = this.status();
    if (!row || !current) {
      return;
    }
    const wasEnrolled = row.fingers_enrolled > 0;
    const students = current.students.map((r) =>
      r.student.id === row.student.id ? { ...r, fingers_enrolled: count } : r,
    );
    const delta = (count > 0 ? 1 : 0) - (wasEnrolled ? 1 : 0);
    this.status.set({
      ...current,
      students,
      enrolled: current.enrolled + delta,
      not_enrolled: current.not_enrolled - delta,
    });
    this.dialogRow.set(
      students.find((r) => r.student.id === row.student.id) ?? null,
    );
  }

  private load(): void {
    if (this.selectedHostel === null) {
      return;
    }
    this.loading.set(true);
    this.api
      .getEnrollmentStatus(this.selectedHostel)
      .pipe(
        catchError(() => of(null)),
        finalize(() => this.loading.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((status) => this.status.set(status));
  }
}
