import { computed, ref } from 'vue';
import {
  createItem,
  deleteItem,
  readItems,
  readMe,
  readUsers,
  updateItem,
  updateUser,
  uploadFiles,
} from '@likha-erp/likha-sdk';
import { likhaClient } from 'src/services/likhaClient';
import type {
  BookBooking,
  BookClosure,
  BookCourt,
  BookOpeningHour,
  BookPayment,
  BookPaymentMethod,
  BookProof,
  BookSlot,
} from 'src/composables/useBooking';
import {
  addDays,
  normalizeIdArray,
  venueTrendSeries,
  type VenueTrendDay,
  type VenueTrendPaymentLike,
  type VenueTrendSlotLike,
} from 'src/utils/venueAdmin';

// ---------- types ----------
export interface AdminVenue {
  id: string;
  name: string;
  slug: string;
  status: string;
  logo?: string | null;
  description?: string | null;
  address?: string | null;
  latitude?: number | string | null;
  longitude?: number | string | null;
  contact_phone?: string | null;
  contact_email?: string | null;
  gcash_name?: string | null;
  gcash_number?: string | null;
  bank_details?: string | null;
  payment_name?: string | null;
  payment_qr?: string | null;
  timezone?: string;
  currency?: string;
  slot_minutes?: number;
  min_duration?: number;
  max_duration?: number;
  buffer_minutes?: number;
  cancel_cutoff_hours?: number;
  refund_policy?: string | null;
  payment_timeout_minutes?: number;
  auto_confirm_payments?: boolean;
  allow_non_contiguous_slots?: boolean;
  subscription_plan?: string | null;
  max_courts?: number | null;
  subscription_status?: string | null;
  subscription_renews_at?: string | null;
  billing_email?: string | null;
  suspension_reason?: string | null;
}

export interface AdminUser {
  id: string;
  first_name?: string | null;
  last_name?: string | null;
  email?: string | null;
  avatar?: string | null;
  book_tenant?: string | null;
  book_tenant_ids?: unknown;
}

export type VenueStaffRole = 'owner' | 'manager' | 'front_desk';

export interface VenueMembership {
  id: string;
  tenant: AdminVenue | string;
  user: AdminUser | string;
  role: VenueStaffRole;
  seq?: number;
}

export interface AdminCourt extends BookCourt {
  seq?: number;
}

export interface AdminSportType {
  id: string;
  name: string;
  icon?: string | null;
  sort?: number | null;
}

export interface AdminBooking extends BookBooking {
  seq?: number;
  internal_notes?: string | null;
  slots?: BookSlot[];
  payments?: BookPayment[];
  proofs?: BookProof[];
}

export interface FacilityBundle {
  venue: AdminVenue | null;
  courts: AdminCourt[];
  hours: BookOpeningHour[];
  closures: BookClosure[];
  sports: AdminSportType[];
  paymentMethods: BookPaymentMethod[];
  staff: VenueMembership[];
}

export interface WalkInSlotInput {
  court: string;
  date: string;
  start: string;
  end: string;
}

// ---------- shared staff context ----------
const me = ref<AdminUser | null>(null);
const memberships = ref<VenueMembership[]>([]);
const activeVenueId = ref<string | null>(null);
const contextLoading = ref(false);
const contextLoaded = ref(false);
const contextError = ref('');

type ReqOp = Parameters<typeof likhaClient.request>[0];
async function req<T>(op: ReqOp): Promise<T> {
  return (await likhaClient.request(op)) as T;
}

function rows<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

function venueOf(membership: VenueMembership | null | undefined): AdminVenue | null {
  const tenant = membership?.tenant;
  return tenant && typeof tenant === 'object' ? tenant : null;
}

export function membershipTenantId(membership: VenueMembership): string {
  const tenant = membership.tenant;
  return typeof tenant === 'object' ? tenant.id : tenant;
}

export function membershipUserId(membership: VenueMembership): string {
  const user = membership.user;
  return typeof user === 'object' ? user.id : user;
}

export function membershipUserName(membership: VenueMembership): string {
  const user = membership.user;
  if (!user || typeof user !== 'object') return 'Staff member';
  return [user.first_name, user.last_name].filter(Boolean).join(' ').trim() || 'Staff member';
}

