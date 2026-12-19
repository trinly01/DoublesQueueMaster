<template>
  <q-dialog :model-value="open" persistent @update:model-value="emit('update:open', $event)">
    <q-card class="manage-dialog-card">
      <DialogHeader :title="closure ? 'Edit blocked time' : 'Block court time'" icon="event_busy" />
      <q-card-section>
        <q-select
          v-model="courtId" filled dense emit-value map-options
          label="Where"
          :options="courtOptions"
        />
        <div class="form-grid q-mt-sm">
          <q-input v-model="dateStart" filled dense type="date" label="Start date *" />
          <q-input v-model="dateEnd" filled dense type="date" label="End date *" />
        </div>
        <q-toggle v-model="allDay" label="All day" color="accent" class="q-mt-sm" />
        <div v-if="!allDay" class="form-grid q-mt-sm">
          <q-input v-model="startTime" filled dense type="time" label="Start time" />
          <q-input v-model="endTime" filled dense type="time" label="End time" />
        </div>
        <q-input
          v-model="reason"
          filled dense type="textarea" autogrow
          label="Reason"
          placeholder="Maintenance, private event, holiday…"
          class="q-mt-sm"
        />
        <q-banner v-if="problem" class="bg-orange-1 text-orange-9 rounded-borders q-mt-md" dense>
          {{ problem }}
        </q-banner>
      </q-card-section>
      <q-card-actions align="right" class="q-pa-md">
        <q-btn flat rounded label="Cancel" color="grey-7" :disable="saving" @click="emit('update:open', false)" />
        <q-btn
          unelevated rounded color="accent" icon="event_busy" :label="closure ? 'Save closure' : 'Block time'"
          :loading="saving"
          :disable="!!problem"
          @click="save"
        />
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import DialogHeader from 'src/components/DialogHeader.vue';
import { todayStr, type BookClosure } from 'src/composables/useBooking';
import {
  createVenueClosure,
  updateVenueClosure,
  type AdminCourt,
} from 'src/composables/useVenueAdmin';
import { useNotify } from 'src/composables/useNotify';
import { minutesOf } from 'src/utils/venueAdmin';

defineOptions({ name: 'ManageClosureDialog' });

const props = defineProps<{
  open: boolean;
  tenantId: string;
  closure: BookClosure | null;
  courts: AdminCourt[];
}>();

const emit = defineEmits<{
  (e: 'update:open', value: boolean): void;
  (e: 'saved'): void;
}>();

const { notify } = useNotify();
const saving = ref(false);
const courtId = ref<string | null>(null);
const dateStart = ref(todayStr());
const dateEnd = ref(todayStr());
const allDay = ref(true);
const startTime = ref('09:00');
const endTime = ref('10:00');
const reason = ref('');

const courtOptions = computed(() => [
  { label: 'Whole venue', value: null },
  ...props.courts.map((c) => ({ label: c.name, value: c.id })),
]);

const problem = computed(() => {
  if (!dateStart.value || !dateEnd.value) return 'Choose start and end dates.';
  if (dateEnd.value < dateStart.value) return 'End date cannot be before start date.';
  if (!allDay.value && (!startTime.value || !endTime.value)) return 'Choose start and end times.';
  if (!allDay.value && minutesOf(endTime.value) <= minutesOf(startTime.value)) return 'End time must be after start time.';
  return '';
});

function timeWithSeconds(value: string): string {
  return value.length === 5 ? `${value}:00` : value;
}

function reset() {
  courtId.value = props.closure?.court ?? null;
  dateStart.value = props.closure?.date_start ?? props.closure?.date ?? todayStr();
  dateEnd.value = props.closure?.date_end ?? props.closure?.date ?? dateStart.value;
  allDay.value = props.closure?.all_day ?? true;
  startTime.value = props.closure?.start_time?.slice(0, 5) ?? '09:00';
  endTime.value = props.closure?.end_time?.slice(0, 5) ?? '10:00';
  reason.value = props.closure?.reason ?? '';
}

watch(() => props.open, (open) => {
  if (open) reset();
});

async function save() {
  if (problem.value) return;
  saving.value = true;
  try {
    const payload: Record<string, unknown> = {
      court: courtId.value,
      date: null,
      date_start: dateStart.value,
      date_end: dateEnd.value,
      all_day: allDay.value,
      start_time: allDay.value ? null : timeWithSeconds(startTime.value),
      end_time: allDay.value ? null : timeWithSeconds(endTime.value),
      reason: reason.value.trim() || null,
    };
    if (props.closure) await updateVenueClosure(props.closure.id, payload);
    else await createVenueClosure(props.tenantId, payload);
    notify({ type: 'positive', message: props.closure ? 'Closure updated' : 'Time blocked' });
    emit('update:open', false);
    emit('saved');
  } catch (err) {
    console.error('closure save failed', err);
    notify({ type: 'negative', message: 'Could not save closure' });
  } finally {
    saving.value = false;
  }
}
</script>
