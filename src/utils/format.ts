import { Prospect } from '../types.ts';

export function formatMoney(amount: number, currency: 'KES' | 'USD'): string {
  if (currency === 'USD') {
    return `$${(amount / 100).toFixed(2)}`;
  }
  return `KES ${amount.toLocaleString('en-KE')}`;
}

export function getMenuPrice(
  item: { priceKes: number; priceUsdCents: number },
  currency: 'KES' | 'USD'
): number {
  return currency === 'USD' ? item.priceUsdCents : item.priceKes;
}

export function buildWhatsAppHref(whatsappDigits: string, message: string): string {
  const clean = whatsappDigits.replace(/[^0-9]/g, '');
  if (!clean) return '#reservations';
  return `https://wa.me/${clean}?text=${encodeURIComponent(message)}`;
}

export function syncSeoMetadata(prospect: Prospect) {
  const title = `${prospect.name} – Menu, Gallery & Reservations in ${prospect.neighborhood}`;
  const description = `${prospect.tagline}. Book tables, browse our live menu, and order online at ${prospect.name} (${prospect.address}).`;

  document.title = title;

  const setMeta = (selector: string, content: string) => {
    const el = document.querySelector(selector);
    if (el) el.setAttribute('content', content);
  };

  setMeta('meta[name="description"]', description);
  setMeta('meta[property="og:title"]', title);
  setMeta('meta[property="og:description"]', description);
  setMeta('meta[property="og:site_name"]', prospect.name);
  setMeta('meta[name="twitter:title"]', title);
  setMeta('meta[name="twitter:description"]', description);

  const schemaEl = document.getElementById('schema-ld-json');
  if (schemaEl) {
    const isHotel = prospect.category.toLowerCase().includes('hotel') || prospect.category.toLowerCase().includes('estate');
    schemaEl.textContent = JSON.stringify({
      '@context': 'https://schema.org',
      '@type': isHotel ? 'Hotel' : 'Restaurant',
      name: prospect.name,
      description,
      address: {
        '@type': 'PostalAddress',
        streetAddress: prospect.address,
        addressLocality: 'Nairobi',
        addressCountry: 'KE',
      },
      telephone: prospect.phone,
      acceptsReservations: 'True',
    });
  }
}
