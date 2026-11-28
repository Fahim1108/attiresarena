import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { developerContact } from "@/config/contact";

/**
 * Storefront polish (Fahim 2026-11-28, branch fix/storefront-polish):
 * 1. WhatsApp button flickered while scrolling on mobile — the overlap
 *    check hid it whenever it overlapped any input/button/label, re-run
 *    on every scroll. Removed; it now hides only while the mobile
 *    keyboard is open. Pulse animation untouched.
 * 2. "Developed by WebCanvasBD" in the footer linked to a WhatsApp chat;
 *    it now links to the WebCanvasBD Facebook page.
 * 3. The pause button, slide dots and prev/next buttons below the banner
 *    are gone; the banner autoplays, swipes and answers arrow keys, and
 *    the categories follow directly underneath.
 * 4. Product photos used object-cover in a 3:4 frame, so tall phone
 *    photos were cropped top/bottom and shirt collars got cut off. The
 *    card and gallery main images now use object-contain, so the whole
 *    photo shows inside the same frame.
 */

function read(path: string): string {
  return readFileSync(new URL(path, import.meta.url), "utf8");
}

const whatsapp = read("../src/components/checkout/WhatsAppSupport.tsx");
const footer = read("../src/components/layout/Footer.tsx");
const carousel = read("../src/components/home/BannerCarousel.tsx");
const card = read("../src/components/product/ProductCard.tsx");
const gallery = read("../src/components/product/ProductGallery.tsx");

describe("WhatsApp button stays visible while scrolling", () => {
  it("has no overlap-hide logic and no scroll listener", () => {
    expect(whatsapp).not.toContain("querySelectorAll");
    expect(whatsapp).not.toContain("const overlap");
    expect(whatsapp).not.toContain("addEventListener('scroll'");
    expect(whatsapp).not.toContain("MutationObserver");
  });

  it("still hides only while the mobile keyboard is open", () => {
    expect(whatsapp).toContain("visualViewport");
    expect(whatsapp).toContain("document.activeElement?.matches('input, textarea, select')");
    expect(whatsapp).toContain("setVisible(!keyboard)");
  });
});

describe("WebCanvasBD footer link", () => {
  it("points the Developed-by credit at the WebCanvasBD Facebook page", () => {
    expect(developerContact.pageUrl).toBe(
      "https://www.facebook.com/people/WebCanvas-BD/61597042916359/",
    );
    expect(footer).toContain("developerContact.pageUrl");
    expect(footer).not.toContain("developerContact.whatsappUrl");
  });
});

describe("banner controls removed", () => {
  it("has no controls row below the banner artwork", () => {
    expect(carousel).not.toContain("Previous banner");
    expect(carousel).not.toContain("Next banner");
    expect(carousel).not.toContain("Pause banners");
    expect(carousel).not.toContain("Show banner");
  });

  it("keeps autoplay, swipe and keyboard navigation", () => {
    expect(carousel).toContain("hero.autoplayMs");
    expect(carousel).toContain("onTouchStart");
    expect(carousel).toContain("ArrowLeft");
    expect(carousel).toContain("ArrowRight");
    expect(carousel).toContain("aspect-video");
  });
});

describe("product photos show the whole shirt", () => {
  it("uses object-contain for the card main and hover images", () => {
    expect(card).toContain("object-contain");
    expect(card).not.toContain("object-cover");
  });

  it("uses object-contain for the gallery main slides", () => {
    expect(gallery).toContain("object-contain");
  });
});
