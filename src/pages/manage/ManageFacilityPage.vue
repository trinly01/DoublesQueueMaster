<template>
  <div class="manage-page">
    <div class="manage-header manage-header-with-actions">
      <div class="col">
        <div class="manage-title">Facility</div>
        <div class="manage-subtitle">Courts, weekly hours, closures, and maintenance</div>
      </div>
      <q-btn flat dense round icon="refresh" color="accent" aria-label="Refresh" :loading="refreshing" @click="load(true)">
        <q-tooltip>Refresh</q-tooltip>
      </q-btn>
    </div>

    <q-tabs
      v-model="tab"
      dense no-caps narrow-indicator active-color="accent" indicator-color="accent"
      class="manage-card q-mb-md"
      align="justify"
    >
      <q-tab name="courts" icon="sports_tennis" label="Courts" />
      <q-tab name="hours" icon="schedule" label="Hours" />
      <q-tab name="closures" icon="event_busy" label="Closures" />
    </q-tabs>

    <div v-if="loading" class="manage-empty">
      <q-spinner-dots color="accent" size="42px" />
      <div class="q-mt-sm">Loading facility…</div>
    </div>

    <q-card v-else-if="error" class="manage-card q-mb-md">
      <q-card-section class="text-center q-pa-lg">
        <q-icon name="cloud_off" size="44px" color="grey-5" />
        <div class="text-subtitle1 text-weight-bold q-mt-sm">Could not load facility</div>
        <q-btn unelevated rounded color="accent" label="Try again" class="q-mt-md" @click="load(true)" />
      </q-card-section>
    </q-card>

    <template v-else>
      <div v-show="tab === 'courts'">
        <div class="row items-center q-mb-sm">
          <div class="manage-section-label col">{{ activeCourtCount }} active · {{ courts.length }} total</div>
          <q-btn
            v-if="canManageFacility"
            unelevated rounded color="accent" icon="add" label="Add court" dense class="q-px-md"
            @click="openCourtDialog()"
          />
        </div>

        <q-banner v-if="!canManageFacility" class="manage-card q-mb-md" dense rounded>
          <template #avatar><q-icon name="visibility" color="grey-7" /></template>
          Front-desk accounts can view facility setup. Ask an owner or manager to make changes.
        </q-banner>

        <div v-if="!courts.length" class="manage-empty manage-card">
          <q-icon name="sports_tennis" size="56px" color="grey-4" class="q-mb-sm" />
          <div class="text-h6 text-weight-bold">No courts yet</div>
          <div class="text-body2 q-mt-xs">Add your first bookable court to start taking bookings.</div>
          <q-btn v-if="canManageFacility" unelevated rounded color="accent" label="Add court" class="q-mt-lg" @click="openCourtDialog()" />
        </div>

        <div class="row q-col-gutter-md">
          <div v-for="court in courts" :key="court.id" class="col-12 col-md-6">
            <q-card class="manage-card">
              <q-card-section class="q-pa-md">
                <div class="row items-start no-wrap q-gutter-md">
                  <div class="court-cover">
                    <img v-if="court.photo" :src="fileUrl(court.photo)" alt="" />
                    <q-icon v-else name="sports_tennis" color="accent" size="30px" />
                  </div>
                  <div class="col" style="min-width: 0">
                    <div class="row items-center no-wrap">
                      <div class="text-subtitle1 text-weight-bold col ellipsis">{{ court.name }}</div>
                      <q-chip dense unelevated :color="court.status === 'active' ? 'positive' : court.status === 'maintenance' ? 'orange' : 'grey'" text-color="white" size="sm">
                        {{ court.status }}
                      </q-chip>
                    </div>
                    <div class="text-caption text-grey-7 q-mt-xs">
                      {{ courtMeta(court) }}
                    </div>
                    <div v-if="court.description" class="text-body2 text-grey-8 q-mt-sm ellipsis-2-lines">{{ court.description }}</div>
                    <div class="row items-center q-gutter-sm q-mt-md">
                      <q-btn
                        v-if="canManageFacility"
                        outline rounded color="accent" icon="edit" label="Edit" dense
                        @click="openCourtDialog(court)"
                      />
                      <q-btn
                        v-if="canManageFacility"
                        flat rounded dense no-caps
                        :color="court.status === 'active' ? 'orange' : 'positive'"
                        :icon="court.status === 'active' ? 'handyman' : 'check_circle'"
                        :label="court.status === 'active' ? 'Maintenance' : 'Activate'"
                        :loading="statusSaving === court.id"
                        @click="toggleCourt(court)"
                      />
                    </div>
                  </div>
                </div>
              </q-card-section>
            </q-card>
          </div>
        </div>
      </div>

      <div v-show="tab === 'hours'">
        <q-card class="manage-card q-mb-md">
          <q-card-section>
            <div class="row items-center q-gutter-sm q-mb-md">
              <div class="col">
                <div class="manage-section-label">Weekly opening hours</div>
                <div class="text-caption text-grey-6 q-mt-xs">Venue defaults apply unless a court has its own rows.</div>
              </div>
              <q-select
                v-model="hourScope"
                filled dense emit-value map-options
                label="Schedule for"
                style="min-width: 190px"
                :options="hourScopeOptions"
              />
            </div>

            <q-banner v-if="!hourScope && courtsWithOwnHours.length" class="bg-orange-1 text-orange-9 rounded-borders q-mb-md" dense>
              <template #avatar><q-icon name="warning" /></template>
              {{ courtsWithOwnHours.map((c) => c.name).join(', ') }}
              {{ courtsWithOwnHours.length === 1 ? 'follows its' : 'follow their' }} own schedule —
              changes here won't affect {{ courtsWithOwnHours.length === 1 ? 'it' : 'them' }}.
              Pick a court in "Schedule for" to edit its hours.
            </q-banner>

            <q-banner v-if="!scopeHasSavedHours" class="bg-blue-1 text-blue-9 rounded-borders q-mb-md" dense>
              <template #avatar><q-icon name="lightbulb" /></template>
              {{ hourScope
                ? 'No court-specific schedule yet. These hours follow the whole-venue schedule — adjust them, then press Save hours to override.'
                : 'No saved schedule yet. These are suggested starting hours — review them, then press Save hours.' }}
            </q-banner>

            <div v-for="row in hourRows" :key="row.day" class="hours-row">
              <div class="hours-day">{{ dayNames[row.day] }}</div>
              <q-input v-model="row.open" type="time" filled dense :disable="row.closed || !canManageFacility" />
              <q-input v-model="row.close" type="time" filled dense :disable="row.closed || !canManageFacility" />
              <q-toggle
                :model-value="!row.closed"
                dense color="positive" label="Open"
                :disable="!canManageFacility"
                @update:model-value="row.closed = $event !== true"
              />
            </div>

            <q-banner v-if="hoursProblem" class="bg-orange-1 text-orange-9 rounded-borders q-mt-md" dense>
              {{ hoursProblem }}
            </q-banner>
            <q-banner v-else-if="overnightDays.length" class="bg-blue-1 text-blue-9 rounded-borders q-mt-md" dense>
              <template #avatar><q-icon name="nights_stay" /></template>
              {{ overnightDays.join(', ') }}: close time is past midnight — bookings may run into the next day.
            </q-banner>
            <div class="row justify-end q-gutter-sm q-mt-md">
              <q-btn flat rounded color="grey-7" label="Reset" :disable="!canManageFacility" @click="buildHourRows" />
              <q-btn
                unelevated rounded color="accent" icon="save" label="Save hours"
                :loading="savingHours"
                :disable="!canManageFacility || !!hoursProblem"
                @click="saveHours"
              />
            </div>
          </q-card-section>
        </q-card>
      </div>

      <div v-show="tab === 'closures'">
        <div class="row items-center q-mb-sm">
          <div class="manage-section-label col">{{ upcomingClosures.length }} upcoming</div>
          <q-btn
            v-if="canManageFacility"
            unelevated rounded color="accent" icon="event_busy" label="Block time" dense class="q-px-md"
            @click="openClosureDialog()"
          />
        </div>

        <div v-if="!upcomingClosures.length" class="manage-empty manage-card">
          <q-icon name="event_available" size="52px" color="grey-4" class="q-mb-sm" />
          <div class="text-h6 text-weight-bold">No upcoming closures</div>
          <div class="text-body2 q-mt-xs">Block maintenance, private events, or holidays here.</div>
        </div>

        <q-card v-for="closure in upcomingClosures" :key="closure.id" class="manage-card q-mb-sm">
          <q-card-section class="q-pa-md row items-center no-wrap">
            <q-icon name="event_busy" color="orange" size="26px" class="q-mr-md" />
            <div class="col">
              <div class="text-subtitle2 text-weight-bold">{{ closure.reason || 'Blocked time' }}</div>
              <div class="text-caption text-grey-7 q-mt-xs">{{ closureLine(closure) }}</div>
            </div>
            <div v-if="canManageFacility" class="row q-gutter-xs">
              <q-btn flat dense round icon="edit" color="accent" aria-label="Edit closure" @click="openClosureDialog(closure)" />
              <q-btn flat dense round icon="delete" color="negative" aria-label="Remove closure" @click="confirmDeleteClosure(closure)" />
            </div>
          </q-card-section>
        </q-card>

        <q-expansion-item
          v-if="pastClosures.length"
          class="manage-card q-mt-md"
          dense
          icon="history"
          :label="`${pastClosures.length} past closure${pastClosures.length === 1 ? '' : 's'}`"
        >
          <div v-for="closure in pastClosures" :key="closure.id" class="q-pa-md text-caption text-grey-7" style="border-top: 1px solid rgba(118,75,162,.08)">
            {{ closure.reason || 'Blocked time' }} · {{ closureLine(closure) }}
          </div>
        </q-expansion-item>
      </div>
    </template>

    <ManageCourtDialog
      v-model:open="courtDialogOpen"
      :tenant-id="tenantId"
      :court="editingCourt"
      :sports="sports"
      :next-sort="nextCourtSort"
      @saved="load(true)"
    />
    <ManageClosureDialog
      v-model:open="closureDialogOpen"
      :tenant-id="tenantId"
      :closure="editingClosure"
      :courts="courts"
      @saved="load(true)"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useQuasar } from 'quasar';