const activeMembership = computed(() =>
  memberships.value.find((m) => membershipTenantId(m) === activeVenueId.value) ?? null,
);
const activeVenue = computed(() => venueOf(activeMembership.value));
const staffRole = computed<VenueStaffRole | null>(() => activeMembership.value?.role ?? null);
const canManageFacility = computed(() => staffRole.value === 'owner' || staffRole.value === 'manager');
const canManageStaff = computed(() => staffRole.value === 'owner');
const hasMultipleVenues = computed(() => memberships.value.length > 1);

export async function loadVenueAdminContext(force = false): Promise<boolean> {
  if (contextLoading.value) return contextLoaded.value;
  if (contextLoaded.value && !force) return memberships.value.length > 0;
  contextLoading.value = true;
  contextError.value = '';
  try {
    const user = await req<unknown>(
      readMe({
        fields: ['id', 'first_name', 'last_name', 'email', 'avatar', 'book_tenant', 'book_tenant_ids'],
      }),
    ) as AdminUser;
    const membershipRows = rows<VenueMembership>(
      await req<unknown>(
        readItems('book_tenant_users', {
          fields: [
            'id', 'tenant', 'user', 'role', 'seq',
            'tenant.id', 'tenant.name', 'tenant.slug', 'tenant.status', 'tenant.logo',
            'tenant.timezone', 'tenant.currency', 'tenant.slot_minutes', 'tenant.min_duration',
            'tenant.max_duration', 'tenant.payment_timeout_minutes',
            'tenant.subscription_plan', 'tenant.subscription_status', 'tenant.subscription_renews_at',
            'tenant.suspension_reason',
          ],
          filter: { user: { _eq: user.id } },
          sort: ['seq'],
          limit: -1,
        }),
      ),
    );
    me.value = user;
    memberships.value = membershipRows;
    const validIds = membershipRows.map(membershipTenantId);
    const serverActive = user.book_tenant && validIds.includes(user.book_tenant) ? user.book_tenant : null;
    activeVenueId.value = serverActive ?? validIds[0] ?? null;
    contextLoaded.value = true;
    return membershipRows.length > 0;
  } catch (err) {
    console.error('venue admin context failed', err);
    me.value = null;
    memberships.value = [];
    activeVenueId.value = null;
    contextError.value = 'Could not load venue access.';
    contextLoaded.value = true;
    return false;
  } finally {
    contextLoading.value = false;
  }
}

/** Lightweight post-login routing check. Player-only users may 403 on the custom
 * fields depending on policy union behavior — treat that as "not staff". */
export async function hasVenueStaffAccess(): Promise<boolean> {
  try {
    const user = await req<unknown>(
      readMe({ fields: ['book_tenant', 'book_tenant_ids'] }),
    ) as Pick<AdminUser, 'book_tenant' | 'book_tenant_ids'>;
    return Boolean(user.book_tenant) || normalizeIdArray(user.book_tenant_ids).length > 0;
  } catch {
    return false;
  }
}

export async function switchVenue(tenantId: string): Promise<void> {
  if (!me.value) throw new Error('Not signed in');
  if (!memberships.value.some((m) => membershipTenantId(m) === tenantId)) {
    throw new Error('You do not have access to this venue');
  }
  await req<unknown>(updateUser(me.value.id, { book_tenant: tenantId } as Record<string, unknown>));
  me.value = { ...me.value, book_tenant: tenantId };
  activeVenueId.value = tenantId;
}

// ---------- venue + facility reads ----------
const VENUE_FIELDS = [
  'id', 'name', 'slug', 'status', 'logo', 'description', 'address', 'latitude', 'longitude',
  'contact_phone', 'contact_email', 'gcash_name', 'gcash_number', 'bank_details',
  'payment_name', 'payment_qr', 'timezone', 'currency', 'slot_minutes', 'min_duration',
  'max_duration', 'buffer_minutes', 'cancel_cutoff_hours', 'refund_policy',
  'payment_timeout_minutes', 'auto_confirm_payments', 'allow_non_contiguous_slots',
  'subscription_plan', 'max_courts', 'subscription_status', 'subscription_renews_at',
  'billing_email', 'suspension_reason',
];

export async function fetchVenueDetails(tenantId: string): Promise<AdminVenue | null> {
  const result = await req<unknown>(
    readItems('book_tenants', {
      fields: VENUE_FIELDS,
      filter: { id: { _eq: tenantId } },
      limit: 1,
    }),
  );
  return rows<AdminVenue>(result)[0] ?? null;
}

