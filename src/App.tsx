import { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import {
  ArrowRight,
  MapPin,
  Menu as MenuIcon,
  Phone,
  ShoppingBag,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  auth,
  clearCachedGmailToken,
  getCachedGmailToken,
  signInWithGoogleWorkspace,
} from './lib/firebase.ts';
import {
  AuthActor,
  CartItem,
  MenuItemWithInventory,
  Order,
  Prospect,
} from './types.ts';
import { buildWhatsAppHref, syncSeoMetadata } from './utils/format.ts';
import { ImageWithFallback } from './components/ImageWithFallback.tsx';
import { ProspectCustomizerDrawer } from './components/ProspectCustomizerDrawer.tsx';
import { MenuSection } from './components/MenuSection.tsx';
import { GallerySection } from './components/GallerySection.tsx';
import { ReservationAndTestimonials } from './components/ReservationAndTestimonials.tsx';
import { CheckoutDrawer } from './components/CheckoutDrawer.tsx';
import { BuyerOrderDashboard } from './components/BuyerOrderDashboard.tsx';
import { OwnerConsole } from './components/OwnerConsole.tsx';

const FALLBACK_PROSPECT: Prospect = {
  id: 1,
  slug: 'about-thyme',
  name: 'About Thyme Restaurant',
  category: 'Garden Fine Dining',
  neighborhood: 'Westlands, Nairobi',
  address: 'Eldama Ravine Road, Westlands, Nairobi',
  phone: '+254 721 850026',
  whatsapp: '254721850026',
  tagline: 'A hidden botanical courtyard for unhurried dining in Westlands',
  heroHeadline: 'Seasonal plates beneath the Westlands canopy',
  heroSubheadline:
    'Explore our live kitchen menu, reserve candlelit garden tables, or order signature dishes straight to your door with live preparation tracking.',
  accentColor: '#14532D',
  currency: 'KES',
  pitchSummary: 'Beautiful food gallery, interactive menu, table reservation and WhatsApp enquiry platform.',
  heroImage: '/src/assets/images/hero_garden_dining_1796657982263.jpg',
};

export default function App() {
  const [prospects, setProspects] = useState<Prospect[]>([FALLBACK_PROSPECT]);
  const [activeSlug, setActiveSlug] = useState<string>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('prospect') || 'about-thyme';
  });
  const [customizerOpen, setCustomizerOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [menuItems, setMenuItems] = useState<MenuItemWithInventory[]>([]);
  const [menuLoading, setMenuLoading] = useState(true);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [checkoutOpen, setCheckoutOpen] = useState(false);

  // Auth state held strictly in React memory (never localStorage)
  const [firebaseToken, setFirebaseToken] = useState<string | null>(null);
  const [gmailAccessToken, setGmailAccessToken] = useState<string | null>(null);
  const [ownerToken, setOwnerToken] = useState<string | null>(null);
  const [actor, setActor] = useState<AuthActor | null>(null);

  // Checkout return / live tracking state
  const [trackedOrderNumber, setTrackedOrderNumber] = useState<string>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('order') || 'ORD-1042';
  });
  const [trackedToken, setTrackedToken] = useState<string>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('token') || '';
  });

  const activeToken = ownerToken || firebaseToken;

  const activeProspect = useMemo(
    () => prospects.find((p) => p.slug === activeSlug) || prospects[0] || FALLBACK_PROSPECT,
    [prospects, activeSlug]
  );

  // Sync SEO Title, OpenGraph, and JSON-LD whenever prospect changes
  useEffect(() => {
    syncSeoMetadata(activeProspect);
  }, [activeProspect]);

  // Listen to Firebase Auth state
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        setFirebaseToken(null);
        setGmailAccessToken(null);
        clearCachedGmailToken();
        if (!ownerToken) setActor(null);
        return;
      }
      const idToken = await fbUser.getIdToken();
      setFirebaseToken(idToken);
      const cached = getCachedGmailToken();
      if (cached) setGmailAccessToken(cached);
    });
    return () => unsub();
  }, [ownerToken]);

  // Resolve actor from backend whenever active token updates
  useEffect(() => {
    if (!activeToken) {
      setActor(null);
      return;
    }
    fetch('/api/auth/me', {
      headers: { Authorization: `Bearer ${activeToken}` },
    })
      .then((r) => r.json())
      .then((d) => {
        if (d.actor) setActor(d.actor);
      })
      .catch(() => {});
  }, [activeToken]);

  const fetchProspects = async () => {
    try {
      const res = await fetch('/api/prospects');
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.prospects) && data.prospects.length > 0) {
          setProspects(data.prospects);
        }
      }
    } catch {
      // Keep fallback
    }
  };

  const fetchMenu = async () => {
    try {
      const res = await fetch('/api/menu');
      if (res.ok) {
        const data = await res.json();
        setMenuItems(data.items || []);
      }
    } finally {
      setMenuLoading(false);
    }
  };

  const trackEvent = (eventType: string, metadata: Record<string, unknown> = {}) => {
    fetch('/api/analytics/event', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prospectSlug: activeProspect.slug,
        eventType,
        metadata,
      }),
    }).catch(() => {});
  };

  useEffect(() => {
    fetchProspects();
    fetchMenu();
    trackEvent('page_view', { path: window.location.pathname });
  }, []);

  const handleGoogleSignIn = async () => {
    try {
      const { idToken, gmailAccessToken: gToken } = await signInWithGoogleWorkspace();
      setFirebaseToken(idToken);
      if (gToken) setGmailAccessToken(gToken);
    } catch {
      // User closed popup
    }
  };

  const handleSignOut = async () => {
    setOwnerToken(null);
    setFirebaseToken(null);
    setGmailAccessToken(null);
    clearCachedGmailToken();
    setActor(null);
    await signOut(auth).catch(() => {});
  };

  const handleSelectProspect = (slug: string) => {
    setActiveSlug(slug);
    const url = new URL(window.location.href);
    url.searchParams.set('prospect', slug);
    window.history.replaceState({}, '', url.toString());
    trackEvent('prospect_switched', { to: slug });
  };

  const handlePreviewUpdate = (updated: Prospect) => {
    setProspects((prev) => prev.map((p) => (p.slug === updated.slug ? updated : p)));
  };

  const handleSaveProspect = async (updated: Prospect) => {
    if (!activeToken) throw new Error('Owner authentication required.');
    const res = await fetch(`/api/prospects/${encodeURIComponent(updated.slug)}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${activeToken}`,
      },
      body: JSON.stringify(updated),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to save prospect.');
    handlePreviewUpdate(data.prospect);
  };

  const handleCreateProspect = async (payload: Partial<Prospect>) => {
    if (!activeToken) throw new Error('Owner authentication required.');
    const res = await fetch('/api/prospects', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${activeToken}`,
      },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to create prospect.');
    setProspects((prev) => [...prev, data.prospect]);
    handleSelectProspect(data.prospect.slug);
  };

  const handleAddToCart = (item: MenuItemWithInventory) => {
    setCart((prev) => {
      const existing = prev.find((c) => c.menuItem.id === item.id);
      if (existing) {
        return prev.map((c) =>
          c.menuItem.id === item.id
            ? { ...c, quantity: Math.min(item.stockCount, c.quantity + 1) }
            : c
        );
      }
      return [...prev, { menuItem: item, quantity: 1 }];
    });
  };

  const handleUpdateCartQty = (menuItemId: number, delta: number) => {
    setCart((prev) =>
      prev
        .map((c) =>
          c.menuItem.id === menuItemId
            ? { ...c, quantity: Math.min(c.menuItem.stockCount, c.quantity + delta) }
            : c
        )
        .filter((c) => c.quantity > 0)
    );
  };

  const handleOrderCompleted = (order: Order, token: string) => {
    setCheckoutOpen(false);
    setTrackedOrderNumber(order.orderNumber);
    setTrackedToken(token);
    fetchMenu();
    const el = document.getElementById('track-order');
    el?.scrollIntoView({ behavior: 'smooth' });
  };

  const totalBagCount = cart.reduce((s, c) => s + c.quantity, 0);
  const waHref = buildWhatsAppHref(
    activeProspect.whatsapp,
    `Hello ${activeProspect.name}, I would like to enquire about dining and reservations.`
  );

  return (
    <div className="min-h-screen flex flex-col bg-[#FAFAFA] text-[#111827]">
      {/* Strict 3-Zone Sticky Top Bar */}
      <header className="sticky top-0 z-40 h-16 bg-white/95 backdrop-blur border-b border-neutral-200">
        <div className="max-w-[1240px] h-full mx-auto px-4 sm:px-8 flex items-center justify-between gap-8">
          {/* Zone 1: Single text element wordmark */}
          <a
            href="#top"
            className="text-lg sm:text-xl font-semibold tracking-tight text-neutral-950 font-display whitespace-nowrap shrink-0 truncate max-w-[240px] sm:max-w-none"
          >
            {activeProspect.name}
          </a>

          {/* Zone 2: Clean single-line text nav links */}
          <nav className="hidden lg:flex items-center gap-6 text-sm font-medium text-neutral-600">
            <a
              href="#menu"
              className="hover:text-neutral-950 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Menu
            </a>
            <a
              href="#gallery"
              className="hover:text-neutral-950 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Gallery
            </a>
            <a
              href="#reservations"
              className="hover:text-neutral-950 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Reservations
            </a>
            <a
              href="#track-order"
              className="hover:text-neutral-950 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Track Order
            </a>
            <a
              href="#owner-portal"
              className="hover:text-neutral-950 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Owner Portal
            </a>
          </nav>

          {/* Zone 3: 1 Primary CTA */}
          <div className="flex items-center gap-3 shrink-0">
            <a
              href="#reservations"
              className="hidden sm:inline-flex items-center justify-center px-4 py-2 text-xs font-semibold text-white rounded-lg transition-opacity hover:opacity-90 whitespace-nowrap shrink-0"
              style={{ backgroundColor: activeProspect.accentColor }}
            >
              Reserve Table
            </a>

            <button
              type="button"
              onClick={() => setMobileNavOpen(!mobileNavOpen)}
              aria-label="Toggle navigation menu"
              className="lg:hidden p-2 rounded-lg text-neutral-700 hover:bg-neutral-100"
            >
              {mobileNavOpen ? <X className="w-5 h-5" /> : <MenuIcon className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Dropdown */}
        {mobileNavOpen && (
          <div className="lg:hidden bg-white border-b border-neutral-200 px-4 py-4 space-y-2">
            {[
              { label: 'Menu', href: '#menu' },
              { label: 'Gallery', href: '#gallery' },
              { label: 'Reservations', href: '#reservations' },
              { label: 'Track Order', href: '#track-order' },
              { label: 'Owner Portal', href: '#owner-portal' },
            ].map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={() => setMobileNavOpen(false)}
                className="block py-2.5 text-sm font-medium text-neutral-800 border-b border-neutral-100 last:border-0"
              >
                {link.label}
              </a>
            ))}
          </div>
        )}
      </header>

      <main id="top" className="flex-1">
        {/* Prospect Demo Toolbar (outside header to preserve 3-zone header contract) */}
        <div className="border-b border-neutral-200 bg-white">
          <div className="max-w-[1240px] mx-auto px-4 sm:px-8 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-2 text-neutral-600">
              <span className="font-medium text-neutral-900">Prospect Showcase:</span>
              <span>{activeProspect.name}</span>
              <span aria-hidden="true">·</span>
              <span>{activeProspect.neighborhood}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{activeProspect.phone}</span>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setCustomizerOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-300 bg-neutral-50 text-xs font-medium text-neutral-800 hover:bg-neutral-100 transition-colors whitespace-nowrap shrink-0"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                Customize Prospect
              </button>

              <button
                type="button"
                onClick={() => setCheckoutOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-300 bg-white text-xs font-semibold text-neutral-900 hover:bg-neutral-50 transition-colors whitespace-nowrap shrink-0 tabular-nums"
              >
                <ShoppingBag className="w-3.5 h-3.5" />
                Bag ({totalBagCount})
              </button>
            </div>
          </div>
        </div>

        {/* Hero Section */}
        <section className="py-12 sm:py-20 bg-[#FAFAFA]">
          <div className="max-w-[1240px] mx-auto px-4 sm:px-8 space-y-10">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
              <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
                <p className="text-xs font-medium text-neutral-500">
                  {activeProspect.category} · {activeProspect.neighborhood}
                </p>

                <h1 className="text-4xl sm:text-5xl lg:text-[3.5rem] font-semibold tracking-tight text-neutral-950 leading-[1.08]">
                  {activeProspect.heroHeadline}
                </h1>

                <p className="text-base text-neutral-600 leading-relaxed max-w-xl">
                  {activeProspect.heroSubheadline}
                </p>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <a
                    href="#menu"
                    className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-white rounded-lg transition-opacity hover:opacity-90 whitespace-nowrap"
                    style={{ backgroundColor: activeProspect.accentColor }}
                  >
                    Explore Menu &amp; Order
                    <ArrowRight className="w-4 h-4" />
                  </a>

                  <a
                    href={waHref}
                    target="_blank"
                    rel="noreferrer"
                    onClick={() => trackEvent('whatsapp_click', { phone: activeProspect.phone })}
                    className="inline-flex items-center gap-2 px-5 py-3 text-sm font-medium border border-neutral-300 bg-white rounded-lg text-neutral-900 hover:bg-neutral-100 transition-colors whitespace-nowrap"
                  >
                    WhatsApp Concierge
                  </a>
                </div>
              </div>

              <div className="lg:col-span-6">
                <div className="aspect-[16/10] lg:aspect-auto lg:h-full min-h-[320px] rounded-2xl overflow-hidden border border-neutral-200 bg-neutral-200">
                  <ImageWithFallback
                    src={activeProspect.heroImage}
                    alt={`${activeProspect.name} dining atmosphere`}
                    className="w-full h-full object-cover"
                  />
                </div>
              </div>
            </div>

            {/* Full-width 4-Column Hospitality Info Strip */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 border-t border-neutral-200 pt-8">
              <div className="p-4 rounded-xl bg-white border border-neutral-200 space-y-1">
                <span className="text-xs text-neutral-500 inline-flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5" /> Location
                </span>
                <p className="text-sm font-semibold text-neutral-950">{activeProspect.address}</p>
              </div>

              <div className="p-4 rounded-xl bg-white border border-neutral-200 space-y-1">
                <span className="text-xs text-neutral-500 inline-flex items-center gap-1.5">
                  <Phone className="w-3.5 h-3.5" /> Direct Reservations
                </span>
                <p className="text-sm font-semibold text-neutral-950 tabular-nums">
                  {activeProspect.phone}
                </p>
              </div>

              <div className="p-4 rounded-xl bg-white border border-neutral-200 space-y-1">
                <span className="text-xs text-neutral-500">Service Hours</span>
                <p className="text-sm font-semibold text-neutral-950 tabular-nums">
                  Daily · 07:30 – 23:00
                </p>
              </div>

              <div className="p-4 rounded-xl bg-white border border-neutral-200 space-y-1">
                <span className="text-xs text-neutral-500">Checkout &amp; Tracking</span>
                <p className="text-sm font-semibold text-neutral-950">
                  Stripe Cards · Live Kitchen Updates
                </p>
              </div>
            </div>
          </div>
        </section>

        <MenuSection
          items={menuItems}
          loading={menuLoading}
          currency={activeProspect.currency}
          accentColor={activeProspect.accentColor}
          cart={cart}
          onAddToCart={handleAddToCart}
          onUpdateCartQty={handleUpdateCartQty}
          onOpenCart={() => setCheckoutOpen(true)}
          onTrackMenuView={(cat) => trackEvent('menu_view', { category: cat })}
        />

        <GallerySection
          venueName={activeProspect.name}
          onTrackGalleryOpen={(photoId) => trackEvent('gallery_open', { photoId })}
        />

        <ReservationAndTestimonials
          prospect={activeProspect}
          authToken={activeToken}
          onTrackWhatsApp={() => trackEvent('whatsapp_click', { source: 'reservation_section' })}
        />

        <BuyerOrderDashboard
          prospect={activeProspect}
          actor={actor}
          authToken={activeToken}
          initialOrderNumber={trackedOrderNumber}
          initialTrackingToken={trackedToken}
          onGoogleSignIn={handleGoogleSignIn}
        />

        <OwnerConsole
          prospect={activeProspect}
          actor={actor}
          authToken={activeToken}
          gmailAccessToken={gmailAccessToken}
          menuItems={menuItems}
          onGoogleSignIn={handleGoogleSignIn}
          onOwnerTokenIssued={(token) => setOwnerToken(token)}
          onRefreshMenu={fetchMenu}
        />
      </main>

      <footer className="border-t border-neutral-200 bg-white py-10">
        <div className="max-w-[1240px] mx-auto px-4 sm:px-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-neutral-500">
          <div>
            <span className="font-semibold text-neutral-900">{activeProspect.name}</span>
            <span className="mx-2" aria-hidden="true">·</span>
            <span>{activeProspect.address}</span>
            <span className="mx-2" aria-hidden="true">·</span>
            <span className="tabular-nums">{activeProspect.phone}</span>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => setCustomizerOpen(true)}
              className="text-neutral-700 hover:text-neutral-950 underline underline-offset-4"
            >
              Switch Prospect Demo
            </button>
            {actor && (
              <button
                type="button"
                onClick={handleSignOut}
                className="text-neutral-700 hover:text-neutral-950 underline underline-offset-4"
              >
                Sign Out ({actor.role})
              </button>
            )}
            <span>© {new Date().getFullYear()} {activeProspect.name}</span>
          </div>
        </div>
      </footer>

      <ProspectCustomizerDrawer
        open={customizerOpen}
        onClose={() => setCustomizerOpen(false)}
        prospects={prospects}
        activeProspect={activeProspect}
        onSelectProspect={handleSelectProspect}
        onPreviewUpdate={handlePreviewUpdate}
        onSaveToDatabase={handleSaveProspect}
        onCreateProspect={handleCreateProspect}
        isOwner={actor?.role === 'owner'}
      />

      <CheckoutDrawer
        open={checkoutOpen}
        onClose={() => setCheckoutOpen(false)}
        cart={cart}
        prospect={activeProspect}
        authToken={activeToken}
        defaultEmail={actor?.email || ''}
        defaultName={actor?.name || ''}
        onUpdateQty={handleUpdateCartQty}
        onClearCart={() => setCart([])}
        onOrderCompleted={handleOrderCompleted}
      />
    </div>
  );
}
