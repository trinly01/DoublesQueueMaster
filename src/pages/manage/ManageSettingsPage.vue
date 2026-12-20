<template>
  <div class="manage-page">
    <div class="manage-header manage-header-with-actions">
      <div class="col">
        <div class="manage-title">Venue settings</div>
        <div class="manage-subtitle">Public profile, booking rules, payment methods, and staff access</div>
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
      <q-tab name="profile" icon="storefront" label="Profile" />
      <q-tab name="rules" icon="tune" label="Rules" />
      <q-tab name="pricing" icon="sell" label="Pricing" />
      <q-tab name="payments" icon="account_balance_wallet" label="Payments" />
      <q-tab name="billing" icon="credit_card" label="Billing" />
      <q-tab name="staff" icon="badge" label="Staff" />
    </q-tabs>

    <div v-if="loading" class="manage-empty">
      <q-spinner-dots color="accent" size="42px" />
      <div class="q-mt-sm">Loading settings…</div>
    </div>

    <q-card v-else-if="error" class="manage-card q-mb-md">
      <q-card-section class="text-center q-pa-lg">
        <q-icon name="cloud_off" size="44px" color="grey-5" />
        <div class="text-subtitle1 text-weight-bold q-mt-sm">Could not load settings</div>
        <q-btn unelevated rounded color="accent" label="Try again" class="q-mt-md" @click="load(true)" />
      </q-card-section>
    </q-card>

    <template v-else>
      <q-banner v-if="!canManageFacility" class="manage-card q-mb-md" dense rounded>
        <template #avatar><q-icon name="visibility" color="grey-7" /></template>
        Front-desk accounts can view settings. Ask an owner or manager to make changes.
      </q-banner>

      <!-- ── Venue profile ─────────────────────────────────────────────── -->
      <div v-show="tab === 'profile'">
        <q-card class="manage-card q-mb-md">
          <q-card-section>
            <div class="manage-section-label q-mb-md">Public booking page</div>
            <div class="row q-gutter-md items-start q-mb-md">
              <div class="court-cover">
                <img v-if="logoPreview" :src="logoPreview" alt="Venue logo" />
                <q-icon v-else name="storefront" color="accent" size="30px" />
              </div>
              <div class="col">
                <q-file
                  v-model="logoFile"
                  filled dense accept="image/*"
                  label="Venue logo"
                  :disable="!canManageFacility"
                >
                  <template #prepend><q-icon name="image" /></template>
                </q-file>
              </div>
            </div>

            <div class="form-grid">
              <q-input v-model="venueName" filled dense label="Venue name *" :disable="!canManageFacility" />
              <q-input v-model="contactPhone" filled dense label="Contact phone" :disable="!canManageFacility" />
              <q-input v-model="contactEmail" filled dense label="Contact email" type="email" :disable="!canManageFacility" />
              <q-input v-model="address" filled dense label="Address" :disable="!canManageFacility" />
              <q-input
                v-model="description"
                filled dense type="textarea" autogrow
                label="Description"
                placeholder="Tell players what makes your venue great"
                class="span-2"
                :disable="!canManageFacility"
              />
            </div>

            <q-separator class="q-my-md" />
            <div class="row items-center q-gutter-sm">
              <q-icon name="link" color="accent" />
              <div class="col text-body2 text-grey-8 ellipsis">{{ publicLink }}</div>
              <q-btn outline rounded dense color="accent" icon="content_copy" label="Copy link" @click="copyPublicLink" />
            </div>

            <div class="row justify-end q-mt-md">
              <q-btn
                unelevated rounded color="accent" icon="save" label="Save profile"
                :loading="savingProfile"
                :disable="!canManageFacility || !venueName.trim()"
                @click="saveProfile"
              />
            </div>
          </q-card-section>
        </q-card>
      </div>

      <!-- ── Booking rules ─────────────────────────────────────────────── -->
      <div v-show="tab === 'rules'">
        <q-card class="manage-card q-mb-md">
          <q-card-section>
            <div class="manage-section-label q-mb-md">Booking rules</div>
            <div class="form-grid">
              <q-select
                v-model.number="slotMinutes"
                filled dense emit-value map-options
                label="Time slot length"
                :options="slotOptions"
                :disable="!canManageFacility"
              />
              <q-input v-model.number="minDuration" filled dense type="number" min="15" step="15" label="Minimum duration (minutes)" :disable="!canManageFacility" />
              <q-input v-model.number="maxDuration" filled dense type="number" min="15" step="15" label="Maximum duration (minutes)" :disable="!canManageFacility" />
              <q-input v-model.number="bufferMinutes" filled dense type="number" min="0" step="5" label="Buffer between bookings (minutes)" :disable="!canManageFacility" />
              <q-input v-model.number="cancelCutoffHours" filled dense type="number" min="0" label="Customer cancel cutoff (hours)" :disable="!canManageFacility" />
              <q-input v-model.number="paymentTimeoutMinutes" filled dense type="number" min="5" label="Payment proof timeout (minutes)" :disable="!canManageFacility" />
            </div>

            <div class="q-mt-md">
              <q-toggle
                v-model="autoConfirmPayments"
                color="accent"
                label="Auto-confirm payments"
                :disable="!canManageFacility"
              />
              <div class="text-caption text-grey-6 q-ml-lg q-pl-sm">
                Use only if payment verification is automated. Manual proof review is safer for most venues.
              </div>
              <q-toggle
                v-model="allowNonContiguousSlots"
                color="accent"
                label="Allow customers to combine non-contiguous times"
                :disable="!canManageFacility"
              />
            </div>

            <q-input
              v-model="refundPolicy"
              filled type="textarea" autogrow
              label="Refund / cancellation policy"
              placeholder="Example: Refunds are available for cancellations made 24 hours before play time."
              class="q-mt-md"
              :disable="!canManageFacility"
            />

            <q-banner v-if="rulesProblem" class="bg-orange-1 text-orange-9 rounded-borders q-mt-md" dense>
              {{ rulesProblem }}
            </q-banner>
            <div class="row justify-end q-mt-md">
              <q-btn
                unelevated rounded color="accent" icon="save" label="Save rules"
                :loading="savingRules"
                :disable="!canManageFacility || !!rulesProblem"
                @click="saveRules"
              />
            </div>
          </q-card-section>
        </q-card>
      </div>

      <!-- ── Time-based pricing ────────────────────────────────────────── -->
      <div v-show="tab === 'pricing'">
        <q-card class="manage-card q-mb-md">
          <q-card-section>
            <div class="manage-section-label q-mb-md">Time-based pricing</div>
            <ManageRateWindows v-model="rateWindows" :disabled="!canManageFacility" />
            <q-banner v-if="pricingProblem" class="bg-orange-1 text-orange-9 rounded-borders q-mt-md" dense>
              {{ pricingProblem }}
            </q-banner>
            <div class="row justify-end q-mt-md">
              <q-btn
                unelevated rounded color="accent" icon="save" label="Save pricing"
                :loading="savingPricing"
                :disable="!canManageFacility || !!pricingProblem"
                @click="savePricing"
              />
            </div>
          </q-card-section>
        </q-card>
      </div>

      <!-- ── Payment methods ───────────────────────────────────────────── -->
      <div v-show="tab === 'payments'">
        <div class="row items-center q-mb-sm">
          <div class="manage-section-label col">{{ paymentMethods.length }} method{{ paymentMethods.length === 1 ? '' : 's' }}</div>
          <q-btn
            v-if="canManageFacility"
            unelevated rounded color="accent" icon="add" label="Add method" dense class="q-px-md"
            @click="openPaymentDialog()"
          />
        </div>

        <div v-if="!paymentMethods.length" class="manage-empty manage-card">
          <q-icon name="account_balance_wallet" size="56px" color="grey-4" class="q-mb-sm" />
          <div class="text-h6 text-weight-bold">No payment methods yet</div>
          <div class="text-body2 q-mt-xs">Add GCash, Maya, bank, or cash instructions so customers know how to pay.</div>
          <q-btn v-if="canManageFacility" unelevated rounded color="accent" label="Add payment method" class="q-mt-lg" @click="openPaymentDialog()" />
        </div>

        <q-card v-for="method in paymentMethods" :key="method.id" class="manage-card q-mb-sm">
          <q-card-section class="q-pa-md row items-start no-wrap q-gutter-md">
            <div class="court-cover">
              <img v-if="method.qr" :src="fileUrl(method.qr)" alt="Payment QR" />
              <q-icon v-else :name="paymentIcon(method.type)" color="accent" size="30px" />
            </div>
            <div class="col" style="min-width: 0">
              <div class="row items-center no-wrap">
                <div class="text-subtitle2 text-weight-bold col ellipsis">{{ method.name }}</div>
                <q-chip dense outline color="accent" size="sm">{{ paymentTypeLabel(method.type) }}</q-chip>
              </div>
              <div class="text-body2 q-mt-xs">
                <span v-if="method.account_name" class="text-weight-medium">{{ method.account_name }}</span>
                <span v-if="method.account_number" class="text-grey-8"> · {{ method.account_number }}</span>
              </div>
              <div v-if="method.instructions" class="text-caption text-grey-7 q-mt-xs ellipsis-2-lines">{{ method.instructions }}</div>
              <div v-if="canManageFacility" class="row q-gutter-sm q-mt-sm">
                <q-btn outline rounded dense color="accent" icon="edit" label="Edit" @click="openPaymentDialog(method)" />
                <q-btn flat rounded dense color="negative" icon="delete" label="Remove" @click="confirmDeleteMethod(method)" />
              </div>
            </div>
          </q-card-section>
        </q-card>
      </div>

      <div v-show="tab === 'billing'">
        <q-card class="manage-card q-mb-md">
          <q-card-section>
            <div class="row items-center q-mb-md">
              <div class="manage-section-label col">Subscription</div>
              <q-chip dense :color="billingStatusColor" text-color="white" size="sm">
                {{ subscriptionStatusLabel(venue?.subscription_status) }}
              </q-chip>
            </div>

            <div class="billing-grid q-mt-md">
              <div class="billing-item">
                <div class="billing-label">Plan</div>
                <div class="billing-value">{{ subscriptionPlanLabel(venue?.subscription_plan) }}</div>
              </div>
              <div class="billing-item">
                <div class="billing-label">Renewal / expiry date</div>
                <div class="billing-value">{{ renewalDisplay }}</div>
              </div>
              <div class="billing-item">
                <div class="billing-label">Court limit</div>
                <div class="billing-value">{{ courtLimitDisplay }}</div>
              </div>
              <div class="billing-item">
                <div class="billing-label">Billing email</div>
                <div class="billing-value ellipsis">{{ venue?.billing_email || 'Not configured' }}</div>
              </div>
              <div v-if="venue?.suspension_reason" class="billing-item">
                <div class="billing-label">Suspension reason</div>
                <div class="billing-value text-capitalize">{{ venue.suspension_reason }}</div>
              </div>
            </div>

            <q-separator class="q-my-md" />
            <div class="billing-help">
              <q-icon name="lock" size="18px" />
              <div>
                Subscription plan, status, and renewal date are managed by Zyberlab.
                Contact your Zyberlab representative to change plans or report a payment.
              </div>
            </div>
            <div class="text-caption text-grey-7 q-mt-sm">
              After the due date, the venue stays bookable during a 7-day grace period.
              If billing is still unresolved after that, new customer bookings are disabled automatically.
            </div>
          </q-card-section>
        </q-card>
      </div>

      <!-- ── Staff management ──────────────────────────────────────────── -->
      <div v-show="tab === 'staff'">
        <q-card class="manage-card q-mb-md">
          <q-card-section>
            <div class="manage-section-label q-mb-sm">Team roles</div>
            <div class="row q-col-gutter-sm">
              <div v-for="role in roleDescriptions" :key="role.value" class="col-12 col-sm-4">
                <div class="metric-card">
                  <div class="text-weight-bold text-capitalize">{{ role.label }}</div>
                  <div class="text-caption text-grey-7 q-mt-xs">{{ role.description }}</div>
                </div>
              </div>
            </div>
          </q-card-section>
        </q-card>

        <q-card v-if="canManageStaff" class="manage-card q-mb-md">
          <q-card-section>
            <div class="manage-section-label q-mb-sm">Add staff</div>
            <div class="text-caption text-grey-7 q-mb-md">
              Search for a DinkMatch user by first or last name. They must already have a DinkMatch account.
            </div>
            <div class="row q-col-gutter-sm items-center">
              <div class="col-12 col-sm-6">
                <q-input
                  v-model="staffSearch"
                  filled dense clearable
                  label="Search user name"
                  placeholder="Type at least 2 letters"
                  :loading="searchingStaff"
                >
                  <template #prepend><q-icon name="person_search" /></template>
                </q-input>
              </div>
              <div class="col-12 col-sm-6">
                <q-select
                  v-model="newStaffRole"
                  filled dense emit-value map-options
                  label="Role for new staff"
                  :options="roleOptions"
                />
              </div>
            </div>

            <div v-if="staffSearch.trim().length >= 2 && !searchingStaff && !availableSearchResults.length" class="text-caption text-grey-6 q-mt-md">
              No matching users found. Check the spelling or ask them to complete their DinkMatch profile name.
            </div>
            <div v-for="user in availableSearchResults" :key="user.id" class="row items-center q-py-sm" style="border-bottom: 1px solid rgba(118,75,162,.08)">
              <q-avatar size="34px" color="accent" text-color="white" class="q-mr-sm">
                <img v-if="user.avatar" :src="fileUrl(user.avatar)" alt="" />
                <span v-else>{{ initials(userDisplayName(user)) }}</span>
              </q-avatar>
              <div class="col text-weight-medium">{{ userDisplayName(user) }}</div>
              <q-btn
                unelevated rounded dense color="accent" icon="person_add" label="Add"
                :loading="addingStaff === user.id"
                @click="addStaff(user)"
              />
            </div>
          </q-card-section>
        </q-card>

        <div class="manage-section-label q-mb-sm">{{ staff.length }} staff member{{ staff.length === 1 ? '' : 's' }}</div>
        <q-card v-for="member in staff" :key="member.id" class="manage-card q-mb-sm">
          <q-card-section class="q-pa-md row items-center no-wrap q-gutter-sm">
            <q-avatar size="42px" color="accent" text-color="white">
              <img v-if="memberUserAvatar(member)" :src="memberUserAvatar(member)" alt="" />
              <span v-else>{{ initials(membershipUserName(member)) }}</span>
            </q-avatar>
            <div class="col" style="min-width: 0">
              <div class="text-subtitle2 text-weight-bold ellipsis">
                {{ membershipUserName(member) }}
                <q-chip v-if="isSelf(member)" dense color="accent" text-color="white" size="sm" class="q-ml-xs">You</q-chip>
              </div>
              <div class="text-caption text-grey-7 text-capitalize">{{ member.role.replace(/_/g, ' ') }}</div>
              <div v-if="staffProtection(member)" class="text-caption text-orange-8 q-mt-xs">{{ staffProtection(member) }}</div>
            </div>
            <q-select
              v-if="canManageStaff"
              :model-value="member.role"
              filled dense emit-value map-options
              :options="roleOptions"
              style="width: 142px"
              :aria-label="`Role for ${membershipUserName(member)}`"
              :disable="!canEditStaff(member) || updatingStaff === member.id"
              @update:model-value="(role) => changeStaffRole(member, role as VenueStaffRole)"
            />
            <q-btn
              v-if="canManageStaff"
              flat dense round icon="person_remove"
              :color="canEditStaff(member) ? 'negative' : 'grey-5'"
              :aria-label="`Remove ${membershipUserName(member)}`"
              :disable="!canEditStaff(member)"
              :loading="removingStaff === member.id"
              @click="confirmRemoveStaff(member)"
            >
              <q-tooltip>Remove staff access</q-tooltip>
            </q-btn>
          </q-card-section>
        </q-card>
      </div>
    </template>

    <ManagePaymentMethodDialog
      v-model:open="paymentDialogOpen"
      :tenant-id="tenantId"
      :method="editingMethod"
      :next-sort="nextMethodSort"
      @saved="load(true)"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useQuasar } from 'quasar';
