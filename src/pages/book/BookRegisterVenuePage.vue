<template>
  <q-page class="book-page">
    <div class="book-container">
      <div class="book-header">
        <q-btn flat dense round icon="arrow_back" :to="'/book'" aria-label="Back to venues" />
        <div class="col">
          <div class="book-title">List your venue</div>
          <div class="book-subtitle">Free for 1 month — no card required</div>
        </div>
      </div>

      <!-- already a venue owner/staff -->
      <q-card v-if="existingVenue" class="book-card q-mb-md">
        <q-card-section class="q-pa-lg text-center">
          <q-icon name="storefront" size="48px" color="accent" class="q-mb-sm" />
          <div class="text-h6 text-weight-bold q-mb-xs">You already manage {{ existingVenue }}</div>
          <div class="text-body2 text-grey-7 q-mb-md">
            One venue per account on the free trial. Need more locations?
            Reach out and we'll set you up.
          </div>
          <q-btn unelevated rounded color="accent" label="Open my venue console" :to="'/manage/today'" no-caps />
        </q-card-section>
      </q-card>

      <template v-else>
        <q-card class="book-card q-mb-md">
          <q-card-section class="q-pa-md">
            <div class="text-subtitle2 text-weight-bold q-mb-sm">What you get — instantly</div>
            <div class="feature-row"><q-icon name="check_circle" color="positive" size="18px" /> Your own booking page — customers book online, no more Messenger back-and-forth</div>
            <div class="feature-row"><q-icon name="check_circle" color="positive" size="18px" /> Walk-in console — encode desk bookings in seconds</div>
            <div class="feature-row"><q-icon name="check_circle" color="positive" size="18px" /> Court 1 is created for you — open 7:00 AM–11:00 PM daily, edit anytime</div>
            <div class="feature-row"><q-icon name="check_circle" color="positive" size="18px" /> Payments via your GCash/bank details — money goes straight to you</div>
          </q-card-section>
        </q-card>

        <q-card class="book-card q-mb-md">
          <q-card-section class="q-pa-md">
            <div class="text-subtitle2 text-weight-bold q-mb-md">Your venue</div>
            <q-input
              v-model="form.name" outlined dense label="Venue name *"
              hint="e.g. Paddle Ground Pickleball" class="q-mb-sm"
              :disable="busy" maxlength="80"
              :error="tried && !form.name.trim()" error-message="Required"
            />
            <q-input
              v-model="form.address" outlined dense label="Address / area"
              hint="e.g. San Francisco, Pampanga — helps players find you"
              class="q-mb-sm" :disable="busy" maxlength="160"
            />
            <q-input
              v-model="form.phone" outlined dense label="Contact phone"
              hint="Customers may reach you here" class="q-mb-sm"
              :disable="busy" maxlength="24"
            />
            <q-input
              v-model.number="form.price" outlined dense type="number" min="0" max="10000"
              label="Price per hour (₱) *" hint="For Court 1 — edit anytime, add peak rates later"
              :disable="busy"
              :error="tried && !(form.price > 0)" error-message="Set a price above zero"
            >
              <template #prepend><span class="text-grey-7">₱</span></template>
            </q-input>
          </q-card-section>
        </q-card>

        <div class="trial-note q-mb-md">
          <q-icon name="info" size="16px" class="q-mr-xs" />
          Your trial starts the moment you create the venue — full access for 1 month.
          After that, keep it running for a small monthly fee (we'll remind you — nothing auto-charges).
        </div>

        <q-btn
          unelevated rounded color="accent" class="full-width" size="lg" no-caps
          :label="busy ? 'Setting up your venue…' : 'Create my venue'"
          :loading="busy" :disable="busy"
          @click="submit"
        />
        <div v-if="busy" class="text-center text-caption text-grey-6 q-mt-sm">
          {{ setupStep }}
        </div>
      </template>
    </div>
  </q-page>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue';
import { useRouter } from 'vue-router';
import { likhaClient } from 'src/services/likhaClient';
import { readItems, createItem, updateItem, readMe } from '@likha-erp/likha-sdk';
import { useNotify } from 'src/composables/useNotify';
import 'src/css/book.scss';

defineOptions({ name: 'BookRegisterVenuePage' });

const router = useRouter();
const { notify } = useNotify();

const form = ref({ name: '', address: '', phone: '', price: 200 });
const busy = ref(false);
const tried = ref(false);
const setupStep = ref('');
const existingVenue = ref('');

type ReqOp = Parameters<typeof likhaClient.request>[0];
const req = <T,>(op: ReqOp): Promise<T> => likhaClient.request(op) as Promise<T>;

function slugify(name: string): string {
  const s = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return s || 'venue';
}

onMounted(async () => {
  // owners/staff land on the explanation card instead of the form
  try {
    const me = await req<{ id: string }>(readMe({ fields: ['id'] }));
    const rows = await req<unknown>(
      readItems('book_tenant_users', {
        fields: ['id', 'role', 'tenant.name'],
        filter: { user: { _eq: me.id } },
        limit: 10,
      }),
    );
    const list = (rows as { data?: Array<{ role: string; tenant?: { name?: string } }> })?.data
      ?? (Array.isArray(rows) ? rows as Array<{ role: string; tenant?: { name?: string } }> : []);
    const owned = list.find((m) => m.role === 'owner') ?? list[0];
    if (owned) existingVenue.value = owned.tenant?.name ?? 'a venue';
  } catch {
    // not critical — form shows
  }
});

async function waitForVenue(tenantId: string, tries = 12): Promise<boolean> {
  // provisioning flow runs server-side — poll until the membership + court land
  for (let i = 0; i < tries; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    try {
      const rows = await req<unknown>(
        readItems('book_courts', {
          fields: ['id'], filter: { tenant: { _eq: tenantId } }, limit: 1,
        }),
      );
      const list = (rows as { data?: unknown[] })?.data ?? (Array.isArray(rows) ? rows : []);
      if (list.length) return true;
    } catch { /* permission not yet active — keep polling */ }
    setupStep.value = i < 5 ? 'Creating your court…' : 'Almost ready…';
  }
  return false;
}

async function submit() {
  tried.value = true;
  const name = form.value.name.trim();
  if (!name || !(form.value.price > 0) || busy.value) return;
  busy.value = true;
  setupStep.value = 'Creating your venue…';
  try {
    const created = await req<{ id?: string; data?: { id: string } }>(
      createItem('book_tenants', {
        name,
        slug: slugify(name),
        address: form.value.address.trim() || null,
        contact_phone: form.value.phone.trim() || null,
      }),
    );
    const tenantId = created?.id ?? created?.data?.id
      ?? (created as { data?: { data?: { id: string } } })?.data?.data?.id;
    if (!tenantId) throw new Error('Venue created but id missing');

    setupStep.value = 'Setting up your trial…';
    const provisioned = await waitForVenue(tenantId);

    if (provisioned && form.value.price !== 200) {
      setupStep.value = 'Applying your rate…';
      try {
        const courts = await req<unknown>(
          readItems('book_courts', {
            fields: ['id'], filter: { tenant: { _eq: tenantId } }, limit: 1,
          }),
        );
        const list = (courts as { data?: Array<{ id: string }> })?.data
          ?? (Array.isArray(courts) ? courts as Array<{ id: string }> : []);
        if (list[0]?.id) {
          await req<unknown>(updateItem('book_courts', list[0].id, { price_per_hour: form.value.price }));
        }
      } catch (e) {
        console.warn('price apply failed — owner can edit in console', e);
      }
    }

    notify({ color: 'positive', message: `Welcome aboard — ${name} is live!` });
    void router.push('/manage/today?welcome=1');
  } catch (e) {
    console.error('venue registration failed', e);
    const msg = (e as { response?: { data?: { errors?: Array<{ message?: string }> } } })
      ?.response?.data?.errors?.[0]?.message;
    notify({
      color: 'negative',
      message: msg?.includes('slug') ? 'That venue name is taken — try a variation' : 'Could not create the venue — please try again',
    });
  } finally {
    busy.value = false;
    setupStep.value = '';
  }
}
</script>

<style lang="scss" scoped>
.feature-row {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  font-size: 13px;
  color: var(--book-ink, #223);
  padding: 4px 0;

  .q-icon { margin-top: 1px; flex-shrink: 0; }
}

.trial-note {
  font-size: 12px;
  color: var(--book-muted, #667);
  line-height: 1.5;
  padding: 0 4px;
}
</style>
