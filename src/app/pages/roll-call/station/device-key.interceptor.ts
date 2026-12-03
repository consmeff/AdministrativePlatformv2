import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { StationKeyService } from './station-key.service';

const ATTENDANCE_PATH = '/api/v1/attendance';

/**
 * Sends this PC's station key as `X-Device-Key` on attendance requests, when
 * one is stored. A request that sets the header itself (testing a pasted key)
 * keeps its own value.
 */
export const deviceKeyInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.url.includes(ATTENDANCE_PATH) || req.headers.has('X-Device-Key')) {
    return next(req);
  }
  const deviceKey = inject(StationKeyService).get();
  if (!deviceKey) {
    return next(req);
  }
  return next(req.clone({ setHeaders: { 'X-Device-Key': deviceKey } }));
};
