import { describe, expect, it } from 'vitest';
import {
  aggregateCustomers,
  inSegment,
  normalizePhoneKey,
  segmentCount,
  type CustomerBookingLike,
} from './customerInsights';

const TODAY = '2026-12-23';

function booking(partial: Partial<CustomerBookingLike>): CustomerBookingLike {
  return {
    id: partial.id ?? Math.random().toString(36).slice(2),
    status: 'confirmed',
    customer_name: 'PJ',
    total: 300,
    slots: [{ date: '2026-12-20' }],
    ...partial,
  };
}

describe('normalizePhoneKey', () => {
  it('collapses PH formats to the same last-10 key', () => {
    const a = normalizePhoneKey('0917 123 4567');
    const b = normalizePhoneKey('+63 917 123 4567');
    const c = normalizePhoneKey('639171234567');
    expect(a).toBe('9171234567');
    expect(a).toBe(b);
    expect(a).toBe(c);
  });

  it('returns null for short or empty input', () => {
    expect(normalizePhoneKey('12345')).toBeNull();
    expect(normalizePhoneKey('')).toBeNull();
    expect(normalizePhoneKey(null)).toBeNull();
  });
});

describe('aggregateCustomers', () => {
  it('groups bookings by linked user id', () => {
    const rows = aggregateCustomers([
      booking({ customer: 'user-1', slots: [{ date: '2026-12-01' }] }),
      booking({ customer: 'user-1', slots: [{ date: '2026-12-15' }] }),
      booking({ customer: 'user-2', customer_name: 'Omar' }),
    ], TODAY);
    expect(rows).toHaveLength(2);
    const pj = rows.find((r) => r.userId === 'user-1')!;
    expect(pj.visits).toBe(2);
    expect(pj.firstVisit).toBe('2026-12-01');
    expect(pj.lastVisit).toBe('2026-12-15');
  });

  it('groups unlinked bookings by normalized phone across formats', () => {
    const rows = aggregateCustomers([
      booking({ customer: null, customer_phone: '0917 123 4567' }),
      booking({ customer: null, customer_phone: '+639171234567' }),
    ], TODAY);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.visits).toBe(2);
  });

  it('merges unlinked legacy rows onto a user when the phone matches a linked booking', () => {
    const rows = aggregateCustomers([
      booking({ customer: 'user-1', customer_phone: '09171234567' }),
      booking({ customer: null, customer_phone: '+63 917 123 4567' }),
    ], TODAY);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.userId).toBe('user-1');
    expect(rows[0]!.visits).toBe(2);
  });

  it('keeps distinct phones as distinct people', () => {
    const rows = aggregateCustomers([
      booking({ customer: null, customer_phone: '09171111111' }),
      booking({ customer: null, customer_phone: '09172222222' }),
    ], TODAY);
    expect(rows).toHaveLength(2);
  });

  it('falls back to email, then name, when stronger keys are missing', () => {
    const rows = aggregateCustomers([
      booking({ customer: null, customer_phone: null, customer_email: 'A@x.com' }),
      booking({ customer: null, customer_phone: null, customer_email: 'a@x.com' }),
      booking({ customer: null, customer_phone: null, customer_email: null, customer_name: 'Siklab' }),
      booking({ customer: null, customer_phone: null, customer_email: null, customer_name: 'siklab ' }),
    ], TODAY);
    expect(rows).toHaveLength(2);
  });

  it('excludes cancelled, rejected and expired bookings but counts no_show', () => {
    const rows = aggregateCustomers([
      booking({ customer: 'user-1' }),
      booking({ customer: 'user-1', status: 'cancelled' }),
      booking({ customer: 'user-1', status: 'rejected' }),
      booking({ customer: 'user-1', status: 'expired' }),
      booking({ customer: 'user-1', status: 'no_show' }),
    ], TODAY);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.visits).toBe(2);
  });

  it('sums total spend across counted bookings', () => {
    const rows = aggregateCustomers([
      booking({ customer: 'user-1', total: 750 }),
      booking({ customer: 'user-1', total: 1050 }),
    ], TODAY);
    expect(rows[0]!.totalSpend).toBe(1800);
  });

  it('splits lastVisit (past) from nextBooking (future)', () => {
    const rows = aggregateCustomers([
      booking({ customer: 'user-1', slots: [{ date: '2026-12-20' }] }),
      booking({ customer: 'user-1', slots: [{ date: '2026-12-28' }] }),
    ], TODAY);
    expect(rows[0]!.lastVisit).toBe('2026-12-20');
    expect(rows[0]!.nextBooking).toBe('2026-12-28');
  });

  it('reports null lastVisit for customers whose only booking is upcoming', () => {
    const rows = aggregateCustomers([
      booking({ customer: 'user-1', slots: [{ date: '2026-12-30' }] }),
    ], TODAY);
    expect(rows[0]!.lastVisit).toBeNull();
    expect(rows[0]!.nextBooking).toBe('2026-12-30');
  });

  it('prefers contact details from the most recent booking', () => {
    const rows = aggregateCustomers([
      booking({ customer: 'user-1', customer_name: 'Old Name', customer_phone: '09171111111', slots: [{ date: '2026-12-01' }] }),
      booking({ customer: 'user-1', customer_name: 'New Name', customer_phone: null, slots: [{ date: '2026-12-20' }] }),
    ], TODAY);
    expect(rows[0]!.name).toBe('New Name');
    expect(rows[0]!.phone).toBe('09171111111');
  });
});