import ManageClosureDialog from 'src/components/manage/ManageClosureDialog.vue';
import ManageCourtDialog from 'src/components/manage/ManageCourtDialog.vue';
import { fileUrl, peso, todayStr, type BookClosure, type BookOpeningHour } from 'src/composables/useBooking';
import {
  deleteVenueClosure,
  fetchAdminCourts,
  fetchClosures,
  fetchOpeningHours,
  fetchSportTypes,
  fetchVenueDetails,
  saveOpeningHour,
  updateVenueCourt,
  useVenueAdmin,
  type AdminCourt,
  type AdminSportType,
  type AdminVenue,
} from 'src/composables/useVenueAdmin';
import { useNotify } from 'src/composables/useNotify';
import { fmtDate, fmtTime, minutesOf } from 'src/utils/venueAdmin';

defineOptions({ name: 'ManageFacilityPage' });

interface HourEdit {
  id?: string;
  day: number;
  open: string;
  close: string;
  closed: boolean;
}

const route = useRoute();
const router = useRouter();
const $q = useQuasar();
const { notify } = useNotify();
const { activeVenueId, canManageFacility } = useVenueAdmin();
const tab = ref(['courts', 'hours', 'closures'].includes(String(route.query.tab)) ? String(route.query.tab) : 'courts');
const tenantId = computed(() => activeVenueId.value ?? '');
const venue = ref<AdminVenue | null>(null);
const courts = ref<AdminCourt[]>([]);
const sports = ref<AdminSportType[]>([]);
const hours = ref<BookOpeningHour[]>([]);
const closures = ref<BookClosure[]>([]);
const loading = ref(true);
const refreshing = ref(false);
const error = ref(false);
const courtDialogOpen = ref(false);
const editingCourt = ref<AdminCourt | null>(null);
const closureDialogOpen = ref(false);
const editingClosure = ref<BookClosure | null>(null);
const statusSaving = ref<string | null>(null);
const hourScope = ref<string | null>(null);
const hourRows = ref<HourEdit[]>([]);
const savingHours = ref(false);
const today = todayStr();
const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const activeCourtCount = computed(() => courts.value.filter((c) => c.status === 'active').length);
const nextCourtSort = computed(() => Math.max(0, ...courts.value.map((c) => Number(c.sort) || 0)) + 1);
const hourScopeOptions = computed(() => [
  { label: 'Whole venue', value: null },
  ...courts.value.map((c) => ({ label: c.name, value: c.id })),
]);
const scopeHasSavedHours = computed(() =>
  hours.value.some((h) => (h.court ?? null) === hourScope.value),
);
// courts carrying their own rows ignore the whole-venue schedule entirely —
// without surfacing that, staff edit the venue defaults and see no effect.
const courtsWithOwnHours = computed(() => {
  const ids = new Set(hours.value.filter((h) => h.court).map((h) => h.court));
  return courts.value.filter((c) => ids.has(c.id));
});

