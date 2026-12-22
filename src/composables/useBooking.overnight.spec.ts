import { describe, it, expect, vi } from 'vitest';

vi.mock('src/services/likhaClient', () => ({
  likhaClient: { request: vi.fn() },
  LIKHA_URL: 'http://localhost',
}));
vi.mock('@likha-erp/likha-sdk', () => ({
  readItems: vi.fn(), createItem: vi.fn(), updateItem: vi.fn(),
  uploadFiles: vi.fn(), readMe: vi.fn(),
}));
vi.mock('quasar', () => ({ LocalStorage: { getItem: vi.fn(), set: vi.fn(), remove: vi.fn() } }));
vi.mock('src/composables/useNotify', () => ({ useNotify: () => ({ notify: vi.fn() }) }));

import { hoursFor, overnightEnd, toHM, bookingIcs, type BookOpeningHour } from './useBooking';

const row = (over: Partial<BookOpeningHour>): BookOpeningHour => ({
  id: 'h1', tenant: 't1', court: null, day_of_week: 3,
  open_time: '07:00:00', close_time: '23:00:00', closed: false, ...over,
});

describe('hoursFor overnight windows', () => {
  it('same-day hours pass through unchanged', () => {
    expect(hoursFor([row({})], 'c1', 3)).toEqual({ open: 420, close: 1380 });
  });
  it('close before open extends past midnight (07:00–01:00 → 420..1500)', () => {
    expect(hoursFor([row({ close_time: '01:00:00' })], 'c1', 3)).toEqual({ open: 420, close: 1500 });
  });
  it('close exactly midnight becomes end-of-day 1440', () => {
    expect(hoursFor([row({ close_time: '00:00:00' })], 'c1', 3)).toEqual({ open: 420, close: 1440 });
  });
  it('closed days stay closed', () => {
    expect(hoursFor([row({ closed: true, close_time: '01:00:00' })], 'c1', 3)).toBeNull();
  });
});

describe('overnightEnd', () => {
  it('same-day end unchanged', () => {
    expect(overnightEnd(1320, 1380)).toBe(1380);
  });
  it('end before start wraps +1440 (22:00–01:00 → 1500)', () => {
    expect(overnightEnd(1320, 60)).toBe(1500);
  });
  it('end exactly midnight wraps to 1440', () => {
    expect(overnightEnd(1320, 0)).toBe(1440);
  });
});

describe('toHM extended minutes', () => {
  it('regular minutes unchanged', () => {
    expect(toHM(1320)).toBe('22:00');
  });
  it('1440 wraps to 00:00', () => {
    expect(toHM(1440)).toBe('00:00');
  });
  it('1500 wraps to 01:00', () => {
    expect(toHM(1500)).toBe('01:00');
  });
});

describe('bookingIcs overnight events', () => {
  const booking = {
    id: 'bk-1', ref: 'BK-1',
    tenant: { id: 't1', name: 'Arena', timezone: 'Asia/Manila', address: 'x' },
    slots: [
      { id: 's1', booking: 'bk-1', court: 'c1', date: '2026-11-23', start_time: '22:00:00', end_time: '23:00:00', duration_minutes: 60, price: 300, status: 'confirmed', held_until: null },
      { id: 's2', booking: 'bk-1', court: 'c1', date: '2026-11-23', start_time: '23:00:00', end_time: '01:00:00', duration_minutes: 120, price: 600, status: 'confirmed', held_until: null },
    ],
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any;

  it('end datetimes roll into the next day, never negative duration', () => {
    const ics = bookingIcs(booking, new Map([['c1', 'Court 1']]));
    expect(ics).toBeTruthy();
    const start = ics!.match(/DTSTART:(\d{8}T\d{6})Z/)![1];
    const end = ics!.match(/DTEND:(\d{8}T\d{6})Z/)![1];
    const parse = (s: string) => new Date(`${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}T${s.slice(9, 11)}:${s.slice(11, 13)}:${s.slice(13, 15)}Z`).getTime();
    const durMin = (parse(end) - parse(start)) / 60000;
    // 22:00–01:00 Asia/Manila = 3 hours, positive, crossing midnight UTC too
    expect(durMin).toBe(180);
    // contiguous run — single event for the whole evening
    expect(ics!.match(/BEGIN:VEVENT/g)!.length).toBe(1);
  });
});
