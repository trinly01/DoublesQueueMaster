<template>
  <div class="manage-page">
    <div class="manage-header manage-header-with-actions">
      <div class="col">
        <div class="manage-title">Bookings</div>
        <div class="manage-subtitle">Search, filter, check in, cancel, or review payment</div>
      </div>
      <q-btn unelevated rounded color="accent" icon="add" label="Walk-in" dense class="q-px-md" to="/manage/walkin" />
      <q-btn flat dense round icon="refresh" color="accent" aria-label="Refresh" :loading="refreshing" @click="load(true)">
        <q-tooltip>Refresh</q-tooltip>
      </q-btn>
    </div>

    <div class="book-search-wrap q-mb-sm">
      <q-icon name="search" class="book-search-icon" />
      <input
        v-model="search"
        class="book-search-input"
        type="search"
        placeholder="Search ref, customer, or phone…"
        aria-label="Search bookings"
      />
      <q-btn v-if="search" flat dense round icon="close" size="sm" color="grey-6" aria-label="Clear search" @click="search = ''" />
    </div>

    <div class="row items-center no-wrap q-gutter-xs q-mb-md book-scroll-x">
      <q-chip
        v-for="option in filterOptions" :key="option.value"
        clickable dense
        :unelevated="mode === option.value"
        :outline="mode !== option.value"
        :color="mode === option.value ? 'accent' : 'blue-grey-7'"
        :text-color="mode === option.value ? 'white' : 'blue-grey-9'"
        @click="mode = option.value"
      >
        {{ option.label }}<template v-if="option.count != null"> · {{ option.count }}</template>
      </q-chip>
      <input v-model="dateFilter" type="date" class="date-filter" aria-label="Filter by booking date" />
      <q-btn v-if="dateFilter" flat dense round icon="close" size="sm" color="grey-6" aria-label="Clear date filter" @click="dateFilter = ''" />
    </div>

    <div v-if="loading" class="manage-empty">
      <q-spinner-dots color="accent" size="42px" />
      <div class="q-mt-sm">Loading bookings…</div>
    </div>

    <q-card v-else-if="error" class="manage-card q-mb-md">
      <q-card-section class="text-center q-pa-lg">
        <q-icon name="cloud_off" size="44px" color="grey-5" />
        <div class="text-subtitle1 text-weight-bold q-mt-sm">Could not load bookings</div>
        <q-btn unelevated rounded color="accent" label="Try again" class="q-mt-md" @click="load(true)" />
      </q-card-section>
    </q-card>

    <template v-else>
      <div v-if="!filtered.length" class="manage-empty manage-card">
        <q-icon name="event_note" size="56px" color="grey-4" class="q-mb-sm" />
        <div class="text-h6 text-weight-bold">No bookings found</div>
        <div class="text-body2 q-mt-xs">Try another search or filter.</div>
      </div>

      <div class="text-caption text-grey-6 q-mb-sm" v-else>
        Showing {{ filtered.length }} of {{ bookings.length }} recent bookings
      </div>
      <ManageBookingCard
        v-for="booking in filtered" :key="booking.id"
        :booking="booking"
        :court-names="courtNames"
        :today="today"
        @open="openBooking"
      />
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import ManageBookingCard from 'src/components/manage/ManageBookingCard.vue';
import {
  fetchAdminCourts,
  fetchVenueBookings,
  useVenueAdmin,
  type AdminBooking,
  type AdminCourt,
} from 'src/composables/useVenueAdmin';
import { todayStr } from 'src/composables/useBooking';
import {
  bookingEndKey,
  bookingHasDate,
  bookingStartKey,
} from 'src/utils/venueAdmin';

defineOptions({ name: 'ManageBookingsPage' });

type Mode = 'upcoming' | 'today' | 'verify' | 'completed' | 'cancelled' | 'all';

