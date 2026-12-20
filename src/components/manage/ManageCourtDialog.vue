<template>
  <q-dialog :model-value="open" persistent @update:model-value="emit('update:open', $event)">
    <q-card class="manage-dialog-card manage-dialog-card-wide">
      <DialogHeader :title="court ? 'Edit court' : 'Add court'" icon="sports_tennis" />
      <q-card-section>
        <div class="row q-gutter-md items-start">
          <div class="court-cover">
            <img v-if="previewUrl" :src="previewUrl" alt="Court cover" />
            <q-icon v-else name="sports_tennis" color="accent" size="30px" />
          </div>
          <div class="col">
            <q-file
              v-model="photoFile"
              filled dense accept="image/*"
              label="Cover photo"
              hint="Shown in customer booking"
            >
              <template #prepend><q-icon name="photo" /></template>
            </q-file>
          </div>
        </div>

        <div class="form-grid q-mt-md">
          <q-input v-model="name" filled dense label="Court name *" placeholder="Court 1" />
          <q-select
            v-model="sport" filled dense emit-value map-options clearable
            label="Sport"
            :options="sports.map((s) => ({ label: s.name, value: s.id }))"
          />
          <q-select
            v-model="surface" filled dense emit-value map-options clearable
            label="Surface / type"
            :options="surfaceOptions"
          />
          <q-select
            v-model="status" filled dense emit-value map-options
            label="Status"
            :options="statusOptions"
            hint="Maintenance hides booking but keeps history"
          />
          <div>
            <q-input v-model.number="price" filled dense type="number" min="0" step="0.01" prefix="₱" label="Price per hour *" />
            <div class="text-caption text-grey-6 q-mt-xs">
              Standard rate — also applies at times outside the windows below.
            </div>
          </div>
          <q-input v-model.number="sortOrder" filled dense type="number" min="0" label="Display order" />
          <q-input v-model="description" filled dense type="textarea" autogrow label="Description" class="span-2" />
        </div>

        <div class="q-mt-lg">
          <div class="manage-section-label q-mb-sm">Time-based pricing</div>
          <ManageRateWindows v-model="rateWindows" />
          <q-banner v-if="windowsProblem" class="bg-orange-1 text-orange-9 rounded-borders q-mt-sm" dense>
            {{ windowsProblem }}
          </q-banner>
        </div>
      </q-card-section>
      <q-card-actions align="right" class="q-pa-md">
        <q-btn flat rounded label="Cancel" color="grey-7" :disable="saving" @click="emit('update:open', false)" />
        <q-btn
          unelevated rounded color="accent" icon="save" :label="court ? 'Save court' : 'Add court'"
          :loading="saving"
          :disable="!name.trim() || price == null || !!windowsProblem"
          @click="save"
        />
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import DialogHeader from 'src/components/DialogHeader.vue';
import ManageRateWindows from 'src/components/manage/ManageRateWindows.vue';
import { parseRateWindows, sortRateWindows, validateRateWindows, type RateWindow } from 'src/utils/pricing';
import { fileUrl } from 'src/composables/useBooking';
import {
  createVenueCourt,
  updateVenueCourt,
  uploadAdminFile,
  type AdminCourt,
  type AdminSportType,
} from 'src/composables/useVenueAdmin';
import { useNotify } from 'src/composables/useNotify';

defineOptions({ name: 'ManageCourtDialog' });

const props = defineProps<{
  open: boolean;
  tenantId: string;
  court: AdminCourt | null;
  sports: AdminSportType[];
  nextSort: number;
}>();

const emit = defineEmits<{
  (e: 'update:open', value: boolean): void;
  (e: 'saved'): void;
}>();

const { notify } = useNotify();
const saving = ref(false);
const name = ref('');
const sport = ref<string | null>(null);
const surface = ref<string | null>(null);
const status = ref('active');
const price = ref<number | null>(0);
const sortOrder = ref(0);
const description = ref('');
const rateWindows = ref<RateWindow[]>([]);
const photoFile = ref<File | null>(null);

const surfaceOptions = ['Indoor', 'Outdoor', 'Hardcourt', 'Grass', 'Synthetic', 'Other']
  .map((v) => ({ label: v, value: v }));
const statusOptions = [
  { label: 'Active — customers can book', value: 'active' },
  { label: 'Maintenance — temporarily blocked', value: 'maintenance' },
  { label: 'Inactive — archived/hidden', value: 'inactive' },
];

const previewUrl = computed(() => {
  if (photoFile.value) return URL.createObjectURL(photoFile.value);
  return props.court?.photo ? fileUrl(props.court.photo) : '';
});

const windowsProblem = computed(() => validateRateWindows(rateWindows.value));

function reset() {
  name.value = props.court?.name ?? '';
  sport.value = props.court?.sport ?? null;
  surface.value = props.court?.surface ?? null;
  status.value = props.court?.status ?? 'active';
  price.value = Number(props.court?.price_per_hour ?? 0);
  sortOrder.value = Number(props.court?.sort ?? props.nextSort ?? 0);
  description.value = props.court?.description ?? '';
  rateWindows.value = parseRateWindows(props.court?.rate_windows);
  photoFile.value = null;
}

watch(() => props.open, (open) => {
  if (open) reset();
});

async function save() {
  saving.value = true;
  try {
    let photo = props.court?.photo ?? null;
    if (photoFile.value) photo = await uploadAdminFile(photoFile.value);
    const payload: Record<string, unknown> = {
      name: name.value.trim(),
      sport: sport.value,
      surface: surface.value,
      status: status.value,
      price_per_hour: Number(price.value) || 0,
      rate_windows: sortRateWindows(rateWindows.value).length
        ? sortRateWindows(rateWindows.value).map((w) => ({ start: w.start, end: w.end, rate: Math.max(0, Number(w.rate) || 0) }))
        : null,
      peak_multiplier: Number(props.court?.peak_multiplier ?? 1) || 1,
      sort: Number(sortOrder.value) || 0,
      description: description.value.trim() || null,
      photo,
    };
    if (props.court) await updateVenueCourt(props.court.id, payload);
    else await createVenueCourt(props.tenantId, payload);
    notify({ type: 'positive', message: props.court ? 'Court updated' : 'Court added' });
    emit('update:open', false);
    emit('saved');
  } catch (err) {
    console.error('court save failed', err);
    notify({ type: 'negative', message: 'Could not save court' });
  } finally {
    saving.value = false;
  }
}
</script>
