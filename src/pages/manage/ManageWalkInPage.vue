<template>
  <div class="manage-page manage-page-narrow">
    <div class="manage-header manage-header-back">
      <q-btn flat dense round icon="arrow_back" aria-label="Back" @click="$router.back()" />
      <div class="col">
        <div class="manage-title">New walk-in booking</div>
        <div class="manage-subtitle">On-site customers · payment marked received</div>
      </div>
    </div>

    <div v-if="loading" class="manage-empty">
      <q-spinner-dots color="accent" size="42px" />
      <div class="q-mt-sm">Loading courts…</div>
    </div>

    <div v-else-if="newBookingsDisabled" class="manage-empty manage-card">
      <q-icon name="block" size="56px" color="red-3" class="q-mb-sm" />
      <div class="text-h6 text-weight-bold">{{ subscriptionNotice?.title || 'New bookings are disabled' }}</div>
      <div class="text-body2 q-mt-xs" style="max-width: 430px">
        {{ subscriptionNotice?.message || 'This venue cannot take new bookings right now. Existing bookings can still be managed from the bookings page.' }}
      </div>
      <div class="row justify-center q-gutter-sm q-mt-lg">
        <q-btn unelevated rounded color="accent" label="Open billing" to="/manage/settings?tab=billing" />
        <q-btn outline rounded color="accent" label="View bookings" to="/manage/bookings" />
      </div>
    </div>

    <div v-else-if="!activeCourts.length" class="manage-empty manage-card">
      <q-icon name="sports_tennis" size="56px" color="grey-4" class="q-mb-sm" />
      <div class="text-h6 text-weight-bold">No active courts</div>
      <div class="text-body2 q-mt-xs">Add or reactivate a court before taking walk-in bookings.</div>
      <q-btn unelevated rounded color="accent" label="Manage courts" class="q-mt-lg" to="/manage/facility" />
    </div>

    <template v-else>
      <q-banner v-if="rebookRef" class="manage-card q-mb-md bg-blue-1 text-blue-10" rounded dense>
        <template #avatar><q-icon name="edit_calendar" /></template>
        Rebooking <b>{{ rebookRef }}</b> — the original booking was cancelled and its slots released.
        Customer details and payment are pre-filled below; pick the new schedule and submit.
      </q-banner>
      <q-card class="manage-card q-mb-md">
        <q-card-section>
          <div class="manage-section-label q-mb-md">1 · When</div>
          <div class="form-grid">
            <q-input v-model="selectedDate" type="date" filled dense label="Date" />
            <q-select
              v-model="selectedDuration"
              filled dense emit-value map-options
              label="Duration"
              :options="durationChoices.map((m) => ({ label: durationLabel(m), value: m }))"
            />
          </div>

          <div class="manage-section-label q-mt-lg q-mb-sm">Court</div>
          <div class="row q-gutter-xs book-scroll-x no-wrap">
            <q-chip
              v-for="court in activeCourts" :key="court.id"
              clickable dense class="q-pa-sm"
              :unelevated="selectedCourt === court.id"
              :outline="selectedCourt !== court.id"
              :color="selectedCourt === court.id ? 'accent' : 'blue-grey-7'"
              :text-color="selectedCourt === court.id ? 'white' : 'blue-grey-9'"
              @click="selectedCourt = court.id"
            >
              {{ court.name }} · ₱{{ courtRateLabel(court) }}/hr
            </q-chip>
          </div>

          <div class="q-mt-md">
            <q-select
              v-model="selectedStart"
              filled dense emit-value map-options
              label="Start time"
              :options="startOptions"
              :loading="slotsLoading"
              hint="Unavailable times are disabled"
            />
          </div>
          <q-banner v-if="selectionProblem" class="bg-orange-1 text-orange-9 rounded-borders q-mt-sm" dense>
            <template #avatar><q-icon name="event_busy" /></template>
            <div>{{ selectionProblem }}</div>
            <q-btn
              v-if="!hoursConfigured"
              flat dense no-caps color="orange-10" label="Set opening hours"
              class="q-mt-xs q-px-sm"
              to="/manage/facility?tab=hours"
            />
          </q-banner>
          <q-banner v-else-if="selectedStart" class="bg-green-1 text-green-9 rounded-borders q-mt-sm" dense>
            <template #avatar><q-icon name="check_circle" /></template>
            {{ availabilityLabel }}
          </q-banner>
        </q-card-section>
      </q-card>

      <q-card class="manage-card q-mb-md">
        <q-card-section>
          <div class="manage-section-label q-mb-md">2 · Customer</div>
          <div class="form-grid">
            <q-input v-model="customerName" filled dense label="Customer name *" autocomplete="name" />
            <q-input v-model="customerPhone" filled dense label="Phone" autocomplete="tel" />
            <q-input v-model="customerEmail" filled dense label="Email (optional)" type="email" class="span-2" />
            <q-input v-model="notes" filled dense label="Notes (optional)" type="textarea" autogrow class="span-2" />
          </div>
        </q-card-section>
      </q-card>

      <q-card class="manage-card q-mb-md">
        <q-card-section>
          <div class="manage-section-label q-mb-md">3 · Payment received</div>
          <div class="form-grid">
            <q-select
              v-model="paymentMethod"
              filled dense emit-value map-options label="Payment method"
              :options="paymentOptions"
            />
            <q-input
              v-model.number="amount"
              filled dense type="number" min="0" step="0.01"
              label="Amount received" prefix="₱"
              @update:model-value="amountDirty = true"
            />
            <q-input v-model="paymentReference" filled dense label="Reference (optional)" class="span-2" />
          </div>
          <div class="text-caption text-grey-6 q-mt-sm">
            Standard price for this duration: ₱{{ peso(estimatedAmount, 2) }}.
            You can adjust the amount for discounts or manual arrangements.
          </div>
        </q-card-section>
      </q-card>

      <q-card class="manage-card q-mb-lg">
        <q-card-section>
          <div class="manage-section-label q-mb-sm">Summary</div>
          <div class="text-subtitle1 text-weight-bold">{{ selectedCourtName }}</div>
          <div class="text-body2 text-grey-7 q-mt-xs">{{ summaryLine }}</div>
          <div class="row justify-between q-mt-md">
            <span class="text-grey-7">Payment received</span>
            <span class="text-weight-bold text-accent">₱{{ peso(amount, 2) }}</span>
          </div>
        </q-card-section>
      </q-card>

      <div class="mobile-action-bar">
        <q-btn
          unelevated rounded color="accent" icon="check_circle"
          label="Create booking" size="md" class="full-width"
          :loading="submitting"
          :disable="!canSubmit"
          @click="submit"
        />
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import {
  closureBlocks,
  fetchDaySlots,
  hoursFor,
  peso,
  toHM,
  todayStr,
  type BookClosure,
  type BookOpeningHour,
  type BookSlot,
} from 'src/composables/useBooking';
import {
  createWalkInBooking,
  fetchAdminCourts,
  fetchClosures,
  fetchOpeningHours,
  fetchVenueDetails,
  useVenueAdmin,
  type AdminCourt,
  type AdminVenue,
} from 'src/composables/useVenueAdmin';
import { useNotify } from 'src/composables/useNotify';
import { parseRateWindows, rateRange, runPrice } from 'src/utils/pricing';
import { addDaysISO, occupancyIntervals, pieceToRow } from 'src/utils/overnightSlots';
import {
  durationLabel,
  durationOptions,
  fmtDate,
  fmtTimeRange,
  minutesOf,
  rangesOverlap,
  venueNewBookingsDisabled,
  venueSubscriptionNotice,
} from 'src/utils/venueAdmin';

