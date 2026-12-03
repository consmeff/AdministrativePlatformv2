import { CommonModule } from '@angular/common';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { TableModule } from 'primeng/table';
import { Observable, finalize } from 'rxjs';
import { apiErrorMessage } from '../../../core/api-error';
import { NotificationService } from '../../../services/notification.service';
import { ButtonComponent } from '../../../widgets/button/button.component';
import { HostelApiService } from '../hostel-api.service';
import { AllocationUploadResult, BedUploadResult } from '../hostel-api.types';
import { saveBlob } from '../hostel.utils';

type UploadKind = 'beds' | 'allocations';

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const ACCEPTED = /\.(xlsx|csv)$/i;

/**
 * Excel uploads of bed spaces and of allocations made off the system. Each
 * file is first checked with `dry_run=true`; Save sends the same file again
 * for real. Good rows are saved even when some rows fail.
 */
@Component({
  selector: 'app-hostel-uploads',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterModule,
    TableModule,
    ButtonComponent,
  ],
  templateUrl: './hostel-uploads.component.html',
  styleUrl: './hostel-uploads.component.scss',
})
export class HostelUploadsComponent {
  private readonly api = inject(HostelApiService);
  private readonly notification = inject(NotificationService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);

  readonly kind = signal<UploadKind>(
    this.route.snapshot.queryParamMap.get('type') === 'allocations'
      ? 'allocations'
      : 'beds',
  );
  readonly file = signal<File | null>(null);
  readonly busy = signal<'check' | 'save' | 'template' | null>(null);
  readonly error = signal<string | null>(null);
  readonly bedResult = signal<BedUploadResult | null>(null);
  readonly allocationResult = signal<AllocationUploadResult | null>(null);
  replaceExisting = false;

  setKind(kind: UploadKind): void {
    if (this.kind() === kind || this.busy()) {
      return;
    }
    this.kind.set(kind);
    this.clear();
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { type: kind },
      replaceUrl: true,
    });
  }

  onFile(event: Event): void {
    const input = event.target as HTMLInputElement;
    const picked = input.files?.[0] ?? null;
    input.value = '';
    this.clearResults();
    if (!picked) {
      return;
    }
    if (!ACCEPTED.test(picked.name)) {
      this.error.set('Choose an .xlsx or .csv file.');
      return;
    }
    if (picked.size > MAX_FILE_BYTES) {
      this.error.set('That file is larger than 10 MB.');
      return;
    }
    this.file.set(picked);
    this.check();
  }

  /** Changing the move option invalidates the last check. */
  onReplaceChange(): void {
    if (this.file()) {
      this.check();
    }
  }

  check(): void {
    this.send(true);
  }

  save(): void {
    this.send(false);
  }

  downloadTemplate(): void {
    if (this.busy()) {
      return;
    }
    const kind = this.kind();
    const request =
      kind === 'beds'
        ? this.api.downloadBedTemplate()
        : this.api.downloadAllocationTemplate();
    this.busy.set('template');
    request
      .pipe(
        finalize(() => this.busy.set(null)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (response) =>
          saveBlob(
            response,
            kind === 'beds'
              ? 'bed-spaces-template.xlsx'
              : 'allocations-template.xlsx',
          ),
        error: () => undefined,
      });
  }

  clear(): void {
    this.file.set(null);
    this.replaceExisting = false;
    this.clearResults();
  }

  /** The current result, whichever kind it is. */
  result(): BedUploadResult | AllocationUploadResult | null {
    return this.kind() === 'beds' ? this.bedResult() : this.allocationResult();
  }

  private send(dryRun: boolean): void {
    const file = this.file();
    if (!file || this.busy()) {
      return;
    }
    this.error.set(null);
    this.busy.set(dryRun ? 'check' : 'save');
    const done = (message: string) => {
      if (!dryRun) {
        this.notification.success(message);
      }
    };

    if (this.kind() === 'beds') {
      this.run(this.api.uploadBeds(file, dryRun), (res) => {
        this.bedResult.set(res);
        done(res.message);
      });
    } else {
      this.run(
        this.api.uploadAllocations(file, dryRun, this.replaceExisting),
        (res) => {
          this.allocationResult.set(res);
          done(res.message);
        },
      );
    }
  }

  private run<T>(request: Observable<T>, next: (res: T) => void): void {
    request
      .pipe(
        finalize(() => this.busy.set(null)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next,
        error: (error) => this.error.set(apiErrorMessage(error)),
      });
  }

  private clearResults(): void {
    this.error.set(null);
    this.bedResult.set(null);
    this.allocationResult.set(null);
  }
}
