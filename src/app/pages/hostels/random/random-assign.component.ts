import { CommonModule } from '@angular/common';
import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { MultiSelectModule } from 'primeng/multiselect';
import { SelectModule } from 'primeng/select';
import { TableModule } from 'primeng/table';
import { catchError, finalize, of } from 'rxjs';
import { apiErrorMessage } from '../../../core/api-error';
import {
  AcademicList,
  AcademicLookupService,
  AcademicOption,
} from '../../../services/academic-lookup.service';
import { NotificationService } from '../../../services/notification.service';
import { studentRefLabel } from '../../../services/student-lookup.service';
import { ButtonComponent } from '../../../widgets/button/button.component';
import { HostelApiService } from '../hostel-api.service';
import {
  Gender,
  Hall,
  RandomAssignRequest,
  RandomAssignResult,
} from '../hostel-api.types';

type ResultTab = 'assigned' | 'unassigned';

/** Comma-separated ids typed by hand, when a list couldn't be loaded. */
function parseIds(text: string): number[] {
  return text
    .split(/[\s,]+/)
    .map((part) => Number(part))
    .filter((n) => Number.isInteger(n) && n > 0);
}

/**
 * "Put all 100 level Nursing students into free beds": preview, shuffle
 * again if wanted, then confirm with the preview's seed so exactly the
 * previewed result is saved.
 */
@Component({
  selector: 'app-random-assign',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterModule,
    MultiSelectModule,
    SelectModule,
    TableModule,
    ButtonComponent,
  ],
  templateUrl: './random-assign.component.html',
  styleUrl: './random-assign.component.scss',
})
export class RandomAssignComponent {
  private readonly api = inject(HostelApiService);
  private readonly lookup = inject(AcademicLookupService);
  private readonly notification = inject(NotificationService);
  private readonly destroyRef = inject(DestroyRef);

  readonly studentRefLabel = studentRefLabel;
  readonly genderOptions: { label: string; value: Gender | null }[] = [
    { label: 'Any gender', value: null },
    { label: 'Male only', value: 'Male' },
    { label: 'Female only', value: 'Female' },
  ];

  readonly halls = signal<Hall[]>([]);
  /** null = the list failed to load; the page then takes typed ids. */
  readonly options = signal<Record<AcademicList, AcademicOption[] | null>>({
    departments: [],
    levels: [],
    programs: [],
  });

  departmentIds: number[] = [];
  levelIds: number[] = [];
  programIds: number[] = [];
  typedIds: Record<AcademicList, string> = {
    departments: '',
    levels: '',
    programs: '',
  };
  gender: Gender | null = null;
  hallIds: number[] = [];
  maxStudents: number | null = null;

  readonly busy = signal<'preview' | 'save' | null>(null);
  readonly error = signal<string | null>(null);
  readonly result = signal<RandomAssignResult | null>(null);
  /** The body the current preview was made with; confirm reuses it. */
  private previewBody: RandomAssignRequest | null = null;
  readonly tab = signal<ResultTab>('assigned');

  readonly sortedAssignments = computed(() =>
    [...(this.result()?.assignments ?? [])].sort(
      (a, b) =>
        a.hostel.localeCompare(b.hostel) ||
        a.room_number.localeCompare(b.room_number, undefined, {
          numeric: true,
        }) ||
        a.bed_number.localeCompare(b.bed_number, undefined, { numeric: true }),
    ),
  );

  constructor() {
    this.api
      .listHalls()
      .pipe(
        catchError(() => of([])),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((halls) => this.halls.set(halls));

    for (const kind of ['departments', 'levels', 'programs'] as const) {
      this.lookup
        .list(kind)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe((list) =>
          this.options.update((all) => ({ ...all, [kind]: list })),
        );
    }
  }

  /** At least one of department, level or program is required. */
  get hasGroup(): boolean {
    const body = this.buildBody(true, null);
    return (
      !!body.department_ids?.length ||
      !!body.level_ids?.length ||
      !!body.program_ids?.length
    );
  }

  /** Any edit to the filters means the shown preview no longer applies. */
  onFiltersChange(): void {
    if (this.result()) {
      this.result.set(null);
      this.previewBody = null;
    }
  }

  preview(): void {
    this.send(this.buildBody(true, null), 'preview');
  }

  /** Same filters, new random draw. */
  shuffle(): void {
    this.preview();
  }

  confirm(): void {
    const result = this.result();
    if (!result || !this.previewBody) {
      return;
    }
    this.send(
      { ...this.previewBody, dry_run: false, seed: result.seed },
      'save',
    );
  }

  private send(body: RandomAssignRequest, kind: 'preview' | 'save'): void {
    if (this.busy() || !this.hasGroup) {
      return;
    }
    this.busy.set(kind);
    this.error.set(null);
    this.api
      .randomAssign(body)
      .pipe(
        finalize(() => this.busy.set(null)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (result) => {
          this.result.set(result);
          this.tab.set('assigned');
          if (kind === 'preview') {
            this.previewBody = body;
          } else {
            this.previewBody = null;
            this.notification.success(result.message);
          }
        },
        // e.g. beds changed since the preview: run the preview again.
        error: (error) => this.error.set(apiErrorMessage(error)),
      });
  }

  private buildBody(dryRun: boolean, seed: number | null): RandomAssignRequest {
    const pick = (kind: AcademicList, chosen: number[]) =>
      this.options()[kind] === null ? parseIds(this.typedIds[kind]) : chosen;
    return {
      department_ids: pick('departments', this.departmentIds),
      level_ids: pick('levels', this.levelIds),
      program_ids: pick('programs', this.programIds),
      gender: this.gender,
      hostel_ids: this.hallIds,
      room_ids: [],
      max_students:
        this.maxStudents && this.maxStudents > 0 ? this.maxStudents : null,
      seed,
      dry_run: dryRun,
    };
  }
}