defineOptions({ name: 'ManageWalkInPage' });

const route = useRoute();
const router = useRouter();
const { notify } = useNotify();
const { activeVenueId } = useVenueAdmin();
const loading = ref(true);
const submitting = ref(false);
const slotsLoading = ref(false);
const venue = ref<AdminVenue | null>(null);
const courts = ref<AdminCourt[]>([]);
const hours = ref<BookOpeningHour[]>([]);
const closures = ref<BookClosure[]>([]);
const daySlots = ref<BookSlot[]>([]);
const selectedDate = ref(todayStr());
const selectedCourt = ref<string>('');
const selectedStart = ref('');
const selectedDuration = ref(60);
const customerName = ref('');
const customerPhone = ref('');
const customerEmail = ref('');
const notes = ref('');
const paymentMethod = ref('cash');
const paymentReference = ref('');
const amount = ref(0);
const amountDirty = ref(false);
const rebookRef = ref('');

const paymentOptions = [
  { label: 'Cash', value: 'cash' },
  { label: 'GCash', value: 'gcash' },
  { label: 'Maya', value: 'maya' },
  { label: 'Bank transfer', value: 'bank' },
  { label: 'Other', value: 'other' },
];

const activeCourts = computed(() => courts.value.filter((c) => c.status === 'active'));
const courtRateLabel = (court: { price_per_hour?: number | string | null; rate_windows?: unknown }) => {
  const base = Number(court.price_per_hour) || 0;
  const r = rateRange(parseRateWindows(court.rate_windows), base);
  return r.varies ? `${peso(r.min)}–${peso(r.max)}` : peso(base);
};
const subscriptionNotice = computed(() => venueSubscriptionNotice(venue.value));
const newBookingsDisabled = computed(() => venueNewBookingsDisabled(venue.value));
const selectedCourtRow = computed(() => activeCourts.value.find((c) => c.id === selectedCourt.value) ?? null);
const selectedCourtName = computed(() => selectedCourtRow.value?.name ?? 'Select a court');
const slotStep = computed(() => Number(venue.value?.slot_minutes) || 60);
const operatingWindow = computed(() => {
  if (!selectedCourt.value || !selectedDate.value) return null;
  const dow = new Date(`${selectedDate.value}T12:00:00`).getDay();
  return hoursFor(hours.value, selectedCourt.value, dow);
});

