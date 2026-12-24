<template>
  <div class="manage-page">
    <div class="manage-header manage-header-with-actions">
      <div class="col">
        <div class="manage-title">Customers</div>
        <div class="manage-subtitle">Regulars, spend, and win-back candidates — promo targeting</div>
      </div>
      <q-btn flat dense round icon="refresh" color="accent" aria-label="Refresh" :loading="refreshing" @click="load(true)">
        <q-tooltip>Refresh</q-tooltip>
      </q-btn>
    </div>

    <div v-if="loading" class="manage-empty">
      <q-spinner-dots color="accent" size="42px" />
      <div class="q-mt-sm">Loading customers…</div>
    </div>

    <q-card v-else-if="error" class="manage-card q-mb-md">
      <q-card-section class="text-center q-pa-lg">
        <q-icon name="cloud_off" size="44px" color="grey-5" />
        <div class="text-subtitle1 text-weight-bold q-mt-sm">Could not load customers</div>
        <q-btn unelevated rounded color="accent" label="Try again" class="q-mt-md" @click="load(true)" />
      </q-card-section>
    </q-card>

    <template v-else>
      <div class="manage-card q-pa-sm q-mb-md row items-center justify-around text-center">
        <div>
          <div class="text-h6 text-weight-bold">{{ customers.length }}</div>
          <div class="text-caption text-grey-7">customers</div>
        </div>
        <div>
          <div class="text-h6 text-weight-bold">{{ repeatCount }}</div>
          <div class="text-caption text-grey-7">repeat</div>
        </div>
        <div>
          <div class="text-h6 text-weight-bold">{{ linkedCount }}</div>
          <div class="text-caption text-grey-7">app users</div>
        </div>
      </div>

      <div class="book-search-wrap q-mb-sm">
        <q-icon name="search" class="book-search-icon" />
        <input
          v-model="search"
          class="book-search-input"
          type="search"
          placeholder="Search name or phone…"
          aria-label="Search customers"
        />
        <q-btn v-if="search" flat dense round icon="close" size="sm" color="grey-6" aria-label="Clear search" @click="search = ''" />
      </div>

      <div class="row items-center no-wrap q-gutter-xs q-mb-md book-scroll-x">
        <q-chip
          v-for="option in segmentOptions" :key="option.value"
          clickable dense
          :unelevated="segment === option.value"
          :outline="segment !== option.value"
          :color="segment === option.value ? 'accent' : 'blue-grey-7'"
          :text-color="segment === option.value ? 'white' : 'blue-grey-9'"
          @click="segment = option.value"
        >
          {{ option.label }}<template v-if="option.count != null"> · {{ option.count }}</template>
        </q-chip>
        <q-space />
        <q-btn-dropdown flat dense no-caps color="blue-grey-9" :label="sortLabel" class="customer-sort-btn">
          <q-list dense>
            <q-item
              v-for="option in sortOptions" :key="option.value"
              clickable v-close-popup
              :active="sortMode === option.value"
              @click="sortMode = option.value"
            >
              <q-item-section>{{ option.label }}</q-item-section>
            </q-item>
          </q-list>
        </q-btn-dropdown>
      </div>

      <div v-if="!filtered.length" class="manage-empty manage-card">
        <q-icon name="group" size="56px" color="grey-4" class="q-mb-sm" />
        <div class="text-h6 text-weight-bold">No customers found</div>
        <div class="text-body2 q-mt-xs">Try another search or filter.</div>
      </div>

      <template v-else>
        <div class="text-caption text-grey-6 q-mb-sm">
          Showing {{ filtered.length }} of {{ customers.length }} customers
        </div>
        <q-card
          v-for="customer in filtered" :key="customer.key"
          class="manage-card manage-card-clickable q-mb-sm"
          role="button"
          tabindex="0"
          :aria-label="`Open customer ${customer.name}`"
          @click="openCustomer(customer)"
          @keydown.enter.prevent="openCustomer(customer)"
          @keydown.space.prevent="openCustomer(customer)"
        >
          <q-card-section class="q-pa-md">
            <div class="row items-start no-wrap">
              <div class="col" style="min-width: 0">
                <div class="row items-center q-gutter-xs no-wrap">
                  <div class="text-subtitle2 text-weight-bold ellipsis">{{ customer.name }}</div>
                  <q-icon v-if="customer.userId" name="verified_user" color="positive" size="16px" aria-label="Linked app account">
                    <q-tooltip>Linked app account</q-tooltip>
                  </q-icon>
                </div>
                <div v-if="customer.phone" class="text-caption text-grey-7 q-mt-xs ellipsis">
                  <q-icon name="phone" size="13px" class="q-mr-xs" />{{ customer.phone }}
                </div>
                <div class="text-caption text-grey-7 q-mt-xs">
                  <template v-if="customer.lastVisit">Last visit {{ fmtDate(customer.lastVisit, today) }}</template>
                  <template v-else-if="customer.nextBooking">First visit {{ fmtDate(customer.nextBooking, today) }}</template>
                  <template v-else>No visits yet</template>
                  <template v-if="customer.nextBooking && customer.lastVisit">
                    · next {{ fmtDate(customer.nextBooking, today) }}
                  </template>
                </div>
              </div>
              <div class="column items-end q-gutter-xs">
                <q-chip dense unelevated color="accent" text-color="white" size="sm">
                  {{ customer.visits }} visit{{ customer.visits === 1 ? '' : 's' }}
                </q-chip>
                <span class="text-weight-bold text-accent">₱{{ money(customer.totalSpend) }}</span>
              </div>
            </div>
          </q-card-section>
        </q-card>
      </template>
    </template>

    <q-dialog v-model="detailOpen" position="bottom">
      <q-card v-if="selected" class="customer-detail-card">
        <q-card-section class="q-pa-md q-pb-sm">
          <div class="row items-start no-wrap">
            <div class="col" style="min-width: 0">
              <div class="row items-center q-gutter-xs">
                <div class="text-h6 text-weight-bold ellipsis">{{ selected.name }}</div>
                <q-icon v-if="selected.userId" name="verified_user" color="positive" size="18px">
                  <q-tooltip>Linked app account</q-tooltip>
                </q-icon>
              </div>
              <div v-if="selected.phone" class="text-body2 text-grey-7 q-mt-xs">
                <q-icon name="phone" size="14px" class="q-mr-xs" />{{ selected.phone }}
              </div>
              <div v-if="selected.email" class="text-body2 text-grey-7">
                <q-icon name="email" size="14px" class="q-mr-xs" />{{ selected.email }}
              </div>
            </div>
            <q-btn flat dense round icon="close" color="grey-7" aria-label="Close" @click="detailOpen = false" />
          </div>
          <div class="row q-mt-sm text-center customer-detail-stats">
            <div class="col">
              <div class="text-weight-bold">{{ selected.visits }}</div>
              <div class="text-caption text-grey-7">visits</div>
            </div>
            <div class="col">
              <div class="text-weight-bold">₱{{ money(selected.totalSpend) }}</div>
              <div class="text-caption text-grey-7">total spend</div>
            </div>
            <div class="col">
              <div class="text-weight-bold">{{ selected.firstVisit ? fmtDate(selected.firstVisit, today) : '—' }}</div>
              <div class="text-caption text-grey-7">since</div>
            </div>
          </div>
        </q-card-section>

        <q-card-section class="q-pa-md q-pt-xs customer-detail-bookings">
          <div class="manage-section-label q-mb-xs">Booking history</div>
          <div
            v-for="b in selected.bookings" :key="b.id"
            class="customer-booking-row row items-center no-wrap"
            role="button"
            tabindex="0"
            @click="openBooking(b)"
            @keydown.enter.prevent="openBooking(b)"
          >
            <div class="col" style="min-width: 0">
              <div class="text-body2 text-weight-medium ellipsis">{{ bookingLine(b) }}</div>
              <div class="text-caption text-grey-6 ellipsis">{{ b.ref || 'Walk-in' }}<template v-if="b.status !== 'confirmed'"> · {{ b.status.replace('_', ' ') }}</template></div>
            </div>
            <span class="text-weight-bold text-accent q-ml-sm">₱{{ money(b.total) }}</span>
          </div>
        </q-card-section>
      </q-card>
    </q-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import {
  fetchAdminCourts,
  fetchVenueBookings,
  useVenueAdmin,
  type AdminBooking,
  type AdminCourt,
} from 'src/composables/useVenueAdmin';
import { peso, todayStr } from 'src/composables/useBooking';
import {
  aggregateCustomers,
  inSegment,
  segmentCount,
  type CustomerSegment,
  type VenueCustomer,
} from 'src/utils/customerInsights';
import { bookingTimeSummary, fmtDate } from 'src/utils/venueAdmin';

