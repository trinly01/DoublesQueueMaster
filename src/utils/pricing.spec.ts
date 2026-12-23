import { describe, expect, it } from 'vitest';
import {
  cellPrice,
  hmToMinutes,
  hourlyRateAtMinute,
  minutesToHm,
  parseRateWindows,
  rateRange,
  runPrice,
  sortRateWindows,
  validateRateWindows,
} from './pricing';

const WINDOWS = [
  { start: '06:00', end: '12:00', rate: 150 },
  { start: '12:00', end: '23:00', rate: 250 },
];

describe('parseRateWindows', () => {
  it('parses a valid window array and keeps order', () => {
    expect(parseRateWindows(WINDOWS)).toEqual(WINDOWS);
  });

  it('drops malformed entries instead of throwing', () => {
    expect(parseRateWindows([
      ...WINDOWS,
      { start: 'x', end: '12:00', rate: 100 },
      { start: '10:00', end: '10:00', rate: 100 },
      { start: '10:00', end: '11:00', rate: -5 },
      { start: '10:00', end: '11:00' },
      'junk',
      null,
    ])).toEqual(WINDOWS);
  });

  it('returns empty for non-array input', () => {
    expect(parseRateWindows(null)).toEqual([]);
    expect(parseRateWindows(undefined)).toEqual([]);
    expect(parseRateWindows('06:00')).toEqual([]);
    expect(parseRateWindows({ start: '06:00' })).toEqual([]);
  });

  it('accepts HH:MM:SS times', () => {
    expect(parseRateWindows([{ start: '06:00:00', end: '12:00:00', rate: 150 }])).toHaveLength(1);
  });
});

describe('hourlyRateAtMinute', () => {
  it('uses the window containing the start minute', () => {
    expect(hourlyRateAtMinute(WINDOWS, 150, 6 * 60)).toBe(150);
    expect(hourlyRateAtMinute(WINDOWS, 150, 11 * 60 + 59)).toBe(150);
    expect(hourlyRateAtMinute(WINDOWS, 150, 12 * 60)).toBe(250);
    expect(hourlyRateAtMinute(WINDOWS, 150, 22 * 60)).toBe(250);
  });

  it('falls back to the base rate outside windows', () => {
    expect(hourlyRateAtMinute(WINDOWS, 150, 5 * 60)).toBe(150);
    expect(hourlyRateAtMinute(WINDOWS, 400, 23 * 60)).toBe(400);
  });

  it('first matching window wins when windows overlap', () => {
    const overlap = [
      { start: '12:00', end: '18:00', rate: 250 },
      { start: '12:00', end: '23:00', rate: 300 },
    ];
    expect(hourlyRateAtMinute(overlap, 150, 13 * 60)).toBe(250);
  });
});

describe('cellPrice / runPrice', () => {
  it('prices a one-hour cell by its start time', () => {
    expect(cellPrice(WINDOWS, 150, 11 * 60, 60)).toBe(150);
    expect(cellPrice(WINDOWS, 150, 12 * 60, 60)).toBe(250);
  });

  it('prorates partial cells', () => {
    expect(cellPrice(WINDOWS, 150, 12 * 60, 30)).toBe(125);
  });

  it('a run crossing the noon boundary mixes rates', () => {
    // 11:00–13:00 → 1h @150 + 1h @250
    expect(runPrice(WINDOWS, 150, 11 * 60, 120, 60)).toBe(400);
  });

  it('a flat-rate venue prices runs linearly', () => {
    expect(runPrice([], 400, 11 * 60, 180, 60)).toBe(1200);
  });
});

describe('rateRange', () => {
  it('reports a varying range when windows differ from base', () => {
    expect(rateRange(WINDOWS, 150)).toEqual({ min: 150, max: 250, varies: true });
  });

  it('reports a flat rate without windows', () => {
    expect(rateRange([], 400)).toEqual({ min: 400, max: 400, varies: false });
  });
});

describe('hmToMinutes', () => {
  it('parses HH:MM and rejects out-of-range values', () => {
    expect(hmToMinutes('06:30')).toBe(390);
    expect(hmToMinutes('12:00:00')).toBe(720);
    expect(hmToMinutes('24:00')).toBeNull();
    expect(hmToMinutes('x')).toBeNull();
    expect(hmToMinutes(null)).toBeNull();
  });
});

