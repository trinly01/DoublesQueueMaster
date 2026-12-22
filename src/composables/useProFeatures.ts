import { computed } from 'vue';
import { PlayerProfile } from 'src/services/playerProfile';

/** 30-day pro window shared by every pro-gated surface. */
export const PRO_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * Pure pro check: a payment within the rolling 30-day window.
 * Never-paid users are simply not pro. Used per-coach for verified badges
 * (where the subject is not the current user) — same rule the analytics
 * paywall applies to the current user.
 */
export function isProActive(lastPayment: string | null | undefined, now = Date.now()): boolean {
  if (!lastPayment) return false;
  const paidAt = new Date(lastPayment).getTime();
  if (Number.isNaN(paidAt)) return false;
  return now - paidAt < PRO_WINDOW_MS;
}

/**
 * Shared logic for Pro feature gating (blur/mask/paywall).
 *
 * - `isPaymentExpired`: true when the user has a `last_payment` older than
 *   30 days. No payment record = free access (false).
 * - `maskNum`: replaces a number with asterisks of the same digit count.
 * - `maskText`: replaces a string with asterisks of the same length.
 */
export function useProFeatures() {
  const isPaymentExpired = computed(() => {
    const lastPayment = PlayerProfile.state.lastPayment;
    if (!lastPayment) return false;
    const lastDate = new Date(lastPayment).getTime();
    const oneMonthAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;
    return lastDate < oneMonthAgo;
  });

  const maskNum = (n: number | undefined, masked: boolean | undefined): string =>
    masked ? '*'.repeat(String(n ?? 0).length) : String(n ?? 0);

  const maskText = (text: string | undefined, masked: boolean | undefined): string =>
    masked ? (text ?? '').replace(/./g, '*') : (text ?? '');

  return {
    isPaymentExpired,
    maskNum,
    maskText,
  };
}
