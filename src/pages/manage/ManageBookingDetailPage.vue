<template>
  <div class="manage-page manage-page-narrow">
    <div v-if="loading" class="manage-empty">
      <q-spinner-dots color="accent" size="42px" />
      <div class="q-mt-sm">Loading booking…</div>
    </div>

    <div v-else-if="!booking" class="manage-empty">
      <q-icon name="search_off" size="64px" color="grey-4" class="q-mb-sm" />
      <div class="text-h6 text-weight-bold">Booking not found</div>
      <div class="text-body2 q-mt-xs">It may belong to another venue or the link is incorrect.</div>
      <q-btn unelevated rounded color="accent" label="Back to bookings" class="q-mt-lg" to="/manage/bookings" />
    </div>

    <template v-else>
      <div class="manage-header manage-header-back">
        <q-btn flat dense round icon="arrow_back" aria-label="Back" @click="$router.back()" />
        <div class="col">
          <div class="manage-title ellipsis">{{ booking.ref || 'Booking' }}</div>
          <div class="manage-subtitle ellipsis">{{ booking.customer_name }}</div>
        </div>
        <q-chip dense unelevated :color="status.color" text-color="white">{{ status.label }}</q-chip>
      </div>

      <ManageProofCard
        v-if="needsReview"
        :booking="booking"
        :court-names="courtNames"
        :today="today"
        @reviewed="load(true)"
      />

      <q-card class="manage-card q-mb-md">
        <q-card-section>
          <div class="manage-section-label q-mb-sm">Schedule</div>
          <div v-for="group in slotGroups" :key="group.key" class="q-mb-md">
            <div class="row items-center justify-between">
              <div class="text-subtitle2 text-weight-bold">{{ group.courtName }}</div>
              <div class="text-caption text-grey-7">{{ fmtDate(group.date, today) }}</div>
            </div>
            <div class="row q-gutter-xs q-mt-xs">
              <q-chip
                v-for="slot in group.slots" :key="slot.id"
                dense
                :unelevated="slot.status === 'confirmed'"
                :outline="slot.status !== 'confirmed'"
                :color="slotColor(slot.status)"
                :text-color="slot.status === 'confirmed' ? 'white' : 'grey-8'"
              >
                {{ fmtTimeRange(slot.start_time, slot.end_time) }} · {{ slot.status }}
              </q-chip>
            </div>
          </div>
        </q-card-section>
      </q-card>

      <q-card class="manage-card q-mb-md">
        <q-card-section>
          <div class="manage-section-label q-mb-sm">Customer</div>
          <div class="text-subtitle1 text-weight-bold">{{ booking.customer_name }}</div>
          <div class="row q-gutter-x-md q-gutter-y-xs q-mt-sm text-body2 text-grey-8">
            <a v-if="booking.customer_phone" :href="`tel:${booking.customer_phone}`" class="text-accent" style="text-decoration: none">
              <q-icon name="call" size="15px" class="q-mr-xs" />{{ booking.customer_phone }}
            </a>
            <a v-if="booking.customer_email" :href="`mailto:${booking.customer_email}`" class="text-accent" style="text-decoration: none">
              <q-icon name="mail" size="15px" class="q-mr-xs" />{{ booking.customer_email }}
            </a>
            <span v-if="booking.source"><q-icon name="input" size="15px" class="q-mr-xs" />{{ sourceLabel }}</span>
          </div>
          <div v-if="booking.notes" class="q-mt-md">
            <div class="text-caption text-weight-bold text-grey-7">Customer notes</div>
            <div class="text-body2">{{ booking.notes }}</div>
          </div>
        </q-card-section>
      </q-card>

      <q-card class="manage-card q-mb-md">
        <q-card-section>
          <div class="manage-section-label q-mb-sm">Payment</div>
          <div class="row justify-between q-py-xs">
            <span class="text-grey-7">Subtotal</span><span>₱{{ money(booking.subtotal) }}</span>
          </div>
          <div class="row justify-between q-py-xs">
            <span class="text-grey-7">Total</span><span class="text-weight-bold text-accent">₱{{ money(booking.total) }}</span>
          </div>
          <div class="row justify-between items-center q-py-xs">
            <span class="text-grey-7">Payment status</span>
            <q-chip dense unelevated :color="payment.color" text-color="white">{{ payment.label }}</q-chip>
          </div>
          <q-separator class="q-my-sm" />
          <div v-if="!booking.payments?.length" class="text-caption text-grey-6">No payment record yet.</div>
          <div v-for="paymentRow in booking.payments" :key="paymentRow.id" class="row justify-between q-py-xs text-body2">
            <span>{{ paymentMethodLabel(paymentRow.method) }}</span>
            <span>₱{{ money(paymentRow.amount) }} · {{ paymentRow.status }}</span>
          </div>
        </q-card-section>
      </q-card>

      <q-card v-if="booking.proofs?.length" class="manage-card q-mb-md">
        <q-card-section>
          <div class="manage-section-label q-mb-sm">Proof history</div>
          <div v-for="proof in sortedProofs" :key="proof.id" class="row items-center justify-between q-py-xs">
            <div class="col">
              <a :href="fileUrl(proof.file)" target="_blank" class="text-accent text-weight-medium">View proof</a>
              <div class="text-caption text-grey-6">
                {{ proof.sender_name || 'Unknown sender' }}<span v-if="proof.reference_no"> · {{ proof.reference_no }}</span>
              </div>
              <div v-if="proof.rejection_reason" class="text-caption text-negative">{{ proof.rejection_reason }}</div>
            </div>
            <q-chip dense unelevated :color="proof.status === 'approved' ? 'positive' : proof.status === 'rejected' ? 'negative' : 'amber-9'" text-color="white" size="sm">
              {{ proof.status }}
            </q-chip>
          </div>
        </q-card-section>
      </q-card>

      <q-card class="manage-card q-mb-md">
        <q-card-section>
          <div class="manage-section-label q-mb-sm">Internal notes</div>
          <q-input
            v-model="internalNotes"
            type="textarea"
            autogrow
            filled
            label="Internal notes"
            placeholder="Private staff notes — customers never see this"
          />
          <div class="row justify-end q-mt-sm">
            <q-btn
              outline rounded color="accent" label="Save notes" dense
              :loading="savingNotes"
              :disable="internalNotes === originalNotes"
              @click="saveNotes"
            />
          </div>
        </q-card-section>
      </q-card>

      <div v-if="hasActions" class="mobile-action-bar">
        <q-card class="manage-card">
          <q-card-section class="q-pa-sm row q-gutter-sm justify-center">
            <q-btn
              v-if="showManualConfirm"
              unelevated rounded color="positive" icon="payments" label="Payment received"
              :loading="action === 'manual'"
              @click="confirmManualPayment"
            />
            <q-btn
              v-if="canCheckIn(booking)"
              unelevated rounded color="primary" icon="how_to_reg" label="Check in"
              :loading="action === 'checked_in'"
              @click="performStatus('checked_in')"
            />
            <q-btn
              v-if="canComplete(booking)"
              unelevated rounded color="positive" icon="task_alt" label="Complete"
              :loading="action === 'completed'"
              @click="performStatus('completed')"
            />
            <q-btn
              v-if="canNoShow(booking)"
              outline rounded color="deep-orange" icon="person_off" label="No-show"
              :loading="action === 'no_show'"
              @click="confirmNoShow"
            />
            <q-btn
              v-if="canCancelBooking(booking)"
              outline rounded color="primary" icon="edit_calendar" label="Change time"
              @click="confirmRebook"
            />
            <q-btn
              v-if="canCancelBooking(booking)"
              outline rounded color="negative" icon="cancel" label="Cancel booking"
              @click="confirmCancel"
            />
          </q-card-section>
        </q-card>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useQuasar } from 'quasar';
