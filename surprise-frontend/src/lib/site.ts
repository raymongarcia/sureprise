export const PHONE = { display: "+63 966 426 8092", href: "tel:+639664268092" };

export const FEATURED = [
  { title: "Birthday Surprises", href: "/categories/birthday", description: "Unique and memorable birthday surprise ideas and packages." },
  { title: "Anniversary Surprises", href: "/categories/anniversary", description: "Romantic and thoughtful anniversary surprise plans." },
  { title: "Corporate Gifts", href: "/categories/corporate-surprises", description: "Professional and personalized corporate gift options." },
  { title: "Wedding Services", href: "/categories/weddings", description: "Comprehensive wedding planning and surprise services." },
  { title: "Holiday Specials", href: "/categories/holidays-and-festivals", description: "Exclusive holiday surprise packages and deals." },
  { title: "Custom Surprises", href: "/categories", description: "Tailor-made surprises for any occasion." },
];

// Shown as plain text until the page exists. Add an href to turn an entry into a link.
export const FOOTER: { title: string; entries: { label: string; href?: string }[] }[] = [
  {
    title: "Customer Care",
    entries: [
      { label: "Help Center" },
      { label: "Contact Us", href: PHONE.href },
      { label: "Shipping & Delivery" },
      { label: "Returns & Exchanges" },
      { label: "FAQs" },
    ],
  },
  {
    title: "About Sureprise",
    entries: [
      { label: "Sell on Sureprise", href: "/sell" },
      { label: "Affiliate Program" },
      { label: "Careers" },
      { label: "Terms & Conditions" },
      { label: "Privacy Policy" },
      { label: "Press & Media" },
      { label: "Intellectual Property Protection" },
    ],
  },
];

/** Accepts only paths on this site, so a crafted login link cannot send people elsewhere. */
export function safeReturnPath(raw: string | null | undefined, fallback = "/account"): string {
  return raw && /^\/(?![/\\])[^\\\s]*$/.test(raw) ? raw : fallback;
}