import ManagePaymentMethodDialog from 'src/components/manage/ManagePaymentMethodDialog.vue';
import ManageRateWindows from 'src/components/manage/ManageRateWindows.vue';
import { parseRateWindows, sortRateWindows, validateRateWindows, type RateWindow } from 'src/utils/pricing';
import { fileUrl, type BookPaymentMethod } from 'src/composables/useBooking';
import {
  addVenueStaff,
  deleteVenuePaymentMethod,
  fetchAdminPaymentMethods,
  fetchVenueDetails,
  fetchVenueStaff,
  loadVenueAdminContext,
  membershipUserId,
  membershipUserName,
  removeVenueStaff,
  searchStaffUsers,
  updateVenue,
  updateVenueStaffRole,
  uploadAdminFile,
  useVenueAdmin,
  type AdminUser,
  type AdminVenue,
  type VenueMembership,
  type VenueStaffRole,
} from 'src/composables/useVenueAdmin';
import { useNotify } from 'src/composables/useNotify';
import {
  fmtDateLong,
  subscriptionPlanLabel,
  subscriptionStatusLabel,
} from 'src/utils/venueAdmin';

defineOptions({ name: 'ManageSettingsPage' });

const route = useRoute();
const router = useRouter();
const $q = useQuasar();
const { notify } = useNotify();
const { me, activeVenueId, canManageFacility, canManageStaff } = useVenueAdmin();
const tab = ref(['profile', 'rules', 'pricing', 'payments', 'billing', 'staff'].includes(String(route.query.tab)) ? String(route.query.tab) : 'profile');
const tenantId = computed(() => activeVenueId.value ?? '');
const venue = ref<AdminVenue | null>(null);
const paymentMethods = ref<BookPaymentMethod[]>([]);
const staff = ref<VenueMembership[]>([]);
const loading = ref(true);
const refreshing = ref(false);
const error = ref(false);

