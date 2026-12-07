import crypto from 'crypto';
import { count } from 'drizzle-orm';
import { db } from './index.ts';
import {
  analyticsEvents,
  emailNotifications,
  inventory,
  menuItems,
  messages,
  orderItems,
  orders,
  prospects,
  reservations,
} from './schema.ts';

let seedPromise: Promise<void> | null = null;
let seeded = false;

export const PROSPECT_PRESETS = [
  {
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
    pitchSummary:
      'Beautiful food gallery, interactive menu, table reservation and WhatsApp enquiry platform.',
    heroImage: '/src/assets/images/hero_garden_dining_1796657982263.jpg',
  },
  {
    slug: 'cafedeli',
    name: 'CafeDeli Restaurant',
    category: 'Artisanal Cafe & Kitchen',
    neighborhood: 'Koinange Street, Nairobi CBD',
    address: 'Koinange Street, Nairobi CBD',
    phone: '+254 700 168890',
    whatsapp: '254700168890',
    tagline: 'Freshly roasted Kenyan coffee, gourmet deli plates, and express CBD pickup',
    heroHeadline: 'Handcrafted deli plates and espresso in the heart of Nairobi',
    heroSubheadline:
      'Browse daily bakes, build your lunch order in seconds, pay securely online, and pick up hot without waiting in line.',
    accentColor: '#0F172A',
    currency: 'KES',
    pitchSummary:
      'Digital menu, food gallery, CBD location showcase and direct mobile ordering.',
    heroImage: '/src/assets/images/dish_artisan_brunch_1796657982624.jpg',
  },
  {
    slug: 'cafe-bistro',
    name: 'Cafe Bistro',
    category: 'All-Day Bistro & Bakery',
    neighborhood: 'Rubis Nyayo Stadium, Nairobi',
    address: 'Uhuru Highway, Rubis Nyayo Stadium, Nairobi',
    phone: '+254 703 272033',
    whatsapp: '254703272033',
    tagline: 'Artisan viennoiserie, specialty roasts, and warm evening bistro fare',
    heroHeadline: 'Morning patisserie and all-day bistro hospitality',
    heroSubheadline:
      'Order fresh pastries, specialty drinks, or dinner platters online with instant kitchen updates and WhatsApp concierge.',
    accentColor: '#7C2D12',
    currency: 'KES',
    pitchSummary:
      'Professional online menu, bakery showcase, direct orders and promotional specials.',
    heroImage: '/src/assets/images/gallery_pastry_espresso_1796657983304.jpg',
  },
  {
    slug: 'cold-springs-karen',
    name: 'Cold Springs Karen Boutique Hotel',
    category: 'Boutique Hotel & Dining',
    neighborhood: 'Karen, Nairobi',
    address: 'Karen Road, Karen, Nairobi',
    phone: '+254 712 449429',
    whatsapp: '254712449429',
    tagline: 'Tranquil garden suites, poolside dining, and curated Karen retreats',
    heroHeadline: 'Unhurried Karen sanctuary for stays, dining, and events',
    heroSubheadline:
      'Reserve poolside tables, book private garden suites, and coordinate bespoke stay packages with our Karen hospitality team.',
    accentColor: '#1E3A5F',
    currency: 'KES',
    pitchSummary:
      'Hotel suite gallery, accommodation packages, restaurant menu and booking enquiries.',
    heroImage: '/src/assets/images/gallery_boutique_terrace_1796657983222.jpg',
  },
  {
    slug: 'house-of-waine',
    name: 'House of Waine',
    category: 'Heritage Boutique Estate',
    neighborhood: 'Karen, Nairobi',
    address: 'Masai Lane, Karen, Nairobi',
    phone: '+254 733 414215',
    whatsapp: '254733414215',
    tagline: 'Refined manor dining, private celebrations, and lush Karen grounds',
    heroHeadline: 'Intimate estate dining and private hospitality in Karen',
    heroSubheadline:
      'Experience bespoke tasting menus, garden terrace reservations, and attentive concierge coordination from arrival to departure.',
    accentColor: '#3F2E21',
    currency: 'KES',
    pitchSummary:
      'Accommodation, fine dining, private events and curated guest booking experience.',
    heroImage: '/src/assets/images/gallery_boutique_terrace_1796657983222.jpg',
  },
];

