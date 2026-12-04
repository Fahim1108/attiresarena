import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { contact, resolveWhatsAppInternational, resolveWhatsAppUrl } from "../src/config/contact";

describe("admin-editable WhatsApp number", () => {
  it("normalizes BD local and international forms to wa.me digits", () => {
    expect(resolveWhatsAppInternational("01712345678")).toBe("8801712345678");
    expect(resolveWhatsAppInternational("+8801712345678")).toBe("8801712345678");
    expect(resolveWhatsAppInternational("8801712345678")).toBe("8801712345678");
    expect(resolveWhatsAppInternational("008801712345678")).toBe("8801712345678");
    expect(resolveWhatsAppInternational("1712345678")).toBe("8801712345678");
    expect(resolveWhatsAppUrl("01712345678")).toBe("https://wa.me/8801712345678");
  });
  it("falls back to the current store number when unset or unusable", () => {
    for (const v of [null, undefined, "", "  ", "abc", "123", 1712345678]) {
      expect(resolveWhatsAppInternational(v)).toBe(contact.whatsappInternational);
    }
  });
  it("storefront button and contact form read the admin setting", () => {
    const layout = readFileSync("src/app/(store)/layout.tsx", "utf8");
    const contactPage = readFileSync("src/app/(store)/contact/page.tsx", "utf8");
    expect(layout).toContain('settingText(content?.settings, "whatsapp_number")');
    expect(contactPage).toContain('settingText(content?.settings, "whatsapp_number")');
  });
});