import ManageProofCard from 'src/components/manage/ManageProofCard.vue';
import { fileUrl, peso, todayStr } from 'src/composables/useBooking';
import {
  bookingSuggestedAmount,
  fetchAdminBooking,
  fetchAdminCourts,
  markBookingPaidManually,
  saveInternalNotes,
  updateBookingStatus,
  useVenueAdmin,
  type AdminBooking,
  type AdminCourt,
} from 'src/composables/useVenueAdmin';
import { useNotify } from 'src/composables/useNotify';
import {
  bookingStatusMeta,
  canCancelBooking,
  canCheckIn,
  canComplete,
  canManuallyConfirm,
  canNoShow,
  fmtDate,
  fmtTimeRange,
  paymentStatusMeta,
  visibleSlots,
} from 'src/utils/venueAdmin';
import type { BookSlot } from 'src/composables/useBooking';

defineOptions({ name: 'ManageBookingDetailPage' });

const route = useRoute();
const router = useRouter();
const $q = useQuasar();
const { notify } = useNotify();
const { activeVenueId } = useVenueAdmin();
const today = todayStr();
const booking = ref<AdminBooking | null>(null);
const courts = ref<AdminCourt[]>([]);
const loading = ref(true);
const savingNotes = ref(false);
const internalNotes = ref('');
const originalNotes = ref('');
const action = ref<string | null>(null);

