// Pure helpers for the venue-admin console. Kept API-free so the operational
// rules are cheap to unit-test and reuse across pages.

export interface AdminSlotLike {
  court: string;
  date: string;
  start_time: string;
  end_time: string;
  status: string;
  price?: number | string | null;
}

export interface AdminPaymentLike {
  amount?: number | string | null;
  status?: string | null;
}

export interface AdminBookingLike {
  id: string;
  ref?: string | null;
  customer_name: string;
  status: string;
  payment_status: string;
  total?: number | string | null;
  slots?: AdminSlotLike[] | null;
  payments?: AdminPaymentLike[] | null;
}

export interface StatusMeta {
  label: string;
  color: string;
  icon: string;
}

const BOOKING_STATUS: Record<string, StatusMeta> = {
  pending_payment: { label: 'Awaiting payment', color: 'orange', icon: 'schedule' },
  confirmed: { label: 'Confirmed', color: 'positive', icon: 'check_circle' },
  checked_in: { label: 'Checked in', color: 'primary', icon: 'how_to_reg' },
  completed: { label: 'Completed', color: 'blue-grey', icon: 'task_alt' },
  cancelled: { label: 'Cancelled', color: 'grey', icon: 'cancel' },
  rejected: { label: 'Rejected', color: 'negative', icon: 'block' },
  no_show: { label: 'No-show', color: 'deep-orange', icon: 'person_off' },
  expired: { label: 'Expired', color: 'grey-6', icon: 'timer_off' },
};

const PAYMENT_STATUS: Record<string, StatusMeta> = {
  unpaid: { label: 'Unpaid', color: 'orange', icon: 'payments' },
  pending_verification: { label: 'Verify payment', color: 'amber-9', icon: 'receipt_long' },
  paid: { label: 'Paid', color: 'positive', icon: 'check_circle' },
  refunded: { label: 'Refunded', color: 'blue-grey', icon: 'undo' },
  failed: { label: 'Failed', color: 'negative', icon: 'error' },
};

export function bookingStatusMeta(status: string | null | undefined): StatusMeta {
  return BOOKING_STATUS[status ?? ''] ?? { label: status || 'Unknown', color: 'grey', icon: 'help' };
}

export function paymentStatusMeta(status: string | null | undefined): StatusMeta {
  return PAYMENT_STATUS[status ?? ''] ?? { label: status || 'Unknown', color: 'grey', icon: 'help' };
}

