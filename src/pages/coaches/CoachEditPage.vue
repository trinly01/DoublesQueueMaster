<template>
  <q-page class="book-page">
    <div class="book-container">
      <div class="book-header">
        <q-btn flat dense round icon="arrow_back" :to="'/profile'" />
        <div class="col">
          <div class="book-title">Coach Profile</div>
          <div class="book-subtitle">{{ profile ? 'Edit your public listing' : 'List yourself as a coach' }}</div>
        </div>
        <q-btn
          v-if="profile?.status === 'published' && profile.slug"
          flat dense round icon="open_in_new" aria-label="View public profile"
          :to="`/coaches/${profile.slug}`"
        />
      </div>

      <q-inner-loading :showing="loading" />

      <template v-if="!loading">
        <!-- status banner -->
        <div v-if="profile" class="coach-status-banner" :class="statusClass">
          <q-icon :name="statusIcon" size="18px" class="q-mt-xs" />
          <div>
            <div class="text-weight-medium">{{ statusTitle }}</div>
            <div v-if="statusBody" class="q-mt-xs">{{ statusBody }}</div>
            <div v-if="profile.status === 'rejected' && profile.rejection_reason" class="q-mt-xs">
              Reason: {{ profile.rejection_reason }}
            </div>
          </div>
        </div>

        <!-- verified-pro upsell / confirmation — same subscription as the
             analytics paywall (rolling 30-day last_payment window) -->
        <div v-if="!isCoachPro" class="coach-pro-upsell q-mb-md">
          <q-icon name="verified" color="blue-7" size="22px" class="q-mt-xs" />
          <div class="col">
            <div class="text-weight-medium text-body2">Get the Verified badge</div>
            <div class="text-caption text-grey-8">
              Coaches with an active DinkMatch Pro subscription show a Verified
              badge on their public profile and directory cards.
            </div>
          </div>
          <q-btn
            unelevated rounded color="accent" no-caps dense label="Subscribe"
            :loading="paymentLoading" @click="subscribe"
          />
        </div>
        <div v-else class="coach-pro-active q-mb-md">
          <q-icon name="verified" color="blue-7" size="16px" />
          <span>Your listing shows the Verified badge — thanks for being Pro.</span>
        </div>

        <q-card class="book-card q-mb-md">
          <q-card-section class="q-pa-md q-gutter-md">
            <q-input
              v-model="form.display_name" outlined dense label="Display name *"
              hint="Shown publicly — usually your name or coaching brand"
              maxlength="80" counter :error="!!errors.display_name" :error-message="errors.display_name"
            />
            <q-input
              v-model="form.headline" outlined dense label="Headline"
              hint="One line that sells your coaching — e.g. Beginner-friendly coach in Makati"
              maxlength="120" counter :error="!!errors.headline" :error-message="errors.headline"
            />
            <q-input
              v-model="form.bio" outlined type="textarea" autogrow label="About you"
              hint="Playing background, coaching style, who you teach"
              maxlength="2000" counter :error="!!errors.bio" :error-message="errors.bio"
            />
            <q-input
              v-model="form.credentials" outlined type="textarea" autogrow label="Credentials"
              hint="One per line — certifications, years coaching, competitive results"
              maxlength="1000" counter :error="!!errors.credentials" :error-message="errors.credentials"
            />
          </q-card-section>
        </q-card>

        <q-card class="book-card q-mb-md">
          <q-card-section class="q-pa-md q-gutter-md">
            <div class="coach-section-title" style="margin-bottom: 0">Contact details</div>
            <div class="text-caption text-grey-7" style="margin-top: -8px">
              Visible only to logged-in DinkMatch users once your profile is published. At least one is required.
            </div>
            <q-input
              v-model="form.contact_phone" outlined dense label="Phone"
              hint="e.g. 0917 123 4567" maxlength="40"
              :error="!!errors.contact_phone" :error-message="errors.contact_phone"
            />
            <q-input
              v-model="form.contact_email" outlined dense label="Email" type="email"
              maxlength="120" :error="!!errors.contact_email" :error-message="errors.contact_email"
            />
          </q-card-section>
        </q-card>

        <q-card class="book-card q-mb-md">
          <q-card-section class="q-pa-md">
            <div class="coach-section-title">Coaching areas *</div>
            <div class="text-caption text-grey-7 q-mb-sm">
              Pick the cities/municipalities where you actively coach — up to 10.
              Searchers filter by these, so only pick areas you really cover.
            </div>
            <q-select
              v-model="form.areas" outlined dense use-input input-debounce="150"
              multiple :options="areaOptions"
              option-label="label" option-value="code"
              label="Search cities or municipalities"
              :error="!!errors.areas" :error-message="errors.areas"
              @filter="filterAreas" @update:model-value="onAreasChange"
            >
              <template #no-option>
                <q-item><q-item-section class="text-grey">Type to search areas</q-item-section></q-item>
              </template>
              <template #selected-item="scope">
                <q-chip
                  removable dense unelevated color="purple-1" text-color="purple-9"
                  :tabindex="scope.tabindex" class="q-ma-xs"
                  @remove="scope.removeAtIndex(scope.index)"
                >{{ scope.opt.label }}</q-chip>
              </template>
            </q-select>
            <q-toggle v-model="form.accepting_students" label="Currently accepting new students" class="q-mt-sm" />
          </q-card-section>
        </q-card>

        <q-card class="book-card q-mb-md">
          <q-card-section class="q-pa-md">
            <q-checkbox v-model="consent" dense>
              <span class="text-body2">
                I agree to publish my coach profile publicly and allow signed-in
                DinkMatch users to view my listed contact details.
              </span>
            </q-checkbox>
            <div v-if="errors.consent" class="text-caption text-negative q-mt-xs">{{ errors.consent }}</div>

            <div v-if="profile?.status === 'published'" class="text-caption text-grey-7 q-mt-sm">
              Your profile is live — saved edits appear on your public page immediately.
            </div>

            <div class="row q-gutter-sm q-mt-md">
              <q-btn
                unelevated rounded color="accent" no-caps
                :label="profile ? 'Save changes' : 'Save draft'"
                :loading="saving" @click="save('save')"
              />
              <q-btn
                v-if="showSubmit"
                unelevated rounded color="positive" no-caps
                :label="submitLabel"
                :loading="saving" @click="save('submit')"
              />
              <q-space />
              <q-btn
                v-if="profile?.status === 'published'"
                flat dense no-caps color="grey-7" label="Unpublish"
                :loading="saving" @click="confirmUnpublish"
              />
            </div>
            <div v-if="saveError" class="text-caption text-negative q-mt-sm">{{ saveError }}</div>
          </q-card-section>
        </q-card>
      </template>
    </div>
  </q-page>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue';
