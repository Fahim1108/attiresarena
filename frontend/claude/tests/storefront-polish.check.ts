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
 *    the categories follow directly underneath. Prev/next arrows now
 *    overlay the frame's left/right edges, vertically centred
 *    (Fahim 2026-11-28), and the banner keeps a small 16px gap below it
 *    (pb-4) so the categories don't touch it.
 * 4. Product photos used object-cover in a 3:4 frame, so tall phone
 *    photos were cropped top/bottom and shirt collars got cut off. The
 *    card and gallery main images used object-contain, so the whole
 *    photo showed inside the same frame. That left tall empty bars on
 *    phones (Fahim 2026-11-29: too tall, looks bad), so phones now use
 *    a shorter 4:5 frame with object-cover (photo fills the frame, no
 *    letterbox) while sm and up keep 3:4 with object-contain.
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

describe("banner side arrows, no controls below", () => {
  it("has no controls row below the banner artwork", () => {
    expect(carousel).not.toContain("Previous banner");
    expect(carousel).not.toContain("Next banner");
    expect(carousel).not.toContain("Pause banners");
    expect(carousel).not.toContain("Play banners");
    expect(carousel).not.toContain("Show banner");
  });

  it("places prev/next arrows on the frame sides, vertically centred", () => {
    expect(carousel).toContain('aria-label="Previous slide"');
    expect(carousel).toContain('aria-label="Next slide"');
    expect(carousel).toContain("onClick={()=>go(-1)}");
    expect(carousel).toContain("onClick={()=>go(1)}");
    expect(carousel).toContain("absolute left-2 top-1/2");
    expect(carousel).toContain("absolute right-2 top-1/2");
    expect(carousel).toContain("-translate-y-1/2");
    // Small semi-transparent circles with a dark chevron, always visible.
    expect(carousel).toContain("rounded-full bg-white/75 text-ink");
  });

  it("adds no pause button and no slide dots", () => {
    expect(carousel).not.toContain('aria-label="Pause');
    expect(carousel).not.toContain('aria-label="Play');
    expect(carousel).not.toContain("Choose slide");
  });

  it("leaves a small gap below the banner before the categories follow", () => {
    expect(carousel).toContain('className="bg-white pb-4"');
  });

  it("keeps autoplay, swipe and keyboard navigation", () => {
    expect(carousel).toContain("hero.autoplayMs");
    expect(carousel).toContain("onTouchStart");
    expect(carousel).toContain("ArrowLeft");
    expect(carousel).toContain("ArrowRight");
    expect(carousel).toContain("aspect-video");
  });
});

describe("product photos fill the frame on phones, whole photo from sm up", () => {
  it("uses object-cover on phones and object-contain from sm up for the card main and hover images", () => {
    expect(card).toContain("object-cover sm:object-contain");
  });

  it("uses object-cover on phones and object-contain from sm up for the gallery main slides", () => {
    expect(gallery).toContain("object-cover transition-transform duration-200 sm:object-contain");
  });
});