const configuredMaxDuration = computed(() => Number(venue.value?.max_duration) || slotStep.value * 4);
// staff override: the venue-configured max_duration constrains online customers,
// not the venue team — a customer can book slot-by-slot past it anyway. Staff
// duration choices extend to the full operating window so long sessions
// (e.g. 6–11 PM) can be plotted or re-plotted at the desk.
const durationChoices = computed(() => {
  const w = operatingWindow.value;
  const windowLen = w ? w.close - w.open : 0;
  return durationOptions(
    slotStep.value,
    Number(venue.value?.min_duration) || slotStep.value,
    Math.max(configuredMaxDuration.value, windowLen),
  );
});

const startOptions = computed(() => {
  const w = operatingWindow.value;
  if (!w) return [];
  const options: { label: string; value: string; disable: boolean }[] = [];
  for (let start = w.open; start + selectedDuration.value <= w.close && start < 1440; start += slotStep.value) {
    options.push({
      label: fmtTimeRange(`${toHM(start)}:00`, `${toHM(start + selectedDuration.value)}:00`),
      value: toHM(start),
      disable: !rangeAvailable(start, selectedDuration.value),
    });
  }
  return options;
});

const hoursConfigured = computed(() => hours.value.length > 0);
const selectionProblem = computed(() => {
  if (!operatingWindow.value) {
    return hoursConfigured.value
      ? 'The venue is closed on this date.'
      : 'Opening hours are not set up yet.';
  }
  if (!startOptions.value.length) return 'No start times fit this date and duration.';
  if (!selectedStart.value) return 'Pick an available start time.';
  if (!rangeAvailable(minutesOf(selectedStart.value), selectedDuration.value)) {
    return 'This time overlaps another booking, a closure, or is already past.';
  }
  return '';
});

const availabilityLabel = computed(() => {
  if (!selectedStart.value) return '';
  const start = minutesOf(selectedStart.value);
  return `${fmtDate(selectedDate.value)} · ${fmtTimeRange(selectedStart.value, `${toHM(start + selectedDuration.value)}:00`)} is available`;
});

const estimatedAmount = computed(() => {
  const base = Number(selectedCourtRow.value?.price_per_hour) || 0;
  if (!selectedStart.value) return base * (selectedDuration.value / 60);
  const windows = parseRateWindows(selectedCourtRow.value?.rate_windows);
  return runPrice(windows, base, minutesOf(selectedStart.value), selectedDuration.value, slotStep.value);
});

const summaryLine = computed(() => {
  if (!selectedStart.value) return 'Choose a time above';
  const start = minutesOf(selectedStart.value);
  return `${fmtDate(selectedDate.value)} · ${fmtTimeRange(selectedStart.value, `${toHM(start + selectedDuration.value)}:00`)} · ${durationLabel(selectedDuration.value)}`;
});

const canSubmit = computed(() =>
  !!customerName.value.trim() && !!selectedCourt.value && !!selectedStart.value &&
  !selectionProblem.value && !submitting.value && Number(amount.value) >= 0,
);

function slotBlocked(start: number, end: number): boolean {
  if (!selectedCourt.value || !selectedDate.value) return true;
  if (closureBlocks(closures.value, selectedCourt.value, selectedDate.value, start, end)) return true;
  const now = new Date();
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  if (selectedDate.value === todayStr() && end <= nowMinutes) return true;
  if (selectedDate.value < todayStr()) return true;
  // evening-frame occupancy: rows on the next date shift +1440 so post-midnight
  // pieces block correctly; rows from other courts are excluded here
  return occupancyIntervals(
    daySlots.value.filter((slot) => slot.court === selectedCourt.value),
    selectedDate.value,
  ).some(([s, e]) => rangesOverlap(start, end, s, e));
}

function rangeAvailable(start: number, duration: number): boolean {
  const w = operatingWindow.value;
  if (!w) return false;
  const end = start + duration;
  if (end > w.close) return false;
  for (let piece = start; piece < end; piece += slotStep.value) {
    if (slotBlocked(piece, Math.min(piece + slotStep.value, end))) return false;
  }
  return true;
}