const venueName = ref('');
const description = ref('');
const address = ref('');
const contactPhone = ref('');
const contactEmail = ref('');
const logoFile = ref<File | null>(null);
const savingProfile = ref(false);

const slotMinutes = ref(60);
const minDuration = ref(60);
const maxDuration = ref(240);
const bufferMinutes = ref(0);
const cancelCutoffHours = ref(24);
const paymentTimeoutMinutes = ref(30);
const autoConfirmPayments = ref(false);
const allowNonContiguousSlots = ref(false);
const refundPolicy = ref('');
const savingRules = ref(false);
const rateWindows = ref<RateWindow[]>([]);
const savingPricing = ref(false);

const paymentDialogOpen = ref(false);
const editingMethod = ref<BookPaymentMethod | null>(null);

const staffSearch = ref('');
const staffResults = ref<AdminUser[]>([]);
const searchingStaff = ref(false);
const newStaffRole = ref<VenueStaffRole>('front_desk');
const addingStaff = ref<string | null>(null);
const updatingStaff = ref<string | null>(null);
const removingStaff = ref<string | null>(null);
let searchTimer: ReturnType<typeof setTimeout> | null = null;

const slotOptions = [15, 30, 60].map((v) => ({ label: `${v} minutes`, value: v }));
const roleOptions = [
  { label: 'Owner', value: 'owner' },
  { label: 'Manager', value: 'manager' },
  { label: 'Front desk', value: 'front_desk' },
];
const roleDescriptions = [
  { value: 'owner', label: 'Owner', description: 'Full control, including staff access and venue settings.' },
  { value: 'manager', label: 'Manager', description: 'Can manage courts, hours, closures, payments, and bookings.' },
  { value: 'front_desk', label: 'Front desk', description: 'Can run daily operations, check in players, and verify payments.' },
];