export async function fetchSportTypes(): Promise<AdminSportType[]> {
  const result = await req<unknown>(
    readItems('book_sport_types', {
      fields: ['id', 'name', 'icon', 'sort'],
      sort: ['sort', 'name'],
      limit: 100,
    }),
  );
  return rows<AdminSportType>(result);
}

export async function fetchAdminCourts(tenantId: string): Promise<AdminCourt[]> {
  const result = await req<unknown>(
    readItems('book_courts', {
      fields: ['id', 'seq', 'tenant', 'name', 'sport', 'surface', 'description', 'photo',
        'price_per_hour', 'rate_windows', 'peak_multiplier', 'status', 'sort'],
      filter: { tenant: { _eq: tenantId } },
      sort: ['sort', 'seq', 'name'],
      limit: -1,
    }),
  );
  return rows<AdminCourt>(result);
}

export async function fetchOpeningHours(tenantId: string): Promise<BookOpeningHour[]> {
  const result = await req<unknown>(
    readItems('book_opening_hours', {
      fields: ['id', 'tenant', 'court', 'day_of_week', 'open_time', 'close_time', 'closed'],
      filter: { tenant: { _eq: tenantId } },
      sort: ['day_of_week'],
      limit: -1,
    }),
  );
  return rows<BookOpeningHour>(result);
}

export async function fetchClosures(tenantId: string): Promise<BookClosure[]> {
  const result = await req<unknown>(
    readItems('book_closures', {
      fields: ['id', 'tenant', 'court', 'date', 'date_start', 'date_end', 'all_day',
        'start_time', 'end_time', 'reason'],
      filter: { tenant: { _eq: tenantId } },
      limit: -1,
    }),
  );
  return rows<BookClosure>(result);
}

export async function fetchAdminPaymentMethods(tenantId: string): Promise<BookPaymentMethod[]> {
  const result = await req<unknown>(
    readItems('book_payment_methods', {
      fields: ['id', 'tenant', 'name', 'type', 'account_name', 'account_number', 'qr',
        'instructions', 'sort', 'seq'],
      filter: { tenant: { _eq: tenantId } },
      sort: ['sort', 'seq', 'name'],
      limit: -1,
    }),
  );
  return rows<BookPaymentMethod>(result);
}

export async function fetchVenueStaff(tenantId: string): Promise<VenueMembership[]> {
  const result = await req<unknown>(
    readItems('book_tenant_users', {
      fields: ['id', 'tenant', 'user', 'role', 'seq',
        'user.id', 'user.first_name', 'user.last_name', 'user.avatar'],
      filter: { tenant: { _eq: tenantId } },
      sort: ['seq'],
      limit: -1,
    }),
  );
  return rows<VenueMembership>(result);
}

export async function fetchFacilityBundle(tenantId: string): Promise<FacilityBundle> {
  const [venue, courts, hours, closures, sports, paymentMethods, staff] = await Promise.all([
    fetchVenueDetails(tenantId),
    fetchAdminCourts(tenantId),
    fetchOpeningHours(tenantId),
    fetchClosures(tenantId),
    fetchSportTypes(),
    fetchAdminPaymentMethods(tenantId),
    fetchVenueStaff(tenantId),
  ]);
  return { venue, courts, hours, closures, sports, paymentMethods, staff };
}

// ---------- bookings ----------
const ADMIN_BOOKING_FIELDS = [
  'id', 'seq', 'ref', 'tenant', 'customer', 'customer_name', 'customer_phone', 'customer_email',
  'status', 'payment_status', 'subtotal', 'total', 'notes', 'internal_notes', 'source',
  'checked_in_at', 'cancelled_at', 'cancel_reason',
  'slots.id', 'slots.booking', 'slots.court', 'slots.date', 'slots.start_time', 'slots.end_time',
  'slots.duration_minutes', 'slots.price', 'slots.status', 'slots.held_until',
  'payments.id', 'payments.booking', 'payments.method', 'payments.amount', 'payments.status',
  'payments.reference', 'payments.paid_at', 'payments.receipt_file',
  'proofs.id', 'proofs.booking', 'proofs.payment', 'proofs.file', 'proofs.sender_name',
  'proofs.reference_no', 'proofs.sent_at', 'proofs.status', 'proofs.rejection_reason',
  'proofs.reviewed_by', 'proofs.reviewed_at',
];