const router = useRouter();
const { activeVenueId } = useVenueAdmin();
const today = todayStr();
const bookings = ref<AdminBooking[]>([]);
const courts = ref<AdminCourt[]>([]);
const loading = ref(true);
const refreshing = ref(false);
const error = ref(false);
const search = ref('');
const dateFilter = ref('');
const mode = ref<Mode>('upcoming');

const courtNames = computed<Record<string, string>>(() =>
  Object.fromEntries(courts.value.map((c) => [c.id, c.name])),
);

function isLive(b: AdminBooking): boolean {
  return ['pending_payment', 'confirmed', 'checked_in'].includes(b.status);
}

function isTerminalCancelled(b: AdminBooking): boolean {
  return ['cancelled', 'rejected', 'expired', 'no_show'].includes(b.status);
}

function matchesMode(b: AdminBooking, value: Mode): boolean {
  if (value === 'today') return bookingHasDate(b, today);
  if (value === 'verify') return b.payment_status === 'pending_verification';
  if (value === 'completed') return ['completed', 'checked_in'].includes(b.status);
  if (value === 'cancelled') return isTerminalCancelled(b);
  if (value === 'all') return true;
  const now = new Date();
  const nowKey = `${today}T${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:00`;
  return isLive(b) && bookingEndKey(b) >= nowKey;
}

const counts = computed<Record<Mode, number>>(() => ({
  upcoming: bookings.value.filter((b) => matchesMode(b, 'upcoming')).length,
  today: bookings.value.filter((b) => matchesMode(b, 'today')).length,
  verify: bookings.value.filter((b) => matchesMode(b, 'verify')).length,
  completed: bookings.value.filter((b) => matchesMode(b, 'completed')).length,
  cancelled: bookings.value.filter((b) => matchesMode(b, 'cancelled')).length,
  all: bookings.value.length,
}));

const filterOptions = computed(() => [
  { value: 'upcoming' as Mode, label: 'Upcoming', count: counts.value.upcoming },
  { value: 'today' as Mode, label: 'Today', count: counts.value.today },
  { value: 'verify' as Mode, label: 'Verify payment', count: counts.value.verify },
  { value: 'completed' as Mode, label: 'Completed', count: counts.value.completed },
  { value: 'cancelled' as Mode, label: 'Cancelled', count: counts.value.cancelled },
  { value: 'all' as Mode, label: 'All', count: counts.value.all },
]);

const filtered = computed(() => {
  const q = search.value.trim().toLowerCase();
  const rows = bookings.value.filter((b) => {
    if (!matchesMode(b, mode.value)) return false;
    if (dateFilter.value && !bookingHasDate(b, dateFilter.value)) return false;
    if (!q) return true;
    return [b.ref, b.customer_name, b.customer_phone, b.customer_email]
      .filter(Boolean)
      .some((v) => String(v).toLowerCase().includes(q));
  });
  return rows.sort((a, b) =>
    mode.value === 'upcoming' || mode.value === 'today'
      ? bookingStartKey(a).localeCompare(bookingStartKey(b))
      : bookingStartKey(b).localeCompare(bookingStartKey(a)),
  );
});

function openBooking(booking: AdminBooking) {
  void router.push(`/manage/bookings/${booking.id}`);
}

async function load(background = false) {
  const tenantId = activeVenueId.value;
  if (!tenantId) return;
  if (!background) loading.value = true;
  refreshing.value = true;
  error.value = false;
  try {
    const [bookingRows, courtRows] = await Promise.all([
      fetchVenueBookings(tenantId, { limit: 350 }),
      fetchAdminCourts(tenantId),
    ]);
    bookings.value = bookingRows;
    courts.value = courtRows;
  } catch (err) {
    console.error('booking list load failed', err);
    error.value = true;
  } finally {
    loading.value = false;
    refreshing.value = false;
  }
}

onMounted(() => void load());
</script>

<style scoped>
.date-filter {
  border: 1px solid rgba(74, 56, 105, 0.38);
  border-radius: 999px;
  background: #fff;
  color: #383346;
  font: inherit;
  font-size: 0.78rem;
  padding: 5px 9px;
  min-width: 132px;
}
</style>
