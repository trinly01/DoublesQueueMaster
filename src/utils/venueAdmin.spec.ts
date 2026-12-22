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
  subscriptionPlanLabel,
  subscriptionStatusLabel,
  venueNewBookingsDisabled,
  venueSubscriptionNotice,
  venueTrendSeries,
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

describe('venueTrendSeries', () => {
  it('zero-fills a 14-day operating window ending on the requested date', () => {
    const points = venueTrendSeries([], [], '2026-12-19', 14);
    expect(points).toHaveLength(14);
    expect(points[0]).toMatchObject({ date: '2026-12-06', bookings: 0, revenue: 0 });
    expect(points[13]).toMatchObject({ date: '2026-12-19', bookings: 0, revenue: 0 });
    expect(points[13].label).toBe('Dec 19');
  });

  it('counts a booking once per service date even when it has several slots', () => {
    const points = venueTrendSeries([
      { booking: 'b1', date: '2026-12-19', status: 'confirmed' },
      { booking: 'b1', date: '2026-12-19', status: 'confirmed' },
      { booking: 'b2', date: '2026-12-19', status: 'held' },
      { booking: 'b3', date: '2026-12-19', status: 'released' },
      { booking: 'b4', date: '2026-12-19', status: 'cancelled' },
      { booking: { id: 'b5', status: 'cancelled' }, date: '2026-12-19', status: 'confirmed' },
    ], [], '2026-12-19', 14);
    expect(points[13].bookings).toBe(2);
  });

  it('sums paid revenue by payment date and ignores rows outside the window', () => {
    const points = venueTrendSeries([], [
      { amount: 400, status: 'paid', paid_at: '2026-12-19T10:00:00' },
      { amount: '250.50', status: 'paid', date_created: '2026-12-18T12:00:00' },
      { amount: 999, status: 'pending', paid_at: '2026-12-19T10:00:00' },
      { amount: 999, status: 'paid', paid_at: '2026-12-05T10:00:00' },
    ], '2026-12-19', 14);
    expect(points[13].revenue).toBe(400);
    expect(points[12].revenue).toBe(250.5);
    expect(points.reduce((sum, point) => sum + point.revenue, 0)).toBe(650.5);
  });

  it('excludes payments of cancelled/rejected/expired bookings — voids, not revenue', () => {
    const points = venueTrendSeries([], [
      { booking: { id: 'b1', status: 'cancelled' }, amount: 400, status: 'paid', paid_at: '2026-12-19T10:00:00' },
      { booking: { id: 'b2', status: 'expired' }, amount: 400, status: 'paid', paid_at: '2026-12-19T10:00:00' },
      { booking: { id: 'b3', status: 'rejected' }, amount: 400, status: 'paid', paid_at: '2026-12-19T10:00:00' },
      { booking: { id: 'b4', status: 'confirmed' }, amount: 400, status: 'paid', paid_at: '2026-12-19T10:00:00' },
      { booking: { id: 'b5', status: 'no_show' }, amount: 250, status: 'paid', paid_at: '2026-12-19T11:00:00' },
      { booking: 'b6', amount: 100, status: 'paid', paid_at: '2026-12-19T12:00:00' },
    ], '2026-12-19', 14);
    // only confirmed (400) + no_show forfeit (250) + legacy string-shaped booking (100)
    expect(points[13].revenue).toBe(750);
  });
});


describe('venueSubscriptionNotice', () => {
  const trialVenue = {
    status: 'active',
    subscription_plan: 'trial',
    subscription_status: 'trialing',
    subscription_renews_at: '2027-01-09',
  };

  it('shows a near-end trial reminder within thirty days', () => {
    const notice = venueSubscriptionNotice(trialVenue, '2026-12-19');
    expect(notice).toMatchObject({
      kind: 'upcoming',
      severity: 'info',
      daysUntil: 21,
      isTrial: true,
    });
    expect(notice?.title).toBe('Trial ends in 21 days');
  });

  it('uses stronger warning copy inside the final week and on the due date', () => {
    expect(venueSubscriptionNotice({
      status: 'active', subscription_status: 'active', subscription_renews_at: '2027-01-09',
    }, '2027-01-05')).toMatchObject({ kind: 'upcoming', severity: 'warning', daysUntil: 4 });
    expect(venueSubscriptionNotice(trialVenue, '2027-01-09')).toMatchObject({
      kind: 'due-today', severity: 'warning', daysUntil: 0,
    });
  });

  it('does not show a reminder before the thirty-day window or without a renewal date', () => {
    expect(venueSubscriptionNotice(trialVenue, '2026-11-01')).toBeNull();
    expect(venueSubscriptionNotice({ status: 'active', subscription_status: 'active' }, '2026-12-19')).toBeNull();
  });

  it('counts down the seven-day grace period after expiry', () => {
    const notice = venueSubscriptionNotice({
      status: 'active',
      subscription_status: 'past_due',
      subscription_renews_at: '2027-01-01',
    }, '2027-01-05');
    expect(notice).toMatchObject({
      kind: 'past-due', severity: 'warning', daysUntil: -4, graceDaysLeft: 3,
    });
    expect(venueNewBookingsDisabled({
      status: 'active', subscription_status: 'past_due', subscription_renews_at: '2027-01-01',
    }, '2027-01-05')).toBe(false);
  });

  it('treats an elapsed grace period as operationally disabled even before the sweeper runs', () => {
    const venue = {
      status: 'active',
      subscription_status: 'past_due',
      subscription_renews_at: '2027-01-01',
    };
    expect(venueSubscriptionNotice(venue, '2027-01-09')).toMatchObject({
      kind: 'grace-ended', severity: 'critical',
    });
    expect(venueNewBookingsDisabled(venue, '2027-01-09')).toBe(true);
  });

  it('prioritizes suspended and cancelled states over the countdown', () => {
    expect(venueSubscriptionNotice({
      ...trialVenue, status: 'suspended', suspension_reason: 'billing',
    }, '2026-12-19')).toMatchObject({ kind: 'suspended', severity: 'critical' });
    expect(venueNewBookingsDisabled({
      ...trialVenue, status: 'suspended', suspension_reason: 'billing',
    }, '2026-12-19')).toBe(true);
    expect(venueNewBookingsDisabled({
      ...trialVenue, subscription_status: 'cancelled',
    }, '2026-12-19')).toBe(true);
  });

  it('formats billing labels for staff-facing read-only details', () => {
    expect(subscriptionPlanLabel('trial')).toBe('Trial');
    expect(subscriptionStatusLabel('past_due')).toBe('Past due');
    expect(subscriptionStatusLabel(null)).toBe('Not configured');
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