const BOOKING_DEEP = {
  slots: { _limit: -1 },
  payments: { _limit: -1 },
  proofs: { _limit: -1 },
};

export interface VenueBookingQuery {
  status?: string;
  paymentStatus?: string;
  limit?: number;
}

export async function fetchVenueBookings(
  tenantId: string,
  query: VenueBookingQuery = {},
): Promise<AdminBooking[]> {
  const filter: Record<string, unknown> = { tenant: { _eq: tenantId } };
  if (query.status) filter.status = { _eq: query.status };
  if (query.paymentStatus) filter.payment_status = { _eq: query.paymentStatus };
  const result = await req<unknown>(
    readItems('book_bookings', {
      fields: ADMIN_BOOKING_FIELDS,
      filter,
      sort: ['-seq'],
      limit: query.limit ?? 250,
      deep: BOOKING_DEEP,
    }),
  );
  return rows<AdminBooking>(result);
}

export async function fetchBookingsByIds(tenantId: string, ids: string[]): Promise<AdminBooking[]> {
  if (!ids.length) return [];
  const result = await req<unknown>(
    readItems('book_bookings', {
      fields: ADMIN_BOOKING_FIELDS,
      filter: { tenant: { _eq: tenantId }, id: { _in: ids } },
      sort: ['-seq'],
      limit: Math.max(ids.length, 1),
      deep: BOOKING_DEEP,
    }),
  );
  return rows<AdminBooking>(result);
}

/** Date-correct booking lookup: filter the slot rows first, then fetch their
 * headers. Booking creation order (-seq) is NOT schedule order, so this is the
 * reliable shape for "today". */
export async function fetchBookingsOnDate(
  tenantId: string,
  courtIds: string[],
  date: string,
): Promise<AdminBooking[]> {
  if (!courtIds.length) return [];
  const slotRows = rows<{ booking: string | { id: string } }>(
    await req<unknown>(
      readItems('book_booking_slots', {
        fields: ['id', 'booking'],
        filter: { court: { _in: courtIds }, date: { _eq: date } },
        limit: -1,
      }),
    ),
  );
  const ids = [...new Set(slotRows.map((s) =>
    typeof s.booking === 'object' && s.booking ? s.booking.id : s.booking,
  ).filter(Boolean))];
  return fetchBookingsByIds(tenantId, ids);
}

export async function fetchVenueTrends(
  tenantId: string,
  courtIds: string[],
  endDate: string,
  days = 14,
): Promise<VenueTrendDay[]> {
  const start = addDays(endDate, -(days - 1));
  const queryStart = `${addDays(start, -1)}T00:00:00.000Z`;
  const queryEnd = `${addDays(endDate, 1)}T23:59:59.999Z`;

  const slotRowsPromise = courtIds.length
    ? req<unknown>(
        readItems('book_booking_slots', {
          fields: ['id', 'booking.id', 'booking.status', 'date', 'status'],
          filter: {
            court: { _in: courtIds },
            date: { _between: [start, endDate] },
          },
          limit: -1,
        }),
      )
    : Promise.resolve([]);

  const paymentRowsPromise = req<unknown>(
    readItems('book_payments', {
      fields: ['id', 'booking.id', 'booking.status', 'amount', 'status', 'paid_at', 'date_created'],
      filter: {
        booking: { tenant: { _eq: tenantId } },
        status: { _eq: 'paid' },
        _or: [
          { paid_at: { _between: [queryStart, queryEnd] } },
          {
            _and: [
              { paid_at: { _null: true } },
              { date_created: { _between: [queryStart, queryEnd] } },
            ],
          },
        ],
      },
      limit: -1,
    }),
  );

  const [slotResult, paymentResult] = await Promise.all([slotRowsPromise, paymentRowsPromise]);
  return venueTrendSeries(
    rows<VenueTrendSlotLike>(slotResult),
    rows<VenueTrendPaymentLike>(paymentResult),
    endDate,
    days,
  );
}

export async function fetchAdminBooking(id: string): Promise<AdminBooking | null> {
  const result = await req<unknown>(
    readItems('book_bookings', {
      fields: ADMIN_BOOKING_FIELDS,
      filter: { id: { _eq: id } },
      limit: 1,
      deep: BOOKING_DEEP,
    }),
  );
  return rows<AdminBooking>(result)[0] ?? null;
}

