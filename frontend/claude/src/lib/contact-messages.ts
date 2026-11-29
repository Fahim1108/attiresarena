import "server-only";

import { footer } from "@/config";
import { contactRpcConfiguration } from "@/lib/checkout/config";
import {
  sendSmtpMail,
  smtpSecretSchema,
  type SmtpMailMessage,
  type SmtpTransportFactory,
} from "@/lib/admin/smtp";
import { applyFooterOverride, getStorefrontContent } from "@/lib/store-settings";
import { isValidEmail } from "@/lib/validation";
import type { CheckoutRpc } from "@/lib/checkout/service";
import type { ActionResult } from "@/types";

/* ------------------------------------------------------------------ */
/* Contact messages (storefront "Send a message" form).                */
/*                                                                     */
/* HISTORY: the form was never implemented — submitContactForm         */
/* delegated to unavailableServices and always returned               */
/* not_connected, so no message was ever saved or emailed. This module */
/* is the missing back end (migration 20261129000100): the message is  */
/* stored first via the service-role RPC, then emailed to the store's  */
/* contact address with the stored SMTP settings. A message is never   */
/* silently lost: if email is unavailable, the stored message still    */
/* counts as received and the form says so honestly, pointing the      */
/* customer at the direct email address on the contact page.           */
/*                                                                     */
/* SECRET HANDLING: the SMTP credentials are read only through the     */
/* service-role RPC admin_get_smtp_secret_for_server (same idiom as    */
/* the Telegram order notice), never through the staff RPC, never      */
/* logged, never included in an action result. The public form has no  */
/* staff session, so the server key is the only credential that can    */
/* read them.                                                          */
/* ------------------------------------------------------------------ */

export const CONTACT_SUBJECTS = [
  "Order support",
  "Returns & exchange",
  "Product question",
  "Wholesale",
  "Other",
] as const;

export type ContactSubject = (typeof CONTACT_SUBJECTS)[number];

export interface ContactMessageInput {
  name: string;
  email: string;
  phone?: string;
  subject: string;
  message: string;
}

const MAX_NAME_LENGTH = 100;
const MAX_EMAIL_LENGTH = 254;
const MAX_PHONE_LENGTH = 30;
const MAX_MESSAGE_LENGTH = 5000;

/** Validation mirrors the CHECKs in migration 20261129000100 exactly. */
export function validateContactMessage(input: {
  name: unknown;
  email: unknown;
  phone?: unknown;
  subject: unknown;
  message: unknown;
}):
  | { ok: true; value: ContactMessageInput }
  | { ok: false; error: string } {
  const name = typeof input.name === "string" ? input.name.trim() : "";
  const email = typeof input.email === "string" ? input.email.trim() : "";
  const phone = typeof input.phone === "string" ? input.phone.trim() : "";
  const subject = typeof input.subject === "string" ? input.subject : "";
  const message = typeof input.message === "string" ? input.message.trim() : "";
  if (name.length < 2 || name.length > MAX_NAME_LENGTH) {
    return { ok: false, error: "Enter your name" };
  }
  if (!isValidEmail(email) || email.length > MAX_EMAIL_LENGTH) {
    return { ok: false, error: "Enter a valid email" };
  }
  if (phone.length > MAX_PHONE_LENGTH) {
    return { ok: false, error: "Enter a valid phone number" };
  }
  if (!(CONTACT_SUBJECTS as readonly string[]).includes(subject)) {
    return { ok: false, error: "Choose a subject" };
  }
  if (message.length < 10 || message.length > MAX_MESSAGE_LENGTH) {
    return { ok: false, error: "Please write at least 10 characters" };
  }
  return {
    ok: true,
    value: { name, email, phone: phone || undefined, subject, message },
  };
}

/** The email the owner receives. Reply-To is the customer, so Reply in the inbox answers them. */
export function buildContactEmailMessage(input: {
  to: string;
  fromAddress: string;
  name: string;
  email: string;
  phone?: string;
  subject: string;
  message: string;
}): SmtpMailMessage {
  return {
    from: input.fromAddress,
    to: input.to,
    subject: `Contact: ${input.subject} — ${input.name}`,
    text: [
      "New contact message from Attires Arena.",
      "",
      `Name: ${input.name}`,
      `Email: ${input.email}`,
      `Phone: ${input.phone ?? "—"}`,
      `Subject: ${input.subject}`,
      "",
      input.message,
    ].join("\n"),
    replyTo: input.email,
  };
}

/** The store's contact address: admin-saved contact_email, else the static footer address. */
export async function resolveContactEmail(): Promise<string> {
  try {
    const content = await getStorefrontContent();
    return applyFooterOverride(footer, content?.settings ?? null).contact.email;
  } catch {
    return footer.contact.email;
  }
}

