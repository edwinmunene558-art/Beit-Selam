import React, { useState } from 'react';
import { Calendar, CheckCircle2, Clock, MapPin, Phone, Users } from 'lucide-react';
import { Prospect, Reservation } from '../types.ts';
import { buildWhatsAppHref } from '../utils/format.ts';

interface ReservationAndTestimonialsProps {
  prospect: Prospect;
  authToken: string | null;
  onTrackWhatsApp: () => void;
}

const TESTIMONIALS = [
  {
    quote:
      'Switching from Instagram DM bookings to this direct reservation flow cut our weekend no-shows by 38% and filled our early garden seating every Friday.',
    author: 'Nadia Wambui',
    role: 'Managing Partner · Westlands Hospitality Group',
    outcome: '+38% confirmed weekend covers in 60 days',
  },
  {
    quote:
      'Office lunch pre-orders along Koinange Street used to bottleneck our phone line at noon. Now guests pay with card before leaving their desk and pick up in four minutes.',
    author: 'Brian Kiprop',
    role: 'Operations Lead · Nairobi CBD Dining Collective',
    outcome: '4-minute average pickup turnaround',
  },
  {
    quote:
      'Guests book poolside dining and suites in one mobile session without waiting for manual callbacks, while our front desk receives instant email and dashboard alerts.',
    author: 'Claire Muthoni',
    role: 'Guest Experience Director · Karen Boutique Stays',
    outcome: '2.4x more direct dining-and-stay enquiries',
  },
];