// ---------- operational actions ----------
export async function reviewPaymentProof(
  proofId: string,
  decision: 'approved' | 'rejected',
  rejectionReason?: string,
): Promise<void> {
  await req<unknown>(
    updateItem('book_payment_proofs', proofId, {
      status: decision,
      rejection_reason: decision === 'rejected' ? rejectionReason || 'Payment could not be verified' : null,
      reviewed_by: me.value?.id ?? null,
      reviewed_at: new Date().toISOString(),
    }),
  );
}

export async function updateBookingStatus(
  bookingId: string,
  status: 'confirmed' | 'checked_in' | 'completed' | 'cancelled' | 'no_show',
  reason?: string,
): Promise<void> {
  const payload: Record<string, unknown> = { status };
  if (status === 'checked_in') payload.checked_in_at = new Date().toISOString();
  if (status === 'cancelled') {
    payload.cancelled_at = new Date().toISOString();
    payload.cancel_reason = reason || null;
  }
  await req<unknown>(updateItem('book_bookings', bookingId, payload));
}

export async function saveInternalNotes(bookingId: string, notes: string): Promise<void> {
  await req<unknown>(updateItem('book_bookings', bookingId, { internal_notes: notes || null }));
}

/** Cash/manual payment received at the desk: settle the payment row, confirm
 * held slots, then confirm the booking. The final booking update is last so
 * customer-facing status/mail only happen after the operational state is ready. */
export function bookingSuggestedAmount(booking: AdminBooking): number {
  return Number(booking.total ?? booking.subtotal ?? 0) ||
    (booking.slots ?? []).reduce((sum, s) => sum + (Number(s.price) || 0), 0);
}

export async function markBookingPaidManually(booking: AdminBooking, amountOverride?: number): Promise<void> {
  const suggested = bookingSuggestedAmount(booking);
  const amount = amountOverride != null && Number.isFinite(amountOverride)
    ? Math.max(0, Math.round(amountOverride * 100) / 100)
    : suggested;
  const payment = (booking.payments ?? [])[0];
  if (payment) {
    await req<unknown>(
      updateItem('book_payments', payment.id, {
        status: 'paid',
        method: payment.method || 'cash',
        amount: amountOverride != null ? amount : (Number(payment.amount) || amount),
        paid_at: payment.paid_at || new Date().toISOString(),
      }),
    );
  } else {
    await req<unknown>(
      createItem('book_payments', {
        booking: booking.id,
        method: 'cash',
        amount,
        status: 'paid',
        paid_at: new Date().toISOString(),
      }),
    );
  }
  await Promise.all(
    (booking.slots ?? [])
      .filter((s) => s.status === 'held')
      .map((s) => req<unknown>(updateItem('book_booking_slots', s.id, { status: 'confirmed' }))),
  );
  await req<unknown>(
    updateItem('book_bookings', booking.id, { payment_status: 'paid', status: 'confirmed' }),
  );
}

const withSeconds = (time: string) => time.length === 5 ? `${time}:00` : time;

export async function createWalkInBooking(payload: {
  tenantId: string;
  customerName: string;
  customerPhone?: string;
  customerEmail?: string;
  notes?: string;
  source?: 'walk_in' | 'phone' | 'admin';
  paymentMethod?: string;
  paymentReference?: string;
  amount?: number;
  slots: WalkInSlotInput[];
}): Promise<AdminBooking> {
  const created = await req<unknown>(
    createItem('book_bookings', {
      tenant: payload.tenantId,
      customer: null,
      customer_name: payload.customerName,
      customer_phone: payload.customerPhone || null,
      customer_email: payload.customerEmail || null,
      notes: payload.notes || null,
      source: payload.source || 'walk_in',
      status: 'confirmed',
      payment_status: 'paid',
      slots: payload.slots.map((s) => ({
        court: s.court,
        date: s.date,
        start_time: withSeconds(s.start),
        end_time: withSeconds(s.end),
      })),
    }),
  ) as AdminBooking;
  if (payload.amount != null) {
    await req<unknown>(
      createItem('book_payments', {
        booking: created.id,
        method: payload.paymentMethod || 'cash',
        amount: payload.amount,
        status: 'paid',
        reference: payload.paymentReference || null,
        paid_at: new Date().toISOString(),
      }),
    );
  }
  return created;
}

