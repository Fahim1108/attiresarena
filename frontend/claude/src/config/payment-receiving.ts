import { isValidBdPhone, normalizePhone } from "@/lib/validation";
import type { AdvancePolicy, ManualPaymentConfiguration } from "@/types/manual-payment";

export interface PaymentReceivingConfig {
  bkashNumber: string;
  nagadNumber: string;
  bkashAuthorized: boolean;
  nagadAuthorized: boolean;
}

/** Admin-set receiving numbers from store_settings (bkash_number / nagad_number). */
export interface AdminPaymentNumbers {
  bkashNumber?: string | null;
  nagadNumber?: string | null;
}

/**
 * Resolve one receiving number: the admin-set DB value wins when it is a
 * valid Bangladeshi mobile number; otherwise the owner-set env var is the
 * fallback; otherwise "" (no destination, fail closed). An invalid admin
 * value never blocks a valid env fallback, and an invalid env value never
 * overrides a valid admin value.
 */
export function resolveReceivingNumber(
  adminValue: string | null | undefined,
  envValue: string | null | undefined,
): string {
  const admin = normalizePhone((adminValue ?? "").trim());
  if (isValidBdPhone(admin)) return admin;
  const env = normalizePhone((envValue ?? "").trim());
  return isValidBdPhone(env) ? env : "";
}

function resolvedNumbers(admin?: AdminPaymentNumbers): { bkash: string; nagad: string } {
  return {
    bkash: resolveReceivingNumber(admin?.bkashNumber, process.env.MANUAL_PAYMENT_BKASH_NUMBER),
    nagad: resolveReceivingNumber(admin?.nagadNumber, process.env.MANUAL_PAYMENT_NAGAD_NUMBER),
  };
}

/**
 * Receiving details for the isolated Preview / design-review adapter.
 * Numbers resolve admin DB setting first, then the owner-set env vars
 * (MANUAL_PAYMENT_BKASH_NUMBER / MANUAL_PAYMENT_NAGAD_NUMBER) — the same
 * resolution production collects from. No receiving number is hardcoded
 * in code. With no valid numbers, the preview shows no destinations
 * ("Awaiting account authorisation"). Collection is NEVER enabled from
 * this config (available: false): the preview only displays what
 * production would show; placing an order still goes through the
 * production path.
 */
export function previewReceivingConfiguration(admin?: AdminPaymentNumbers): PaymentReceivingConfig {
  const { bkash, nagad } = resolvedNumbers(admin);
  return {
    bkashNumber: bkash,
    nagadNumber: nagad,
    bkashAuthorized: isValidBdPhone(bkash),
    nagadAuthorized: isValidBdPhone(nagad),
  };
}

export function previewPaymentConfiguration(receiving = previewReceivingConfiguration()): ManualPaymentConfiguration {
  const destinations: ManualPaymentConfiguration["destinations"] = [];
  if (receiving.bkashAuthorized && isValidBdPhone(normalizePhone(receiving.bkashNumber))) destinations.push({ provider: "bkash", recipientNumber: normalizePhone(receiving.bkashNumber), accountType: "personal", transferInstructions: "" });
  if (receiving.nagadAuthorized && isValidBdPhone(normalizePhone(receiving.nagadNumber))) destinations.push({ provider: "nagad", recipientNumber: normalizePhone(receiving.nagadNumber), accountType: "personal", transferInstructions: "" });
  // Recipient approval is NOT an authorization to collect, persist or verify.
  return { available: false, destinations, policy: { insideBarishalCityMinor: 5000, outsideBarishalCityMinor: 14000, credit: "against-order-total" } };
}

/**
 * Production collection. Receiving numbers come from the admin panel
 * (store_settings bkash_number / nagad_number, edited in Settings →
 * Store settings → Payment & WhatsApp Numbers), falling back to the
 * owner-set env vars only when the DB value is missing or invalid. A
 * provider is collectable only when its resolved number is a valid
 * Bangladeshi mobile number; with no valid numbers, collection stays
 * off and no order can be placed (fail closed).
 */
export function productionPaymentConfiguration(
  policy: AdvancePolicy,
  admin?: AdminPaymentNumbers,
): ManualPaymentConfiguration {
  const destinations: ManualPaymentConfiguration["destinations"] = [];
  const { bkash, nagad } = resolvedNumbers(admin);
  if (isValidBdPhone(bkash)) destinations.push({ provider: "bkash", recipientNumber: bkash, accountType: "personal", transferInstructions: "" });
  if (isValidBdPhone(nagad)) destinations.push({ provider: "nagad", recipientNumber: nagad, accountType: "personal", transferInstructions: "" });
  return { available: destinations.length > 0, destinations, policy };
}