const publicLink = computed(() => {
  const slug = venue.value?.slug;
  return slug ? `${window.location.origin}/book/v/${slug}` : 'Public link unavailable';
});
const logoPreview = computed(() => {
  if (logoFile.value) return URL.createObjectURL(logoFile.value);
  return venue.value?.logo ? fileUrl(venue.value.logo) : '';
});
const rulesProblem = computed(() => {
  if (!slotMinutes.value) return 'Choose a slot length.';
  if (minDuration.value < slotMinutes.value) return 'Minimum duration must be at least one slot.';
  if (maxDuration.value < minDuration.value) return 'Maximum duration must be at least the minimum duration.';
  if (paymentTimeoutMinutes.value < 5) return 'Payment timeout must be at least 5 minutes.';
  return '';
});
const pricingProblem = computed(() => validateRateWindows(rateWindows.value));
const nextMethodSort = computed(() => Math.max(0, ...paymentMethods.value.map((m) => Number(m.sort) || 0)) + 1);
const memberIds = computed(() => new Set(staff.value.map(membershipUserId)));
const availableSearchResults = computed(() => staffResults.value.filter((u) => !memberIds.value.has(u.id)));
const ownerCount = computed(() => staff.value.filter((m) => m.role === 'owner').length);
const renewalDisplay = computed(() => fmtDateLong(venue.value?.subscription_renews_at) || 'Not configured');
const courtLimitDisplay = computed(() => {
  const limit = Number(venue.value?.max_courts);
  return Number.isFinite(limit) && limit > 0 ? `${limit} court${limit === 1 ? '' : 's'}` : 'Unlimited';
});
const billingStatusColor = computed(() => {
  const status = venue.value?.subscription_status;
  if (status === 'active') return 'positive';
  if (status === 'trialing') return 'primary';
  if (status === 'past_due') return 'orange';
  if (status === 'cancelled') return 'negative';
  return 'grey-6';
});

