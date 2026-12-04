import { describe, expect, it, vi } from "vitest";
import {
  buildOrderNoticeMessage,
  parseTelegramChatIds,
  sendTelegramMessage,
  validateTelegramConfig,
} from "../src/lib/admin/telegram";
import { remainingDueMinor } from "../src/lib/manual-payment";

/* Handover final fixes (2026-12-04): courier COD remainder, Telegram
   paid/due lines + multiple chat IDs. Fake token is a fixture only. */
const FAKE_TOKEN = "123456789:AAEfakefakefakefakefakefakefake12";

describe("courier COD remainder", () => {
  it("500 total with 50 advance paid leaves 450 for the courier", () => {
    expect(remainingDueMinor(50000, "paid", 5000)).toBe(45000);
  });
});

describe("telegram chat ids", () => {
  it("parses single and comma-separated ids, rejects malformed", () => {
    expect(parseTelegramChatIds("123456789")).toEqual(["123456789"]);
    expect(parseTelegramChatIds("123456789, -100987654321")).toEqual([
      "123456789",
      "-100987654321",
    ]);
    expect(parseTelegramChatIds("abc")).toEqual([]);
    expect(parseTelegramChatIds("123456789,abc")).toEqual([]);
    expect(parseTelegramChatIds("")).toEqual([]);
  });

  it("config validation accepts a comma list and normalizes it", () => {
    const result = validateTelegramConfig({
      botToken: FAKE_TOKEN,
      chatId: "123456789, 987654321",
    });
    expect(result).toEqual({
      ok: true,
      value: { botToken: FAKE_TOKEN, chatId: "123456789,987654321" },
    });
  });

  it("sends to every chat id", async () => {
    const fetchImpl = vi.fn(async () =>
      Response.json({ ok: true }),
    ) as unknown as typeof fetch;
    const sent = await sendTelegramMessage({
      botToken: FAKE_TOKEN,
      chatId: "123456789,987654321",
      text: "hi",
      fetchImpl,
    });
    expect(sent.ok).toBe(true);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });
});

describe("order notice paid/due", () => {
  it("states paid advance and remaining due", () => {
    const message = buildOrderNoticeMessage({
      orderNumber: 10025,
      customerName: "Test",
      customerPhone: "01700000000",
      customerEmail: null,
      addressLines: ["Barishal"],
      items: [
        { name: "Shirt", size: "M", color: "Blue", quantity: 1, lineTotalMinor: 45000 },
      ],
      subtotalMinor: 45000,
      deliveryMinor: 5000,
      discountMinor: 0,
      totalMinor: 50000,
      paymentMethod: "cod",
      paymentStatus: "unpaid",
      advancePayment: {
        provider: "bkash",
        transactionId: "TX1",
        senderNumber: "01700000000",
        advanceMinor: 5000,
        status: "submitted",
      },
    });
    expect(message).toContain("Paid: ৳50");
    expect(message).toContain("Due: ৳450");
  });
});