defineOptions({ name: 'ManageCustomersPage' });

type SortMode = 'recent' | 'visits' | 'spend' | 'name';

const router = useRouter();
const { activeVenueId } = useVenueAdmin();
const today = todayStr();
const bookings = ref<AdminBooking[]>([]);
const courts = ref<AdminCourt[]>([]);
const loading = ref(true);
const refreshing = ref(false);
const error = ref(false);
const search = ref('');
const segment = ref<CustomerSegment>('all');
const sortMode = ref<SortMode>('recent');
const detailOpen = ref(false);
const selected = ref<VenueCustomer<AdminBooking> | null>(null);

const courtNames = computed<Record<string, string>>(() =>
  Object.fromEntries(courts.value.map((c) => [c.id, c.name ?? 'Court'])),
);

const customers = computed(() => aggregateCustomers(bookings.value, today));
const linkedCount = computed(() => customers.value.filter((c) => c.userId).length);
const repeatCount = computed(() => customers.value.filter((c) => c.visits >= 2).length);

const segmentOptions = computed(() => ([
  { value: 'all' as const, label: 'All', count: customers.value.length },
  { value: 'regulars' as const, label: 'Regulars 3+', count: segmentCount(customers.value, 'regulars', today) },
  { value: 'winback' as const, label: 'Win-back', count: segmentCount(customers.value, 'winback', today) },
  { value: 'new' as const, label: 'New', count: segmentCount(customers.value, 'new', today) },
]));

