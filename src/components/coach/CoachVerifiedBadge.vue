<template>
  <span class="coach-verified-badge" :class="{ 'coach-verified-badge--compact': compact }">
    <q-icon name="verified" size="14px" color="blue-7" />
    <span v-if="!compact" class="coach-verified-text">Verified</span>
    <q-tooltip>Verified — active DinkMatch Pro coach</q-tooltip>
  </span>
</template>

<script setup lang="ts">
defineOptions({ name: 'CoachVerifiedBadge' });
defineProps<{ compact?: boolean }>();
</script>

<style lang="scss" scoped>
.coach-verified-badge {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 2px 8px;
  border-radius: 999px;
  background: #eff6ff;
  border: 1px solid #bfdbfe;
  line-height: 1.4;
}

.coach-verified-badge--compact {
  padding: 2px 4px;
  border: none;
  background: transparent;
}

.coach-verified-text {
  font-size: 11px;
  font-weight: 700;
  color: #1d4ed8;
}
</style>
