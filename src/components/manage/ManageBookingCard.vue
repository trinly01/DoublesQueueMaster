<template>
  <q-card
    class="manage-card manage-card-clickable q-mb-sm"
    role="button"
    tabindex="0"
    :aria-label="`Open booking ${booking.ref || ''} for ${booking.customer_name}`"
    @click="emit('open', booking)"
    @keydown.enter.prevent="emit('open', booking)"
    @keydown.space.prevent="emit('open', booking)"
  >
    <q-card-section class="q-pa-md">
      <div class="row items-start no-wrap">
        <div class="col" style="min-width: 0">
          <div class="row items-center q-gutter-xs no-wrap">
            <div class="text-subtitle2 text-weight-bold ellipsis">{{ booking.ref || 'New booking' }}</div>
            <q-chip v-if="sourceLabel" dense outline size="sm" color="blue-grey" class="q-ml-xs">{{ sourceLabel }}</q-chip>
          </div>
          <div class="text-body2 text-weight-medium q-mt-xs ellipsis">
            <q-icon name="person" size="15px" class="q-mr-xs text-grey-6" />{{ booking.customer_name }}
          </div>
          <div class="text-caption text-grey-7 q-mt-xs">{{ schedule }}</div>
        </div>
        <div class="column items-end q-gutter-xs">
          <q-chip dense unelevated :color="status.color" text-color="white" size="sm">
            {{ status.label }}
          </q-chip>
          <q-chip dense unelevated :color="payment.color" text-color="white" size="sm">
            {{ payment.label }}
          </q-chip>
        </div>
      </div>
      <div class="row justify-between items-center q-mt-sm">
        <span class="text-caption text-grey-6">{{ detailLine }}</span>
        <span class="text-weight-bold text-accent">₱{{ money(displayAmount) }}</span>
      </div>
    </q-card-section>
  </q-card>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import type { AdminBooking } from 'src/composables/useVenueAdmin';
import { peso } from 'src/composables/useBooking';
import {
  bookingStatusMeta,
  bookingTimeSummary,
  paymentStatusMeta,
  visibleSlots,
} from 'src/utils/venueAdmin';

defineOptions({ name: 'ManageBookingCard' });

const props = withDefaults(defineProps<{
  booking: AdminBooking;
  courtNames?: Record<string, string>;
  today?: string;
}>(), {
  courtNames: () => ({}),
  today: '',
});

const emit = defineEmits<{ (e: 'open', booking: AdminBooking): void }>();

const status = computed(() => bookingStatusMeta(props.booking.status));
const payment = computed(() => paymentStatusMeta(props.booking.payment_status));
const schedule = computed(() =>
  bookingTimeSummary(props.booking, (id) => props.courtNames[id] ?? 'Court', props.today || undefined),
);
const money = (n: number | string | null | undefined) => peso(n, 2);

// what the customer actually pays — the recorded payment — not the list price.
// comped/discounted sessions (staff-entered amounts, incl. 0) must not show
// the full rate or staff think their override was ignored
const displayAmount = computed(() => {
  const payments = props.booking.payments ?? [];
  const paid = payments.filter((p) => p.status === 'paid');
  if (paid.length) return paid.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
  if (payments.length) return Number(payments[0]?.amount) || 0;
  return props.booking.total;
});
const sourceLabel = computed(() => {
  if (props.booking.source === 'walk_in') return 'Walk-in';
  if (props.booking.source === 'phone') return 'Phone';
  if (props.booking.source === 'admin') return 'Admin';
  return '';
});
const detailLine = computed(() => {
  const count = visibleSlots(props.booking.slots).length;
  const slotText = `${count} slot${count === 1 ? '' : 's'}`;
  const phone = props.booking.customer_phone ? ` · ${props.booking.customer_phone}` : '';
  return `${slotText}${phone}`;
});
</script>
