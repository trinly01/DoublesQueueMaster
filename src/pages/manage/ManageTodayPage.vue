<template>
  <div class="manage-page">
    <div class="manage-header manage-header-with-actions">
      <div class="col">
        <div class="manage-title">Today</div>
        <div class="manage-subtitle">{{ todayLabel }} · front-desk operations</div>
      </div>
      <q-btn
        unelevated rounded color="accent" icon="add" label="Walk-in" dense class="q-px-md"
        to="/manage/walkin" :disable="newBookingsDisabled"
      />
      <q-btn flat dense round icon="refresh" color="accent" aria-label="Refresh" :loading="refreshing" @click="load(true)">
        <q-tooltip>Refresh</q-tooltip>
      </q-btn>
    </div>

    <div v-if="loading" class="manage-empty">
      <q-spinner-dots color="accent" size="42px" />
      <div class="q-mt-sm">Loading today…</div>
    </div>

    <q-card v-else-if="error" class="manage-card q-mb-md">
      <q-card-section class="text-center q-pa-lg">
        <q-icon name="cloud_off" size="44px" color="grey-5" />
        <div class="text-subtitle1 text-weight-bold q-mt-sm">Could not load today's operations</div>
        <q-btn unelevated rounded color="accent" label="Try again" class="q-mt-md" @click="load(true)" />
      </q-card-section>
    </q-card>

    <template v-else>
      <q-banner v-if="snapshot.pendingVerification" class="manage-card q-mb-md" rounded dense>
        <template #avatar><q-icon name="receipt_long" color="amber-9" /></template>
        <div class="text-weight-bold">{{ snapshot.pendingVerification }} payment{{ snapshot.pendingVerification === 1 ? '' : 's' }} need verification</div>
        <div class="text-caption text-grey-7">Check the proof, then approve or reject. Customers wait here.</div>
        <template #action>
          <q-btn unelevated rounded color="accent" label="Review" size="sm" to="/manage/payments" />
        </template>
      </q-banner>

      <div class="metric-grid q-mb-md">
        <div class="metric-card">
          <div class="row items-center justify-between">
            <div class="metric-value">{{ snapshot.bookingsToday }}</div>
            <q-icon name="event_note" class="metric-icon" size="22px" />
          </div>
          <div class="metric-label">Bookings today</div>
        </div>
        <div class="metric-card">
          <div class="row items-center justify-between">
            <div class="metric-value">{{ snapshot.upcomingToday }}</div>
            <q-icon name="upcoming" class="metric-icon" size="22px" />
          </div>
          <div class="metric-label">Expected arrivals</div>
        </div>
        <div class="metric-card">
          <div class="row items-center justify-between">
            <div class="metric-value">{{ snapshot.checkedInToday }}</div>
            <q-icon name="how_to_reg" class="metric-icon" size="22px" />
          </div>
          <div class="metric-label">Checked in</div>
        </div>
        <div class="metric-card">
          <div class="row items-center justify-between">
            <div class="metric-value">₱{{ money(snapshot.revenueToday) }}</div>
            <q-icon name="payments" class="metric-icon" size="22px" />
          </div>
          <div class="metric-label">Paid revenue today</div>
        </div>
      </div>

      <div class="form-grid q-mb-lg">
        <button class="action-tile" :disabled="newBookingsDisabled" @click="$router.push('/manage/walkin')">
          <span class="action-icon"><q-icon name="person_add" size="22px" /></span>
          <span class="col">
            <span class="action-title">New walk-in booking</span>
            <span class="action-subtitle">{{ newBookingsDisabled ? 'Currently disabled for this venue' : 'Fast entry for a customer already at the venue' }}</span>
          </span>
          <q-icon name="chevron_right" color="grey-5" />
        </button>
        <button class="action-tile" @click="$router.push('/manage/facility?tab=closures')">
          <span class="action-icon"><q-icon name="event_busy" size="22px" /></span>
          <span class="col">
            <span class="action-title">Block court time</span>
            <span class="action-subtitle">Maintenance, private events, or venue closures</span>
          </span>
          <q-icon name="chevron_right" color="grey-5" />
        </button>
      </div>

      <ManageTrendChart
        :points="trendPoints"
        :loading="trendsLoading"
        :error="trendsError"
        @retry="retryTrends"
      />

      <template v-if="paymentPreview.length">
        <div class="manage-section-label q-mb-sm">Review now</div>
        <ManageProofCard
          v-for="booking in paymentPreview" :key="booking.id"
          :booking="booking"
          :court-names="courtNames"
          :today="today"
          @reviewed="load(true)"
        />
        <div class="row justify-center q-mb-lg">
          <q-btn flat rounded color="accent" label="Open full payment queue" to="/manage/payments" />
        </div>
      </template>

      <div class="row items-center q-mb-sm">
        <div class="manage-section-label col">Today's schedule</div>
        <q-btn flat dense no-caps color="accent" label="All bookings" to="/manage/bookings" />
      </div>

      <div v-if="!scheduleRows.length" class="manage-empty manage-card q-mb-lg">
        <q-icon name="event_available" size="48px" color="grey-4" class="q-mb-xs" />
        <div class="text-subtitle1 text-weight-bold">No bookings today</div>
        <div class="text-caption q-mt-xs">Walk-ins can be added in under a minute.</div>
      </div>
      <div v-else class="q-mb-lg">
        <ManageBookingCard
          v-for="booking in scheduleRows" :key="booking.id"
          :booking="booking"
          :court-names="courtNames"
          :today="today"
          @open="openBooking"
        />
      </div>

      <div class="manage-section-label q-mb-sm">Court status</div>
      <div class="row q-col-gutter-sm q-mb-lg">
        <div v-for="court in courts" :key="court.id" class="col-12 col-sm-6">
          <q-card class="manage-card">
            <q-card-section class="q-pa-md">
              <div class="row items-center no-wrap">
                <div class="col">
                  <div class="text-subtitle2 text-weight-bold">{{ court.name }}</div>
                  <div class="text-caption text-grey-7 q-mt-xs">
                    <span class="status-dot" :style="{ background: courtDot(court) }" />{{ courtLine(court) }}
                  </div>
                </div>
                <q-chip dense unelevated :color="court.status === 'active' ? 'positive' : 'orange'" text-color="white" size="sm">
                  {{ court.status }}
                </q-chip>
              </div>
            </q-card-section>
          </q-card>
        </div>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import ManageBookingCard from 'src/components/manage/ManageBookingCard.vue';