import { useQuasar } from 'quasar';
import {
  fetchMyCoachProfile,
  saveCoachProfile,
  unpublishCoachProfile,
  type CoachProfileRow,
} from 'src/composables/useCoaches';
import {
  loadPsgcAreas,
  searchPsgcAreas,
  psgcAreaLabel,
  type PsgcData,
  type PsgcArea,
} from 'src/composables/usePsgcAreas';
import type { CoachArea } from 'src/utils/coachHelpers';
import { isProActive } from 'src/composables/useProFeatures';
import { usePayment } from 'src/composables/usePayment';
import { PlayerProfile } from 'src/services/playerProfile';

defineOptions({ name: 'CoachEditPage' });

const $q = useQuasar();

interface AreaOption extends CoachArea {
  label: string;
}

const loading = ref(true);
const saving = ref(false);
const saveError = ref('');
const profile = ref<CoachProfileRow | null>(null);
const consent = ref(false);
const psgc = ref<PsgcData | null>(null);
const areaOptions = ref<AreaOption[]>([]);

const form = ref({
  display_name: '',
  headline: '',
  bio: '',
  credentials: '',
  contact_phone: '',
  contact_email: '',
  accepting_students: true,
  areas: [] as AreaOption[],
});

const errors = ref<Record<string, string>>({});

// ---- status banner ----
const statusClass = computed(() => {
  switch (profile.value?.status) {
    case 'pending_review': return 'coach-status-banner--pending';
    case 'published': return 'coach-status-banner--published';
    case 'rejected': return 'coach-status-banner--rejected';
    case 'unpublished': return 'coach-status-banner--unpublished';
    default: return 'coach-status-banner--draft';
  }
});

const statusIcon = computed(() => {
  switch (profile.value?.status) {
    case 'pending_review': return 'hourglass_top';
    case 'published': return 'check_circle';
    case 'rejected': return 'error';
    case 'unpublished': return 'visibility_off';
    default: return 'edit_note';
  }
});

const statusTitle = computed(() => {
  switch (profile.value?.status) {
    case 'pending_review': return 'Under review';
    case 'published': return 'Your profile is live';
    case 'rejected': return 'Not approved';
    case 'unpublished': return 'Unpublished';
    default: return 'Draft';
  }
});

const statusBody = computed(() => {
  switch (profile.value?.status) {
    case 'pending_review': return 'An admin will review your profile before it appears in the directory.';
    case 'rejected': return 'Fix the issues below and resubmit.';
    case 'unpublished': return 'Your profile is hidden from the directory. Resubmit to publish it again.';
    case 'published': return '';
    default: return 'Your profile is not visible yet. Submit it for review when ready.';
  }
});

const { paymentLoading, callPayment } = usePayment();
const isCoachPro = computed(() => isProActive(PlayerProfile.state.lastPayment));
function subscribe() {
  void callPayment({ playerId: PlayerProfile.state.username });
}

