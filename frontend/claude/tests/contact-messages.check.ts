import { describe, expect, it, vi } from "vitest";
import {
  buildContactEmailMessage,
  submitContactMessage,
  validateContactMessage,
} from "../src/lib/contact-messages";
import type { CheckoutRpc } from "../src/lib/checkout/service";
import type { SmtpMailMessage, SmtpSecret } from "../src/lib/admin/smtp";

/* Fake credentials are test fixtures only; they are never real secrets. */
const FAKE_SECRET: SmtpSecret = {
  host: "smtp.example.invalid",
  port: 465,
  secure: true,
  username: "mailbox@example.invalid",
  password: "fake-password",
  from_address: "hello@example.invalid",
};

const RECIPIENT = "attiresarena664@gmail.com";

const VALID_INPUT = {
  name: "Firoj Ahamed Fahim",
  email: "ahmadwatches12@gmail.com",
  phone: "",
  subject: "Returns & exchange",
  message: "hello test message",
};

function stubRpc(handlers: Record<string, (args: Record<string, unknown>) => unknown>): {
  rpc: CheckoutRpc;
  calls: { name: string; args: Record<string, unknown> }[];
} {
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  const rpc = (async <T,>(name: string, args: Record<string, unknown>) => {
    calls.push({ name, args });
    const handler = handlers[name];
    if (!handler) return { ok: false, code: "unknown" };
    return { ok: true, data: handler(args) as T };
  }) as CheckoutRpc;
  return { rpc, calls };
}

describe("validateContactMessage", () => {
  it("accepts Fahim's test values, trimming whitespace", () => {
    expect(validateContactMessage({ ...VALID_INPUT, name: "  Firoj Ahamed Fahim  " })).toEqual({
      ok: true,
      value: { ...VALID_INPUT, phone: undefined },
    });
  });

  it("rejects a short name, a bad email, and a short message", () => {
    expect(validateContactMessage({ ...VALID_INPUT, name: "F" }).ok).toBe(false);
    expect(validateContactMessage({ ...VALID_INPUT, email: "not-an-email" }).ok).toBe(false);
    expect(validateContactMessage({ ...VALID_INPUT, message: "hi" }).ok).toBe(false);
  });

  it("rejects a subject outside the allowlist and an overlong message", () => {
    expect(validateContactMessage({ ...VALID_INPUT, subject: "Spam" }).ok).toBe(false);
    expect(validateContactMessage({ ...VALID_INPUT, message: "x".repeat(5001) }).ok).toBe(false);
  });
});

describe("buildContactEmailMessage", () => {
  it("addresses the store, subjects by topic and name, and reply-tos the customer", () => {
    const message = buildContactEmailMessage({
      to: RECIPIENT,
      fromAddress: FAKE_SECRET.from_address,
      name: "Firoj Ahamed Fahim",
      email: "ahmadwatches12@gmail.com",
      phone: "01886456664",
      subject: "Returns & exchange",
      message: "hello test message",
    });
    expect(message.to).toBe(RECIPIENT);
    expect(message.subject).toBe("Contact: Returns & exchange — Firoj Ahamed Fahim");
    expect(message.replyTo).toBe("ahmadwatches12@gmail.com");
    expect(message.text).toContain("hello test message");
    expect(message.text).toContain("01886456664");
  });
});

describe("submitContactMessage", () => {
  it("stores the message, emails the store, and marks it emailed", async () => {
    const sent: SmtpMailMessage[] = [];
    const { rpc, calls } = stubRpc({
      submit_contact_message: () => ({ id: "00000000-0000-0000-0000-000000000001" }),
      admin_get_smtp_secret_for_server: () => FAKE_SECRET,
      mark_contact_message_emailed: () => null,
    });
    const result = await submitContactMessage(VALID_INPUT, {
      rpc,
      recipientEmail: RECIPIENT,
      transportFactory: () => ({
        sendMail: async (message: SmtpMailMessage) => {
          sent.push(message);
        },
      }),
    });
    expect(result).toEqual({
      ok: true,
      data: undefined,
      message: "Thanks — we'll reply within one working day.",
    });
    expect(calls.map((c) => c.name)).toEqual([
      "submit_contact_message",
      "admin_get_smtp_secret_for_server",
      "mark_contact_message_emailed",
    ]);
    expect(sent).toHaveLength(1);
    expect(sent[0]?.to).toBe(RECIPIENT);
    expect(sent[0]?.replyTo).toBe("ahmadwatches12@gmail.com");
  });

  it("still succeeds when SMTP is not configured, pointing at the direct email", async () => {
    const sendMail = vi.fn();
    const { rpc } = stubRpc({
      submit_contact_message: () => ({ id: "00000000-0000-0000-0000-000000000001" }),
    });
    // No handler for the secret RPC: it returns { ok:false }, i.e. SMTP unconfigured.
    const result = await submitContactMessage(VALID_INPUT, {
      rpc,
      recipientEmail: RECIPIENT,
      transportFactory: () => ({ sendMail }),
    });
    expect(result.ok).toBe(true);
    expect(result).toMatchObject({ message: expect.stringContaining(RECIPIENT) });
    expect(sendMail).not.toHaveBeenCalled();
  });

  it("still succeeds when the send itself fails, and never loses the message", async () => {
    const { rpc } = stubRpc({
      submit_contact_message: () => ({ id: "00000000-0000-0000-0000-000000000001" }),
      admin_get_smtp_secret_for_server: () => FAKE_SECRET,
    });
    const result = await submitContactMessage(VALID_INPUT, {
      rpc,
      recipientEmail: RECIPIENT,
      transportFactory: () => ({
        sendMail: async () => {
          throw new Error("connection refused");
        },
      }),
    });
    expect(result.ok).toBe(true);
    expect(result).toMatchObject({ message: expect.stringContaining(RECIPIENT) });
  });

  it("reports rate limiting honestly without retrying the send", async () => {
    const rateLimited = (async () => ({ ok: false, code: "CM002" })) as CheckoutRpc;
    const result = await submitContactMessage(VALID_INPUT, {
      rpc: rateLimited,
      recipientEmail: RECIPIENT,
    });
    expect(result).toEqual({
      ok: false,
      reason: "validation",
      message: expect.stringContaining("wait a bit"),
    });
  });

  it("fails honestly with the direct email when no server credential exists", async () => {
    const result = await submitContactMessage(VALID_INPUT, { rpc: null, recipientEmail: RECIPIENT });
    expect(result).toEqual({
      ok: false,
      reason: "error",
      message: expect.stringContaining(RECIPIENT),
    });
  });

  it("validates before touching the database", async () => {
    const { rpc, calls } = stubRpc({
      submit_contact_message: () => ({ id: "00000000-0000-0000-0000-000000000001" }),
    });
    const result = await submitContactMessage({ ...VALID_INPUT, message: "hi" }, {
      rpc,
      recipientEmail: RECIPIENT,
    });
    expect(result.ok).toBe(false);
    expect(calls).toHaveLength(0);
  });
});
