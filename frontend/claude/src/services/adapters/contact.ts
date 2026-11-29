import "server-only";

import { submitContactMessage } from "@/lib/contact-messages";
import type { ActionResult } from "@/types";

/**
 * Connected contact slice: the replacement for the unavailable
 * submitContactForm stub. Spread over unavailableServices in
 * owner-catalogue.ts; newsletter/storefront-draft/media/upload stay
 * unavailable. Messages are stored in contact_messages and emailed to
 * the store's contact address (migration 20261129000100); the send is
 * best-effort on top of the stored message, never a silent failure.
 */
export const contactServices = {
  async submitContactForm(input: {
    name: string;
    email: string;
    phone?: string;
    subject: string;
    message: string;
  }): Promise<ActionResult> {
    return submitContactMessage(input);
  },
};
