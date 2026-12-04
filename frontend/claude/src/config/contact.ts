/** Store customer support and developer enquiries intentionally use separate numbers. */
export const contact={whatsappNumber:'01886456664',whatsappInternational:'8801886456664',whatsappUrl:'https://wa.me/8801886456664'} as const;

/**
 * Admin Settings → Store → WhatsApp number overrides the fallback above.
 * Accepts local (01XXXXXXXXX), international (+8801XXXXXXXXX / 8801… /
 * 008801…) and bare mobile (1XXXXXXXXX) forms; anything unusable keeps
 * the current store number so the button never breaks.
 */
export function resolveWhatsAppInternational(setting: unknown): string {
  if (typeof setting !== 'string') return contact.whatsappInternational;
  let digits = setting.replace(/[^0-9]/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (/^01[3-9][0-9]{8}$/.test(digits)) digits = `880${digits.slice(1)}`;
  else if (/^1[3-9][0-9]{8}$/.test(digits)) digits = `880${digits}`;
  return /^[0-9]{8,15}$/.test(digits) ? digits : contact.whatsappInternational;
}
export function resolveWhatsAppUrl(setting: unknown): string {
  return `https://wa.me/${resolveWhatsAppInternational(setting)}`;
}

const developerMessage = "Hello WebCanvasBD, I'm interested in your web development services. I came across your work on the Attires Arena website and would love to learn more about your services, pricing, and the process of developing a professional website. Could you please share some details? Thank you!";
export const developerContact = {
  name:'WebCanvasBD',
  pageUrl:'https://www.facebook.com/people/WebCanvas-BD/61597042916359/',
  whatsappUrl:`https://wa.me/8801632915921?text=${encodeURIComponent(developerMessage)}`,
} as const;