/** Service-role RPC caller (same shape as rpcFor in services/checkout). */
function defaultRpc(): CheckoutRpc | null {
  const config = contactRpcConfiguration();
  if (!config) return null;
  return async <T,>(name: string, args: Record<string, unknown>) => {
    try {
      const response = await fetch(`${config.url}/rest/v1/rpc/${name}`, {
        method: "POST",
        headers: {
          apikey: config.serviceKey,
          ...(config.serviceKey.startsWith("eyJ")
            ? { Authorization: `Bearer ${config.serviceKey}` }
            : {}),
          "Content-Type": "application/json",
        },
        body: JSON.stringify(args),
        cache: "no-store",
        signal: AbortSignal.timeout(15000),
      });
      const body: unknown = await response.json().catch(() => null);
      if (response.ok) return { ok: true, data: body as T };
      const code =
        body && typeof body === "object" && "code" in body && typeof body.code === "string"
          ? body.code
          : "unknown";
      return { ok: false, code };
    } catch {
      return { ok: false, code: "network" };
    }
  };
}

export interface SubmitContactMessageDeps {
  /** Injected in tests; otherwise built from contactRpcConfiguration(). Null simulates a missing server credential. */
  rpc?: CheckoutRpc | null;
  /** Injected in tests; otherwise the live recipient is resolved from settings. */
  recipientEmail?: string;
  transportFactory?: SmtpTransportFactory;
}

const RECEIVED_MESSAGE = "Thanks — your message has been received. We'll reply within one working day.";

/**
 * Store the message, then email it to the store. Never throws and never
 * fails silently: every outcome is an ActionResult with a message the
 * form can show. The email step failing never discards the message —
 * it is already stored, and the success notice points the customer at
 * the direct email address as well.
 */
export async function submitContactMessage(
  input: ContactMessageInput,
  deps: SubmitContactMessageDeps = {},
): Promise<ActionResult> {
  const validated = validateContactMessage(input);
  if (!validated.ok) {
    return { ok: false, reason: "validation", message: validated.error };
  }
  const value = validated.value;
  const recipientEmail = deps.recipientEmail ?? (await resolveContactEmail());

  const rpc = deps.rpc !== undefined ? deps.rpc : defaultRpc();
  if (!rpc) {
    return {
      ok: false,
      reason: "error",
      message: `Your message could not be sent right now. Please email us directly at ${recipientEmail}.`,
    };
  }
  const stored = await rpc<{ id: string }>("submit_contact_message", {
    p_name: value.name,
    p_email: value.email,
    p_phone: value.phone ?? null,
    p_subject: value.subject,
    p_message: value.message,
  });
  if (!stored.ok) {
    if (stored.code === "CM002") {
      return {
        ok: false,
        reason: "validation",
        message: "You've sent several messages recently. Please wait a bit before sending another.",
      };
    }
    if (stored.code === "CM001") {
      return { ok: false, reason: "validation", message: "Check the form and try again." };
    }
    return {
      ok: false,
      reason: "error",
      message: `Your message could not be sent right now. Please email us directly at ${recipientEmail}.`,
    };
  }
  const messageId = stored.data?.id;
  if (typeof messageId !== "string" || messageId === "") {
    return {
      ok: false,
      reason: "error",
      message: `Your message could not be sent right now. Please email us directly at ${recipientEmail}.`,
    };
  }

  // Email is best-effort on top of the stored message: when SMTP is not
  // configured, disabled, or the send fails, the message is still
  // received — the notice says so and points at the direct address.
  const emailed = await tryEmailContactMessage(rpc, messageId, recipientEmail, value, deps.transportFactory);
  if (!emailed) {
    return {
      ok: true,
      data: undefined,
      message: `${RECEIVED_MESSAGE} You can also email us directly at ${recipientEmail}.`,
    };
  }
  return { ok: true, data: undefined, message: "Thanks — we'll reply within one working day." };
}

async function tryEmailContactMessage(
  rpc: CheckoutRpc,
  messageId: string,
  recipientEmail: string,
  value: ContactMessageInput,
  transportFactory?: SmtpTransportFactory,
): Promise<boolean> {
  const secretResult = await rpc<unknown>("admin_get_smtp_secret_for_server", {
    p_message_id: messageId,
  });
  if (!secretResult.ok) return false;
  const secret = smtpSecretSchema.safeParse(secretResult.data);
  if (!secret.success) return false;
  const sent = await sendSmtpMail({
    secret: secret.data,
    message: buildContactEmailMessage({
      to: recipientEmail,
      fromAddress: secret.data.from_address,
      ...value,
    }),
    transportFactory,
  });
  if (!sent.ok) return false;
  // Best-effort bookkeeping; a failed mark never changes the outcome.
  await rpc("mark_contact_message_emailed", { p_message_id: messageId }).catch(() => null);
  return true;
}
