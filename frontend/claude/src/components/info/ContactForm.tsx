"use client";

import { useState } from "react";
import { Mail, MessageCircle } from "lucide-react";

/**
 * Contact form with no backend table: submitting opens WhatsApp with the
 * message prefilled (the store's support number), and the email button
 * opens the visitor's mail app. Nothing is silently dropped — the
 * visitor sees exactly where the message goes before sending.
 */
export function ContactForm({
  whatsappInternational,
  email,
}: {
  whatsappInternational: string;
  email: string;
}) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [message, setMessage] = useState("");

  const body = `Name: ${name.trim()}\nPhone: ${phone.trim()}\n\n${message.trim()}`;
  const whatsappHref = `https://wa.me/${whatsappInternational}?text=${encodeURIComponent(body)}`;
  const emailHref = `mailto:${email}?subject=${encodeURIComponent("Message from Attires Arena website")}&body=${encodeURIComponent(body)}`;

  const fieldClass =
    "mt-1.5 w-full rounded-control border border-line bg-white px-3.5 py-3 text-[15px] text-ink outline-none focus:border-primary";
  const labelClass = "block text-sm font-medium text-ink";

  return (
    <form
      className="rounded-card border border-line p-5 sm:p-6"
      onSubmit={(event) => {
        event.preventDefault();
        window.open(whatsappHref, "_blank", "noopener,noreferrer");
      }}
    >
      <h2 className="font-serif text-2xl text-ink">Send a message</h2>
      <p className="mt-1 text-sm leading-6 text-ink-muted">
        Fill this in and send it on WhatsApp — we reply within one working day.
      </p>
      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="contact-name" className={labelClass}>
            Your name
          </label>
          <input
            id="contact-name"
            name="name"
            required
            autoComplete="name"
            maxLength={80}
            value={name}
            onChange={(event) => setName(event.target.value)}
            className={fieldClass}
            placeholder="Your name"
          />
        </div>
        <div>
          <label htmlFor="contact-phone" className={labelClass}>
            Phone number
          </label>
          <input
            id="contact-phone"
            name="phone"
            required
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            pattern="(\+?880|0)1[3-9][0-9]{8}"
            title="Enter a Bangladeshi mobile number, e.g. 01XXXXXXXXX"
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            className={fieldClass}
            placeholder="01XXXXXXXXX"
          />
        </div>
      </div>
      <div className="mt-4">
        <label htmlFor="contact-message" className={labelClass}>
          Message
        </label>
        <textarea
          id="contact-message"
          name="message"
          required
          rows={5}
          maxLength={1000}
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          className={fieldClass}
          placeholder="How can we help?"
        />
      </div>
      <div className="mt-5 flex flex-wrap gap-3">
        <button
          type="submit"
          className="inline-flex h-11 items-center gap-2 rounded-control bg-primary px-5 text-sm font-medium text-white hover:bg-primary-dark"
        >
          <MessageCircle className="h-4 w-4" aria-hidden />
          Send on WhatsApp
        </button>
        <a
          href={emailHref}
          className="inline-flex h-11 items-center gap-2 rounded-control border border-line px-5 text-sm font-medium text-ink hover:border-primary hover:text-primary"
        >
          <Mail className="h-4 w-4" aria-hidden />
          Send by email
        </a>
      </div>
    </form>
  );
}
