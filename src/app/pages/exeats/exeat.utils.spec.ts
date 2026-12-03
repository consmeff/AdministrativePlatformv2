import { localInputToIso, nightsAway, stageTone } from './exeat.utils';

describe('exeat utils', () => {
  it('colours stages as the guide says', () => {
    expect(stageTone('pending')).toBe('pending');
    expect(stageTone('approved')).toBe('admitted');
    expect(stageTone('out')).toBe('approved');
    expect(stageTone('overdue')).toBe('rejected');
    expect(stageTone('returned')).toBe('neutral');
  });

  it('counts nights covering 22:00', () => {
    // Fri 15:00 → Sun 10:00 covers Fri and Sat nights.
    expect(nightsAway('2026-12-04T15:00:00', '2026-12-06T10:00:00')).toBe(2);
    // Leaving after 22:00 doesn't cover that night.
    expect(nightsAway('2026-12-04T23:00:00', '2026-12-05T10:00:00')).toBe(0);
    // Back exactly at 22:00 isn't away that night.
    expect(nightsAway('2026-12-04T08:00:00', '2026-12-04T22:00:00')).toBe(0);
    expect(nightsAway('2026-12-04T08:00:00', '2026-12-04T22:01:00')).toBe(1);
  });

  it('adds the local offset to datetime-local values', () => {
    const iso = localInputToIso('2026-12-04T15:00');
    expect(iso).toMatch(/^2026-12-04T15:00:00[+-]\d\d:\d\d$/);
    expect(new Date(iso).getTime()).toBe(
      new Date('2026-12-04T15:00').getTime(),
    );
    expect(localInputToIso('')).toBe('');
  });
});
