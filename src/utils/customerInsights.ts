// Pure helpers that aggregate a venue's bookings into per-customer rows for
// the Customers tab. Identity resolution mirrors the server-side linking
// flows (phone = last 10 digits, email exact lowercase) and adds a second
// pass that re-keys unlinked bookings onto a user when their phone matches a
// linked booking — partial legacy data still resolves to one person.

export interface CustomerSlotLike {
  date?: string | null;
  start_time?: string | null;
  end_time?: string | null;
  court?: string | { id?: string } | null;
  price?: number | null;
  status?: string | null;
}

export interface CustomerBookingLike {
  id: string;
  ref?: string | null;
  customer?: string | null;
  customer_name?: string | null;
  customer_phone?: string | null;
  customer_email?: string | null;
  status: string;
  total?: number | null;
  source?: string | null;
  slots?: CustomerSlotLike[] | null;
}

export interface VenueCustomer<B extends CustomerBookingLike = CustomerBookingLike> {
  key: string;
  /** null when every booking was anonymous free-text with no stable identity beyond name */
  userId: string | null;
  name: string;
  phone: string | null;
  email: string | null;
  visits: number;
  totalSpend: number;
  /** earliest slot date seen, past or future — "customer since" */
  firstVisit: string | null;
  /** latest slot date on or before today — null when only upcoming */
  lastVisit: string | null;
  /** earliest slot date after today — null when nothing upcoming */
  nextBooking: string | null;
  bookings: B[];
}

// Cancelled/rejected/expired never happened; no_show still consumed the court
// and usually the payment, so it stays — owners think of it as a visit.
const EXCLUDED_STATUSES = new Set(['cancelled', 'rejected', 'expired']);

/** Phone identity key: digits only, last 10 — same rule as the server flows,
 * so "0917 123 4567", "+639171234567" and "9171234567" all collapse. */
export function normalizePhoneKey(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const digits = raw.replace(/[^0-9]/g, '');
  if (digits.length < 10) return null;
  return digits.slice(-10);
}

function normalizeEmailKey(raw: string | null | undefined): string | null {
  const trimmed = (raw ?? '').trim().toLowerCase();
  return trimmed.includes('@') ? trimmed : null;
}

function identityKey(b: CustomerBookingLike): string {
  if (b.customer) return `u:${b.customer}`;
  const phone = normalizePhoneKey(b.customer_phone);
  if (phone) return `p:${phone}`;
  const email = normalizeEmailKey(b.customer_email);
  if (email) return `e:${email}`;
  return `n:${(b.customer_name ?? 'unknown').trim().toLowerCase()}`;
}

function slotDates(b: CustomerBookingLike): string[] {
  return (b.slots ?? [])
    .map((s) => s.date ?? '')
    .filter((d) => /^\d{4}-\d{2}-\d{2}/.test(d))
    .map((d) => d.slice(0, 10));
}

export function aggregateCustomers<B extends CustomerBookingLike>(
  bookings: B[],
  today: string,
): VenueCustomer<B>[] {
  const counted = bookings.filter((b) => !EXCLUDED_STATUSES.has(b.status));

  // Pass 1: phones seen on linked bookings map to that user, so unlinked
  // legacy rows with the same phone merge into the same person.
  const phoneToUser = new Map<string, string>();
  for (const b of counted) {
    if (!b.customer) continue;
    const phone = normalizePhoneKey(b.customer_phone);
    if (phone && !phoneToUser.has(phone)) phoneToUser.set(phone, b.customer);
  }

  const groups = new Map<string, B[]>();
  for (const b of counted) {
    let key = identityKey(b);
    if (!b.customer) {
      const phone = normalizePhoneKey(b.customer_phone);
      const linked = phone ? phoneToUser.get(phone) : undefined;
      if (linked) key = `u:${linked}`;
    }
    const list = groups.get(key) ?? [];
    list.push(b);
    groups.set(key, list);
  }

  const customers: VenueCustomer<B>[] = [];
  for (const [key, rows] of groups) {
    // Most recent booking first — its contact details are the freshest.
    const sorted = [...rows].sort((a, b2) => {
      const aMax = slotDates(a).sort().pop() ?? '';
      const bMax = slotDates(b2).sort().pop() ?? '';
      return bMax.localeCompare(aMax);
    });
    const dates = sorted.flatMap(slotDates).sort();
    const past = dates.filter((d) => d <= today);
    const future = dates.filter((d) => d > today);
    const pick = (choose: (b: CustomerBookingLike) => string | null | undefined): string | null => {
      for (const b of sorted) {
        const v = choose(b);
        if (v && v.trim()) return v.trim();
      }
      return null;
    };
    customers.push({
      key,
      userId: key.startsWith('u:') ? key.slice(2) : null,
      name: pick((b) => b.customer_name) ?? 'Unknown',
      phone: pick((b) => b.customer_phone),
      email: pick((b) => b.customer_email),
      visits: rows.length,
      totalSpend: rows.reduce((sum, b) => sum + (Number(b.total) || 0), 0),
      firstVisit: dates[0] ?? null,
      lastVisit: past.length ? past[past.length - 1]! : null,
      nextBooking: future.length ? future[0]! : null,
      bookings: sorted,
    });
  }
  return customers;
}

export type CustomerSegment = 'all' | 'regulars' | 'winback' | 'new';

const WINBACK_DAYS = 21;
const NEW_DAYS = 30;

function addDaysISO(date: string, delta: number): string {
  const d = new Date(`${date}T12:00:00`);
  d.setDate(d.getDate() + delta);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function inSegment(c: VenueCustomer, segment: CustomerSegment, today: string): boolean {
  if (segment === 'all') return true;
  if (segment === 'regulars') return c.visits >= 3;
  if (segment === 'winback') {
    return Boolean(c.lastVisit) && !c.nextBooking && c.lastVisit! < addDaysISO(today, -WINBACK_DAYS);
  }
  // new: first-ever visit within the last NEW_DAYS (or still upcoming)
  return Boolean(c.firstVisit) && c.firstVisit! >= addDaysISO(today, -NEW_DAYS);
}

export function segmentCount(customers: VenueCustomer[], segment: CustomerSegment, today: string): number {
  return customers.filter((c) => inSegment(c, segment, today)).length;
}
