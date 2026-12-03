import { HttpResponse } from '@angular/common/http';
import { Gender } from './hostel-api.types';

/** Share of beds in use, 0..1; 0 for a hall or room with no beds. */
export function occupancy(item: {
  occupied_beds: number;
  total_beds?: number;
  bed_count?: number;
}): number {
  const total = item.total_beds ?? item.bed_count ?? 0;
  return total > 0 ? Math.min(1, item.occupied_beds / total) : 0;
}

export const GENDER_OPTIONS: { label: string; value: Gender | null }[] = [
  { label: 'Mixed', value: null },
  { label: 'Male', value: 'Male' },
  { label: 'Female', value: 'Female' },
];

export function genderLabel(gender: Gender | null | undefined): string {
  return gender ?? 'Mixed';
}

/** Saves a downloaded file, named from Content-Disposition when present. */
export function saveBlob(
  response: HttpResponse<Blob>,
  fallbackName: string,
): void {
  if (!response.body) {
    return;
  }
  const disposition = response.headers.get('Content-Disposition') ?? '';
  const match = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(disposition);
  const name = match ? decodeURIComponent(match[1]) : fallbackName;
  const url = URL.createObjectURL(response.body);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
