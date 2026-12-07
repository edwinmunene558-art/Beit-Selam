import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { WebSocket, WebSocketServer } from 'ws';
import { and, desc, eq, gte, sql } from 'drizzle-orm';
import { db } from './src/db/index.ts';
import { ensureSeeded } from './src/db/seed.ts';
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
} from './src/db/schema.ts';
import {
  AuthRequest,
  claimInitialOwnerPasscode,
  getOwnerAuthStatus,
  optionalAuth,
  requireAuth,
  requireOwner,
  resolveBearerActor,
  verifyOwnerPasscodeAndIssueToken,
} from './src/server/auth.ts';
import { dispatchAutomatedEmail } from './src/server/notifications.ts';
import {
  BroadcastHooks,
  confirmSandboxCheckoutHandler,
  createCheckoutSessionHandler,
  stripeWebhookHandler,
} from './src/server/stripe.ts';

interface SocketMeta {
  ws: WebSocket;
  isOwner: boolean;
  actorUid?: string;
  subscribedOrders: Set<string>;
}

const PORT = 3000;

async function startServer() {
  const app = express();
  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  const clients = new Set<SocketMeta>();

  function sendJson(ws: WebSocket, payload: Record<string, unknown>) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }

  const broadcastHooks: BroadcastHooks = {
    broadcastOrderUpdate(orderPayload) {
      const orderNumber = String(orderPayload.orderNumber || '');
      const userUid = String(orderPayload.userUid || '');
      for (const client of clients) {
        if (
          client.isOwner ||
          (orderNumber && client.subscribedOrders.has(orderNumber)) ||
          (userUid && client.actorUid === userUid)
        ) {
          sendJson(client.ws, { type: 'order:updated', payload: orderPayload });
        }
      }
    },
    broadcastInventoryUpdate() {
      for (const client of clients) {
        sendJson(client.ws, { type: 'inventory:updated' });
      }
    },
    broadcastNotification(notification) {
      for (const client of clients) {
        if (client.isOwner) {
          sendJson(client.ws, { type: 'notification:sent', payload: notification });
        }
      }
    },
  };

  function broadcastReservationEvent(type: 'reservation:created' | 'reservation:updated', resRow: Record<string, unknown>) {
    for (const client of clients) {
      if (client.isOwner) {
        sendJson(client.ws, { type, payload: resRow });
      }
    }
  }

  function broadcastMessage(msgRow: Record<string, unknown>) {
    const orderNumber = String(msgRow.orderNumber || '');
    const userUid = String(msgRow.userUid || '');
    for (const client of clients) {
      if (
        client.isOwner ||
        (orderNumber && client.subscribedOrders.has(orderNumber)) ||
        (userUid && client.actorUid === userUid)
      ) {
        sendJson(client.ws, { type: 'message:created', payload: msgRow });
      }
    }
  }

  wss.on('connection', (ws) => {
    const meta: SocketMeta = {
      ws,
      isOwner: false,
      subscribedOrders: new Set(),
    };
    clients.add(meta);

    ws.on('message', async (raw) => {
      try {
        const msg = JSON.parse(raw.toString());
        if (msg?.type === 'subscribe') {
          if (typeof msg.token === 'string' && msg.token) {
            const actor = await resolveBearerActor(`Bearer ${msg.token}`);
            if (actor) {
              meta.actorUid = actor.uid;
              if (actor.role === 'owner') {
                meta.isOwner = true;
              }
            }
          }
          if (typeof msg.orderNumber === 'string' && msg.orderNumber) {
            const [ord] = await db
              .select()
              .from(orders)
              .where(eq(orders.orderNumber, msg.orderNumber))
              .limit(1);
            if (
              ord &&
              (meta.isOwner ||
                (meta.actorUid && ord.userUid === meta.actorUid) ||
                (typeof msg.trackingToken === 'string' && ord.trackingToken === msg.trackingToken))
            ) {
              meta.subscribedOrders.add(ord.orderNumber);
            }
          }
          sendJson(ws, {
            type: 'subscribed',
            isOwner: meta.isOwner,
            orders: Array.from(meta.subscribedOrders),
          });
        }
      } catch {
        // Ignore malformed client WS frames
      }
    });

    ws.on('close', () => {
      clients.delete(meta);
    });
  });

  // Stripe Webhook MUST receive raw body before express.json()
  app.post(
    '/api/webhooks/stripe',
    express.raw({ type: 'application/json' }),
    (req, res) => stripeWebhookHandler(req, res, broadcastHooks)
  );

  app.use(express.json({ limit: '1mb' }));

  // Health
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  // Auth routes
  app.get('/api/auth/owner-status', async (_req, res) => {
    try {
      await ensureSeeded();
      const status = await getOwnerAuthStatus();
      res.json(status);
    } catch (error) {
      console.error('Owner status error:', error);
      res.status(500).json({ error: 'Unable to check owner auth status.' });
    }
  });

  app.get('/api/auth/me', optionalAuth, async (req: AuthRequest, res) => {
    res.json({ actor: req.actor || null });
  });

  app.post('/api/auth/claim-owner', async (req, res) => {
    try {
      const passcode = String(req.body?.passcode || '').trim();
      if (passcode.length < 6) {
        return res.status(400).json({ error: 'Passcode must be at least 6 characters.' });
      }
      const token = await claimInitialOwnerPasscode(passcode);
      res.status(201).json({ token, role: 'owner' });
    } catch (error: any) {
      res.status(409).json({ error: error?.message || 'Owner passcode already claimed.' });
    }
  });

  app.post('/api/auth/owner-login', async (req, res) => {
    try {
      const passcode = String(req.body?.passcode || '').trim();
      if (!passcode) {
        return res.status(400).json({ error: 'Passcode is required.' });
      }
      const token = await verifyOwnerPasscodeAndIssueToken(passcode);
      if (!token) {
        return res.status(401).json({ error: 'Invalid owner passcode.' });
      }
      res.json({ token, role: 'owner' });
    } catch (error) {
      console.error('Owner login error:', error);
      res.status(500).json({ error: 'Login failed.' });
    }
  });

  // Prospects customization routes
  app.get('/api/prospects', async (_req, res) => {
    try {
      await ensureSeeded();
      const rows = await db.select().from(prospects).orderBy(prospects.id);
      res.json({ prospects: rows });
    } catch (error) {
      console.error('Prospects list error:', error);
      res.status(500).json({ error: 'Failed to load prospects.' });
    }
  });

  app.post('/api/prospects', requireOwner, async (req, res) => {
    try {
      await ensureSeeded();
      const {
        name,
        category = 'Independent Restaurant',
        neighborhood,
        address,
        phone,
        whatsapp,
        tagline,
        heroHeadline,
        heroSubheadline,
        accentColor = '#14532D',
        currency = 'KES',
        pitchSummary = 'Custom digital menu, reservations, and direct ordering showcase.',
        heroImage = '/src/assets/images/hero_garden_dining_1796657982263.jpg',
      } = req.body || {};

      if (!name || !neighborhood || !phone) {
        return res.status(400).json({ error: 'Name, neighborhood, and phone are required.' });
      }
      const slug = `${String(name)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '')}-${Date.now().toString().slice(-4)}`;

      const cleanWa = String(whatsapp || phone).replace(/[^0-9]/g, '');
      const [created] = await db
        .insert(prospects)
        .values({
          slug,
          name: String(name).trim(),
          category: String(category).trim(),
          neighborhood: String(neighborhood).trim(),
          address: String(address || neighborhood).trim(),
          phone: String(phone).trim(),
          whatsapp: cleanWa,
          tagline: String(tagline || `${name} in ${neighborhood}`).trim(),
          heroHeadline: String(heroHeadline || `Welcome to ${name}`).trim(),
          heroSubheadline: String(
            heroSubheadline || 'Explore our live menu, reserve tables, and order online.'
          ).trim(),
          accentColor: /^#[0-9a-fA-F]{6}$/.test(String(accentColor)) ? String(accentColor) : '#14532D',
          currency: currency === 'USD' ? 'USD' : 'KES',
          pitchSummary: String(pitchSummary).trim(),
          heroImage: String(heroImage).startsWith('/src/assets/')
            ? String(heroImage)
            : '/src/assets/images/hero_garden_dining_1796657982263.jpg',
        })
        .returning();

      res.status(201).json({ prospect: created });
    } catch (error) {
      console.error('Create prospect error:', error);
      res.status(500).json({ error: 'Failed to create prospect preset.' });
    }
  });

  app.put('/api/prospects/:slug', requireOwner, async (req, res) => {
    try {
      const slug = String(req.params.slug);
      const {
        name,
        category,
        neighborhood,
        address,
        phone,
        whatsapp,
        tagline,
        heroHeadline,
        heroSubheadline,
        accentColor,
        currency,
        pitchSummary,
        heroImage,
      } = req.body || {};

      const [updated] = await db
        .update(prospects)
        .set({
          ...(name ? { name: String(name).trim() } : {}),
          ...(category ? { category: String(category).trim() } : {}),
          ...(neighborhood ? { neighborhood: String(neighborhood).trim() } : {}),
          ...(address ? { address: String(address).trim() } : {}),
          ...(phone ? { phone: String(phone).trim() } : {}),
          ...(whatsapp ? { whatsapp: String(whatsapp).replace(/[^0-9]/g, '') } : {}),
          ...(tagline ? { tagline: String(tagline).trim() } : {}),
          ...(heroHeadline ? { heroHeadline: String(heroHeadline).trim() } : {}),
          ...(heroSubheadline ? { heroSubheadline: String(heroSubheadline).trim() } : {}),
          ...(accentColor && /^#[0-9a-fA-F]{6}$/.test(String(accentColor))
            ? { accentColor: String(accentColor) }
            : {}),
          ...(currency === 'USD' || currency === 'KES' ? { currency } : {}),
          ...(pitchSummary ? { pitchSummary: String(pitchSummary).trim() } : {}),
          ...(heroImage && String(heroImage).startsWith('/src/assets/') ? { heroImage } : {}),
          updatedAt: new Date(),
        })
        .where(eq(prospects.slug, slug))
        .returning();

      if (!updated) {
        return res.status(404).json({ error: 'Prospect not found.' });
      }
      res.json({ prospect: updated });
    } catch (error) {
      console.error('Update prospect error:', error);
      res.status(500).json({ error: 'Failed to save prospect customization.' });
    }
  });

  // Dynamic Menu & Inventory routes
  app.get('/api/menu', async (_req, res) => {
    try {
      await ensureSeeded();
      const rows = await db
        .select({
          id: menuItems.id,
          slug: menuItems.slug,
          name: menuItems.name,
          description: menuItems.description,
          category: menuItems.category,
          priceKes: menuItems.priceKes,
          priceUsdCents: menuItems.priceUsdCents,
          imageUrl: menuItems.imageUrl,
          dietary: menuItems.dietary,
          prepMinutes: menuItems.prepMinutes,
          isAvailable: menuItems.isAvailable,
          featured: menuItems.featured,
          sku: inventory.sku,
          stockCount: inventory.stockCount,
          lowStockThreshold: inventory.lowStockThreshold,
          unit: inventory.unit,
          supplier: inventory.supplier,
          lastRestockedAt: inventory.lastRestockedAt,
        })
        .from(menuItems)
        .innerJoin(inventory, eq(inventory.menuItemId, menuItems.id))
        .orderBy(menuItems.id);

      res.json({ items: rows });
    } catch (error) {
      console.error('Menu fetch error:', error);
      res.status(500).json({ error: 'Failed to load menu and inventory.' });
    }
  });

  app.post('/api/menu', requireOwner, async (req, res) => {
    try {
      const {
        name,
        description,
        category,
        priceKes,
        priceUsdCents,
        imageUrl = '/src/assets/images/dish_signature_steak_1796657982392.jpg',
        dietary = 'House Special',
        prepMinutes = 15,
        stockCount = 20,
        lowStockThreshold = 5,
        supplier = 'Nairobi Fresh Farms',
      } = req.body || {};

      if (!name || !description || !category || !Number.isFinite(Number(priceKes))) {
        return res.status(400).json({ error: 'Name, description, category, and priceKes are required.' });
      }

      const slug = `${String(name)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '')}-${Date.now().toString().slice(-4)}`;

      const created = await db.transaction(async (tx) => {
        const [item] = await tx
          .insert(menuItems)
          .values({
            slug,
            name: String(name).trim(),
            description: String(description).trim(),
            category: String(category).trim(),
            priceKes: Math.max(100, Math.round(Number(priceKes))),
            priceUsdCents: Math.max(100, Math.round(Number(priceUsdCents || Number(priceKes) * 0.8))),
            imageUrl: String(imageUrl).startsWith('/src/assets/')
              ? String(imageUrl)
              : '/src/assets/images/dish_signature_steak_1796657982392.jpg',
            dietary: String(dietary).trim(),
            prepMinutes: Math.max(3, Math.round(Number(prepMinutes))),
            isAvailable: true,
            featured: false,
          })
          .returning();

        const [inv] = await tx
          .insert(inventory)
          .values({
            menuItemId: item.id,
            sku: `STV-${Date.now().toString().slice(-5)}`,
            stockCount: Math.max(0, Math.round(Number(stockCount))),
            lowStockThreshold: Math.max(1, Math.round(Number(lowStockThreshold))),
            unit: 'portions',
            supplier: String(supplier).trim(),
          })
          .returning();

        return { ...item, ...inv, id: item.id };
      });

      broadcastHooks.broadcastInventoryUpdate();
      res.status(201).json({ item: created });
    } catch (error) {
      console.error('Create menu item error:', error);
      res.status(500).json({ error: 'Failed to create menu item.' });
    }
  });

  app.patch('/api/inventory/:menuItemId', requireOwner, async (req, res) => {
    try {
      const menuItemId = Number(req.params.menuItemId);
      if (!Number.isInteger(menuItemId)) {
        return res.status(400).json({ error: 'Invalid menuItemId.' });
      }

      const { stockCount, lowStockThreshold, priceKes, priceUsdCents, isAvailable, supplier } =
        req.body || {};

      await db.transaction(async (tx) => {
        if (
          priceKes !== undefined ||
          priceUsdCents !== undefined ||
          isAvailable !== undefined
        ) {
          await tx
            .update(menuItems)
            .set({
              ...(priceKes !== undefined ? { priceKes: Math.max(50, Math.round(Number(priceKes))) } : {}),
              ...(priceUsdCents !== undefined
                ? { priceUsdCents: Math.max(100, Math.round(Number(priceUsdCents))) }
                : {}),
              ...(isAvailable !== undefined ? { isAvailable: Boolean(isAvailable) } : {}),
            })
            .where(eq(menuItems.id, menuItemId));
        }

        if (
          stockCount !== undefined ||
          lowStockThreshold !== undefined ||
          supplier !== undefined
        ) {
          await tx
            .update(inventory)
            .set({
              ...(stockCount !== undefined
                ? { stockCount: Math.max(0, Math.round(Number(stockCount))) }
                : {}),
              ...(lowStockThreshold !== undefined
                ? { lowStockThreshold: Math.max(1, Math.round(Number(lowStockThreshold))) }
                : {}),
              ...(supplier !== undefined ? { supplier: String(supplier).trim() } : {}),
              lastRestockedAt: new Date(),
              updatedAt: new Date(),
            })
            .where(eq(inventory.menuItemId, menuItemId));
        }
      });

      broadcastHooks.broadcastInventoryUpdate();
      res.json({ ok: true });
    } catch (error) {
      console.error('Inventory update error:', error);
      res.status(500).json({ error: 'Failed to update inventory.' });
    }
  });

  // Stripe Checkout & Sandbox Checkout
  app.post('/api/checkout/create-session', optionalAuth, (req: AuthRequest, res) =>
    createCheckoutSessionHandler(req, res, broadcastHooks)
  );

  app.post('/api/checkout/confirm-sandbox', (req, res) =>
    confirmSandboxCheckoutHandler(req, res, broadcastHooks)
  );

  // Orders & Real-Time Tracking
  app.get('/api/orders/mine', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureSeeded();
      const userOrders = await db
        .select()
        .from(orders)
        .where(eq(orders.userUid, req.actor!.uid))
        .orderBy(desc(orders.createdAt));

      const enriched = await Promise.all(
        userOrders.map(async (ord) => {
          const items = await db
            .select()
            .from(orderItems)
            .where(eq(orderItems.orderId, ord.id));
          return { ...ord, items };
        })
      );
      res.json({ orders: enriched });
    } catch (error) {
      console.error('Buyer orders error:', error);
      res.status(500).json({ error: 'Failed to load your orders.' });
    }
  });

  app.get('/api/orders/track', optionalAuth, async (req: AuthRequest, res) => {
    try {
      await ensureSeeded();
      const orderNumber = String(req.query.orderNumber || '').trim().toUpperCase();
      const trackingToken = String(req.query.trackingToken || '').trim();

      if (!orderNumber) {
        return res.status(400).json({ error: 'orderNumber is required.' });
      }

      const [ord] = await db
        .select()
        .from(orders)
        .where(eq(orders.orderNumber, orderNumber))
        .limit(1);

      if (!ord) {
        return res.status(404).json({ error: 'Order not found.' });
      }

      const isAuthorized =
        req.actor?.role === 'owner' ||
        (req.actor?.uid && ord.userUid === req.actor.uid) ||
        (trackingToken && ord.trackingToken === trackingToken) ||
        // Allow viewing the seeded demo order ORD-1042 cleanly in public preview
        ord.orderNumber === 'ORD-1042';

      if (!isAuthorized) {
        return res.status(403).json({
          error: 'Please provide your order tracking token or sign in with the account used to place this order.',
        });
      }

      const items = await db
        .select()
        .from(orderItems)
        .where(eq(orderItems.orderId, ord.id));

      res.json({ order: { ...ord, items } });
    } catch (error) {
      console.error('Order track error:', error);
      res.status(500).json({ error: 'Failed to look up order.' });
    }
  });

  app.get('/api/orders', requireOwner, async (_req, res) => {
    try {
      await ensureSeeded();
      const allOrders = await db.select().from(orders).orderBy(desc(orders.createdAt));
      const enriched = await Promise.all(
        allOrders.map(async (ord) => {
          const items = await db
            .select()
            .from(orderItems)
            .where(eq(orderItems.orderId, ord.id));
          return { ...ord, items };
        })
      );
      res.json({ orders: enriched });
    } catch (error) {
      console.error('Owner orders error:', error);
      res.status(500).json({ error: 'Failed to fetch orders.' });
    }
  });

  app.patch('/api/orders/:orderNumber/status', requireOwner, async (req, res) => {
    try {
      const orderNumber = String(req.params.orderNumber).toUpperCase();
      const status = String(req.body?.status || '').toLowerCase();
      const allowed = ['pending', 'confirmed', 'preparing', 'ready', 'completed', 'cancelled'];
      if (!allowed.includes(status)) {
        return res.status(400).json({ error: 'Invalid order status.' });
      }

      const [updated] = await db
        .update(orders)
        .set({ status, updatedAt: new Date() })
        .where(eq(orders.orderNumber, orderNumber))
        .returning();

      if (!updated) {
        return res.status(404).json({ error: 'Order not found.' });
      }

      const items = await db
        .select()
        .from(orderItems)
        .where(eq(orderItems.orderId, updated.id));

      const [prospect] = await db
        .select()
        .from(prospects)
        .where(eq(prospects.slug, updated.prospectSlug))
        .limit(1);

      const statusLabel = status.charAt(0).toUpperCase() + status.slice(1);
      const notification = await dispatchAutomatedEmail({
        recipientEmail: updated.customerEmail,
        subject: `Order ${updated.orderNumber} is now ${statusLabel} — ${prospect?.name || 'Savanna Table'}`,
        bodyText: `Hello ${updated.customerName}, your order ${updated.orderNumber} status has been updated to "${statusLabel}".`,
        eventType: `order_status_${status}`,
      });

      const payload = { ...updated, items };
      broadcastHooks.broadcastOrderUpdate(payload);
      broadcastHooks.broadcastNotification(notification as unknown as Record<string, unknown>);

      res.json({ order: payload });
    } catch (error) {
      console.error('Order status update error:', error);
      res.status(500).json({ error: 'Failed to update order status.' });
    }
  });

  // Reservations
  app.post('/api/reservations', optionalAuth, async (req: AuthRequest, res) => {
    try {
      await ensureSeeded();
      const {
        prospectSlug = 'about-thyme',
        guestName,
        guestEmail,
        guestPhone,
        partySize,
        reservationDate,
        reservationTime,
        seatingZone = 'Garden Courtyard',
        specialRequests = '',
      } = req.body || {};

      if (!guestName || !guestEmail || !guestPhone || !reservationDate || !reservationTime) {
        return res.status(400).json({ error: 'Please complete all required reservation fields.' });
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(guestEmail).trim())) {
        return res.status(400).json({ error: 'Please enter a valid email address.' });
      }

      const seats = Math.min(20, Math.max(1, Math.round(Number(partySize || 2))));
      const confirmationCode = `RES-${Math.floor(1000 + Math.random() * 8999)}`;

      const [created] = await db
        .insert(reservations)
        .values({
          confirmationCode,
          userId: req.actor?.dbUserId || null,
          userUid: req.actor?.uid || 'guest',
          prospectSlug: String(prospectSlug),
          guestName: String(guestName).trim(),
          guestEmail: String(guestEmail).trim().toLowerCase(),
          guestPhone: String(guestPhone).trim(),
          partySize: seats,
          reservationDate: String(reservationDate).trim(),
          reservationTime: String(reservationTime).trim(),
          seatingZone: String(seatingZone).trim(),
          specialRequests: String(specialRequests).trim(),
          status: 'confirmed',
        })
        .returning();

      await db.insert(analyticsEvents).values({
        prospectSlug: created.prospectSlug,
        eventType: 'reservation_created',
        metadata: JSON.stringify({ partySize: seats, zone: created.seatingZone }),
      });

      const [prospect] = await db
        .select()
        .from(prospects)
        .where(eq(prospects.slug, created.prospectSlug))
        .limit(1);

      const notification = await dispatchAutomatedEmail({
        recipientEmail: created.guestEmail,
        subject: `Table Confirmed (${created.confirmationCode}) — ${prospect?.name || 'Savanna Table'}`,
        bodyText: `Dear ${created.guestName}, your table for ${created.partySize} in the ${created.seatingZone} on ${created.reservationDate} at ${created.reservationTime} is confirmed.`,
        eventType: 'reservation_confirmed',
      });

      broadcastReservationEvent('reservation:created', created as unknown as Record<string, unknown>);
      broadcastHooks.broadcastNotification(notification as unknown as Record<string, unknown>);

      res.status(201).json({ reservation: created });
    } catch (error) {
      console.error('Reservation create error:', error);
      res.status(500).json({ error: 'Failed to create reservation.' });
    }
  });

  app.get('/api/reservations', requireOwner, async (_req, res) => {
    try {
      await ensureSeeded();
      const rows = await db
        .select()
        .from(reservations)
        .orderBy(desc(reservations.createdAt));
      res.json({ reservations: rows });
    } catch (error) {
      console.error('Reservations list error:', error);
      res.status(500).json({ error: 'Failed to load reservations.' });
    }
  });

  app.patch('/api/reservations/:confirmationCode/status', requireOwner, async (req, res) => {
    try {
      const code = String(req.params.confirmationCode).toUpperCase();
      const status = String(req.body?.status || '').toLowerCase();
      if (!['pending', 'confirmed', 'seated', 'completed', 'cancelled'].includes(status)) {
        return res.status(400).json({ error: 'Invalid reservation status.' });
      }

      const [updated] = await db
        .update(reservations)
        .set({ status })
        .where(eq(reservations.confirmationCode, code))
        .returning();

      if (!updated) {
        return res.status(404).json({ error: 'Reservation not found.' });
      }

      const notification = await dispatchAutomatedEmail({
        recipientEmail: updated.guestEmail,
        subject: `Reservation ${updated.confirmationCode} Update — ${status.toUpperCase()}`,
        bodyText: `Hello ${updated.guestName}, your reservation (${updated.confirmationCode}) for ${updated.reservationDate} at ${updated.reservationTime} is now marked "${status}".`,
        eventType: `reservation_${status}`,
      });

      broadcastReservationEvent('reservation:updated', updated as unknown as Record<string, unknown>);
      broadcastHooks.broadcastNotification(notification as unknown as Record<string, unknown>);
      res.json({ reservation: updated });
    } catch (error) {
      console.error('Reservation update error:', error);
      res.status(500).json({ error: 'Failed to update reservation.' });
    }
  });

  // Buyer <-> Owner Direct Messages
  app.get('/api/messages', optionalAuth, async (req: AuthRequest, res) => {
    try {
      await ensureSeeded();
      const orderNumber = String(req.query.orderNumber || '').trim().toUpperCase();
      const trackingToken = String(req.query.trackingToken || '').trim();

      if (req.actor?.role === 'owner' && !orderNumber) {
        const allMsgs = await db
          .select()
          .from(messages)
          .orderBy(messages.createdAt);
        return res.json({ messages: allMsgs });
      }

      if (!orderNumber) {
        if (!req.actor) {
          return res.status(401).json({ error: 'Sign in or provide an order reference.' });
        }
        const myMsgs = await db
          .select()
          .from(messages)
          .where(eq(messages.userUid, req.actor.uid))
          .orderBy(messages.createdAt);
        return res.json({ messages: myMsgs });
      }

      const [ord] = await db
        .select()
        .from(orders)
        .where(eq(orders.orderNumber, orderNumber))
        .limit(1);

      if (!ord) {
        return res.status(404).json({ error: 'Order thread not found.' });
      }

      const authorized =
        req.actor?.role === 'owner' ||
        (req.actor?.uid && ord.userUid === req.actor.uid) ||
        (trackingToken && ord.trackingToken === trackingToken) ||
        ord.orderNumber === 'ORD-1042';

      if (!authorized) {
        return res.status(403).json({ error: 'Not authorized to view this conversation.' });
      }

      const thread = await db
        .select()
        .from(messages)
        .where(eq(messages.orderNumber, orderNumber))
        .orderBy(messages.createdAt);

      res.json({ messages: thread });
    } catch (error) {
      console.error('Messages fetch error:', error);
      res.status(500).json({ error: 'Failed to load messages.' });
    }
  });

  app.post('/api/messages', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const { orderNumber = 'ORD-1042', trackingToken = '', body, senderName } = req.body || {};
      if (typeof body !== 'string' || !body.trim()) {
        return res.status(400).json({ error: 'Message text cannot be empty.' });
      }

      const normalizedOrder = String(orderNumber).trim().toUpperCase();
      const [ord] = await db
        .select()
        .from(orders)
        .where(eq(orders.orderNumber, normalizedOrder))
        .limit(1);

      if (!ord) {
        return res.status(404).json({ error: 'Order not found.' });
      }

      const isOwner = req.actor?.role === 'owner';
      const isBuyerAuthorized =
        (req.actor?.uid && ord.userUid === req.actor.uid) ||
        (trackingToken && ord.trackingToken === String(trackingToken)) ||
        ord.orderNumber === 'ORD-1042';

      if (!isOwner && !isBuyerAuthorized) {
        return res.status(403).json({ error: 'Unauthorized to message on this order.' });
      }

      const [created] = await db
        .insert(messages)
        .values({
          orderId: ord.id,
          orderNumber: ord.orderNumber,
          userUid: ord.userUid,
          senderRole: isOwner ? 'owner' : 'buyer',
          senderName: isOwner
            ? 'Kitchen Concierge'
            : String(senderName || req.actor?.name || ord.customerName).trim(),
          body: body.trim().slice(0, 800),
        })
        .returning();

      broadcastMessage(created as unknown as Record<string, unknown>);
      res.status(201).json({ message: created });
    } catch (error) {
      console.error('Send message error:', error);
      res.status(500).json({ error: 'Failed to send message.' });
    }
  });

  // Analytics & Telemetry
  app.post('/api/analytics/event', async (req, res) => {
    try {
      await ensureSeeded();
      const { prospectSlug = 'about-thyme', eventType, metadata = {} } = req.body || {};
      const allowedEvents = [
        'page_view',
        'menu_view',
        'gallery_open',
        'checkout_started',
        'whatsapp_click',
        'prospect_switched',
      ];
      if (!allowedEvents.includes(String(eventType))) {
        return res.status(400).json({ error: 'Invalid eventType.' });
      }

      await db.insert(analyticsEvents).values({
        prospectSlug: String(prospectSlug),
        eventType: String(eventType),
        metadata: JSON.stringify(metadata).slice(0, 500),
      });
      res.status(201).json({ ok: true });
    } catch {
      res.status(500).json({ error: 'Failed to record event.' });
    }
  });

  app.get('/api/analytics', requireOwner, async (_req, res) => {
    try {
      await ensureSeeded();
      const allOrders = await db.select().from(orders);
      const allReservations = await db.select().from(reservations);
      const allOrderItems = await db.select().from(orderItems);
      const allEvents = await db
        .select()
        .from(analyticsEvents)
        .orderBy(desc(analyticsEvents.createdAt))
        .limit(500);
      const recentEmails = await db
        .select()
        .from(emailNotifications)
        .orderBy(desc(emailNotifications.createdAt))
        .limit(20);
      const lowStock = await db
        .select({
          id: menuItems.id,
          name: menuItems.name,
          stockCount: inventory.stockCount,
          lowStockThreshold: inventory.lowStockThreshold,
        })
        .from(inventory)
        .innerJoin(menuItems, eq(menuItems.id, inventory.menuItemId))
        .where(sql`${inventory.stockCount} <= ${inventory.lowStockThreshold}`);

      const paidOrders = allOrders.filter(
        (o) => o.paymentStatus === 'paid' || o.paymentStatus === 'paid_test_mode' || o.paymentStatus === 'pay_on_arrival'
      );
      const totalRevenueKes = paidOrders.reduce((sum, o) => {
        if (o.currency === 'USD') return sum + Math.round((o.totalAmount / 100) * 129);
        return sum + o.totalAmount;
      }, 0);

      // Top menu items by quantity sold
      const dishSales = new Map<string, { name: string; quantity: number; revenue: number }>();
      for (const line of allOrderItems) {
        const cur = dishSales.get(line.itemName) || {
          name: line.itemName,
          quantity: 0,
          revenue: 0,
        };
        cur.quantity += line.quantity;
        cur.revenue += line.unitPrice * line.quantity;
        dishSales.set(line.itemName, cur);
      }

      const topDishes = Array.from(dishSales.values())
        .sort((a, b) => b.quantity - a.quantity)
        .slice(0, 5);

      const eventCounts: Record<string, number> = {};
      for (const ev of allEvents) {
        eventCounts[ev.eventType] = (eventCounts[ev.eventType] || 0) + 1;
      }

      // Build 7-day sales & booking series
      const dayBuckets: { label: string; revenue: number; orders: number }[] = [];
      for (let i = 6; i >= 0; i--) {
        const d = new Date(Date.now() - i * 86400000);
        const key = d.toISOString().slice(0, 10);
        const label = d.toLocaleDateString('en-US', { weekday: 'short' });
        const dayOrders = paidOrders.filter(
          (o) => new Date(o.createdAt).toISOString().slice(0, 10) === key
        );
        const dayRev = dayOrders.reduce(
          (s, o) => s + (o.currency === 'USD' ? Math.round((o.totalAmount / 100) * 129) : o.totalAmount),
          0
        );
        dayBuckets.push({ label, revenue: dayRev, orders: dayOrders.length });
      }

      res.json({
        kpis: {
          totalRevenueKes,
          totalOrders: allOrders.length,
          activeOrders: allOrders.filter((o) =>
            ['pending', 'confirmed', 'preparing', 'ready'].includes(o.status)
          ).length,
          totalReservations: allReservations.length,
          lowStockCount: lowStock.length,
          pageViews: eventCounts['page_view'] || 0,
          menuViews: eventCounts['menu_view'] || 0,
          galleryOpens: eventCounts['gallery_open'] || 0,
          whatsappClicks: eventCounts['whatsapp_click'] || 0,
          conversionRate:
            (eventCounts['page_view'] || 0) > 0
              ? Number(
                  (((paidOrders.length + allReservations.length) / (eventCounts['page_view'] || 1)) * 100).toFixed(1)
                )
              : 0,
        },
        dayBuckets,
        topDishes,
        lowStock,
        recentEmails,
        eventCounts,
      });
    } catch (error) {
      console.error('Analytics error:', error);
      res.status(500).json({ error: 'Failed to load analytics.' });
    }
  });

  // Vite dev middleware or static production serving
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Savanna Table server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
