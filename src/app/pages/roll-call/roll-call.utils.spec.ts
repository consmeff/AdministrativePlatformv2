import { HttpErrorResponse } from '@angular/common/http';
import { apiErrorMessage, currentNightDate } from './roll-call.utils';

describe('roll call utils', () => {
  describe('currentNightDate', () => {
    it('counts the small hours as the previous night', () => {
      expect(currentNightDate(new Date(2026, 11, 2, 1, 30))).toBe('2026-12-01');
    });

    it('counts 11:59 as the previous night', () => {
      expect(currentNightDate(new Date(2026, 11, 2, 11, 59))).toBe(
        '2026-12-01',
      );
    });

    it('counts noon onwards as tonight', () => {
      expect(currentNightDate(new Date(2026, 11, 2, 12, 0))).toBe('2026-12-02');
      expect(currentNightDate(new Date(2026, 11, 2, 21, 14))).toBe(
        '2026-12-02',
      );
    });

    it('crosses month boundaries', () => {
      expect(currentNightDate(new Date(2026, 0, 1, 3, 0))).toBe('2025-12-31');
    });
  });

  describe('apiErrorMessage', () => {
    const error = (status: number, body: unknown) =>
      new HttpErrorResponse({ status, error: body });

    it('shows the first non-field error as-is', () => {
      expect(
        apiErrorMessage(
          error(400, { non_field_errors: ['Roll call is closed', 'x'] }),
        ),
      ).toBe('Roll call is closed');
    });

    it('falls back to the first field error', () => {
      expect(
        apiErrorMessage(
          error(422, { errors: { student_id: ['Student not found'] } }),
        ),
      ).toBe('Student not found');
    });

    it('uses detail for permission errors', () => {
      expect(apiErrorMessage(error(403, { detail: 'Not allowed.' }))).toBe(
        'Not allowed.',
      );
    });

    it('reports network failures', () => {
      expect(apiErrorMessage(error(0, null))).toContain('Unable to reach');
    });

    it('uses the fallback for anything else', () => {
      expect(apiErrorMessage(new Error('boom'), 'Fallback')).toBe('Fallback');
    });
  });
});