const INITIAL_MENU = [
  {
    slug: 'herb-crusted-beef-tenderloin',
    name: 'Herb-Crusted Kenyan Beef Tenderloin',
    description:
      'Highland prime tenderloin seared with rosemary butter over parsnip veloute, charred broccolini, and reduced Merlot jus.',
    category: 'Mains',
    priceKes: 3400,
    priceUsdCents: 2800,
    imageUrl: '/src/assets/images/dish_signature_steak_1796657982392.jpg',
    dietary: 'Gluten-Free · Highland Prime',
    prepMinutes: 22,
    featured: true,
    sku: 'STV-MAIN-01',
    stockCount: 22,
    lowStockThreshold: 5,
    supplier: 'Laikipia Ranch Cuts',
  },
  {
    slug: 'saffron-tiger-prawn-tagliatelle',
    name: 'Saffron Tagliatelle & Tiger Prawns',
    description:
      'Hand-rolled saffron pasta tossed with grilled Lamu tiger prawns, blistered vine tomatoes, charred lemon, and cold-pressed basil oil.',
    category: 'Mains',
    priceKes: 2950,
    priceUsdCents: 2400,
    imageUrl: '/src/assets/images/dish_seafood_pasta_1796657982653.jpg',
    dietary: "Chef's Signature · Coastal Catch",
    prepMinutes: 18,
    featured: true,
    sku: 'STV-MAIN-02',
    stockCount: 18,
    lowStockThreshold: 5,
    supplier: 'Mombasa Marine Co-op',
  },
  {
    slug: 'westlands-sourdough-club',
    name: 'Artisan Sourdough Club & Rosemary Fries',
    description:
      'Triple-stacked toasted country sourdough layered with Hass avocado, smoked bacon, heirloom tomato, and hand-cut rosemary sea-salt fries.',
    category: 'Starters',
    priceKes: 1650,
    priceUsdCents: 1400,
    imageUrl: '/src/assets/images/dish_artisan_brunch_1796657982624.jpg',
    dietary: 'House Favorite · All-Day',
    prepMinutes: 14,
    featured: true,
    sku: 'STV-STR-01',
    stockCount: 30,
    lowStockThreshold: 6,
    supplier: 'Tigoni Bakery & Greens',
  },
  {
    slug: 'pistachio-raspberry-tart',
    name: 'Roasted Pistachio & Berry Tart',
    description:
      'Crisp French pate sucree filled with whipped pistachio frangipane, vanilla bean mascarpone, and fresh highland raspberries.',
    category: 'Patisserie & Cafe',
    priceKes: 950,
    priceUsdCents: 800,
    imageUrl: '/src/assets/images/gallery_pastry_espresso_1796657983304.jpg',
    dietary: 'Vegetarian · Baked Fresh Daily',
    prepMinutes: 6,
    featured: false,
    sku: 'STV-PAT-01',
    stockCount: 14,
    lowStockThreshold: 4,
    supplier: 'In-House Patisserie',
  },
  {
    slug: 'butter-croissant-espresso-flight',
    name: 'Cultured Butter Croissant & Single-Origin Latte',
    description:
      'Laminated 27-layer butter croissant paired with double-shot Nyeri AA espresso steamed to microfoam perfection.',
    category: 'Patisserie & Cafe',
    priceKes: 850,
    priceUsdCents: 700,
    imageUrl: '/src/assets/images/gallery_pastry_espresso_1796657983304.jpg',
    dietary: 'Vegetarian · Morning Service',
    prepMinutes: 8,
    featured: false,
    sku: 'STV-PAT-02',
    stockCount: 28,
    lowStockThreshold: 6,
    supplier: 'Nyeri Roasters & Bakery',
  },
  {
    slug: 'charred-avocado-burrata',
    name: 'Charred Avocado & Heritage Tomato Plate',
    description:
      'Wood-grilled Karen avocado with creamy burrata, toasted pine nuts, pomegranate molasses, and warm focaccia soldiers.',
    category: 'Starters',
    priceKes: 1450,
    priceUsdCents: 1200,
    imageUrl: '/src/assets/images/dish_artisan_brunch_1796657982624.jpg',
    dietary: 'Vegetarian · Seasonal Harvest',
    prepMinutes: 12,
    featured: false,
    sku: 'STV-STR-02',
    stockCount: 4,
    lowStockThreshold: 5,
    supplier: 'Karen Organic Growers',
  },
  {
    slug: 'garden-hibiscus-citrus-spritz',
    name: 'Botanical Hibiscus & Tangawizi Spritz',
    description:
      'Cold-steeped hibiscus petals, fresh Kenyan ginger, pressed lime, and sparkling spring water over hand-cut botanical ice.',
    category: 'Beverages',
    priceKes: 750,
    priceUsdCents: 600,
    imageUrl: '/src/assets/images/hero_garden_dining_1796657982263.jpg',
    dietary: 'Zero-Proof · Vegan',
    prepMinutes: 5,
    featured: false,
    sku: 'STV-BEV-01',
    stockCount: 40,
    lowStockThreshold: 8,
    supplier: 'Bar Botanicals',
  },
  {
    slug: 'karen-veranda-day-retreat',
    name: 'Poolside Veranda Day Suite & Lunch Package',
    description:
      'Full-day access to private teak loungers, heated garden pool, welcome espresso service, and a two-course chef tasting lunch.',
    category: 'Boutique Stays',
    priceKes: 18500,
    priceUsdCents: 14500,
    imageUrl: '/src/assets/images/gallery_boutique_terrace_1796657983222.jpg',
    dietary: 'Boutique Experience · Two Guests',
    prepMinutes: 15,
    featured: false,
    sku: 'STV-STAY-01',
    stockCount: 6,
    lowStockThreshold: 2,
    supplier: 'Guest Concierge',
  },
];