const status = computed(() => bookingStatusMeta(booking.value?.status));
const payment = computed(() => paymentStatusMeta(booking.value?.payment_status));
const money = (n: number | string | null | undefined) => peso(n, 2);
const courtNames = computed<Record<string, string>>(() =>
  Object.fromEntries(courts.value.map((c) => [c.id, c.name])),
);

const sortedProofs = computed(() =>
  [...(booking.value?.proofs ?? [])].sort((a, b) => String(b.sent_at ?? '').localeCompare(String(a.sent_at ?? ''))),
);
const needsReview = computed(() =>
  booking.value?.payment_status === 'pending_verification' &&
  (booking.value.proofs ?? []).some((p) => p.status === 'pending'),
);
const showManualConfirm = computed(() => booking.value != null && canManuallyConfirm(booking.value));
const hasActions = computed(() => {
  const b = booking.value;
  return !!b && (showManualConfirm.value || canCheckIn(b) || canComplete(b) || canNoShow(b) || canCancelBooking(b));
});
const sourceLabel = computed(() => {
  const value = booking.value?.source;
  if (value === 'walk_in') return 'Walk-in';
  if (value === 'phone') return 'Phone booking';
  if (value === 'admin') return 'Admin booking';
  return 'App booking';
});

function paymentMethodLabel(method: string | null | undefined): string {
  if (method === 'gcash') return 'GCash';
  if (method === 'maya') return 'Maya';
  if (method === 'qrph') return 'QRPh';
  if (method === 'bank') return 'Bank transfer';
  if (method === 'cash') return 'Cash';
  return method || 'Payment';
}

const slotGroups = computed(() => {
  const groups = new Map<string, { key: string; court: string; courtName: string; date: string; slots: BookSlot[] }>();
  for (const slot of visibleSlots(booking.value?.slots)) {
    const key = `${slot.court}|${slot.date}`;
    const group = groups.get(key) ?? {
      key,
      court: slot.court,
      courtName: courtNames.value[slot.court] ?? 'Court',
      date: slot.date,
      slots: [],
    };
    group.slots.push(slot);
    groups.set(key, group);
  }
  return [...groups.values()].map((group) => ({
    ...group,
    slots: group.slots.sort((a, b) => a.start_time.localeCompare(b.start_time)),
  }));
});

function slotColor(statusValue: string): string {
  if (statusValue === 'confirmed') return 'positive';
  if (statusValue === 'held') return 'orange';
  if (statusValue === 'released') return 'blue-grey-6';
  return 'blue-grey-5';
}

async function load(background = false) {
  if (!background) loading.value = true;
  try {
    const id = String(route.params.id ?? '');
    const row = await fetchAdminBooking(id);
    booking.value = row;
    if (row) {
      internalNotes.value = row.internal_notes ?? '';
      originalNotes.value = row.internal_notes ?? '';
      const tenantId = typeof row.tenant === 'string' ? row.tenant : activeVenueId.value;
      courts.value = tenantId ? await fetchAdminCourts(tenantId) : [];
    }
  } catch (err) {
    console.error('admin booking load failed', err);
    booking.value = null;
  } finally {
    loading.value = false;
  }
}

async function saveNotes() {
  if (!booking.value) return;
  savingNotes.value = true;
  try {
    await saveInternalNotes(booking.value.id, internalNotes.value.trim());
    originalNotes.value = internalNotes.value.trim();
    notify({ type: 'positive', message: 'Internal notes saved' });
  } catch (err) {
    console.error('notes save failed', err);
    notify({ type: 'negative', message: 'Could not save notes' });
  } finally {
    savingNotes.value = false;
  }
}

async function performStatus(statusValue: 'checked_in' | 'completed' | 'no_show') {
  if (!booking.value) return;
  action.value = statusValue;
  try {
    await updateBookingStatus(booking.value.id, statusValue);
    notify({ type: 'positive', message: `Booking marked ${statusValue.replace(/_/g, ' ')}` });
    await load(true);
  } catch (err) {
    console.error('booking status update failed', err);
    notify({ type: 'negative', message: 'Could not update booking' });
  } finally {
    action.value = null;
  }
}