// ---------- file upload ----------
export async function uploadAdminFile(file: File): Promise<string> {
  const formData = new FormData();
  formData.append('file', file);
  const uploaded = await req<unknown>(uploadFiles(formData));
  const fileRow = (Array.isArray(uploaded) ? uploaded[0] : uploaded) as { id?: string };
  if (!fileRow?.id) throw new Error('Upload failed');
  return fileRow.id;
}

// ---------- venue settings ----------
export async function updateVenue(tenantId: string, payload: Record<string, unknown>): Promise<void> {
  await req<unknown>(updateItem('book_tenants', tenantId, payload));
}

// ---------- courts ----------
export async function createVenueCourt(tenantId: string, payload: Record<string, unknown>): Promise<AdminCourt> {
  const created = await req<unknown>(createItem('book_courts', { ...payload, tenant: tenantId }));
  return created as AdminCourt;
}

export async function updateVenueCourt(courtId: string, payload: Record<string, unknown>): Promise<void> {
  await req<unknown>(updateItem('book_courts', courtId, payload));
}

// ---------- opening hours ----------
export async function saveOpeningHour(payload: {
  id?: string;
  tenant: string;
  court?: string | null;
  day_of_week: number;
  open_time: string;
  close_time: string;
  closed: boolean;
}): Promise<void> {
  const body: Record<string, unknown> = {
    tenant: payload.tenant,
    court: payload.court ?? null,
    day_of_week: payload.day_of_week,
    open_time: withSeconds(payload.open_time),
    close_time: withSeconds(payload.close_time),
    closed: payload.closed,
  };
  if (payload.id) await req<unknown>(updateItem('book_opening_hours', payload.id, body));
  else await req<unknown>(createItem('book_opening_hours', body));
}

export async function deleteOpeningHour(id: string): Promise<void> {
  await req<unknown>(deleteItem('book_opening_hours', id));
}

// ---------- closures ----------
export async function createVenueClosure(tenantId: string, payload: Record<string, unknown>): Promise<void> {
  await req<unknown>(createItem('book_closures', { ...payload, tenant: tenantId }));
}

export async function updateVenueClosure(id: string, payload: Record<string, unknown>): Promise<void> {
  await req<unknown>(updateItem('book_closures', id, payload));
}

export async function deleteVenueClosure(id: string): Promise<void> {
  await req<unknown>(deleteItem('book_closures', id));
}

// ---------- payment methods ----------
export async function createVenuePaymentMethod(tenantId: string, payload: Record<string, unknown>): Promise<void> {
  await req<unknown>(createItem('book_payment_methods', { ...payload, tenant: tenantId }));
}

export async function updateVenuePaymentMethod(id: string, payload: Record<string, unknown>): Promise<void> {
  await req<unknown>(updateItem('book_payment_methods', id, payload));
}

export async function deleteVenuePaymentMethod(id: string): Promise<void> {
  await req<unknown>(deleteItem('book_payment_methods', id));
}

// ---------- staff ----------
export async function searchStaffUsers(query: string): Promise<AdminUser[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const result = await req<unknown>(
    readUsers({
      fields: ['id', 'first_name', 'last_name', 'avatar'],
      filter: {
        _or: [
          { first_name: { _icontains: q } },
          { last_name: { _icontains: q } },
        ],
      },
      limit: 10,
    }),
  );
  return rows<AdminUser>(result);
}

export async function addVenueStaff(tenantId: string, userId: string, role: VenueStaffRole): Promise<void> {
  await req<unknown>(createItem('book_tenant_users', { tenant: tenantId, user: userId, role }));
}

export async function updateVenueStaffRole(id: string, role: VenueStaffRole): Promise<void> {
  await req<unknown>(updateItem('book_tenant_users', id, { role }));
}

export async function removeVenueStaff(id: string): Promise<void> {
  await req<unknown>(deleteItem('book_tenant_users', id));
}

export function useVenueAdmin() {
  return {
    me,
    memberships,
    activeVenueId,
    activeMembership,
    activeVenue,
    staffRole,
    canManageFacility,
    canManageStaff,
    hasMultipleVenues,
    contextLoading,
    contextLoaded,
    contextError,
    loadVenueAdminContext,
    switchVenue,
  };
}