export async function ensureSeeded(): Promise<void> {
  if (seeded) return;
  if (seedPromise) return seedPromise;

  seedPromise = (async () => {
    try {
      const [{ value: prospectCount }] = await db.select({ value: count() }).from(prospects);
      if (prospectCount === 0) {
        await db.insert(prospects).values(PROSPECT_PRESETS);
      }

      const [{ value: menuCount }] = await db.select({ value: count() }).from(menuItems);
      if (menuCount === 0) {
        const insertedMenu: { id: number; name: string; priceKes: number }[] = [];
        for (const item of INITIAL_MENU) {
          const [created] = await db
            .insert(menuItems)
            .values({
              slug: item.slug,
              name: item.name,
              description: item.description,
              category: item.category,
              priceKes: item.priceKes,
              priceUsdCents: item.priceUsdCents,
              imageUrl: item.imageUrl,
              dietary: item.dietary,
              prepMinutes: item.prepMinutes,
              isAvailable: true,
              featured: item.featured,
            })
            .returning();

          await db.insert(inventory).values({
            menuItemId: created.id,
            sku: item.sku,
            stockCount: item.stockCount,
            lowStockThreshold: item.lowStockThreshold,
            unit: 'portions',
            supplier: item.supplier,
          });

          insertedMenu.push({ id: created.id, name: created.name, priceKes: created.priceKes });
        }

        const [{ value: orderCount }] = await db.select({ value: count() }).from(orders);
        if (orderCount === 0 && insertedMenu.length >= 3) {
          const demoToken1 = crypto.randomBytes(16).toString('hex');
          const demoToken2 = crypto.randomBytes(16).toString('hex');

          const [ord1] = await db
            .insert(orders)
            .values({
              orderNumber: 'ORD-1041',
              userUid: 'demo-guest-1',
              trackingToken: demoToken1,
              prospectSlug: 'about-thyme',
              customerName: 'Amara Ochieng',
              customerEmail: 'amara.ochieng@example.co.ke',
              customerPhone: '+254 722 418902',
              fulfillmentType: 'dine_in',
              currency: 'KES',
              totalAmount: insertedMenu[0].priceKes + insertedMenu[6].priceKes,
              stripeAmountSmallestUnit: (insertedMenu[0].priceKes + insertedMenu[6].priceKes) * 100,
              stripeSessionId: 'cs_seed_demo_1041',
              paymentStatus: 'paid',
              status: 'completed',
              notes: 'Garden Table 4 · Anniversary dinner',
            })
            .returning();

          await db.insert(orderItems).values([
            {
              orderId: ord1.id,
              menuItemId: insertedMenu[0].id,
              itemName: insertedMenu[0].name,
              quantity: 1,
              unitPrice: insertedMenu[0].priceKes,
            },
            {
              orderId: ord1.id,
              menuItemId: insertedMenu[6].id,
              itemName: insertedMenu[6].name,
              quantity: 1,
              unitPrice: insertedMenu[6].priceKes,
            },
          ]);

          const [ord2] = await db
            .insert(orders)
            .values({
              orderNumber: 'ORD-1042',
              userUid: 'demo-guest-2',
              trackingToken: demoToken2,
              prospectSlug: 'about-thyme',
              customerName: 'Daniel Kamau',
              customerEmail: 'dkamau@example.co.ke',
              customerPhone: '+254 714 902311',
              fulfillmentType: 'delivery',
              deliveryAddress: 'Riverside Drive, Suite 8B, Nairobi',
              currency: 'KES',
              totalAmount: insertedMenu[1].priceKes + insertedMenu[3].priceKes,
              stripeAmountSmallestUnit: (insertedMenu[1].priceKes + insertedMenu[3].priceKes) * 100,
              stripeSessionId: 'cs_seed_demo_1042',
              paymentStatus: 'paid',
              status: 'preparing',
              notes: 'Extra charred lemon on the side please',
            })
            .returning();

          await db.insert(orderItems).values([
            {
              orderId: ord2.id,
              menuItemId: insertedMenu[1].id,
              itemName: insertedMenu[1].name,
              quantity: 1,
              unitPrice: insertedMenu[1].priceKes,
            },
            {
              orderId: ord2.id,
              menuItemId: insertedMenu[3].id,
              itemName: insertedMenu[3].name,
              quantity: 1,
              unitPrice: insertedMenu[3].priceKes,
            },
          ]);

          await db.insert(messages).values([
            {
              orderId: ord2.id,
              orderNumber: 'ORD-1042',
              userUid: 'demo-guest-2',
              senderRole: 'buyer',
              senderName: 'Daniel Kamau',
              body: 'Hi team, could we include extra napkins and cutlery for Riverside delivery?',
            },
            {
              orderId: ord2.id,
              orderNumber: 'ORD-1042',
              userUid: 'demo-guest-2',
              senderRole: 'owner',
              senderName: 'Kitchen Concierge',
              body: 'Certainly Daniel — packed two full cutlery sets and extra lemon wedges. Chef is finishing the saffron prawns now.',
            },
          ]);

          await db.insert(reservations).values([
            {
              confirmationCode: 'RES-8841',
              userUid: 'demo-guest-1',
              prospectSlug: 'about-thyme',
              guestName: 'Wanjiku Mwangi',
              guestEmail: 'wanjiku.m@example.co.ke',
              guestPhone: '+254 720 331984',
              partySize: 4,
              reservationDate: new Date(Date.now() + 86400000).toISOString().slice(0, 10),
              reservationTime: '19:30',
              seatingZone: 'Garden Courtyard',
              specialRequests: 'Quiet corner table near fairy lights',
              status: 'confirmed',
            },
            {
              confirmationCode: 'RES-8842',
              userUid: 'demo-guest-3',
              prospectSlug: 'about-thyme',
              guestName: 'Tariq Hassan',
              guestEmail: 'tariq.h@example.co.ke',
              guestPhone: '+254 735 881204',
              partySize: 2,
              reservationDate: new Date().toISOString().slice(0, 10),
              reservationTime: '13:00',
              seatingZone: 'Private Veranda',
              specialRequests: 'One gluten-free menu',
              status: 'seated',
            },
          ]);

          await db.insert(emailNotifications).values([
            {
              recipientEmail: 'dkamau@example.co.ke',
              subject: 'Order ORD-1042 is now Preparing — About Thyme Restaurant',
              bodyPreview:
                'Your order ORD-1042 (KES 3,900) is confirmed and currently being prepared in our Westlands kitchen.',
              eventType: 'order_status_preparing',
              deliveryMode: 'logged_preview',
              status: 'sent',
            },
            {
              recipientEmail: 'wanjiku.m@example.co.ke',
              subject: 'Table Confirmed (RES-8841) — About Thyme Restaurant',
              bodyPreview:
                'We look forward to welcoming your party of 4 to the Garden Courtyard at 19:30.',
              eventType: 'reservation_confirmed',
              deliveryMode: 'logged_preview',
              status: 'sent',
            },
          ]);

          const seedEvents = [
            { prospectSlug: 'about-thyme', eventType: 'page_view', metadata: '{"source":"direct"}' },
            { prospectSlug: 'about-thyme', eventType: 'page_view', metadata: '{"source":"instagram"}' },
            { prospectSlug: 'about-thyme', eventType: 'menu_view', metadata: '{"category":"Mains"}' },
            { prospectSlug: 'about-thyme', eventType: 'gallery_open', metadata: '{"photo":"garden"}' },
            { prospectSlug: 'about-thyme', eventType: 'checkout_started', metadata: '{"items":2}' },
            { prospectSlug: 'about-thyme', eventType: 'order_paid', metadata: '{"order":"ORD-1041"}' },
            { prospectSlug: 'about-thyme', eventType: 'order_paid', metadata: '{"order":"ORD-1042"}' },
            { prospectSlug: 'about-thyme', eventType: 'reservation_created', metadata: '{"party":4}' },
            { prospectSlug: 'cafedeli', eventType: 'page_view', metadata: '{"source":"search"}' },
            { prospectSlug: 'cold-springs-karen', eventType: 'whatsapp_click', metadata: '{"channel":"concierge"}' },
          ];
          await db.insert(analyticsEvents).values(seedEvents);
        }
      }

      seeded = true;
    } catch (error) {
      seedPromise = null;
      throw error;
    }
  })();

  return seedPromise;
}
