<template>
  <q-dialog :model-value="open" persistent @update:model-value="emit('update:open', $event)">
    <q-card class="manage-dialog-card manage-dialog-card-wide">
      <DialogHeader :title="method ? 'Edit payment method' : 'Add payment method'" icon="account_balance_wallet" />
      <q-card-section>
        <div class="row q-gutter-md items-start">
          <div class="court-cover">
            <img v-if="previewUrl" :src="previewUrl" alt="Payment QR" />
            <q-icon v-else name="qr_code_2" color="accent" size="30px" />
          </div>
          <div class="col">
            <q-file
              v-model="qrFile"
              filled dense accept="image/*"
              label="QR image (optional)"
              hint="Customers use this to pay quickly"
            >
              <template #prepend><q-icon name="qr_code" /></template>
            </q-file>
          </div>
        </div>

        <div class="form-grid q-mt-md">
          <q-input v-model="name" filled dense label="Display name *" placeholder="GCash" />
          <q-select
            v-model="type" filled dense emit-value map-options
            label="Type"
            :options="typeOptions"
          />
          <q-input v-model="accountName" filled dense label="Account name" placeholder="Juan Dela Cruz" />
          <q-input v-model="accountNumber" filled dense label="Account / mobile number" placeholder="0917 123 4567" />
          <q-input v-model.number="sortOrder" filled dense type="number" min="0" label="Display order" />
          <q-input
            v-model="instructions"
            filled dense type="textarea" autogrow
            label="Customer instructions"
            placeholder="Send exact amount and upload the receipt screenshot."
            class="span-2"
          />
        </div>
      </q-card-section>
      <q-card-actions align="right" class="q-pa-md">
        <q-btn flat rounded label="Cancel" color="grey-7" :disable="saving" @click="emit('update:open', false)" />
        <q-btn
          unelevated rounded color="accent" icon="save" :label="method ? 'Save method' : 'Add method'"
          :loading="saving"
          :disable="!name.trim()"
          @click="save"
        />
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import DialogHeader from 'src/components/DialogHeader.vue';
import { fileUrl, type BookPaymentMethod } from 'src/composables/useBooking';
import {
  createVenuePaymentMethod,
  updateVenuePaymentMethod,
  uploadAdminFile,
} from 'src/composables/useVenueAdmin';
import { useNotify } from 'src/composables/useNotify';

defineOptions({ name: 'ManagePaymentMethodDialog' });

const props = defineProps<{
  open: boolean;
  tenantId: string;
  method: BookPaymentMethod | null;
  nextSort: number;
}>();

const emit = defineEmits<{
  (e: 'update:open', value: boolean): void;
  (e: 'saved'): void;
}>();

const { notify } = useNotify();
const saving = ref(false);
const name = ref('');
const type = ref('wallet');
const accountName = ref('');
const accountNumber = ref('');
const instructions = ref('');
const sortOrder = ref(0);
const qrFile = ref<File | null>(null);

const typeOptions = [
  { label: 'E-wallet (GCash, Maya, QRPh)', value: 'wallet' },
  { label: 'Bank transfer', value: 'bank' },
  { label: 'Cash at venue', value: 'cash' },
  { label: 'Other', value: 'other' },
];

const previewUrl = computed(() => {
  if (qrFile.value) return URL.createObjectURL(qrFile.value);
  return props.method?.qr ? fileUrl(props.method.qr) : '';
});

function reset() {
  name.value = props.method?.name ?? '';
  type.value = props.method?.type ?? 'wallet';
  accountName.value = props.method?.account_name ?? '';
  accountNumber.value = props.method?.account_number ?? '';
  instructions.value = props.method?.instructions ?? '';
  sortOrder.value = Number(props.method?.sort ?? props.nextSort ?? 0);
  qrFile.value = null;
}

watch(() => props.open, (open) => {
  if (open) reset();
});

async function save() {
  saving.value = true;
  try {
    let qr = props.method?.qr ?? null;
    if (qrFile.value) qr = await uploadAdminFile(qrFile.value);
    const payload: Record<string, unknown> = {
      name: name.value.trim(),
      type: type.value,
      account_name: accountName.value.trim() || null,
      account_number: accountNumber.value.trim() || null,
      qr,
      instructions: instructions.value.trim() || null,
      sort: Number(sortOrder.value) || 0,
    };
    if (props.method) await updateVenuePaymentMethod(props.method.id, payload);
    else await createVenuePaymentMethod(props.tenantId, payload);
    notify({ type: 'positive', message: props.method ? 'Payment method updated' : 'Payment method added' });
    emit('update:open', false);
    emit('saved');
  } catch (err) {
    console.error('payment method save failed', err);
    notify({ type: 'negative', message: 'Could not save payment method' });
  } finally {
    saving.value = false;
  }
}
</script>
