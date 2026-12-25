<template>
  <q-page class="manage-shell">
    <div class="manage-topbar">
      <div class="manage-topbar-inner">
        <q-btn-dropdown
          v-if="activeVenue && hasMultipleVenues"
          flat dense no-caps class="venue-switcher"
        >
          <template #label>
            <span class="venue-switcher-label">
              <span class="venue-logo-sm">
                <img v-if="activeVenue.logo" :src="fileUrl(activeVenue.logo)" alt="" />
                <q-icon v-else name="storefront" color="accent" size="20px" />
              </span>
              <span class="col" style="min-width: 0">
                <div class="venue-name-sm ellipsis">{{ activeVenue.name }}</div>
                <div class="venue-role-sm ellipsis">{{ roleLabel }} · venue manager</div>
              </span>
            </span>
          </template>
          <q-list dense>
            <q-item
              v-for="m in memberships" :key="m.id"
              clickable v-close-popup
              :active="membershipTenantId(m) === activeVenueId"
              @click="pickVenue(membershipTenantId(m))"
            >
              <q-item-section avatar>
                <q-icon :name="membershipTenantId(m) === activeVenueId ? 'check_circle' : 'storefront'" />
              </q-item-section>
              <q-item-section>
                <q-item-label>{{ venueName(m) }}</q-item-label>
                <q-item-label caption class="text-capitalize">{{ m.role }}</q-item-label>
              </q-item-section>
            </q-item>
          </q-list>
        </q-btn-dropdown>
        <div v-else-if="activeVenue" class="venue-switcher-label q-pl-sm">
          <span class="venue-logo-sm">
            <img v-if="activeVenue.logo" :src="fileUrl(activeVenue.logo)" alt="" />
            <q-icon v-else name="storefront" color="accent" size="20px" />
          </span>
          <span class="col" style="min-width: 0">
            <div class="venue-name-sm ellipsis">{{ activeVenue.name }}</div>
            <div class="venue-role-sm ellipsis">{{ roleLabel }} · venue manager</div>
          </span>
        </div>
        <div v-else class="venue-switcher-label q-pl-sm">
          <span class="venue-logo-sm"><q-icon name="storefront" color="accent" size="20px" /></span>
          <span>
            <div class="venue-name-sm">Venue Manager</div>
            <div class="venue-role-sm">DinkMatch Booking</div>
          </span>
        </div>

        <q-space />
        <q-btn
          v-if="activeVenue" flat dense round icon="open_in_new" color="grey-7"
          aria-label="Customer booking page"
          :to="`/book/v/${activeVenue.slug}/book`"
        >
          <q-tooltip>Customer booking page</q-tooltip>
        </q-btn>
        <q-btn flat dense round icon="person" color="grey-7" to="/profile" aria-label="Player profile">
          <q-tooltip>Player profile</q-tooltip>
        </q-btn>
        <q-btn flat dense round icon="logout" color="grey-7" aria-label="Log out" @click="signOut">
          <q-tooltip>Log out</q-tooltip>
        </q-btn>
      </div>
    </div>

    <ManageSubscriptionBanner v-if="activeVenue" :venue="activeVenue" :can-manage="canManageFacility" />

    <q-inner-loading :showing="contextLoading && !contextLoaded">
      <q-spinner-dots size="44px" color="accent" />
    </q-inner-loading>

    <template v-if="contextLoaded">
      <div v-if="!activeVenue" class="manage-empty" style="max-width: 460px; margin: 0 auto">
        <q-icon name="storefront" size="64px" color="accent" class="q-mb-sm" />
        <div class="text-h6 text-weight-bold">Run your venue on DinkMatch</div>
        <div class="text-body2 q-mt-xs">
          Online bookings, walk-in console, customer tracking — free for your first month,
          ready in about a minute.
        </div>
        <q-btn
          unelevated rounded color="accent" no-caps size="lg"
          label="List your venue — free trial" class="q-mt-lg" to="/book/register"
        />
        <div class="text-caption text-grey-7 q-mt-md">
          Joining an existing venue as staff? Ask the owner to add you from their
          Settings → Staff tab, then come back here.
        </div>
      </div>

      <router-view v-else :key="activeVenueId || 'venue'" />
    </template>

    <div v-if="activeVenue" class="manage-bottom-nav">
      <div class="manage-bottom-nav-inner">
        <q-tabs dense no-caps narrow-indicator indicator-color="accent" align="justify">
          <q-route-tab to="/manage/today" icon="today" label="Today" exact />
          <q-route-tab to="/manage/payments" icon="receipt_long" label="Payments" exact />
          <q-route-tab to="/manage/bookings" icon="event_note" label="Bookings" exact />
          <q-route-tab to="/manage/customers" icon="group" label="Customers" exact />
          <q-route-tab to="/manage/facility" icon="sports_tennis" label="Facility" exact />
          <q-route-tab to="/manage/settings" icon="settings" label="Settings" exact />
        </q-tabs>
      </div>
    </div>
  </q-page>
</template>

<script setup lang="ts">
import { computed, onMounted } from 'vue';
import { useRouter } from 'vue-router';
import { useVenueAdmin, membershipTenantId, type VenueMembership } from 'src/composables/useVenueAdmin';
import { fileUrl } from 'src/composables/useBooking';
import { useAuth } from 'src/composables/useAuth';
import { useNotify } from 'src/composables/useNotify';
import ManageSubscriptionBanner from 'src/components/manage/ManageSubscriptionBanner.vue';
import 'src/css/book.scss';
import 'src/css/manage.scss';

defineOptions({ name: 'VenueAdminLayout' });

const router = useRouter();
const { notify } = useNotify();
const { logout } = useAuth();
const {
  memberships,
  activeVenueId,
  activeVenue,
  staffRole,
  canManageFacility,
  hasMultipleVenues,
  contextLoading,
  contextLoaded,
  loadVenueAdminContext,
  switchVenue,
} = useVenueAdmin();

const roleLabel = computed(() => (staffRole.value ?? 'staff').replace(/_/g, ' '));

function venueName(m: VenueMembership): string {
  return typeof m.tenant === 'object' ? m.tenant.name : 'Venue';
}

async function pickVenue(id: string) {
  if (id === activeVenueId.value) return;
  try {
    await switchVenue(id);
    notify({ type: 'positive', message: `Switched to ${activeVenue.value?.name ?? 'venue'}` });
  } catch (err) {
    console.error('venue switch failed', err);
    notify({ type: 'negative', message: 'Could not switch venue. Please try again.' });
  }
}

async function signOut() {
  await logout(router);
}

onMounted(() => {
  // Force a fresh read on every shell mount: staff membership can change without
  // the browser session changing, and module state must never leak across users.
  void loadVenueAdminContext(true);
});
</script>
