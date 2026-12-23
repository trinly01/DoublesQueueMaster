<template>
  <div>
    <div class="text-body2 text-grey-8 q-mb-md">
      Charge different hourly rates at different times of day — for example cheaper off-peak
      mornings or prime-time evenings. A slot is priced by its <b>start time</b>; times outside
      the windows use each court's standard rate. An end time before the start time runs
      past midnight — useful for late-night prime time.
    </div>

    <div v-if="!windows.length" class="rw-empty q-mb-md">
      <q-icon name="check_circle" color="positive" size="18px" class="q-mr-sm" />
      Flat pricing — every hour uses each court's standard rate.
    </div>

    <div v-for="(w, i) in windows" :key="i" class="rw-row">
      <q-select
        :model-value="w.start"
        filled dense emit-value map-options
        label="Start"
        class="rw-time"
        :options="startOptions(i)"
        :disable="disabled"
        @update:model-value="(v: string) => patch(i, { start: v })"
      />
      <q-select
        :model-value="w.end"
        filled dense emit-value map-options
        label="End"
        class="rw-time"
        :options="endOptions(i)"
        :disable="disabled"
        @update:model-value="(v: string) => patch(i, { end: v })"
      />
      <q-input
        :model-value="w.rate"
        filled dense type="number" min="0" step="10"
        label="Rate/hr"
        class="rw-rate"
        prefix="₱"
        :disable="disabled"
        @update:model-value="(v: string | number | null) => patch(i, { rate: Number(v) })"
      />
      <q-btn
        flat dense round type="button" icon="close" color="grey-6" class="rw-remove"
        aria-label="Remove window"
        :disable="disabled"
        @click="remove(i)"
      />
    </div>

    <q-btn
      outline rounded dense type="button" color="accent" icon="add" label="Add rate window"
      class="q-mt-sm"
      :disable="disabled"
      @click="add"
    />

    <div v-if="windows.length" class="rw-preview q-mt-md">
      <div
        v-for="(w, i) in sorted"
        :key="`p-${i}`"
        class="rw-preview-chip"
      >
        {{ fmtTime(w.start) }} – {{ fmtTime(w.end) }} · <b>₱{{ w.rate }}/hr</b>
      </div>
      <div class="rw-preview-fallback">All other times — the court's standard rate</div>
      <div v-if="hasOvernight" class="rw-preview-overnight">
        End times before start times run past midnight into the next day.
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { fmtTime } from 'src/utils/venueAdmin';
import { hmToMinutes, minutesToHm, sortRateWindows, type RateWindow } from 'src/utils/pricing';

defineOptions({ name: 'ManageRateWindows' });

const props = defineProps<{
  modelValue: RateWindow[];
  disabled?: boolean;
}>();
const emit = defineEmits<{ 'update:modelValue': [value: RateWindow[]] }>();

const windows = computed(() => props.modelValue ?? []);
const sorted = computed(() => sortRateWindows(windows.value));
const hasOvernight = computed(() =>
  windows.value.some((w) => {
    const start = hmToMinutes(w.start);
    const end = hmToMinutes(w.end);
    return start != null && end != null && end < start;
  }),
);

// 30-minute grid across the whole day — fine enough for peak/off-peak splits
// and always aligned to the 15/30/60-minute slot grids venues actually use.
const allTimes = computed(() => {
  const out: { label: string; value: string }[] = [];
  for (let m = 0; m < 24 * 60; m += 30) {
    const hm = minutesToHm(m);
    out.push({ label: fmtTime(hm), value: hm });
  }
  return out;
});

// end before start is deliberate — it means the window wraps midnight — so
// the only invalid pairing is end exactly equal to start (a zero-length window)
function startOptions(i: number) {
  const end = hmToMinutes(windows.value[i]?.end);
  return allTimes.value.filter((o) => end == null || hmToMinutes(o.value)! !== end);
}
function endOptions(i: number) {
  const start = hmToMinutes(windows.value[i]?.start);
  return allTimes.value.filter((o) => start == null || hmToMinutes(o.value)! !== start);
}

function patch(i: number, change: Partial<RateWindow>) {
  const next = windows.value.map((w, j) => (j === i ? { ...w, ...change } : w));
  emit('update:modelValue', next);
}

function remove(i: number) {
  emit('update:modelValue', windows.value.filter((_, j) => j !== i));
}

function add() {
  // suggest the hour after the last window ends (or 06:00–12:00 for the first)
  const last = sorted.value[sorted.value.length - 1];
  const startMin = last ? hmToMinutes(last.end) ?? 6 * 60 : 6 * 60;
  const endMin = Math.min(startMin + 6 * 60, 23 * 60 + 30);
  emit('update:modelValue', [
    ...windows.value,
    { start: minutesToHm(startMin), end: minutesToHm(endMin), rate: 0 },
  ]);
}
</script>

<style scoped lang="scss">
.rw-empty {
  display: flex;
  align-items: center;
  color: var(--q-grey-7, #616161);
  font-size: 13px;
  background: #f4f6f2;
  border: 1px solid #e2e6dc;
  border-radius: 10px;
  padding: 10px 12px;
}
.rw-row {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin-bottom: 8px;
}
.rw-time {
  flex: 1 1 0;
  min-width: 0;
}
.rw-rate {
  flex: 0.8 1 0;
  min-width: 0;
}
.rw-remove {
  margin-top: 6px;
}
.rw-preview {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
}
.rw-preview-chip {
  font-size: 12px;
  color: #3d4238;
  background: #f0f4e8;
  border: 1px solid #dde5cc;
  border-radius: 999px;
  padding: 4px 10px;
}
.rw-preview-fallback {
  font-size: 12px;
  color: #757575;
  padding: 4px 2px;
}
</style>