describe('validateRateWindows', () => {
  it('accepts a valid non-overlapping day split', () => {
    expect(validateRateWindows([
      { start: '06:00', end: '12:00', rate: 150 },
      { start: '12:00', end: '23:00', rate: 250 },
    ])).toBe('');
  });

  it('accepts an empty window list (flat pricing)', () => {
    expect(validateRateWindows([])).toBe('');
  });

  it('rejects zero-length windows (end equal to start)', () => {
    expect(validateRateWindows([{ start: '12:00', end: '12:00', rate: 150 }])).toMatch(/differ from the start/);
  });

  it('rejects negative rates', () => {
    expect(validateRateWindows([{ start: '06:00', end: '12:00', rate: -1 }])).toMatch(/zero or more/);
  });

  it('rejects overlapping windows regardless of input order', () => {
    expect(validateRateWindows([
      { start: '12:00', end: '18:00', rate: 250 },
      { start: '06:00', end: '13:00', rate: 150 },
    ])).toMatch(/overlap/);
  });

  it('allows touching boundaries (end equals next start)', () => {
    expect(validateRateWindows([
      { start: '06:00', end: '12:00', rate: 150 },
      { start: '12:00', end: '18:00', rate: 250 },
    ])).toBe('');
  });
});

describe('sortRateWindows', () => {
  it('orders by start time without mutating the input', () => {
    const input = [
      { start: '12:00', end: '18:00', rate: 250 },
      { start: '06:00', end: '12:00', rate: 150 },
    ];
    const sorted = sortRateWindows(input);
    expect(sorted[0].start).toBe('06:00');
    expect(input[0].start).toBe('12:00');
  });
});

describe('minutesToHm', () => {
  it('round-trips with hmToMinutes', () => {
    for (const m of [0, 360, 720, 1350, 1430]) {
      expect(hmToMinutes(minutesToHm(m))).toBe(m);
    }
  });
});

describe('overnight rate lookup', () => {
  const windows = parseRateWindows([
    { start: '18:00', end: '23:00', rate: 400 },
    { start: '23:00', end: '23:59', rate: 450 },
  ]);
  it('extended minutes (>= 1440) resolve by time-of-day', () => {
    expect(hourlyRateAtMinute(windows, 300, 1200)).toBe(400); // 20:00 same day
    expect(hourlyRateAtMinute(windows, 300, 1410)).toBe(450); // 23:30 same day
    // 23:30 next day = 1410 + 1440 — same time-of-day rate
    expect(hourlyRateAtMinute(windows, 300, 1410 + 1440)).toBe(450);
    // 01:30 next day = 1530 extended — no overnight window defined → base rate
    expect(hourlyRateAtMinute(windows, 300, 1530)).toBe(300);
  });
});

describe('overnight rate windows', () => {
  const overnight = [{ start: '15:00', end: '01:00', rate: 350 }];

  it('parseRateWindows keeps end-before-start windows', () => {
    expect(parseRateWindows(overnight)).toHaveLength(1);
  });

  it('parseRateWindows still drops zero-length windows', () => {
    expect(parseRateWindows([{ start: '15:00', end: '15:00', rate: 350 }])).toHaveLength(0);
  });

  it('matches late-evening starts inside the window', () => {
    expect(hourlyRateAtMinute(overnight, 200, 22 * 60)).toBe(350);
    expect(hourlyRateAtMinute(overnight, 200, 23 * 60)).toBe(350);
  });

  it('matches post-midnight starts inside the window', () => {
    expect(hourlyRateAtMinute(overnight, 200, 0)).toBe(350);
    expect(hourlyRateAtMinute(overnight, 200, 30)).toBe(350);
  });

  it('matches extended minutes for overnight slots', () => {
    // 1440 = midnight of the next day — mods to time-of-day before matching
    expect(hourlyRateAtMinute(overnight, 200, 1440)).toBe(350);
  });

  it('falls back outside the window on both sides of midnight', () => {
    expect(hourlyRateAtMinute(overnight, 200, 14 * 60)).toBe(200);
    expect(hourlyRateAtMinute(overnight, 200, 60)).toBe(200); // 01:00 = end, exclusive
  });

  it('prices the client 22:00–01:00 scenario at 3 × 350', () => {
    expect(runPrice(overnight, 200, 22 * 60, 180, 60)).toBe(1050);
  });

  it('validateRateWindows accepts overnight windows', () => {
    expect(validateRateWindows(overnight)).toBe('');
  });

  it('validateRateWindows catches overlap across the midnight wrap', () => {
    // 23:00–02:00 overnight overlaps 15:00–01:00 on 23:00–01:00
    expect(validateRateWindows([...overnight, { start: '23:00', end: '02:00', rate: 400 }])).toMatch(/overlap/);
  });

  it('validateRateWindows catches overlap in the post-midnight range', () => {
    // 00:00–06:00 normal overlaps the [0, 01:00) wrapped tail of 15:00–01:00
    expect(validateRateWindows([...overnight, { start: '00:00', end: '06:00', rate: 100 }])).toMatch(/overlap/);
  });

  it('validateRateWindows allows non-overlapping overnight + morning windows', () => {
    expect(validateRateWindows([...overnight, { start: '07:00', end: '15:00', rate: 200 }])).toBe('');
  });
});