export function ReservationAndTestimonials({
  prospect,
  authToken,
  onTrackWhatsApp,
}: ReservationAndTestimonialsProps) {
  const defaultDate = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  const [guestName, setGuestName] = useState('');
  const [guestEmail, setGuestEmail] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [partySize, setPartySize] = useState(2);
  const [reservationDate, setReservationDate] = useState(defaultDate);
  const [reservationTime, setReservationTime] = useState('19:30');
  const [seatingZone, setSeatingZone] = useState('Garden Courtyard');
  const [specialRequests, setSpecialRequests] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [confirmed, setConfirmed] = useState<Reservation | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');

    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (authToken) headers['Authorization'] = `Bearer ${authToken}`;

      const res = await fetch('/api/reservations', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          prospectSlug: prospect.slug,
          guestName,
          guestEmail,
          guestPhone,
          partySize,
          reservationDate,
          reservationTime,
          seatingZone,
          specialRequests,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not complete reservation.');
      }
      setConfirmed(data.reservation);
    } catch (err: any) {
      setError(err?.message || 'Reservation request failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const waHref = buildWhatsAppHref(
    prospect.whatsapp,
    `Hello ${prospect.name}, I would like to enquire about a table reservation for ${partySize} guests on ${reservationDate}.`
  );

  return (
    <section id="reservations" className="py-16 sm:py-24 border-t border-neutral-200 bg-white">
      <div className="max-w-[1240px] mx-auto px-4 sm:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
          {/* Left 7 cols: Integrated Reservation System */}
          <div className="lg:col-span-7 space-y-6">
            <div className="space-y-2">
              <p className="text-xs font-medium text-neutral-500">
                Table &amp; Suite Reservations · Instant Confirmation
              </p>
              <h2 className="text-3xl sm:text-4xl font-semibold tracking-tight text-neutral-950">
                Reserve your table at {prospect.name}
              </h2>
              <p className="text-sm text-neutral-600 max-w-xl leading-relaxed">
                Select your preferred date, seating area, and party size. Instant confirmation and
                an automated email summary are dispatched immediately upon booking.
              </p>
            </div>

            {confirmed ? (
              <div className="border border-neutral-200 rounded-xl p-6 sm:p-8 bg-neutral-50 space-y-5">
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="w-6 h-6 text-emerald-700 shrink-0 mt-0.5" />
                  <div>
                    <p className="text-xs font-mono font-semibold text-neutral-600">
                      CONFIRMATION {confirmed.confirmationCode}
                    </p>
                    <h3 className="text-xl font-semibold text-neutral-950 mt-1">
                      Table confirmed for {confirmed.guestName}
                    </h3>
                    <p className="text-sm text-neutral-600 mt-1">
                      Confirmation email dispatched to {confirmed.guestEmail}.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4 border-t border-neutral-200 text-sm">
                  <div>
                    <span className="text-xs text-neutral-500 block">Date</span>
                    <span className="font-semibold text-neutral-900 tabular-nums">
                      {confirmed.reservationDate}
                    </span>
                  </div>
                  <div>
                    <span className="text-xs text-neutral-500 block">Time</span>
                    <span className="font-semibold text-neutral-900 tabular-nums">
                      {confirmed.reservationTime}
                    </span>
                  </div>
                  <div>
                    <span className="text-xs text-neutral-500 block">Guests</span>
                    <span className="font-semibold text-neutral-900 tabular-nums">
                      {confirmed.partySize} guests
                    </span>
                  </div>
                  <div>
                    <span className="text-xs text-neutral-500 block">Seating</span>
                    <span className="font-semibold text-neutral-900">{confirmed.seatingZone}</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setConfirmed(null)}
                    className="px-4 py-2 text-xs font-semibold text-white rounded-lg"
                    style={{ backgroundColor: prospect.accentColor }}
                  >
                    Book Another Table
                  </button>
                  <a
                    href={waHref}
                    target="_blank"
                    rel="noreferrer"
                    onClick={onTrackWhatsApp}
                    className="px-4 py-2 text-xs font-medium border border-neutral-300 rounded-lg text-neutral-800 hover:bg-neutral-100 transition-colors"
                  >
                    Message Host on WhatsApp
                  </a>
                </div>
              </div>
            ) : (
              <form
                onSubmit={handleSubmit}
                className="border border-neutral-200 rounded-xl p-6 sm:p-8 bg-white space-y-5"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-neutral-700">Full Name</span>
                    <input
                      type="text"
                      required
                      value={guestName}
                      onChange={(e) => setGuestName(e.target.value)}
                      placeholder="e.g. Amara Ochieng"
                      className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-neutral-300 focus:outline-none focus:border-neutral-900"
                    />
                  </label>
                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-neutral-700">Email Address</span>
                    <input
                      type="email"
                      required
                      value={guestEmail}
                      onChange={(e) => setGuestEmail(e.target.value)}
                      placeholder="guest@example.co.ke"
                      className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-neutral-300 focus:outline-none focus:border-neutral-900"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-neutral-700 inline-flex items-center gap-1.5">
                      <Phone className="w-3.5 h-3.5 text-neutral-400" /> Phone
                    </span>
                    <input
                      type="tel"
                      required
                      value={guestPhone}
                      onChange={(e) => setGuestPhone(e.target.value)}
                      placeholder="+254 722 000000"
                      className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-neutral-300 focus:outline-none focus:border-neutral-900 tabular-nums"
                    />
                  </label>

                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-neutral-700 inline-flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-neutral-400" /> Date
                    </span>
                    <input
                      type="date"
                      required
                      value={reservationDate}
                      onChange={(e) => setReservationDate(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-neutral-300 focus:outline-none focus:border-neutral-900 tabular-nums"
                    />
                  </label>

                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-neutral-700 inline-flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-neutral-400" /> Time
                    </span>
                    <select
                      value={reservationTime}
                      onChange={(e) => setReservationTime(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-neutral-300 bg-white focus:outline-none focus:border-neutral-900 tabular-nums"
                    >
                      {['12:30', '13:30', '17:30', '18:30', '19:30', '20:30', '21:15'].map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-neutral-700 inline-flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5 text-neutral-400" /> Party Size
                    </span>
                    <select
                      value={partySize}
                      onChange={(e) => setPartySize(Number(e.target.value))}
                      className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-neutral-300 bg-white focus:outline-none focus:border-neutral-900 tabular-nums"
                    >
                      {[1, 2, 3, 4, 5, 6, 8, 10, 12].map((n) => (
                        <option key={n} value={n}>
                          {n} {n === 1 ? 'Guest' : 'Guests'}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-neutral-700 inline-flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-neutral-400" /> Seating Zone
                    </span>
                    <select
                      value={seatingZone}
                      onChange={(e) => setSeatingZone(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-neutral-300 bg-white focus:outline-none focus:border-neutral-900"
                    >
                      <option value="Garden Courtyard">Garden Courtyard</option>
                      <option value="Private Veranda">Private Veranda</option>
                      <option value="Chef's Kitchen Counter">Chef&apos;s Kitchen Counter</option>
                      <option value="Poolside Terrace">Poolside Terrace</option>
                    </select>
                  </label>
                </div>

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-neutral-700">
                    Dietary Notes or Occasion (Optional)
                  </span>
                  <input
                    type="text"
                    value={specialRequests}
                    onChange={(e) => setSpecialRequests(e.target.value)}
                    placeholder="Allergies, anniversary table, high chair, or stay package note"
                    className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-neutral-300 focus:outline-none focus:border-neutral-900"
                  />
                </label>

                {error && (
                  <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                    {error}
                  </p>
                )}

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-6 py-3 text-sm font-semibold text-white rounded-lg transition-opacity hover:opacity-90 disabled:opacity-60 whitespace-nowrap"
                    style={{ backgroundColor: prospect.accentColor }}
                  >
                    {submitting ? 'Confirming Table...' : 'Confirm Table Reservation'}
                  </button>

                  <a
                    href={waHref}
                    target="_blank"
                    rel="noreferrer"
                    onClick={onTrackWhatsApp}
                    className="text-xs font-medium text-neutral-600 hover:text-neutral-950 underline underline-offset-4 whitespace-nowrap"
                  >
                    Or enquire via WhatsApp ({prospect.phone})
                  </a>
                </div>
              </form>
            )}
          </div>

          {/* Right 5 cols: Client Testimonials (Adjacent Proof) */}
          <div className="lg:col-span-5 space-y-6">
            <div className="space-y-2">
              <p className="text-xs font-medium text-neutral-500">
                Hospitality Outcomes · Nairobi Guest &amp; Operator Proof
              </p>
              <h3 className="text-2xl font-semibold tracking-tight text-neutral-950">
                Why independent venues convert social traffic into direct bookings
              </h3>
            </div>

            <div className="divide-y divide-neutral-200 border border-neutral-200 rounded-xl bg-[#FAFAFA]">
              {TESTIMONIALS.map((item) => (
                <article key={item.author} className="p-6 space-y-3">
                  <p className="text-sm text-neutral-800 leading-relaxed">&ldquo;{item.quote}&rdquo;</p>
                  <div className="pt-1 flex flex-col gap-0.5">
                    <span className="text-sm font-semibold text-neutral-950">{item.author}</span>
                    <span className="text-xs text-neutral-500">{item.role}</span>
                    <span className="text-xs font-medium text-neutral-800 mt-1 tabular-nums">
                      {item.outcome}
                    </span>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