function applyVenue(row: AdminVenue | null) {
  venueName.value = row?.name ?? '';
  description.value = row?.description ?? '';
  address.value = row?.address ?? '';
  contactPhone.value = row?.contact_phone ?? '';
  contactEmail.value = row?.contact_email ?? '';
  slotMinutes.value = Number(row?.slot_minutes) || 60;
  minDuration.value = Number(row?.min_duration) || slotMinutes.value;
  maxDuration.value = Number(row?.max_duration) || slotMinutes.value * 4;
  bufferMinutes.value = Number(row?.buffer_minutes) || 0;
  cancelCutoffHours.value = Number(row?.cancel_cutoff_hours) || 24;
  paymentTimeoutMinutes.value = Number(row?.payment_timeout_minutes) || 30;
  autoConfirmPayments.value = Boolean(row?.auto_confirm_payments);
  allowNonContiguousSlots.value = Boolean(row?.allow_non_contiguous_slots);
  refundPolicy.value = row?.refund_policy ?? '';
  rateWindows.value = parseRateWindows(row?.rate_windows);
  logoFile.value = null;
}

async function copyPublicLink() {
  try {
    await navigator.clipboard.writeText(publicLink.value);
    notify({ type: 'positive', message: 'Public booking link copied' });
  } catch {
    notify({ type: 'info', message: publicLink.value });
  }
}

