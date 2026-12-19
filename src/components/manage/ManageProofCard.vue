<template>
  <q-card class="manage-card q-mb-md">
    <q-card-section class="q-pa-md">
      <div class="row items-start no-wrap q-gutter-md">
        <img
          v-if="proof?.file"
          class="proof-thumb"
          :src="fileUrl(proof.file)"
          alt="Payment proof"
          @click="lightboxOpen = true"
        />
        <div v-else class="proof-thumb flex flex-center">
          <q-icon name="image_not_supported" color="grey-5" size="28px" />
        </div>

        <div class="col" style="min-width: 0">
          <div class="row items-center no-wrap">
            <div class="col" style="min-width: 0">
              <div class="text-subtitle2 text-weight-bold ellipsis">{{ booking.ref || 'Booking' }} · {{ booking.customer_name }}</div>
              <div class="text-caption text-grey-7 q-mt-xs">{{ schedule }}</div>
            </div>
            <div class="text-weight-bold text-accent">₱{{ money(booking.total) }}</div>
          </div>

          <div class="row q-gutter-x-md q-gutter-y-xs q-mt-sm text-caption text-grey-8">
            <span><q-icon name="person" size="14px" class="q-mr-xs" />{{ proof?.sender_name || 'No sender name' }}</span>
            <span v-if="proof?.reference_no"><q-icon name="tag" size="14px" class="q-mr-xs" />{{ proof.reference_no }}</span>
            <span v-if="proof?.sent_at"><q-icon name="schedule" size="14px" class="q-mr-xs" />{{ sentLabel }}</span>
          </div>

          <div class="row items-center q-gutter-sm q-mt-md">
            <q-btn
              unelevated rounded color="positive" icon="check" label="Approve"
              dense class="q-px-md"
              :loading="processing === 'approved'"
              :disable="!proof || processing != null"
              @click="approve"
            />
            <q-btn
              outline rounded color="negative" icon="close" label="Reject"
              dense class="q-px-md"
              :disable="!proof || processing != null"
              @click="rejectOpen = true"
            />
            <q-btn
              flat rounded color="accent" icon="visibility" label="Details"
              dense no-caps class="q-px-sm"
              :to="`/manage/bookings/${booking.id}`"
            />
          </div>
        </div>
      </div>
    </q-card-section>

    <ImageLightbox
      v-if="proof?.file"
      :src="fileUrl(proof.file)"
      :title="`Payment proof · ${booking.ref || booking.id}`"
      :open="lightboxOpen"
      @update:open="lightboxOpen = $event"
    />

    <q-dialog v-model="rejectOpen" persistent>
      <q-card class="manage-dialog-card">
        <DialogHeader title="Reject payment proof" icon="cancel" />
        <q-card-section>
          <div class="text-body2 text-grey-7 q-mb-md">
            Tell the customer what to fix. They can upload a new proof.
          </div>
          <q-input
            v-model="rejectionReason"
            type="textarea"
            filled
            autogrow
            label="Reason"
            placeholder="Example: amount does not match, reference number unreadable…"
            :rules="[(v) => !!v.trim() || 'Reason is required']"
          />
        </q-card-section>
        <q-card-actions align="right" class="q-pa-md">
          <q-btn flat rounded label="Cancel" color="grey-7" v-close-popup />
          <q-btn
            unelevated rounded label="Reject proof" color="negative" icon="close"
            :loading="processing === 'rejected'"
            :disable="!rejectionReason.trim()"
            @click="reject"
          />
        </q-card-actions>
      </q-card>
    </q-dialog>
  </q-card>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import DialogHeader from 'src/components/DialogHeader.vue';
import ImageLightbox from 'src/components/ImageLightbox.vue';
import { fileUrl, peso } from 'src/composables/useBooking';
import { reviewPaymentProof, type AdminBooking } from 'src/composables/useVenueAdmin';
import { useNotify } from 'src/composables/useNotify';
import { bookingTimeSummary } from 'src/utils/venueAdmin';

defineOptions({ name: 'ManageProofCard' });

const props = withDefaults(defineProps<{
  booking: AdminBooking;
  courtNames?: Record<string, string>;
  today?: string;
}>(), {
  courtNames: () => ({}),
  today: '',
});

const emit = defineEmits<{ (e: 'reviewed'): void }>();
const { notify } = useNotify();
const processing = ref<'approved' | 'rejected' | null>(null);
const rejectOpen = ref(false);
const rejectionReason = ref('');
const lightboxOpen = ref(false);

const proof = computed(() => {
  const rows = [...(props.booking.proofs ?? [])];
  rows.sort((a, b) => String(b.sent_at ?? '').localeCompare(String(a.sent_at ?? '')));
  return rows.find((p) => p.status === 'pending') ?? rows[0] ?? null;
});

const schedule = computed(() =>
  bookingTimeSummary(props.booking, (id) => props.courtNames[id] ?? 'Court', props.today || undefined),
);
const money = (n: number | string | null | undefined) => peso(n, 2);
const sentLabel = computed(() => {
  const value = proof.value?.sent_at;
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('en-PH', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
});

async function approve() {
  if (!proof.value) return;
  processing.value = 'approved';
  try {
    await reviewPaymentProof(proof.value.id, 'approved');
    notify({ type: 'positive', message: `${props.booking.ref ?? 'Booking'} approved and confirmed` });
    emit('reviewed');
  } catch (err) {
    console.error('proof approval failed', err);
    notify({ type: 'negative', message: 'Could not approve proof. Please try again.' });
  } finally {
    processing.value = null;
  }
}

async function reject() {
  if (!proof.value) return;
  processing.value = 'rejected';
  try {
    await reviewPaymentProof(proof.value.id, 'rejected', rejectionReason.value.trim());
    notify({ type: 'info', message: 'Proof rejected. Customer can upload again.' });
    rejectOpen.value = false;
    rejectionReason.value = '';
    emit('reviewed');
  } catch (err) {
    console.error('proof rejection failed', err);
    notify({ type: 'negative', message: 'Could not reject proof. Please try again.' });
  } finally {
    processing.value = null;
  }
}
</script>
