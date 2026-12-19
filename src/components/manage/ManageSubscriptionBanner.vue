<template>
  <div v-if="notice" class="subscription-banner-shell">
    <div :class="['subscription-banner', `subscription-banner-${notice.severity}`]" role="status">
      <q-icon :name="notice.icon" size="21px" class="subscription-icon" />
      <div class="col" style="min-width: 0">
        <div class="subscription-title">{{ notice.title }}</div>
        <div class="subscription-message">{{ message }}</div>
      </div>
      <q-btn
        flat dense no-caps rounded
        class="subscription-action"
        label="Billing"
        to="/manage/settings?tab=billing"
        aria-label="Open venue billing details"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import {
  venueSubscriptionNotice,
  type VenueSubscriptionLike,
} from 'src/utils/venueAdmin';

const props = withDefaults(defineProps<{
  venue?: VenueSubscriptionLike | null;
  canManage?: boolean;
}>(), {
  venue: null,
  canManage: false,
});

const notice = computed(() => venueSubscriptionNotice(props.venue));
const message = computed(() => {
  if (!notice.value) return '';
  if (notice.value.kind === 'suspended' || notice.value.kind === 'cancelled' || notice.value.kind === 'grace-ended') {
    return props.canManage
      ? notice.value.message
      : `${notice.value.message} Ask the venue owner or manager to contact Zyberlab.`;
  }
  return notice.value.message;
});
</script>
