<template>
  <q-card class="manage-card trend-card q-mb-lg">
    <q-card-section class="q-pa-md">
      <div class="row items-start trend-header q-mb-sm">
        <div class="col" style="min-width: 0">
          <div class="manage-section-label">Trends · last 14 days</div>
          <div class="text-caption trend-subtitle q-mt-xs">Bookings by play date · revenue by payment date</div>
        </div>
        <div class="trend-total">
          <div class="trend-total-value">{{ totalBookings }}</div>
          <div class="trend-total-label">bookings</div>
        </div>
        <div class="trend-total">
          <div class="trend-total-value">₱{{ money(totalRevenue) }}</div>
          <div class="trend-total-label">revenue</div>
        </div>
      </div>

      <div v-if="loading && !points.length" class="trend-loading">
        <q-spinner-dots color="accent" size="30px" />
        <span class="q-ml-sm">Loading trends…</span>
      </div>

      <div v-else-if="error" class="trend-error">
        <q-icon name="insights" size="28px" color="grey-5" />
        <div class="col" style="min-width: 0">
          <div class="text-weight-bold">Trends unavailable</div>
          <div class="text-caption text-grey-7">Daily operations still work — retry when the connection is stable.</div>
        </div>
        <q-btn flat dense rounded no-caps color="accent" label="Retry" @click="emit('retry')" />
      </div>

      <template v-else>
        <div
          ref="chartRef"
          class="trend-chart"
          role="img"
          aria-label="Fourteen day bookings and revenue trend chart"
        />
        <div v-if="!hasActivity" class="trend-empty">
          No bookings or paid revenue in this period yet.
        </div>
      </template>
    </q-card-section>
  </q-card>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import * as echarts from 'echarts/core';
import { BarChart, LineChart } from 'echarts/charts';
import {
  GridComponent,
  LegendComponent,
  TooltipComponent,
} from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import { peso } from 'src/composables/useBooking';
import type { VenueTrendDay } from 'src/utils/venueAdmin';

echarts.use([
  BarChart,
  LineChart,
  CanvasRenderer,
  GridComponent,
  LegendComponent,
  TooltipComponent,
]);

const props = withDefaults(defineProps<{
  points?: VenueTrendDay[];
  loading?: boolean;
  error?: boolean;
}>(), {
  points: () => [],
  loading: false,
  error: false,
});
const emit = defineEmits<{ (e: 'retry'): void }>();

const chartRef = ref<HTMLDivElement | null>(null);
let chartInstance: echarts.ECharts | null = null;
let renderFrame = 0;

const totalBookings = computed(() =>
  props.points.reduce((sum, point) => sum + point.bookings, 0),
);
const totalRevenue = computed(() =>
  Math.round(props.points.reduce((sum, point) => sum + point.revenue, 0) * 100) / 100,
);
const hasActivity = computed(() =>
  props.points.some((point) => point.bookings > 0 || point.revenue > 0),
);
const money = (n: number) => peso(n, 0);

function compactPeso(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1000) {
    const thousands = value / 1000;
    return `₱${thousands.toFixed(abs >= 10000 ? 0 : 1).replace(/\.0$/, '')}k`;
  }
  return `₱${Math.round(value)}`;
}

interface TooltipRow {
  axisValue?: string;
  marker?: string;
  seriesName?: string;
  value?: unknown;
}

function numericTooltipValue(value: unknown): number {
  if (typeof value === 'number') return value;
  if (Array.isArray(value)) return Number(value[1]) || 0;
  return Number(value) || 0;
}

function formatTooltip(params: unknown): string {
  const rows = (Array.isArray(params) ? params : [params]) as TooltipRow[];
  const title = rows[0]?.axisValue ?? '';
  const lines = rows.map((row) => {
    const value = numericTooltipValue(row.value);
    const formatted = row.seriesName === 'Revenue' ? `₱${peso(value, 0)}` : `${value}`;
    return `<div style="margin-top:3px">${row.marker ?? ''}${row.seriesName ?? ''}: <b>${formatted}</b></div>`;
  }).join('');
  return `<div style="font-weight:700">${title}</div>${lines}`;
}

function disposeChart() {
  chartInstance?.dispose();
  chartInstance = null;
}

function renderChart() {
  const el = chartRef.value;
  if (!el) {
    disposeChart();
    return;
  }
  if (chartInstance && chartInstance.getDom() !== el) disposeChart();
  if (!chartInstance) chartInstance = echarts.init(el);

  chartInstance.setOption({
    animationDuration: 260,
    legend: {
      top: 0,
      right: 0,
      itemWidth: 10,
      itemHeight: 8,
      icon: 'roundRect',
      textStyle: { color: '#555164', fontSize: 11, fontWeight: 600 },
    },
    grid: { left: 4, right: 4, top: 34, bottom: 2, containLabel: true },
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      confine: true,
      formatter: formatTooltip,
    },
    xAxis: {
      type: 'category',
      data: props.points.map((point) => point.label),
      boundaryGap: true,
      axisTick: { alignWithLabel: true },
      axisLine: { lineStyle: { color: '#d8d3e3' } },
      axisLabel: { color: '#625c70', fontSize: 10, interval: 1, rotate: 35 },
    },
    yAxis: [
      {
        type: 'value',
        minInterval: 1,
        axisLabel: { color: '#625c70', fontSize: 10 },
        splitLine: { lineStyle: { color: '#eee9f5' } },
      },
      {
        type: 'value',
        minInterval: 1,
        axisLabel: { color: '#625c70', fontSize: 10, formatter: compactPeso },
        splitLine: { show: false },
      },
    ],
    series: [
      {
        name: 'Bookings',
        type: 'bar',
        data: props.points.map((point) => point.bookings),
        barMaxWidth: 13,
        itemStyle: { color: '#8b5cf6', borderRadius: [4, 4, 0, 0] },
      },
      {
        name: 'Revenue',
        type: 'line',
        yAxisIndex: 1,
        data: props.points.map((point) => point.revenue),
        smooth: 0.35,
        symbol: 'circle',
        symbolSize: 5,
        lineStyle: { color: '#0e9f6e', width: 2.4 },
        itemStyle: { color: '#0e9f6e' },
        areaStyle: { color: 'rgba(14,159,110,0.10)' },
      },
    ],
  }, true);
}

function scheduleRender() {
  if (renderFrame) window.cancelAnimationFrame(renderFrame);
  renderFrame = window.requestAnimationFrame(renderChart);
}

function resizeChart() {
  chartInstance?.resize();
}

watch(
  () => [props.points, props.loading, props.error] as const,
  async () => {
    await nextTick();
    scheduleRender();
  },
  { deep: true },
);

onMounted(async () => {
  await nextTick();
  scheduleRender();
  window.addEventListener('resize', resizeChart, { passive: true });
});

onBeforeUnmount(() => {
  if (renderFrame) window.cancelAnimationFrame(renderFrame);
  window.removeEventListener('resize', resizeChart);
  disposeChart();
});
</script>
