import { StatusTone } from '../../widgets/status-indicator/status-indicator.component';
import { ExeatStage, ExeatType } from './exeat-api.types';

/** Guide §8.2: pending amber, approved green, out blue, overdue red, rest grey. */
export function stageTone(stage: ExeatStage): StatusTone {
  switch (stage) {
    case 'pending':
      return 'pending';
    case 'approved':
      return 'admitted';
    case 'out':
      return 'approved';
    case 'overdue':
      return 'rejected';
    default:
      return 'neutral';
  }
}

const STAGE_LABELS: Record<ExeatStage, string> = {
  pending: 'Pending',
  approved: 'Approved',
  out: 'Out',
  overdue: 'Overdue',
  returned: 'Returned',
  expired: 'Expired',
  rejected: 'Rejected',
  cancelled: 'Cancelled',
};

export function stageLabel(stage: ExeatStage): string {
  return STAGE_LABELS[stage] ?? stage;
}

export const EXEAT_TYPE_OPTIONS: { label: string; value: ExeatType }[] = [
  { label: 'Weekend', value: 'weekend' },
  { label: 'Holiday', value: 'holiday' },
  { label: 'Medical', value: 'medical' },
  { label: 'Emergency', value: 'emergency' },
  { label: 'Academic', value: 'academic' },
  { label: 'Other', value: 'other' },
];

/**
 * Nights away, counted the way roll call does: each evening at `checkHour`
 * (22:00) with depart ≤ check < return. The server's `nights_excused` on the
 * detail is the real answer; this is for list cards.
 */
export function nightsAway(
  departAt: string,
  returnAt: string,
  checkHour = 22,
): number {
  const depart = new Date(departAt);
  const back = new Date(returnAt);
  if (Number.isNaN(depart.getTime()) || Number.isNaN(back.getTime())) {
    return 0;
  }
  const check = new Date(depart);
  check.setHours(checkHour, 0, 0, 0);
  if (check < depart) {
    check.setDate(check.getDate() + 1);
  }
  let nights = 0;
  while (check < back && nights < 400) {
    nights++;
    check.setDate(check.getDate() + 1);
  }
  return nights;
}

/** `<input type="datetime-local">` value (local time) → ISO with offset. */
export function localInputToIso(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  const offset = -date.getTimezoneOffset();
  const sign = offset >= 0 ? '+' : '-';
  const pad = (n: number) => String(Math.floor(Math.abs(n))).padStart(2, '0');
  return `${value.length === 16 ? `${value}:00` : value}${sign}${pad(offset / 60)}:${pad(offset % 60)}`;
}