function confirmNoShow() {
  $q.dialog({
    title: 'Mark as no-show?',
    message: 'Use this when the customer did not arrive. The slot remains consumed.',
    cancel: { label: 'Back', flat: true, color: 'grey' },
    ok: { label: 'Mark no-show', color: 'deep-orange' },
  }).onOk(() => void performStatus('no_show'));
}

function confirmRebook() {
  if (!booking.value) return;
  $q.dialog({
    title: 'Change time / rebook?',
    message: 'This cancels the current booking, releases its slots, and opens the walk-in form pre-filled with this customer and payment. Pick the new schedule there — nothing is final until you submit it.',
    cancel: { label: 'Back', flat: true, color: 'grey' },
    ok: { label: 'Cancel and rebook', color: 'primary' },
  }).onOk(async () => {
    if (!booking.value) return;
    try {
      const b = booking.value;
      await updateBookingStatus(b.id, 'cancelled', 'Rebooked — replaced by staff with a new schedule');
      const firstSlot = [...visibleSlots(b.slots ?? [])]
        .sort((x, y) => `${x.date}T${x.start_time}`.localeCompare(`${y.date}T${y.start_time}`))[0];
      const paid = (b.payments ?? []).find((pay) => pay.status === 'paid') ?? (b.payments ?? [])[0];
      const query: Record<string, string> = {
        rebook: b.ref ?? b.id,
        name: b.customer_name ?? '',
        amount: String(Number(paid?.amount ?? b.total ?? 0) || 0),
      };
      if (b.customer_phone) query.phone = b.customer_phone;
      if (b.customer_email) query.email = b.customer_email;
      if (paid?.method) query.method = paid.method;
      if (firstSlot) {
        query.date = firstSlot.date ?? '';
        query.court = typeof firstSlot.court === 'string' ? firstSlot.court : '';
      }
      notify({ type: 'info', message: 'Original booking cancelled — pick the new schedule' });
      void router.push({ path: '/manage/walkin', query });
    } catch (err) {
      console.error('rebook cancel failed', err);
      notify({ type: 'negative', message: 'Could not cancel the original booking — nothing was changed' });
    }
  });
}

function confirmCancel() {
  if (!booking.value) return;
  const refundNote = booking.value.payment_status === 'paid'
    ? ' Payment is not automatically refunded — handle any refund outside the app.'
    : '';
  $q.dialog({
    title: 'Cancel this booking?',
    message: `The slots will be released.${refundNote} Add a short reason for the customer and your team.`,
    prompt: { model: '', type: 'textarea', label: 'Cancellation reason', placeholder: 'Reason (optional)' },
    cancel: { label: 'Keep booking', flat: true, color: 'grey' },
    ok: { label: 'Cancel booking', color: 'negative' },
  }).onOk(async (reason: string) => {
    if (!booking.value) return;
    try {
      await updateBookingStatus(booking.value.id, 'cancelled', reason);
      notify({ type: 'positive', message: 'Booking cancelled and slots released' });
      await load(true);
    } catch (err) {
      console.error('booking cancel failed', err);
      notify({ type: 'negative', message: 'Could not cancel booking' });
    }
  });
}

function confirmManualPayment() {
  if (!booking.value) return;
  const suggested = bookingSuggestedAmount(booking.value);
  $q.dialog({
    title: 'Payment received?',
    message: `Use this when payment was received outside the automated proof flow. Standard price is ₱${peso(suggested, 2)} — adjust it for discounts, or enter 0 for free/comped sessions (coaching, staff play).`,
    prompt: { model: String(suggested), type: 'number', label: 'Amount received (₱)' },
    cancel: { label: 'Back', flat: true, color: 'grey' },
    ok: { label: 'Confirm payment', color: 'positive' },
  }).onOk(async (entered: string) => {
    const parsed = Number.parseFloat(entered);
    if (!Number.isFinite(parsed) || parsed < 0) {
      notify({ type: 'negative', message: 'Enter a valid amount — 0 or more' });
      return;
    }
    if (!booking.value) return;
    action.value = 'manual';
    try {
      await markBookingPaidManually(booking.value, parsed);
      notify({ type: 'positive', message: 'Payment recorded and booking confirmed' });
      await load(true);
    } catch (err) {
      console.error('manual payment failed', err);
      notify({ type: 'negative', message: 'Could not record manual payment' });
    } finally {
      action.value = null;
    }
  });
}

watch(() => route.params.id, (id, previous) => {
  if (id && id !== previous) void load();
});

onMounted(() => void load());
</script>