import ManageProofCard from 'src/components/manage/ManageProofCard.vue';
import ManageTrendChart from 'src/components/manage/ManageTrendChart.vue';
import {
  fetchAdminCourts,
  fetchBookingsOnDate,
  fetchVenueBookings,
  fetchVenueTrends,
  useVenueAdmin,
  type AdminBooking,
  type AdminCourt,
} from 'src/composables/useVenueAdmin';
import {
  overnightEnd, peso, todayStr } from 'src/composables/useBooking';
import {
  bookingStartKey,
  fmtTime,
  minutesOf,
  operationsSnapshot,
  visibleSlots,
  venueNewBookingsDisabled,
  type VenueTrendDay,
} from 'src/utils/venueAdmin';

defineOptions({ name: 'ManageTodayPage' });

const router = useRouter();
const { activeVenueId, activeVenue } = useVenueAdmin();
const today = todayStr();
const courts = ref<AdminCourt[]>([]);
const todaysBookings = ref<AdminBooking[]>([]);
const paymentQueue = ref<AdminBooking[]>([]);
const trendPoints = ref<VenueTrendDay[]>([]);
const trendsLoading = ref(true);
const trendsError = ref(false);
const loading = ref(true);
const refreshing = ref(false);
const error = ref(false);
const nowMinutes = ref(new Date().getHours() * 60 + new Date().getMinutes());
let timer: number | undefined;
let trendRequest = 0;

const todayLabel = new Date().toLocaleDateString('en-PH', {
  weekday: 'long', month: 'long', day: 'numeric',
});

const courtNames = computed<Record<string, string>>(() =>
  Object.fromEntries(courts.value.map((c) => [c.id, c.name])),
);