const closureStart = (closure: BookClosure) => closure.date_start ?? closure.date ?? '';
const closureEnd = (closure: BookClosure) => closure.date_end ?? closure.date ?? closureStart(closure);
const sortedClosures = computed(() =>
  [...closures.value].sort((a, b) => closureStart(a).localeCompare(closureStart(b))),
);
const upcomingClosures = computed(() => sortedClosures.value.filter((c) => closureEnd(c) >= today));
const pastClosures = computed(() => sortedClosures.value.filter((c) => closureEnd(c) < today).reverse());

const hoursProblem = computed(() => {
  for (const row of hourRows.value) {
    if (!row.closed && minutesOf(row.close) === minutesOf(row.open)) {
      return `${dayNames[row.day]}: close time must differ from open time.`;
    }
  }
  return '';
});

// overnight rows — close before open means the venue closes after midnight.
// surfaced as a hint so staff know the system understood their intent.
const overnightDays = computed(() =>
  hourRows.value
    .filter((row) => !row.closed && minutesOf(row.close) < minutesOf(row.open))
    .map((row) => dayNames[row.day]),
);

function courtMeta(court: AdminCourt): string {
  const sport = sports.value.find((s) => s.id === court.sport)?.name;
  return [
    sport,
    court.surface,
    `₱${peso(court.price_per_hour)}/hr`,
  ].filter(Boolean).join(' · ');
}