async function saveProfile() {
  if (!tenantId.value || !venueName.value.trim()) return;
  savingProfile.value = true;
  try {
    let logo = venue.value?.logo ?? null;
    if (logoFile.value) logo = await uploadAdminFile(logoFile.value);
    await updateVenue(tenantId.value, {
      name: venueName.value.trim(),
      description: description.value.trim() || null,
      address: address.value.trim() || null,
      contact_phone: contactPhone.value.trim() || null,
      contact_email: contactEmail.value.trim() || null,
      logo,
    });
    notify({ type: 'positive', message: 'Venue profile saved' });
    await loadVenueAdminContext(true);
    await load(true);
  } catch (err) {
    console.error('profile save failed', err);
    notify({ type: 'negative', message: 'Could not save venue profile' });
  } finally {
    savingProfile.value = false;
  }
}

async function saveRules() {
  if (!tenantId.value || rulesProblem.value) return;
  savingRules.value = true;
  try {
    await updateVenue(tenantId.value, {
      slot_minutes: Math.round(slotMinutes.value),
      min_duration: Math.round(minDuration.value),
      max_duration: Math.round(maxDuration.value),
      buffer_minutes: Math.round(bufferMinutes.value),
      cancel_cutoff_hours: Math.round(cancelCutoffHours.value),
      payment_timeout_minutes: Math.round(paymentTimeoutMinutes.value),
      auto_confirm_payments: autoConfirmPayments.value,
      allow_non_contiguous_slots: allowNonContiguousSlots.value,
      refund_policy: refundPolicy.value.trim() || null,
    });
    notify({ type: 'positive', message: 'Booking rules saved' });
    await load(true);
  } catch (err) {
    console.error('rules save failed', err);
    notify({ type: 'negative', message: 'Could not save booking rules' });
  } finally {
    savingRules.value = false;
  }
}