const sortOptions: { value: SortMode; label: string }[] = [
  { value: 'recent', label: 'Most recent' },
  { value: 'visits', label: 'Most visits' },
  { value: 'spend', label: 'Top spend' },
  { value: 'name', label: 'Name A–Z' },
];
const sortLabel = computed(() => sortOptions.find((o) => o.value === sortMode.value)?.label ?? 'Sort');

const filtered = computed(() => {
  const term = search.value.trim().toLowerCase();
  const inScope = customers.value.filter((c) => {
    if (!inSegment(c, segment.value, today)) return false;
    if (!term) return true;
    const digitTerm = term.replace(/[^0-9]/g, '');
    return c.name.toLowerCase().includes(term)
      || (digitTerm.length > 0 && (c.phone ?? '').replace(/[^0-9]/g, '').includes(digitTerm))
      || (c.phone ?? '').toLowerCase().includes(term);
  });
  const sorted = [...inScope];
  if (sortMode.value === 'visits') sorted.sort((a, b) => b.visits - a.visits || a.name.localeCompare(b.name));
  else if (sortMode.value === 'spend') sorted.sort((a, b) => b.totalSpend - a.totalSpend || a.name.localeCompare(b.name));
  else if (sortMode.value === 'name') sorted.sort((a, b) => a.name.localeCompare(b.name));
  else sorted.sort((a, b) => (b.lastVisit ?? b.nextBooking ?? '').localeCompare(a.lastVisit ?? a.nextBooking ?? '') || b.visits - a.visits);
  return sorted;
});

const money = (n: number | string | null | undefined) => peso(n, 2);

function bookingLine(b: AdminBooking): string {
  return bookingTimeSummary(b, (id) => courtNames.value[id] ?? 'Court', today);
}

function openCustomer(customer: VenueCustomer<AdminBooking>) {
  selected.value = customer;
  detailOpen.value = true;
}

function openBooking(b: AdminBooking) {
  detailOpen.value = false;
  void router.push(`/manage/bookings/${b.id}`);
}

async function load(force = false) {
  if (!activeVenueId.value) return;
  if (force) refreshing.value = true;
  else loading.value = true;
  error.value = false;
  try {
    const [rows, courtRows] = await Promise.all([
      fetchVenueBookings(activeVenueId.value, { limit: -1 }),
      fetchAdminCourts(activeVenueId.value),
    ]);
    bookings.value = rows;
    courts.value = courtRows;
  } catch {
    error.value = true;
  } finally {
    loading.value = false;
    refreshing.value = false;
  }
}

onMounted(() => { void load(); });
</script>

<style lang="scss" scoped>
.customer-sort-btn {
  flex-shrink: 0;
  font-size: 0.78rem;
}

.customer-detail-card {
  width: 100%;
  max-width: 560px;
  border-radius: 18px 18px 0 0;
  max-height: 82vh;
  display: flex;
  flex-direction: column;
}

.customer-detail-stats {
  background: rgba(118, 75, 162, 0.06);
  border-radius: 10px;
  padding: 8px 4px;
}

.customer-detail-bookings {
  overflow-y: auto;
}

.customer-booking-row {
  padding: 8px 4px;
  border-bottom: 1px solid rgba(86, 63, 122, 0.12);
  cursor: pointer;

  &:last-child {
    border-bottom: none;
  }

  &:hover {
    background: rgba(118, 75, 162, 0.05);
  }
}
</style>
