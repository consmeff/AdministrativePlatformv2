import { CommonModule } from '@angular/common';
import {
  Component,
  DestroyRef,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { SelectModule } from 'primeng/select';
import { catchError, finalize, of } from 'rxjs';
import { HostelApiService } from '../../hostel-api.service';
import { Hall, HostelBed, Room } from '../../hostel-api.types';

/**
 * Hall, then room, then a free bed (`GET /hostels/beds?room=&available=true`),
 * replacing the old free-text room and bed fields. Emits the bed id, or null
 * while incomplete. Reset by changing `resetKey`.
 */
@Component({
  selector: 'app-bed-picker',
  standalone: true,
  imports: [CommonModule, FormsModule, SelectModule],
  templateUrl: './bed-picker.component.html',
})
export class BedPickerComponent implements OnChanges {
  private readonly api = inject(HostelApiService);
  private readonly destroyRef = inject(DestroyRef);

  @Input() halls: Hall[] = [];
  /** Pre-selects a hall, e.g. the student's current one when moving. */
  @Input() initialHall: number | null = null;
  @Input() resetKey = 0;
  @Input() disabled = false;
  @Output() bedChange = new EventEmitter<number | null>();

  readonly rooms = signal<Room[]>([]);
  readonly beds = signal<HostelBed[]>([]);
  readonly loadingRooms = signal(false);
  readonly loadingBeds = signal(false);

  hall: number | null = null;
  room: number | null = null;
  bed: number | null = null;

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['resetKey'] || changes['initialHall']) {
      this.hall = this.initialHall;
      this.room = null;
      this.bed = null;
      this.rooms.set([]);
      this.beds.set([]);
      this.bedChange.emit(null);
      if (this.hall !== null) {
        this.loadRooms();
      }
    }
  }

  onHallChange(): void {
    this.room = null;
    this.bed = null;
    this.beds.set([]);
    this.bedChange.emit(null);
    this.loadRooms();
  }

  onRoomChange(): void {
    this.bed = null;
    this.bedChange.emit(null);
    this.loadBeds();
  }

  onBedChange(): void {
    this.bedChange.emit(this.bed);
  }

  roomLabel(room: Room): string {
    return `Room ${room.room_number} · ${room.available_beds} free`;
  }

  private loadRooms(): void {
    if (this.hall === null) {
      this.rooms.set([]);
      return;
    }
    this.loadingRooms.set(true);
    this.api
      .listRooms(this.hall)
      .pipe(
        catchError(() => of([])),
        finalize(() => this.loadingRooms.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((rooms) =>
        this.rooms.set(rooms.filter((r) => r.available_beds > 0)),
      );
  }

  private loadBeds(): void {
    if (this.room === null) {
      this.beds.set([]);
      return;
    }
    this.loadingBeds.set(true);
    this.api
      .listBeds({ room: this.room, available: true })
      .pipe(
        catchError(() => of([])),
        finalize(() => this.loadingBeds.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((beds) => this.beds.set(beds));
  }
}
