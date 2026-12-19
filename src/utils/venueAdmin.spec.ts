import { describe, expect, it } from 'vitest';
import {
  activeSlots,
  bookingHasDate,
  bookingTimeSummary,
  canCancelBooking,
  canCheckIn,
  canManuallyConfirm,
  durationOptions,
  fmtDate,
  fmtTime,
  minutesOf,
  normalizeIdArray,
  operationsSnapshot,
  rangesOverlap,
  type AdminBookingLike,
  type AdminSlotLike,
} from './venueAdmin';

const slot = (overrides: Partial<AdminSlotLike> = {}): AdminSlotLike => ({
  court: 'c1', date: '2026-12-19', start_time: '14:00:00', end_time: '15:00:00',
  status: 'confirmed', price: 400, ...overrides,
});

const booking = (overrides: Partial<AdminBookingLike> = {}): AdminBookingLike => ({
  id: 'b1', ref: 'BK-1', customer_name: 'Juan', status: 'confirmed',
  payment_status: 'paid', total: 400, slots: [slot()], ...overrides,
});

describe('venueAdmin time helpers', () => {
  it('formats venue-local dates and times for scanning', () => {
    expect(fmtTime('14:30:00')).toBe('2:30 PM');
    expect(fmtTime('00:00:00')).toBe('12:00 AM');
    expect(fmtDate('2026-12-19', '2026-12-19')).toBe('Today');
    expect(fmtDate('2026-12-20', '2026-12-19')).toBe('Tomorrow');
    expect(minutesOf('09:15:00')).toBe(555);
  });

  it('detects overlap with strict end/start adjacency', () => {
    expect(rangesOverlap(60, 120, 90, 150)).toBe(true);
    expect(rangesOverlap(60, 120, 120, 180)).toBe(false);
  });
});

describe('venueAdmin booking helpers', () => {
  it('summarizes court time with extra slot count', () => {
    const b = booking({
      slots: [
        slot(),
        slot({ start_time: '15:00:00', end_time: '16:00:00' }),
        slot({ court: 'c2', date: '2026-12-20' }),
      ],
    });
    expect(bookingTimeSummary(b, (id) => `Court ${id.slice(1)}`, '2026-12-19'))
      .toBe('Today · 2:00–4:00 PM · Court 1 +1');
  });

  it('does not merge non-contiguous slots into one misleading time range', () => {
    const b = booking({
      slots: [
        slot(),
        slot({ start_time: '16:00:00', end_time: '17:00:00' }),
      ],
    });
    expect(bookingTimeSummary(b, () => 'Court 1', '2026-12-19'))
      .toBe('Today · 2:00–3:00 PM · Court 1 +1');
  });

  it('excludes cancelled slots from active/visible operations', () => {
    const b = booking({ slots: [slot({ status: 'cancelled' })] });
    expect(activeSlots(b.slots)).toHaveLength(0);
    expect(bookingHasDate(b, '2026-12-19')).toBe(false);
    expect(bookingTimeSummary(b)).toBe('No active slots');
  });

  it('derives staff action availability from status', () => {
    expect(canCheckIn(booking())).toBe(true);
    expect(canCancelBooking(booking())).toBe(true);
    expect(canManuallyConfirm(booking())).toBe(false);
    expect(canManuallyConfirm(booking({ status: 'pending_payment', payment_status: 'unpaid' }))).toBe(true);
  });
});

describe('operationsSnapshot', () => {
  it('counts today operations and payment queue separately', () => {
    const rows = [
      booking(),
      booking({ id: 'b2', status: 'checked_in' }),
      booking({ id: 'b3', status: 'pending_payment', payment_status: 'pending_verification', total: 800 }),
      booking({ id: 'b4', status: 'cancelled', payment_status: 'unpaid' }),
      booking({ id: 'b5', slots: [slot({ date: '2026-12-20' })] }),
    ];
    expect(operationsSnapshot(rows, '2026-12-19', 14 * 60)).toEqual({
      bookingsToday: 3,
      upcomingToday: 2,
      checkedInToday: 1,
      pendingVerification: 1,
      revenueToday: 800,
    });
  });

  it('uses paid payment rows for discounted or free walk-in revenue', () => {
    const rows = [
      booking({ total: 400, payments: [{ amount: 250, status: 'paid' }] }),
      booking({ id: 'b2', total: 400, payments: [{ amount: 0, status: 'paid' }] }),
    ];
    expect(operationsSnapshot(rows, '2026-12-19', 14 * 60).revenueToday).toBe(250);
  });
});

describe('configuration helpers', () => {
  it('normalizes Directus json id arrays', () => {
    expect(normalizeIdArray(['a', 'b'])).toEqual(['a', 'b']);
    expect(normalizeIdArray('["a","b"]')).toEqual(['a', 'b']);
    expect(normalizeIdArray(null)).toEqual([]);
  });

  it('builds duration choices in venue slot increments', () => {
    expect(durationOptions(30, 60, 120)).toEqual([60, 90, 120]);
    expect(durationOptions(60, 60, 240)).toEqual([60, 120, 180, 240]);
  });
});
