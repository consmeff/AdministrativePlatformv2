import { HttpErrorResponse } from '@angular/common/http';
import { StatusTone } from '../../widgets/status-indicator/status-indicator.component';
import {
  ApiErrorBody,
  EntryMethod,
  Finger,
  RowStatus,
  SampleFormat,
  SimpleStudent,
} from './roll-call-api.types';

/**
 * The format the HID library's capture is sent as. Still to be confirmed with
 * one real capture (guide, "Still open"): ANSI 381 or ISO 19794-4. Change it
 * here only; scan and enrollment both read it.
 */
export const CAPTURE_SAMPLE_FORMAT: SampleFormat = 'ansi_381_fid';

/** Captures per finger at enrollment (the server accepts 1 to 8). */
export const ENROLL_CAPTURES = 4;

export const FINGER_OPTIONS: { value: Finger; label: string }[] = [
  { value: 'right_index', label: 'Right index' },
  { value: 'left_index', label: 'Left index' },
  { value: 'right_thumb', label: 'Right thumb' },
  { value: 'left_thumb', label: 'Left thumb' },
  { value: 'right_middle', label: 'Right middle' },
  { value: 'left_middle', label: 'Left middle' },
  { value: 'right_ring', label: 'Right ring' },
  { value: 'left_ring', label: 'Left ring' },
  { value: 'right_little', label: 'Right little' },
  { value: 'left_little', label: 'Left little' },
];

export function fingerLabel(finger: Finger): string {
  return FINGER_OPTIONS.find((f) => f.value === finger)?.label ?? finger;
}

export function studentName(student: SimpleStudent | null | undefined): string {
  if (!student) {
    return '—';
  }
  return [student.first_name, student.other_names, student.last_name]
    .filter((part) => !!part?.trim())
    .join(' ');
}

export function statusTone(status: RowStatus): StatusTone {
  switch (status) {
    case 'present':
      return 'approved';
    case 'absent':
      return 'rejected';
    default:
      return 'pending';
  }
}

export function statusLabel(status: RowStatus): string {
  return status.charAt(0).toUpperCase() + status.slice(1);
}

export function methodLabel(method: EntryMethod | null): string {
  switch (method) {
    case 'fingerprint':
      return 'Fingerprint';
    case 'manual':
      return 'Manual';
    case 'system':
      return 'Auto at close';
    default:
      return '—';
  }
}

/**
 * The evening a roll call belongs to: before 12:00 still counts as the
 * previous night, as on the server. Local time, YYYY-MM-DD.
 */
export function currentNightDate(now = new Date()): string {
  const night = new Date(now);
  if (night.getHours() < 12) {
    night.setDate(night.getDate() - 1);
  }
  return toIsoDate(night);
}

export function toIsoDate(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

/** `days` before today, YYYY-MM-DD. */
export function daysAgoIsoDate(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return toIsoDate(date);
}

export function formatNight(value: string | null | undefined): string {
  if (!value) {
    return '—';
  }
  // Pin bare dates to local midnight so they don't shift a day west of UTC.
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return date.toLocaleDateString('en-NG', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function formatTime(value: string | null | undefined): string {
  if (!value) {
    return '—';
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return date.toLocaleTimeString('en-NG', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) {
    return '—';
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return date.toLocaleString('en-NG', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

/**
 * The message to show an operator for a failed request. The API's messages
 * are written for wardens, so `non_field_errors[0]` is shown as-is.
 */
export function apiErrorMessage(
  error: unknown,
  fallback = 'Something went wrong. Please try again.',
): string {
  if (!(error instanceof HttpErrorResponse)) {
    return fallback;
  }
  if (error.status === 0) {
    return 'Unable to reach the server. Check the network and try again.';
  }
  const body = error.error as ApiErrorBody | string | null;
  if (typeof body === 'string' && body.trim()) {
    return body;
  }
  if (body && typeof body === 'object') {
    if (body.non_field_errors?.length) {
      return body.non_field_errors[0];
    }
    if (body.errors) {
      const first = Object.values(body.errors).find((list) => list?.length);
      if (first) {
        return first[0];
      }
    }
    if (body.detail) {
      return body.detail;
    }
  }
  return fallback;
}

/** A short confirmation tone for a good scan; silent where unsupported. */
export function playScanTone(kind: 'success' | 'error'): void {
  try {
    const AudioCtor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtor) {
      return;
    }
    const ctx = new AudioCtor();
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.value = kind === 'success' ? 880 : 220;
    gain.gain.setValueAtTime(0.15, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    oscillator.connect(gain).connect(ctx.destination);
    oscillator.start();
    oscillator.stop(ctx.currentTime + 0.35);
    oscillator.onended = () => void ctx.close();
  } catch {
    // Sound is a nicety; never let it break a scan.
  }
}
