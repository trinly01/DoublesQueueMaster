<template>
  <q-page class="book-page">
    <div class="book-container">
      <div class="book-header">
        <q-btn flat dense round icon="home" :to="'/'" />
        <div class="col">
          <div class="book-title">Find a Coach</div>
          <div class="book-subtitle">Pickleball coaches near you</div>
        </div>
        <q-btn
          unelevated rounded color="accent" icon="school" :label="coachCtaLabel"
          dense size="sm" class="q-px-sm" :to="'/coach/edit'"
        />
      </div>

      <div class="book-search-wrap q-mb-sm">
        <q-icon name="search" class="book-search-icon" />
        <input
          v-model="search"
          class="book-search-input"
          type="search"
          placeholder="Search coaches…"
          aria-label="Search coaches"
        />
        <q-btn v-if="search" flat dense round icon="close" size="sm" color="grey-6"
          aria-label="Clear search" @click="search = ''" />
      </div>

      <div class="coach-filter-bar">
        <q-select
          v-model="province" dense outlined use-input input-debounce="0"
          :options="provinceOptions" option-label="name" option-value="code"
          label="Province / Metro Manila" class="coach-filter-select"
          clearable emit-value map-options
          @filter="filterProvinces" @update:model-value="onProvinceChange"
        >
          <template #no-option><q-item><q-item-section class="text-grey">No match</q-item-section></q-item></template>
        </q-select>
        <q-select
          v-model="areaCode" dense outlined use-input input-debounce="0"
          :options="cityOptions" option-label="name" option-value="code"
          label="City / Municipality" class="coach-filter-select"
          clearable emit-value map-options :disable="!province"
          @filter="filterCities" @update:model-value="onFilterChange"
        >
          <template #no-option><q-item><q-item-section class="text-grey">No match</q-item-section></q-item></template>
        </q-select>
        <q-chip
          :outline="!verifiedOnly" clickable dense icon="verified"
          :color="verifiedOnly ? undefined : 'grey-7'"
          :class="{ 'coach-verified-filter--on': verifiedOnly }"
          class="coach-verified-filter"
          @click="verifiedOnly = !verifiedOnly; onFilterChange()"
        >Verified</q-chip>
      </div>

      <div v-if="!loading" class="row items-center q-mb-sm">
        <span class="text-caption text-grey-7 col">
          {{ total }} coach{{ total === 1 ? '' : 'es' }}{{ hasFilters ? ' match your filters' : ' available' }}
        </span>
        <q-select
          v-model="sort" dense outlined emit-value map-options
          :options="sortOptions" class="coach-sort-inline"
          @update:model-value="onFilterChange"
        />
      </div>

      <q-inner-loading :showing="loading" />

      <div v-if="!loading && !rows.length" class="coach-empty">
        <q-icon name="sports_tennis" size="56px" color="grey-4" class="q-mb-sm" />
        <div class="text-subtitle1 text-weight-medium">
          {{ hasFilters ? 'No coaches match your filters' : 'No coaches listed yet' }}
        </div>
        <div class="text-caption q-mt-xs">
          {{ hasFilters ? 'Try widening the area or clearing the search.' : 'Check back soon — coaches are joining.' }}
        </div>
        <q-btn v-if="hasFilters" flat dense color="accent" label="Clear all filters" class="q-mt-sm" @click="clearFilters" />
      </div>

      <div class="venue-list">
        <q-card
          v-for="c in rows" :key="c.id"
          class="book-card venue-card q-mb-sm cursor-pointer"
          @click="goCoach(c)"
        >
          <q-card-section class="row items-center q-col-gutter-sm q-pa-md">
            <div class="coach-card-avatar">
              <img v-if="avatarUrl(c)" :src="avatarUrl(c)!" alt="" />
              <template v-else>{{ initialOf(c) }}</template>
            </div>
            <div class="col coach-card-body">
              <div class="row items-center no-wrap q-gutter-xs">
                <span class="text-subtitle1 text-weight-bold ellipsis">{{ c.display_name }}</span>
                <CoachVerifiedBadge v-if="isPro(userOf(c))" compact />
              </div>
              <div v-if="c.headline" class="text-caption text-grey-7 ellipsis">{{ c.headline }}</div>
              <div class="coach-chip-row q-mt-xs">
                <span v-if="ratingOf(c)" class="coach-rating-chip" :class="`coach-rating-chip--${ratingOf(c)!.kind}`">
                  {{ ratingOf(c)!.label }} {{ ratingOf(c)!.value }}
                </span>
                <span v-if="c.accepting_students" class="coach-accepting-pill">Accepting students</span>
              </div>
              <div
                v-if="Number(c.review_count) > 0"
                class="coach-stars-inline coach-stars-clickable q-mt-sm"
                title="Read reviews"
                @click.stop="goCoachReviews(c)"
              >
                <q-rating
                  :model-value="Number(c.rating_avg) || 0" size="13px" readonly
                  color="amber-7" color-selected="amber-7" icon="star" :max="5"
                />
                <span class="text-weight-medium">{{ formatRatingAvg(c.rating_avg) }}</span>
                <span class="coach-review-count">· {{ formatReviewCount(c.review_count) }}</span>
              </div>
              <div v-if="areasSummary(c.areas)" class="coach-area-inline q-mt-xs">
                <q-icon name="place" size="13px" color="grey-6" />
                <span class="ellipsis">{{ areasSummary(c.areas) }}</span>
              </div>
            </div>
            <q-icon name="chevron_right" color="accent" size="28px" />
          </q-card-section>
        </q-card>
      </div>

      <div v-if="pageCount > 1" class="coach-pagination">
        <q-pagination
          v-model="page" :max="pageCount" :max-pages="5" direction-links
          boundary-links color="accent" @update:model-value="onPageChange"
        />
      </div>
    </div>
  </q-page>