async function savePricing() {
  if (!tenantId.value || pricingProblem.value) return;
  savingPricing.value = true;
  try {
    const windows = sortRateWindows(rateWindows.value).map((w) => ({
      start: w.start,
      end: w.end,
      rate: Math.max(0, Number(w.rate) || 0),
    }));
    await updateVenue(tenantId.value, {
      rate_windows: windows.length ? windows : null,
    });
    notify({ type: 'positive', message: windows.length ? 'Time-based pricing saved' : 'Pricing saved — flat rates everywhere' });
    await load(true);
  } catch (err) {
    console.error('pricing save failed', err);
    notify({ type: 'negative', message: 'Could not save pricing' });
  } finally {
    savingPricing.value = false;
  }
}

function paymentTypeLabel(type: string | null | undefined): string {
  if (type === 'wallet') return 'E-wallet';
  if (type === 'bank') return 'Bank';
  if (type === 'cash') return 'Cash';
  return type || 'Other';
}

function paymentIcon(type: string | null | undefined): string {
  if (type === 'bank') return 'account_balance';
  if (type === 'cash') return 'payments';
  if (type === 'wallet' || type === 'gcash' || type === 'maya') return 'account_balance_wallet';
  return 'qr_code_2';
}

function openPaymentDialog(method: BookPaymentMethod | null = null) {
  editingMethod.value = method;
  paymentDialogOpen.value = true;
}

function confirmDeleteMethod(method: BookPaymentMethod) {
  $q.dialog({
    title: `Remove ${method.name}?`,
    message: 'Customers will no longer see this payment option during checkout.',
    cancel: { label: 'Keep', flat: true, color: 'grey' },
    ok: { label: 'Remove', color: 'negative' },
  }).onOk(async () => {
    try {
      await deleteVenuePaymentMethod(method.id);
      notify({ type: 'positive', message: 'Payment method removed' });
      await load(true);
    } catch (err) {
      console.error('payment method delete failed', err);
      notify({ type: 'negative', message: 'Could not remove payment method' });
    }
  });
}

function userDisplayName(user: AdminUser): string {
  return [user.first_name, user.last_name].filter(Boolean).join(' ').trim() || 'DinkMatch user';
}

function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('') || 'U';
}

function memberUserAvatar(member: VenueMembership): string {
  const user = member.user;
  return user && typeof user === 'object' && user.avatar ? fileUrl(user.avatar) : '';
}