const mergedBookings = computed(() => {
  const map = new Map<string, AdminBooking>();
  for (const b of [...todaysBookings.value, ...paymentQueue.value]) map.set(b.id, b);
  return [...map.values()];
});

const snapshot = computed(() =>
  operationsSnapshot(mergedBookings.value, today, nowMinutes.value),
);

const scheduleRows = computed(() =>
  todaysBookings.value
    .filter((b) => !['cancelled', 'rejected', 'expired', 'no_show'].includes(b.status))
    .sort((a, b) => bookingStartKey(a).localeCompare(bookingStartKey(b))),
);

const paymentPreview = computed(() => paymentQueue.value.slice(0, 2));
const newBookingsDisabled = computed(() => venueNewBookingsDisabled(activeVenue.value));
const money = (n: number | string | null | undefined) => peso(n, 0);

function openBooking(booking: AdminBooking) {
  void router.push(`/manage/bookings/${booking.id}`);
}

function courtEntries(courtId: string) {
  const rows: { booking: AdminBooking; start: number; end: number }[] = [];
  for (const booking of todaysBookings.value) {
    if (!['pending_payment', 'confirmed', 'checked_in', 'completed'].includes(booking.status)) continue;
    for (const slot of visibleSlots(booking.slots)) {
      if (slot.court !== courtId || slot.date !== today) continue;
      rows.push({
        booking,
        start: minutesOf(slot.start_time),
        end: overnightEnd(minutesOf(slot.start_time), minutesOf(slot.end_time)),
      });
    }
  }
  return rows.sort((a, b) => a.start - b.start);
}

function currentOrNext(courtId: string) {
  const rows = courtEntries(courtId);
  return {
    current: rows.find((r) => r.start <= nowMinutes.value && r.end > nowMinutes.value),
    next: rows.find((r) => r.end >= nowMinutes.value),
  };
}

function courtLine(court: AdminCourt): string {
  if (court.status === 'maintenance') return 'Under maintenance';
  if (court.status === 'inactive') return 'Inactive — hidden from customers';
  const { current, next } = currentOrNext(court.id);
  if (current) return `Now · ${current.booking.customer_name}`;
  if (next) {
    const hhmm = `${String(Math.floor(next.start / 60)).padStart(2, '0')}:${String(next.start % 60).padStart(2, '0')}`;
    return `Next ${fmtTime(hhmm)} · ${next.booking.customer_name}`;
  }
  return 'Open for the rest of today';
}

function courtDot(court: AdminCourt): string {
  if (court.status !== 'active') return '#ed6c02';
  const { current } = currentOrNext(court.id);
  return current ? '#9c27b0' : '#2e7d32';
}

async function loadTrends(tenantId: string, courtIds: string[]) {
  const request = ++trendRequest;
  if (!trendPoints.value.length) trendsLoading.value = true;
  trendsError.value = false;
  try {
    const points = await fetchVenueTrends(tenantId, courtIds, today, 14);
    if (request !== trendRequest) return;
    trendPoints.value = points;
  } catch (err) {
    if (request !== trendRequest) return;
    console.error('venue trends load failed', err);
    trendsError.value = true;
  } finally {
    if (request === trendRequest) trendsLoading.value = false;
  }
}

function retryTrends() {
  void load(true);
}

async function load(background = false) {
  const tenantId = activeVenueId.value;
  if (!tenantId) return;
  if (!background) loading.value = true;
  refreshing.value = true;
  error.value = false;
  try {
    const [courtRows, pendingRows] = await Promise.all([
      fetchAdminCourts(tenantId),
      fetchVenueBookings(tenantId, { paymentStatus: 'pending_verification', limit: 150 }),
    ]);
    courts.value = courtRows;
    paymentQueue.value = pendingRows;
    const courtIds = courtRows.map((c) => c.id);
    void loadTrends(tenantId, courtIds);
    todaysBookings.value = await fetchBookingsOnDate(tenantId, courtIds, today);
    nowMinutes.value = new Date().getHours() * 60 + new Date().getMinutes();
  } catch (err) {
    console.error('today operations load failed', err);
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
