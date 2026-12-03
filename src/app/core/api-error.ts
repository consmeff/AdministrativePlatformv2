import { HttpErrorResponse } from '@angular/common/http';

/** The three error bodies the attendance and hostel APIs return. */
interface ApiErrorBody {
  non_field_errors?: string[];
  errors?: Record<string, string[]>;
  detail?: string;
}

/**
 * The message to show staff for a failed request. The API's messages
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