function isSelf(member: VenueMembership): boolean {
  return membershipUserId(member) === me.value?.id;
}

function isLastOwner(member: VenueMembership): boolean {
  return member.role === 'owner' && ownerCount.value <= 1;
}

function canEditStaff(member: VenueMembership): boolean {
  return canManageStaff.value && !isSelf(member) && !isLastOwner(member);
}

function staffProtection(member: VenueMembership): string {
  if (isSelf(member)) return 'Ask another owner to change your own access.';
  if (isLastOwner(member)) return 'The venue must always keep at least one owner.';
  return '';
}

async function runStaffSearch() {
  const q = staffSearch.value.trim();
  if (q.length < 2) {
    staffResults.value = [];
    return;
  }
  searchingStaff.value = true;
  try {
    staffResults.value = await searchStaffUsers(q);
  } catch (err) {
    console.error('staff search failed', err);
    staffResults.value = [];
  } finally {
    searchingStaff.value = false;
  }
}

async function addStaff(user: AdminUser) {
  if (!tenantId.value) return;
  addingStaff.value = user.id;
  try {
    await addVenueStaff(tenantId.value, user.id, newStaffRole.value);
    notify({ type: 'positive', message: `${userDisplayName(user)} added as ${newStaffRole.value.replace(/_/g, ' ')}` });
    staffSearch.value = '';
    staffResults.value = [];
    await load(true);
  } catch (err) {
    console.error('staff add failed', err);
    notify({ type: 'negative', message: 'Could not add staff member' });
  } finally {
    addingStaff.value = null;
  }
}

async function changeStaffRole(member: VenueMembership, role: VenueStaffRole) {
  if (!canEditStaff(member) || role === member.role) return;
  updatingStaff.value = member.id;
  try {
    await updateVenueStaffRole(member.id, role);
    notify({ type: 'positive', message: `${membershipUserName(member)} is now ${role.replace(/_/g, ' ')}` });
    await load(true);
  } catch (err) {
    console.error('staff role update failed', err);
    notify({ type: 'negative', message: 'Could not update staff role' });
  } finally {
    updatingStaff.value = null;
  }
}

function confirmRemoveStaff(member: VenueMembership) {
  if (!canEditStaff(member)) return;
  $q.dialog({
    title: `Remove ${membershipUserName(member)}?`,
    message: 'They will immediately lose access to this venue console. Their DinkMatch player account is not affected.',
    cancel: { label: 'Keep access', flat: true, color: 'grey' },
    ok: { label: 'Remove access', color: 'negative' },
  }).onOk(async () => {
    removingStaff.value = member.id;
    try {
      await removeVenueStaff(member.id);
      notify({ type: 'positive', message: 'Staff access removed' });
      await load(true);
    } catch (err) {
      console.error('staff remove failed', err);
      notify({ type: 'negative', message: 'Could not remove staff access' });
    } finally {
      removingStaff.value = null;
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
    const [venueRow, methodRows, staffRows] = await Promise.all([
      fetchVenueDetails(id),
      fetchAdminPaymentMethods(id),
      fetchVenueStaff(id),
    ]);
    venue.value = venueRow;
    paymentMethods.value = methodRows;
    staff.value = staffRows;
    applyVenue(venueRow);
  } catch (err) {
    console.error('settings load failed', err);
    error.value = true;
  } finally {
    loading.value = false;
    refreshing.value = false;
  }
}

watch(staffSearch, () => {
  if (searchTimer) clearTimeout(searchTimer);
  searchTimer = setTimeout(() => void runStaffSearch(), 350);
});

watch(() => route.query.tab, (value) => {
  if (typeof value === 'string' && ['profile', 'rules', 'payments', 'billing', 'staff'].includes(value) && value !== tab.value) tab.value = value;
});
watch(tab, (value) => {
  void router.replace({ query: { ...route.query, tab: value } });
});

onMounted(() => void load());
</script>