const showSubmit = computed(() => profile.value?.status !== 'published');
const submitLabel = computed(() =>
  profile.value?.status === 'unpublished' || profile.value?.status === 'rejected'
    ? 'Resubmit for review'
    : 'Submit for review',
);

// ---- area picker ----
function toOption(a: PsgcArea, data: PsgcData): AreaOption {
  const prov = data.provinceByCode.get(a.provinceCode);
  return {
    code: a.code,
    name: a.name,
    provinceCode: a.provinceCode,
    provinceName: prov?.name ?? '',
    label: psgcAreaLabel(data, a),
  };
}

function filterAreas(val: string, update: (fn: () => void) => void, abort: () => void) {
  const data = psgc.value;
  if (!data || val.trim().length < 2) {
    abort();
    return;
  }
  update(() => {
    const selected = new Set(form.value.areas.map((a) => a.code));
    areaOptions.value = searchPsgcAreas(data, val, 30)
      .filter((a) => !selected.has(a.code))
      .map((a) => toOption(a, data));
  });
}

function onAreasChange() {
  // hard cap mirrors the flow — excess selections are dropped client-side
  if (form.value.areas.length > 10) {
    form.value.areas = form.value.areas.slice(0, 10);
    $q.notify({ type: 'warning', message: 'Maximum 10 areas', timeout: 1500 });
  }
}

// ---- validation mirrors the flow's rules (flow stays authoritative) ----
function validate(forSubmit: boolean): boolean {
  const e: Record<string, string> = {};
  const f = form.value;
  const name = f.display_name.trim();
  if (name.length < 2 || name.length > 80) e.display_name = 'Display name must be 2–80 characters';
  if (f.headline.length > 120) e.headline = 'Headline must be 120 characters or less';
  if (f.bio.length > 2000) e.bio = 'Bio must be 2000 characters or less';
  if (f.credentials.length > 1000) e.credentials = 'Credentials must be 1000 characters or less';
  if (!f.contact_phone.trim() && !f.contact_email.trim()) {
    e.contact_phone = 'Add at least one contact method';
  }
  if (!f.areas.length) e.areas = 'Pick at least one coaching area';
  if (forSubmit && !consent.value) e.consent = 'Please confirm the publishing consent';
  errors.value = e;
  return Object.keys(e).length === 0;
}

async function save(action: 'save' | 'submit') {
  saveError.value = '';
  if (!validate(action === 'submit')) return;
  saving.value = true;
  const res = await saveCoachProfile(
    {
      display_name: form.value.display_name.trim(),
      headline: form.value.headline.trim(),
      bio: form.value.bio.trim(),
      credentials: form.value.credentials.trim(),
      contact_phone: form.value.contact_phone.trim(),
      contact_email: form.value.contact_email.trim(),
      accepting_students: form.value.accepting_students,
      // strip the client-only label — the flow stores exactly this shape
      areas: form.value.areas.map(({ code, name, provinceCode, provinceName }) => ({
        code, name, provinceCode, provinceName,
      })),
    },
    action,
  );
  saving.value = false;
  // contract: flows always return HTTP 200 — check body.ok, never status
  if (!res.ok) {
    saveError.value = res.error ?? 'Could not save — please try again';
    return;
  }
  $q.notify({
    type: 'positive',
    message: action === 'submit' ? 'Submitted for review' : 'Saved',
    timeout: 1500,
  });
  await reloadProfile();
}

function confirmUnpublish() {
  $q.dialog({
    title: 'Unpublish profile?',
    message: 'Your coach profile will be hidden from the directory. You can resubmit it anytime.',
    cancel: true,
    persistent: true,
  }).onOk(() => {
    void (async () => {
      saving.value = true;
      const res = await unpublishCoachProfile();
      saving.value = false;
      if (!res.ok) {
        saveError.value = res.error ?? 'Could not unpublish — please try again';
        return;
      }
      $q.notify({ type: 'positive', message: 'Profile unpublished', timeout: 1500 });
      await reloadProfile();
    })();
  });
}

async function reloadProfile() {
  const p = await fetchMyCoachProfile();
  profile.value = p;
  if (p) applyProfile(p);
}

function applyProfile(p: CoachProfileRow) {
  form.value = {
    display_name: p.display_name ?? '',
    headline: p.headline ?? '',
    bio: p.bio ?? '',
    credentials: p.credentials ?? '',
    contact_phone: p.contact_phone ?? '',
    contact_email: p.contact_email ?? '',
    accepting_students: !!p.accepting_students,
    areas: (p.areas ?? []).map((a) => ({
      ...a,
      label: `${a.name}, ${a.provinceName}`,
    })),
  };
  // consent is a submission-time acknowledgment — re-required each submit
  consent.value = false;
}

onMounted(async () => {
  const [data] = await Promise.all([loadPsgcAreas(), reloadProfile()]);
  psgc.value = data;
  loading.value = false;
});
</script>