</template>

<script setup lang="ts">
import { ref, computed, watch, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import {
  fetchCoachesPage,
  fetchMyCoachProfile,
  fetchPublicDuprSettings,
  fetchLiveDuprRatings,
  type CoachProfileRow,
  type CoachUserPublic,
  type LiveDuprRating,
} from 'src/composables/useCoaches';
import { isAuthenticated } from 'src/services/likhaClient';
import { isProActive, PRO_WINDOW_MS } from 'src/composables/useProFeatures';
import CoachVerifiedBadge from 'src/components/coach/CoachVerifiedBadge.vue';
import {
  loadPsgcAreas,
  type PsgcData,
  type PsgcProvince,
  type PsgcArea,
} from 'src/composables/usePsgcAreas';
import {
  areasSummary,
  formatRatingAvg,
  formatReviewCount,
  coachRatingDisplay,
  type CoachSort,
  type CoachRatingDisplay,
} from 'src/utils/coachHelpers';
import { toDuprScale } from 'src/utils/playerHelpers';
import { fileUrl } from 'src/composables/useBooking';

defineOptions({ name: 'CoachesPage' });

const PER_PAGE = 24;
const router = useRouter();
const route = useRoute();

const rows = ref<CoachProfileRow[]>([]);
const total = ref(0);
const page = ref(1);
const loading = ref(true);
const search = ref('');
const province = ref<string | null>(null);
const areaCode = ref<string | null>(null);
const sort = ref<CoachSort>('name');
const verifiedOnly = ref(false);

// restore filter state from the URL — filtered views are shareable links
{
  const q = route.query;
  const str = (key: string) => {
    const v = q[key];
    return typeof v === 'string' && v ? v : null;
  };
  if (str('q')) search.value = str('q') ?? '';
  province.value = str('province');
  areaCode.value = str('city');
  if (q.verified === '1') verifiedOnly.value = true;
  const validSorts: CoachSort[] = ['name', 'rating', 'dupr', 'internal', 'newest'];
  if (str('sort') && validSorts.includes(str('sort') as CoachSort)) sort.value = str('sort') as CoachSort;
  const p0 = Number.parseInt(str('page') ?? '', 10);
  if (Number.isFinite(p0) && p0 > 1) page.value = p0;
}

/** mirror the current filter state into the URL (replace, not push —
 * refining a search should not bury the back button) */
function syncUrl() {
  const query: Record<string, string> = {};
  if (search.value.trim()) query.q = search.value.trim();
  if (province.value) query.province = province.value;
  if (areaCode.value) query.city = areaCode.value;
  if (verifiedOnly.value) query.verified = '1';
  if (sort.value !== 'name') query.sort = sort.value;
  if (page.value > 1) query.page = String(page.value);
  void router.replace({ query }).catch(() => { /* redundant navigation is fine */ });
}
const sortOptions = [
  { label: 'Name A–Z', value: 'name' },
  { label: 'Best reviews', value: 'rating' },
  { label: 'Highest DUPR', value: 'dupr' },
  { label: 'Highest in-app rating', value: 'internal' },
  { label: 'Newest', value: 'newest' },
];

// ---- psgc reference data (lazy chunk) ----
const psgc = ref<PsgcData | null>(null);
const allProvinces = ref<PsgcProvince[]>([]);
const provinceOptions = ref<PsgcProvince[]>([]);
const allCities = ref<PsgcArea[]>([]);
const cityOptions = ref<PsgcArea[]>([]);

function filterProvinces(val: string, update: (fn: () => void) => void) {
  update(() => {
    const q = val.toLowerCase();
    provinceOptions.value = q
      ? allProvinces.value.filter((p) => p.name.toLowerCase().includes(q))
      : allProvinces.value;
  });
}

function filterCities(val: string, update: (fn: () => void) => void) {
  update(() => {
    const q = val.toLowerCase();
    cityOptions.value = q
      ? allCities.value.filter((c) => c.name.toLowerCase().includes(q))
      : allCities.value;
  });
}

// ---- ratings ----
const hideInternal = ref(true);
const liveRatings = ref<Record<string, LiveDuprRating>>({});

function userOf(c: CoachProfileRow): CoachUserPublic | null {
  return typeof c.user === 'object' && c.user !== null ? c.user : null;
}

function isPro(u: CoachUserPublic | null): boolean {
  return isProActive(u?.last_payment);
}

function ratingOf(c: CoachProfileRow): CoachRatingDisplay | null {
  const u = userOf(c);
  if (!u) return null;
  const live = u.dupr_id ? liveRatings.value[u.dupr_id] : undefined;
  const dupr = live?.doubles ?? u.dupr_doubles_rating ?? null;
  const display = coachRatingDisplay(
    { duprDoubles: dupr, internalRating: u.rating, hideInternalRating: hideInternal.value },
    toDuprScale,
  );
  return display.kind === 'none' ? null : display;
}

function avatarUrl(c: CoachProfileRow): string | null {
  const u = userOf(c);
  return u?.avatar ? fileUrl(u.avatar) : null;
}

function initialOf(c: CoachProfileRow): string {
  return (c.display_name ?? '?').trim().charAt(0).toUpperCase() || '?';
}

// ---- data loading ----
let fetchSeq = 0;
async function load() {
  const seq = ++fetchSeq;
  loading.value = true;
  const result = await fetchCoachesPage({
    page: page.value,
    perPage: PER_PAGE,
    provinceCode: province.value,
    areaCode: areaCode.value,
    search: search.value,
    sort: sort.value,
    proSince: verifiedOnly.value
      ? new Date(Date.now() - PRO_WINDOW_MS).toISOString()
      : null,
  });
  if (seq !== fetchSeq) return; // superseded by a newer filter change
  syncUrl();
  rows.value = result.rows;
  total.value = result.total;
  loading.value = false;
  void backfillRatings(result.rows);
}

async function backfillRatings(list: CoachProfileRow[]) {
  const ids = list
    .map((c) => userOf(c)?.dupr_id)
    .filter((x): x is string => !!x);
  if (!ids.length) return;
  const ratings = await fetchLiveDuprRatings(ids);
  if (Object.keys(ratings).length) {
    liveRatings.value = { ...liveRatings.value, ...ratings };
  }
}

// ---- filter wiring ----
const hasFilters = computed(
  () => !!search.value.trim() || !!province.value || !!areaCode.value || verifiedOnly.value,
);
const pageCount = computed(() => Math.max(1, Math.ceil(total.value / PER_PAGE)));

function onFilterChange() {
  page.value = 1;
  void load();
}

function onProvinceChange() {
  areaCode.value = null;
  const prov = province.value;
  allCities.value = prov && psgc.value ? (psgc.value.byProvince.get(prov) ?? []) : [];
  cityOptions.value = allCities.value;
  onFilterChange();
}

function clearFilters() {
  search.value = '';
  province.value = null;
  areaCode.value = null;
  verifiedOnly.value = false;
  allCities.value = [];
  cityOptions.value = [];
  onFilterChange();
}

function onPageChange() {
  void load();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

let searchTimer: ReturnType<typeof setTimeout> | null = null;
watch(search, () => {
  if (searchTimer) clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    page.value = 1;
    void load();
  }, 400);
});

function goCoach(c: CoachProfileRow) {
  if (c.slug) void router.push(`/coaches/${c.slug}`);
}

function goCoachReviews(c: CoachProfileRow) {
  if (c.slug) void router.push({ path: `/coaches/${c.slug}`, hash: '#reviews' });
}

const coachCtaLabel = ref('Become a Coach');
if (isAuthenticated()) {
  void fetchMyCoachProfile()
    .then((p) => { if (p) coachCtaLabel.value = 'Coach Profile'; })
    .catch(() => { /* generic label stays */ });
}

onMounted(async () => {
  void load();
  // reference data + dupr settings load in parallel with first page
  void loadPsgcAreas().then((data) => {
    psgc.value = data;
    allProvinces.value = data.provinces;
    provinceOptions.value = data.provinces;
    // a province arriving via share link needs its city list restored too,
    // otherwise the city combobox can't label a shared ?city= selection
    if (province.value) {
      allCities.value = data.byProvince.get(province.value) ?? [];
      cityOptions.value = allCities.value;
    }
  });
  void fetchPublicDuprSettings().then((s) => {
    if (s) hideInternal.value = !!s.hide_internal_rating;
  });
});
</script>