export function minutesOf(time: string | null | undefined): number {
  if (!time) return 0;
  const [h, m] = time.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

export function fmtTime(time: string | null | undefined): string {
  if (!time) return '';
  const mins = minutesOf(time);
  const h24 = Math.floor(mins / 60) % 24;
  const suffix = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 || 12;
  return `${h12}:${String(mins % 60).padStart(2, '0')} ${suffix}`;
}

export function fmtTimeRange(startTime: string, endTime: string): string {
  const start = fmtTime(startTime);
  const end = fmtTime(endTime);
  const [startTimeOnly, startSuffix] = start.split(' ');
  const endSuffix = end.split(' ')[1];
  return startSuffix === endSuffix ? `${startTimeOnly}–${end}` : `${start}–${end}`;
}

export function localDateString(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00`);
  d.setDate(d.getDate() + days);
  return localDateString(d);
}

export function fmtDate(date: string | null | undefined, today?: string): string {
  if (!date) return '';
  const now = today ?? localDateString(new Date());
  if (date === now) return 'Today';
  if (date === addDays(now, 1)) return 'Tomorrow';
  const dt = new Date(`${date}T12:00:00`);
  return dt.toLocaleDateString('en-PH', { weekday: 'short', month: 'short', day: 'numeric' });
}

export function rangesOverlap(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && aEnd > bStart;
}

export function activeSlots<T extends AdminSlotLike>(slots: T[] | null | undefined): T[] {
  return (slots ?? []).filter((s) => s.status === 'held' || s.status === 'confirmed');
}

export function visibleSlots<T extends AdminSlotLike>(slots: T[] | null | undefined): T[] {
  return (slots ?? []).filter((s) => s.status !== 'cancelled');
}

export function bookingHasDate(booking: AdminBookingLike, date: string): boolean {
  return visibleSlots(booking.slots).some((s) => s.date === date);
}

export function bookingStartKey(booking: AdminBookingLike): string {
  const slots = visibleSlots(booking.slots);
  if (!slots.length) return '9999-12-31T23:59';
  const first = [...slots].sort((a, b) =>
    `${a.date}T${a.start_time}`.localeCompare(`${b.date}T${b.start_time}`),
  )[0];
  return `${first.date}T${first.start_time}`;
}

export function bookingEndKey(booking: AdminBookingLike): string {
  const slots = visibleSlots(booking.slots);
  if (!slots.length) return '0000-01-01T00:00';
  const last = [...slots].sort((a, b) =>
    `${a.date}T${a.end_time}`.localeCompare(`${b.date}T${b.end_time}`),
  )[slots.length - 1];
  return `${last.date}T${last.end_time}`;
}

/** Compact scan-friendly schedule: "Today · 2:00–4:00 PM · Court 1 +1". */
export function bookingTimeSummary(
  booking: AdminBookingLike,
  courtName: (courtId: string) => string = () => 'Court',
  today?: string,
): string {
  const slots = visibleSlots(booking.slots);
  if (!slots.length) return 'No active slots';
  const first = [...slots].sort((a, b) =>
    `${a.date}T${a.start_time}`.localeCompare(`${b.date}T${b.start_time}`),
  )[0];
  const orderedRun = slots
    .filter((s) => s.date === first.date && s.court === first.court)
    .sort((a, b) => a.start_time.localeCompare(b.start_time));
  const run = [first];
  let endMinutes = minutesOf(first.end_time);
  for (const candidate of orderedRun.slice(1)) {
    if (minutesOf(candidate.start_time) !== endMinutes) break;
    run.push(candidate);
    endMinutes = minutesOf(candidate.end_time);
  }
  const start = Math.min(...run.map((s) => minutesOf(s.start_time)));
  const end = Math.max(...run.map((s) => minutesOf(s.end_time)));
  const extra = slots.length - run.length;
  const pad = (mins: number) => `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}:00`;
  return `${fmtDate(first.date, today)} · ${fmtTimeRange(pad(start), pad(end))} · ${courtName(first.court)}${extra > 0 ? ` +${extra}` : ''}`;
}

export interface OperationsSnapshot {
  bookingsToday: number;
  upcomingToday: number;
  checkedInToday: number;
  pendingVerification: number;
  revenueToday: number;
}

const LIVE_STATUSES = new Set(['pending_payment', 'confirmed', 'checked_in', 'completed']);

function paidRevenue(booking: AdminBookingLike): number {
  const paidRows = (booking.payments ?? []).filter((p) => p.status === 'paid');
  if (paidRows.length) return paidRows.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
  return booking.payment_status === 'paid' ? Number(booking.total) || 0 : 0;
}

export function operationsSnapshot(
  bookings: AdminBookingLike[],
  today: string,
  nowMinutes: number,
): OperationsSnapshot {
  const todays = bookings.filter((b) => bookingHasDate(b, today) && LIVE_STATUSES.has(b.status));
  const upcoming = todays.filter((b) => {
    const first = visibleSlots(b.slots)
      .filter((s) => s.date === today)
      .sort((a, z) => a.start_time.localeCompare(z.start_time))[0];
    return first != null && minutesOf(first.end_time) >= nowMinutes && ['pending_payment', 'confirmed'].includes(b.status);
  });
  return {
    bookingsToday: todays.length,
    upcomingToday: upcoming.length,
    checkedInToday: todays.filter((b) => b.status === 'checked_in').length,
    pendingVerification: bookings.filter((b) => b.payment_status === 'pending_verification').length,
    revenueToday: todays.reduce((sum, b) => sum + paidRevenue(b), 0),
  };
}


export interface VenueSubscriptionLike {
  status?: string | null;
  subscription_plan?: string | null;
  subscription_status?: string | null;
  subscription_renews_at?: string | null;
  suspension_reason?: string | null;
}

export type VenueSubscriptionSeverity = 'info' | 'warning' | 'critical';
export type VenueSubscriptionKind = 'upcoming' | 'due-today' | 'past-due' | 'grace-ended' | 'suspended' | 'cancelled';

export interface VenueSubscriptionNotice {
  kind: VenueSubscriptionKind;
  severity: VenueSubscriptionSeverity;
  icon: string;
  title: string;
  message: string;
  renewalDate: string | null;
  daysUntil: number | null;
  graceDaysLeft: number | null;
  isTrial: boolean;
}

export function dateOnly(value: string | null | undefined): string | null {
  if (!value) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : localDateString(parsed);
}

export function calendarDaysBetween(startDate: string, endDate: string): number {
  const start = startDate.split('-').map(Number);
  const end = endDate.split('-').map(Number);
  if (start.length !== 3 || end.length !== 3 || [...start, ...end].some((n) => !Number.isFinite(n))) return Number.NaN;
  return Math.round((Date.UTC(end[0], end[1] - 1, end[2]) - Date.UTC(start[0], start[1] - 1, start[2])) / 86400000);
}

export function fmtDateLong(value: string | null | undefined): string {
  const date = dateOnly(value);
  if (!date) return '';
  return new Date(`${date}T12:00:00`).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function subscriptionPlanLabel(plan: string | null | undefined): string {
  if (!plan) return 'Not configured';
  return plan.charAt(0).toUpperCase() + plan.slice(1);
}

export function subscriptionStatusLabel(status: string | null | undefined): string {
  if (!status) return 'Not configured';
  if (status === 'past_due') return 'Past due';
  return status.charAt(0).toUpperCase() + status.slice(1);
}

function dayCountLabel(days: number): string {
  return `${days} day${days === 1 ? '' : 's'}`;
}

function futureDayPhrase(days: number): string {
  if (days === 0) return 'today';
  if (days === 1) return 'tomorrow';
  return `in ${dayCountLabel(days)}`;
}

export function venueSubscriptionNotice(
  venue: VenueSubscriptionLike | null | undefined,
  today = localDateString(new Date()),
): VenueSubscriptionNotice | null {
  if (!venue) return null;
  const venueStatus = (venue.status ?? '').toLowerCase();
  const subscriptionStatus = (venue.subscription_status ?? '').toLowerCase();
  const suspensionReason = (venue.suspension_reason ?? '').toLowerCase();
  const renewalDate = dateOnly(venue.subscription_renews_at);
  const isTrial = subscriptionStatus === 'trialing' || venue.subscription_plan === 'trial';
  const base = { renewalDate, isTrial };

  if (venueStatus === 'suspended') {
    const billing = suspensionReason === 'billing';
    return {
      ...base,
      kind: 'suspended', severity: 'critical', icon: 'block',
      title: 'New bookings are disabled',
      message: billing
        ? 'The venue subscription is suspended. Existing bookings can still be managed.'
        : 'This venue is suspended by Zyberlab. Existing bookings can still be managed.',
      daysUntil: renewalDate ? calendarDaysBetween(today, renewalDate) : null,
      graceDaysLeft: null,
    };
  }

  if (subscriptionStatus === 'cancelled') {
    return {
      ...base,
      kind: 'cancelled', severity: 'critical', icon: 'block',
      title: 'Subscription cancelled',
      message: 'New customer bookings are disabled. Existing bookings can still be managed.',
      daysUntil: renewalDate ? calendarDaysBetween(today, renewalDate) : null,
      graceDaysLeft: null,
    };
  }

  if (!renewalDate) return null;
  const daysUntil = calendarDaysBetween(today, renewalDate);
  if (!Number.isFinite(daysUntil)) return null;

  if (subscriptionStatus === 'past_due' || daysUntil < 0) {
    const graceEnd = addDays(renewalDate, 7);
    const graceDaysLeft = calendarDaysBetween(today, graceEnd);
    if (Number.isFinite(graceDaysLeft) && graceDaysLeft < 0) {
      return {
        ...base,
        kind: 'grace-ended', severity: 'critical', icon: 'block',
        title: 'Subscription grace period ended',
        message: 'The 7-day grace period has ended. New bookings may be disabled when the daily billing check runs.',
        daysUntil,
        graceDaysLeft,
      };
    }
    const disableWhen = Number.isFinite(graceDaysLeft) ? futureDayPhrase(Math.max(0, graceDaysLeft)) : 'soon';
    return {
      ...base,
      kind: 'past-due',
      severity: Number.isFinite(graceDaysLeft) && graceDaysLeft <= 2 ? 'critical' : 'warning',
      icon: 'warning',
      title: isTrial ? 'Trial expired' : 'Subscription payment overdue',
      message: isTrial
        ? `The trial ended on ${fmtDateLong(renewalDate)}. New customer bookings will be disabled ${disableWhen} unless a plan is activated.`
        : `Payment is overdue. New customer bookings will be disabled ${disableWhen} unless the subscription is renewed.`,
      daysUntil,
      graceDaysLeft: Number.isFinite(graceDaysLeft) ? graceDaysLeft : null,
    };
  }

  if (daysUntil > 30) return null;
  const noun = isTrial ? 'Trial' : 'Subscription renewal';
  const duePhrase = daysUntil === 0 ? 'today' : `in ${dayCountLabel(daysUntil)}`;
  return {
    ...base,
    kind: daysUntil === 0 ? 'due-today' : 'upcoming',
    severity: daysUntil <= 7 ? 'warning' : 'info',
    icon: daysUntil <= 7 ? 'event_busy' : 'event',
    title: `${noun} ${isTrial ? 'ends' : 'is due'} ${duePhrase}`,
    message: isTrial
      ? 'Activate a plan before the trial ends to keep customer bookings enabled.'
      : 'Settle the venue subscription before this date to keep customer bookings enabled.',
    daysUntil,
    graceDaysLeft: null,
  };
}

export function venueNewBookingsDisabled(
  venue: VenueSubscriptionLike | null | undefined,
  today = localDateString(new Date()),
): boolean {
  const kind = venueSubscriptionNotice(venue, today)?.kind;
  return kind === 'suspended' || kind === 'cancelled' || kind === 'grace-ended';
}

export interface VenueTrendSlotLike {
  booking?: string | { id?: string | null; status?: string | null } | null;
  date?: string | null;
  status?: string | null;
}

export interface VenueTrendPaymentLike extends AdminPaymentLike {
  booking?: string | { id?: string | null; status?: string | null } | null;
  paid_at?: string | null;
  date_created?: string | null;
}

export interface VenueTrendDay {
  date: string;
  label: string;
  bookings: number;
  revenue: number;
}

const TREND_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const TREND_INACTIVE_BOOKING_STATUSES = new Set(['cancelled', 'rejected', 'expired']);
const TREND_INACTIVE_SLOT_STATUSES = new Set(['cancelled', 'released']);

function trendLabel(date: string): string {
  const [, month, day] = date.split('-').map(Number);
  return `${TREND_MONTHS[(month || 1) - 1]} ${day || ''}`.trim();
}

function timestampDate(value: string | null | undefined): string | null {
  return dateOnly(value);
}

function trendBookingId(slot: VenueTrendSlotLike): string | null {
  const booking = slot.booking;
  if (!booking) return null;
  if (typeof booking === 'string') return booking;
  if (booking.status && TREND_INACTIVE_BOOKING_STATUSES.has(booking.status)) return null;
  return booking.id ?? null;
}

export function venueTrendSeries(
  slotRows: VenueTrendSlotLike[],
  paymentRows: VenueTrendPaymentLike[],
  endDate: string,
  days = 14,
): VenueTrendDay[] {
  const count = Number.isFinite(days) ? Math.max(1, Math.floor(days)) : 14;
  const start = addDays(endDate, -(count - 1));
  const points: VenueTrendDay[] = Array.from({ length: count }, (_, index) => {
    const date = addDays(start, index);
    return { date, label: trendLabel(date), bookings: 0, revenue: 0 };
  });
  const byDate = new Map(points.map((point) => [point.date, point]));
  const bookingsByDate = new Map<string, Set<string>>();

  for (const slot of slotRows) {
    if (!slot.date || !byDate.has(slot.date)) continue;
    if (slot.status && TREND_INACTIVE_SLOT_STATUSES.has(slot.status)) continue;
    const bookingId = trendBookingId(slot);
    if (!bookingId) continue;
    if (!bookingsByDate.has(slot.date)) bookingsByDate.set(slot.date, new Set());
    bookingsByDate.get(slot.date)?.add(bookingId);
  }

  for (const [date, ids] of bookingsByDate) {
    const point = byDate.get(date);
    if (point) point.bookings = ids.size;
  }

  for (const payment of paymentRows) {
    if (payment.status !== 'paid') continue;
    // cancelled/rejected/expired bookings did not happen — their payments are
    // refunds or voids in practice, not revenue
    const pb = payment.booking;
    if (pb && typeof pb === 'object' && pb.status && TREND_INACTIVE_BOOKING_STATUSES.has(pb.status)) continue;
    const date = timestampDate(payment.paid_at ?? payment.date_created);
    if (!date) continue;
    const point = byDate.get(date);
    if (point) point.revenue += Number(payment.amount) || 0;
  }

  for (const point of points) point.revenue = Math.round(point.revenue * 100) / 100;
  return points;
}

export function canCheckIn(booking: AdminBookingLike): boolean {
  return booking.status === 'confirmed';
}

export function canComplete(booking: AdminBookingLike): boolean {
  return booking.status === 'checked_in';
}

export function canNoShow(booking: AdminBookingLike): boolean {
  return booking.status === 'confirmed';
}

export function canCancelBooking(booking: AdminBookingLike): boolean {
  return ['pending_payment', 'confirmed', 'checked_in'].includes(booking.status);
}

export function canManuallyConfirm(booking: AdminBookingLike): boolean {
  return booking.status === 'pending_payment' && ['unpaid', 'failed'].includes(booking.payment_status);
}

export function normalizeIdArray(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter((v): v is string => typeof v === 'string');
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value) as unknown;
      return normalizeIdArray(parsed);
    } catch {
      return value ? [value] : [];
    }
  }
  return [];
}

export function durationOptions(slotMinutes: number, minMinutes: number, maxMinutes: number): number[] {
  const step = Math.max(15, slotMinutes || 60);
  const min = Math.max(step, minMinutes || step);
  const max = Math.max(min, maxMinutes || min);
  const out: number[] = [];
  for (let mins = min; mins <= max; mins += step) out.push(mins);
  return out.length ? out : [min];
}

export function durationLabel(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return `${m} min`;
  return m ? `${h}h ${m}m` : `${h}h`;
}
