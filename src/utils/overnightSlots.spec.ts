import { describe, expect, it } from 'vitest';
import {
  absEndMin,
  absStartMin,
  assembleRuns,
  endUnwrapped,
  hmStr,
  occupancyIntervals,
  pieceToRow,
} from './overnightSlots';

describe('pieceToRow', () => {
  it('keeps ordinary daytime pieces on the evening date', () => {
    expect(pieceToRow('2026-12-25', 600, 660)).toEqual({ date: '2026-12-25', start: '10:00', end: '11:00' });
  });

  it('wraps the end of pieces crossing midnight (end < start representation)', () => {
    expect(pieceToRow('2026-12-25', 1380, 1440)).toEqual({ date: '2026-12-25', start: '23:00', end: '00:00' });
    expect(pieceToRow('2026-12-25', 1410, 1470)).toEqual({ date: '2026-12-25', start: '23:30', end: '00:30' });
  });

  it('moves pieces starting at/after midnight to the next date', () => {
    expect(pieceToRow('2026-12-25', 1440, 1500)).toEqual({ date: '2026-12-26', start: '00:00', end: '01:00' });
    expect(pieceToRow('2026-12-25', 1470, 1530)).toEqual({ date: '2026-12-26', start: '00:30', end: '01:30' });
  });

  it('handles month boundaries', () => {
    expect(pieceToRow('2026-12-31', 1440, 1500).date).toBe('2027-01-01');
  });
});

describe('occupancyIntervals', () => {
  it('translates same-date rows with end unwrapping', () => {
    const intervals = occupancyIntervals([
      { date: '2026-12-25', start_time: '22:00:00', end_time: '23:00:00' },
      { date: '2026-12-25', start_time: '23:00:00', end_time: '00:00:00' },
    ], '2026-12-25');
    expect(intervals).toContainEqual([1320, 1380]);
    expect(intervals).toContainEqual([1380, 1440]);
  });

  it('shifts next-date rows +1440 into the evening frame', () => {
    const intervals = occupancyIntervals([
      { date: '2026-12-26', start_time: '00:00:00', end_time: '01:00:00' },
    ], '2026-12-25');
    expect(intervals).toEqual([[1440, 1500]]);
  });

  it('ignores rows from unrelated dates', () => {
    expect(occupancyIntervals([
      { date: '2026-12-24', start_time: '22:00:00', end_time: '23:00:00' },
      { date: '2026-12-27', start_time: '22:00:00', end_time: '23:00:00' },
    ], '2026-12-25')).toEqual([]);
  });
});

describe('absolute time', () => {
  it('orders post-midnight pieces after evening pieces across dates', () => {
    const evening = { date: '2026-12-25', start_time: '22:00:00', end_time: '23:00:00' };
    const postmid = { date: '2026-12-26', start_time: '00:00:00', end_time: '01:00:00' };
    expect(absStartMin(postmid)).toBeGreaterThan(absStartMin(evening));
  });

  it('computes ends across midnight with end<start rows', () => {
    const spanning = { date: '2026-12-25', start_time: '23:00:00', end_time: '00:00:00' };
    const postmid = { date: '2026-12-26', start_time: '00:00:00', end_time: '01:00:00' };
    // 23:00–00:00 ends exactly when 00:00–01:00 starts — contiguous
    expect(absEndMin(spanning)).toBe(absStartMin(postmid));
  });

  it('hmStr wraps minutes past midnight', () => {
    expect(hmStr(1440)).toBe('00:00');
    expect(hmStr(1500)).toBe('01:00');
  });

  it('endUnwrapped adds a day when end <= start', () => {
    expect(endUnwrapped(1380, 0)).toBe(1440);
    expect(endUnwrapped(1410, 30)).toBe(1470);
    expect(endUnwrapped(600, 660)).toBe(660);
  });
});

describe('assembleRuns', () => {
  const piece = (date: string, st: string, en: string, court = 'c1') => ({
    date, start_time: st, end_time: en, court,
  });

  it('chains contiguous pieces across midnight into one run', () => {
    const runs = assembleRuns([
      piece('2026-12-26', '00:00:00', '01:00:00'),
      piece('2026-12-25', '22:00:00', '23:00:00'),
      piece('2026-12-25', '23:00:00', '00:00:00'),
    ], (p) => p.court);
    expect(runs).toHaveLength(1);
    expect(runs[0]!.pieces).toHaveLength(3);
    expect(runs[0]!.startDate).toBe('2026-12-25');
  });

  it('splits runs at gaps and court changes', () => {
    const runs = assembleRuns([
      piece('2026-12-25', '22:00:00', '23:00:00'),
      piece('2026-12-26', '00:00:00', '01:00:00'), // gap: missing 23-24
      piece('2026-12-25', '22:00:00', '23:00:00', 'c2'),
    ], (p) => p.court);
    expect(runs).toHaveLength(3);
  });

  it('interleaved courts still chain within their own court', () => {
    const runs = assembleRuns([
      piece('2026-12-25', '22:00:00', '23:00:00', 'c1'),
      piece('2026-12-25', '21:00:00', '22:00:00', 'c2'),
      piece('2026-12-25', '23:00:00', '00:00:00', 'c1'),
    ], (p) => p.court);
    const c1run = runs.find((r) => r.court === 'c1')!;
    expect(c1run.pieces).toHaveLength(2);
  });
});
