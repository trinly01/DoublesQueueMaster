<template>
  <div class="manage-page manage-page-narrow">
    <div class="manage-header manage-header-with-actions">
      <div class="col">
        <div class="manage-title">Payment verification</div>
        <div class="manage-subtitle">Oldest pending proofs first — approve only after checking amount and reference</div>
      </div>
      <q-btn flat dense round icon="refresh" color="accent" aria-label="Refresh" :loading="refreshing" @click="load(true)">
        <q-tooltip>Refresh</q-tooltip>
      </q-btn>
    </div>

    <q-banner v-if="queue.length" class="manage-card q-mb-md" dense rounded>
      <template #avatar><q-icon name="priority_high" color="amber-9" /></template>
      <b>{{ queue.length }}</b> payment{{ queue.length === 1 ? '' : 's' }} waiting for review.
      Approving confirms the booking and emails the customer.
    </q-banner>

    <div v-if="loading" class="manage-empty">
      <q-spinner-dots color="accent" size="42px" />
      <div class="q-mt-sm">Loading payment queue…</div>
    </div>

    <q-card v-else-if="error" class="manage-card q-mb-md">
      <q-card-section class="text-center q-pa-lg">
        <q-icon name="cloud_off" size="44px" color="grey-5" />
        <div class="text-subtitle1 text-weight-bold q-mt-sm">Could not load payments</div>
        <q-btn unelevated rounded color="accent" label="Try again" class="q-mt-md" @click="load(true)" />
      </q-card-section>
    </q-card>

    <template v-else>
      <div v-if="!queue.length" class="manage-empty">
        <q-icon name="task_alt" size="64px" color="green-3" class="q-mb-sm" />
        <div class="text-h6 text-weight-bold">All caught up</div>
        <div class="text-body2 q-mt-xs">No payment proofs are waiting for verification.</div>
        <q-btn outline rounded color="accent" icon="today" label="View today's operations" class="q-mt-lg" to="/manage/today" />
      </div>

      <ManageProofCard
        v-for="booking in queue" :key="booking.id"
        :booking="booking"
        :court-names="courtNames"
        :today="today"
        @reviewed="load(true)"
      />
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import ManageProofCard from 'src/components/manage/ManageProofCard.vue';
import {
  fetchAdminCourts,
  fetchVenueBookings,
  useVenueAdmin,
  type AdminBooking,
  type AdminCourt,
} from 'src/composables/useVenueAdmin';
import { todayStr } from 'src/composables/useBooking';

defineOptions({ name: 'ManagePaymentsPage' });

const { activeVenueId } = useVenueAdmin();
const today = todayStr();
const queue = ref<AdminBooking[]>([]);
const courts = ref<AdminCourt[]>([]);
const loading = ref(true);
const refreshing = ref(false);
const error = ref(false);
let timer: number | undefined;

const courtNames = computed<Record<string, string>>(() =>
  Object.fromEntries(courts.value.map((c) => [c.id, c.name])),
);

function proofTime(booking: AdminBooking): string {
  const pending = [...(booking.proofs ?? [])]
    .filter((p) => p.status === 'pending')
    .sort((a, b) => String(a.sent_at ?? '').localeCompare(String(b.sent_at ?? '')))[0];
  return pending?.sent_at ?? '9999';
}

async function load(background = false) {
  const tenantId = activeVenueId.value;
  if (!tenantId) return;
  if (!background) loading.value = true;
  refreshing.value = true;
  error.value = false;
  try {
    const [bookingRows, courtRows] = await Promise.all([
      fetchVenueBookings(tenantId, { paymentStatus: 'pending_verification', limit: 150 }),
      fetchAdminCourts(tenantId),
    ]);
    queue.value = bookingRows.sort((a, b) => proofTime(a).localeCompare(proofTime(b)));
    courts.value = courtRows;
  } catch (err) {
    console.error('payment queue load failed', err);
    error.value = true;
  } finally {
    loading.value = false;
    refreshing.value = false;
  }
}

onMounted(() => {
  void load();
  timer = window.setInterval(() => void load(true), 30_000);
});

onUnmounted(() => {
  if (timer != null) window.clearInterval(timer);
});
</script>