function buildSlots() {
  const start = minutesOf(selectedStart.value);
  const end = start + selectedDuration.value;
  const rows = [];
  for (let piece = start; piece < end; piece += slotStep.value) {
    // pieces starting past midnight are stored on the next date so the
    // server's past-guard and collision checks see true times (see overnightSlots)
    const row = pieceToRow(selectedDate.value, piece, Math.min(piece + slotStep.value, end));
    rows.push({
      court: selectedCourt.value,
      date: row.date,
      start: row.start,
      end: row.end,
    });
  }
  return rows;
}

async function reloadDaySlots() {
  if (!selectedCourt.value || !selectedDate.value) return;
  slotsLoading.value = true;
  try {
    daySlots.value = await fetchDaySlots(
      [selectedCourt.value], [selectedDate.value, addDaysISO(selectedDate.value, 1)]);
  } catch (err) {
    console.error('walk-in availability failed', err);
    daySlots.value = [];
  } finally {
    slotsLoading.value = false;
  }
}

async function submit() {
  const tenantId = activeVenueId.value;
  if (!tenantId || !canSubmit.value) return;
  submitting.value = true;
  try {
    const created = await createWalkInBooking({
      tenantId,
      customerName: customerName.value.trim(),
      customerPhone: customerPhone.value.trim() || undefined,
      customerEmail: customerEmail.value.trim() || undefined,
      notes: notes.value.trim() || undefined,
      source: 'walk_in',
      paymentMethod: paymentMethod.value,
      paymentReference: paymentReference.value.trim() || undefined,
      amount: Number(amount.value) || 0,
      slots: buildSlots(),
    });
    notify({ type: 'positive', message: 'Walk-in booking confirmed' });
    void router.push(`/manage/bookings/${created.id}`);
  } catch (err) {
    console.error('walk-in create failed', err);
    notify({ type: 'negative', message: 'Could not create walk-in booking. The slot may have just been taken.' });
  } finally {
    submitting.value = false;
  }
}

watch([selectedCourt, selectedDate], () => void reloadDaySlots());

watch(startOptions, (options) => {
  const current = options.find((o) => o.value === selectedStart.value);
  if (!current || current.disable) {
    selectedStart.value = options.find((o) => !o.disable)?.value ?? '';
  }
});

watch(durationChoices, (choices) => {
  if (!choices.includes(selectedDuration.value)) selectedDuration.value = choices[0] ?? 60;
});

watch(estimatedAmount, (value) => {
  if (!amountDirty.value) amount.value = Math.round(value * 100) / 100;
});

watch(selectedCourtRow, (court) => {
  if (!court) amountDirty.value = false;
});

onMounted(async () => {
  const tenantId = activeVenueId.value;
  if (!tenantId) return;
  loading.value = true;
  try {
    const [venueRow, courtRows, hourRows, closureRows] = await Promise.all([
      fetchVenueDetails(tenantId),
      fetchAdminCourts(tenantId),
      fetchOpeningHours(tenantId),
      fetchClosures(tenantId),
    ]);
    venue.value = venueRow;
    courts.value = courtRows;
    hours.value = hourRows;
    closures.value = closureRows;
    // rebook prefill: staff cancelled a booking and is re-plotting it here —
    // restore the customer, schedule context and amount carried over
    const q = route.query;
    const qStr = (key: string) => {
      const v = q[key];
      return typeof v === 'string' ? v : '';
    };
    const qCourt = qStr('court');
    selectedCourt.value = activeCourts.value.find((c) => c.id === qCourt)?.id
      ?? activeCourts.value[0]?.id ?? '';
    if (qStr('date')) selectedDate.value = qStr('date');
    if (qStr('rebook')) rebookRef.value = qStr('rebook');
    if (qStr('name')) customerName.value = qStr('name');
    if (qStr('phone')) customerPhone.value = qStr('phone');
    if (qStr('email')) customerEmail.value = qStr('email');
    if (qStr('method') && paymentOptions.some((o) => o.value === qStr('method'))) paymentMethod.value = qStr('method');
    selectedDuration.value = durationChoices.value[0] ?? 60;
    amount.value = Math.round(estimatedAmount.value * 100) / 100;
    if (qStr('amount') !== '') {
      const carried = Number.parseFloat(qStr('amount'));
      if (Number.isFinite(carried) && carried >= 0) {
        amount.value = carried;
        amountDirty.value = true;
      }
    }
    await reloadDaySlots();
  } catch (err) {
    console.error('walk-in form load failed', err);
    notify({ type: 'negative', message: 'Could not load walk-in form' });
  } finally {
    loading.value = false;
  }
});
</script>