describe('segments', () => {
  const base = { userId: 'u', name: 'X', phone: null, email: null, totalSpend: 0, bookings: [], key: 'u:u' };

  it('regulars need 3+ visits', () => {
    expect(inSegment({ ...base, visits: 3, firstVisit: null, lastVisit: null, nextBooking: null }, 'regulars', TODAY)).toBe(true);
    expect(inSegment({ ...base, visits: 2, firstVisit: null, lastVisit: null, nextBooking: null }, 'regulars', TODAY)).toBe(false);
  });

  it('win-back: last visit over 21 days ago and nothing upcoming', () => {
    const stale = { ...base, visits: 5, firstVisit: '2026-10-01', lastVisit: '2026-11-15', nextBooking: null };
    expect(inSegment(stale, 'winback', TODAY)).toBe(true);
    expect(inSegment({ ...stale, lastVisit: '2026-12-20' }, 'winback', TODAY)).toBe(false);
    expect(inSegment({ ...stale, nextBooking: '2026-12-30' }, 'winback', TODAY)).toBe(false);
  });

  it('new: first visit within 30 days, including upcoming first visits', () => {
    expect(inSegment({ ...base, visits: 1, firstVisit: '2026-12-10', lastVisit: '2026-12-10', nextBooking: null }, 'new', TODAY)).toBe(true);
    expect(inSegment({ ...base, visits: 1, firstVisit: '2026-12-30', lastVisit: null, nextBooking: '2026-12-30' }, 'new', TODAY)).toBe(true);
    expect(inSegment({ ...base, visits: 4, firstVisit: '2026-08-01', lastVisit: '2026-12-20', nextBooking: null }, 'new', TODAY)).toBe(false);
  });

  it('segmentCount aggregates across customers', () => {
    const customers = aggregateCustomers([
      booking({ customer: 'user-1', slots: [{ date: '2026-12-01' }] }),
      booking({ customer: 'user-1', slots: [{ date: '2026-12-10' }] }),
      booking({ customer: 'user-1', slots: [{ date: '2026-12-20' }] }),
      booking({ customer: 'user-2', slots: [{ date: '2026-12-22' }] }),
    ], TODAY);
    expect(segmentCount(customers, 'regulars', TODAY)).toBe(1);
    expect(segmentCount(customers, 'new', TODAY)).toBe(2);
    expect(segmentCount(customers, 'all', TODAY)).toBe(2);
  });
});