function openCourtDialog(court: AdminCourt | null = null) {
  editingCourt.value = court;
  courtDialogOpen.value = true;
}

function openClosureDialog(closure: BookClosure | null = null) {
  editingClosure.value = closure;
  closureDialogOpen.value = true;
}

async function toggleCourt(court: AdminCourt) {
  const next = court.status === 'active' ? 'maintenance' : 'active';
  statusSaving.value = court.id;
  try {
    await updateVenueCourt(court.id, { status: next });
    notify({ type: 'positive', message: `${court.name} is now ${next}` });
    await load(true);
  } catch (err) {
    console.error('court status failed', err);
    notify({ type: 'negative', message: 'Could not update court status' });
  } finally {
    statusSaving.value = null;
  }
}

function hourFor(day: number): BookOpeningHour | undefined {
  return hours.value.find((h) => h.day_of_week === day && (h.court ?? null) === hourScope.value);
}

function buildHourRows() {
  hourRows.value = dayNames.map((_, day) => {
    const row = hourFor(day);
    const template = row ?? (hourScope.value
      ? hours.value.find((h) => h.day_of_week === day && h.court == null)
      : undefined);
    return {
      id: row?.id,
      day,
      open: template?.open_time?.slice(0, 5) ?? '08:00',
      close: template?.close_time?.slice(0, 5) ?? '22:00',
      closed: template?.closed ?? false,
    };
  });
}

async function saveHours() {
  if (!tenantId.value || hoursProblem.value) return;
  savingHours.value = true;
  try {
    for (const row of hourRows.value) {
      await saveOpeningHour({
        id: row.id,
        tenant: tenantId.value,
        court: hourScope.value,
        day_of_week: row.day,
        open_time: row.open,
        close_time: row.close,
        closed: row.closed,
      });
    }
    notify({ type: 'positive', message: 'Opening hours saved' });
    await load(true);
  } catch (err) {
    console.error('hours save failed', err);
    notify({ type: 'negative', message: 'Could not save opening hours' });
  } finally {
    savingHours.value = false;
  }
}

function closureLine(closure: BookClosure): string {
  const start = closureStart(closure);
  const end = closureEnd(closure);
  const scope = closure.court ? courts.value.find((c) => c.id === closure.court)?.name ?? 'Court' : 'Whole venue';
  const dateText = start === end ? fmtDate(start, today) : `${fmtDate(start, today)} – ${fmtDate(end, today)}`;
  const timeText = closure.all_day || !closure.start_time || !closure.end_time
    ? 'All day'
    : `${fmtTime(closure.start_time)}–${fmtTime(closure.end_time)}`;
  return `${scope} · ${dateText} · ${timeText}`;
}

function confirmDeleteClosure(closure: BookClosure) {
  $q.dialog({
    title: 'Remove this closure?',
    message: 'Customers will be able to book this time again.',
    cancel: { label: 'Keep closure', flat: true, color: 'grey' },
    ok: { label: 'Remove', color: 'negative' },
  }).onOk(async () => {
    try {
      await deleteVenueClosure(closure.id);
      notify({ type: 'positive', message: 'Closure removed' });
      await load(true);
    } catch (err) {
      console.error('closure delete failed', err);
      notify({ type: 'negative', message: 'Could not remove closure' });
    }
  });
}

async function load(background = false) {
  const id = tenantId.value;
  if (!id) return;
  if (!background) loading.value = true;
  refreshing.value = true;
  error.value = false;
  try {
    const [venueRow, courtRows, sportRows, hourData, closureRows] = await Promise.all([
      fetchVenueDetails(id),
      fetchAdminCourts(id),
      fetchSportTypes(),
      fetchOpeningHours(id),
      fetchClosures(id),
    ]);
    venue.value = venueRow;
    courts.value = courtRows;
    sports.value = sportRows;
    hours.value = hourData;
    closures.value = closureRows;
    buildHourRows();
  } catch (err) {
    console.error('facility load failed', err);
    error.value = true;
  } finally {
    loading.value = false;
    refreshing.value = false;
  }
}

watch(hourScope, buildHourRows);
watch(() => route.query.tab, (value) => {
  if (typeof value === 'string' && ['courts', 'hours', 'closures'].includes(value) && value !== tab.value) tab.value = value;
});
watch(tab, (value) => {
  void router.replace({ query: { ...route.query, tab: value } });
});

onMounted(() => void load());
</script>
