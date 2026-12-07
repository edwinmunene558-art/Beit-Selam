import crypto from 'crypto';
import { eq, sql } from 'drizzle-orm';
import { Request, Response } from 'express';
import Stripe from 'stripe';
import { db } from '../db/index.ts';
import { ensureSeeded } from '../db/seed.ts';
import {
  analyticsEvents,
  inventory,
  menuItems,
  orderItems,
  orders,
  prospects,
} from '../db/schema.ts';
import { AuthRequest } from './auth.ts';
import { dispatchAutomatedEmail } from './notifications.ts';

function getStripeClient(): Stripe | null {
  const key = process.env.STRIPE_SECRET_KEY?.trim();
  if (!key) return null;
  return new Stripe(key);
}

export interface BroadcastHooks {
  broadcastOrderUpdate: (orderPayload: Record<string, unknown>) => void;
  broadcastInventoryUpdate: () => void;
  broadcastNotification: (notification: Record<string, unknown>) => void;
}

export async function confirmOrderPaymentAndNotify(
  orderId: number,
  paymentStatus: 'paid' | 'paid_test_mode' | 'pay_on_arrival',
  paymentIntentId: string | null,
  hooks: BroadcastHooks
) {
  const [updatedOrder] = await db
    .update(orders)
    .set({
      paymentStatus,
      status: 'confirmed',
      stripePaymentIntentId: paymentIntentId,
      updatedAt: new Date(),
    })
    .where(eq(orders.id, orderId))
    .returning();

  if (!updatedOrder) return null;

  await db.insert(analyticsEvents).values({
    prospectSlug: updatedOrder.prospectSlug,
    eventType: 'order_paid',
    metadata: JSON.stringify({
      orderNumber: updatedOrder.orderNumber,
      amount: updatedOrder.totalAmount,
      currency: updatedOrder.currency,
      paymentStatus,
    }),
  });

  const items = await db
    .select()
    .from(orderItems)
    .where(eq(orderItems.orderId, updatedOrder.id));

  const [prospect] = await db
    .select()
    .from(prospects)
    .where(eq(prospects.slug, updatedOrder.prospectSlug))
    .limit(1);

  const venueName = prospect?.name || 'Savanna Table Hospitality';
  const formattedTotal =
    updatedOrder.currency === 'USD'
      ? `$${(updatedOrder.totalAmount / 100).toFixed(2)}`
      : `KES ${updatedOrder.totalAmount.toLocaleString()}`;

  const notification = await dispatchAutomatedEmail({
    recipientEmail: updatedOrder.customerEmail,
    subject: `Order ${updatedOrder.orderNumber} Confirmed — ${venueName}`,
    bodyText: `Hello ${updatedOrder.customerName}, your order ${updatedOrder.orderNumber} (${formattedTotal}) is confirmed with ${venueName}. Track live kitchen progress in your Buyer Dashboard.`,
    eventType: 'order_confirmed',
  });

  const payload = {
    ...updatedOrder,
    items,
  };

  hooks.broadcastOrderUpdate(payload);
  hooks.broadcastNotification(notification as unknown as Record<string, unknown>);
  return payload;
}

export async function createCheckoutSessionHandler(
  req: AuthRequest,
  res: Response,
  hooks: BroadcastHooks
) {
  try {
    await ensureSeeded();
    const {
      prospectSlug = 'about-thyme',
      items,
      customerName,
      customerEmail,
      customerPhone,
      fulfillmentType = 'dine_in',
      deliveryAddress = '',
      notes = '',
      paymentMethod = 'stripe',
    } = req.body || {};

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'Your order bag is empty.' });
    }
    if (typeof customerName !== 'string' || customerName.trim().length < 2) {
      return res.status(400).json({ error: 'Please enter a valid guest name.' });
    }
    if (
      typeof customerEmail !== 'string' ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail.trim())
    ) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    if (typeof customerPhone !== 'string' || customerPhone.trim().length < 6) {
      return res.status(400).json({ error: 'Please enter a valid phone number.' });
    }

    const [prospect] = await db
      .select()
      .from(prospects)
      .where(eq(prospects.slug, String(prospectSlug)))
      .limit(1);

    const activeProspect = prospect || (await db.select().from(prospects).limit(1))[0];
    const currency = activeProspect?.currency === 'USD' ? 'USD' : 'KES';

    const validatedLines: {
      menuItemId: number;
      name: string;
      quantity: number;
      unitPrice: number;
      stripeUnitAmount: number;
    }[] = [];

    const createdResult = await db.transaction(async (tx) => {
      for (const rawLine of items) {
        const menuItemId = Number(rawLine?.menuItemId);
        const quantity = Number(rawLine?.quantity);
        if (!Number.isInteger(menuItemId) || !Number.isInteger(quantity) || quantity < 1 || quantity > 50) {
          throw new Error('INVALID_LINE_ITEM');
        }

        const [menuRow] = await tx
          .select({
            item: menuItems,
            inv: inventory,
          })
          .from(menuItems)
          .innerJoin(inventory, eq(inventory.menuItemId, menuItems.id))
          .where(eq(menuItems.id, menuItemId))
          .limit(1);

        if (!menuRow || !menuRow.item.isAvailable) {
          throw new Error(`ITEM_UNAVAILABLE:${menuItemId}`);
        }
        if (menuRow.inv.stockCount < quantity) {
          throw new Error(`INSUFFICIENT_STOCK:${menuRow.item.name}`);
        }

        await tx
          .update(inventory)
          .set({
            stockCount: sql`${inventory.stockCount} - ${quantity}`,
            updatedAt: new Date(),
          })
          .where(eq(inventory.menuItemId, menuItemId));

        const unitPrice = currency === 'USD' ? menuRow.item.priceUsdCents : menuRow.item.priceKes;
        const stripeUnitAmount =
          currency === 'USD' ? menuRow.item.priceUsdCents : menuRow.item.priceKes * 100;

        validatedLines.push({
          menuItemId: menuRow.item.id,
          name: menuRow.item.name,
          quantity,
          unitPrice,
          stripeUnitAmount,
        });
      }

      const totalAmount = validatedLines.reduce(
        (sum, line) => sum + line.unitPrice * line.quantity,
        0
      );
      const stripeAmountSmallestUnit = validatedLines.reduce(
        (sum, line) => sum + line.stripeUnitAmount * line.quantity,
        0
      );

      const orderNumber = `ORD-${Math.floor(1050 + Math.random() * 8900)}`;
      const trackingToken = crypto.randomBytes(20).toString('hex');

      const [createdOrder] = await tx
        .insert(orders)
        .values({
          orderNumber,
          userId: req.actor?.dbUserId || null,
          userUid: req.actor?.uid || `guest_${trackingToken.slice(0, 12)}`,
          trackingToken,
          prospectSlug: activeProspect?.slug || 'about-thyme',
          customerName: customerName.trim(),
          customerEmail: customerEmail.trim().toLowerCase(),
          customerPhone: customerPhone.trim(),
          fulfillmentType: ['dine_in', 'pickup', 'delivery'].includes(String(fulfillmentType))
            ? String(fulfillmentType)
            : 'dine_in',
          deliveryAddress: String(deliveryAddress || '').trim(),
          currency,
          totalAmount,
          stripeAmountSmallestUnit,
          paymentStatus: paymentMethod === 'pay_on_arrival' ? 'pay_on_arrival' : 'pending',
          status: paymentMethod === 'pay_on_arrival' ? 'confirmed' : 'pending',
          notes: String(notes || '').trim(),
        })
        .returning();

      await tx.insert(orderItems).values(
        validatedLines.map((line) => ({
          orderId: createdOrder.id,
          menuItemId: line.menuItemId,
          itemName: line.name,
          quantity: line.quantity,
          unitPrice: line.unitPrice,
        }))
      );

      await tx.insert(analyticsEvents).values({
        prospectSlug: createdOrder.prospectSlug,
        eventType: 'checkout_started',
        metadata: JSON.stringify({
          orderNumber: createdOrder.orderNumber,
          itemCount: validatedLines.reduce((acc, l) => acc + l.quantity, 0),
        }),
      });

      return { createdOrder, trackingToken };
    });

    hooks.broadcastInventoryUpdate();

    const { createdOrder, trackingToken } = createdResult;

    if (paymentMethod === 'pay_on_arrival') {
      const confirmedPayload = await confirmOrderPaymentAndNotify(
        createdOrder.id,
        'pay_on_arrival',
        null,
        hooks
      );
      return res.status(201).json({
        mode: 'pay_on_arrival',
        order: confirmedPayload,
        trackingToken,
      });
    }

    const stripe = getStripeClient();
    const baseUrl =
      process.env.APP_URL && process.env.APP_URL !== 'MY_APP_URL'
        ? process.env.APP_URL.replace(/\/$/, '')
        : `${req.protocol}://${req.get('host')}`;

    if (stripe) {
      const session = await stripe.checkout.sessions.create({
        mode: 'payment',
        customer_email: createdOrder.customerEmail,
        line_items: validatedLines.map((line) => ({
          price_data: {
            currency: currency.toLowerCase(),
            product_data: {
              name: line.name,
            },
            unit_amount: line.stripeUnitAmount,
          },
          quantity: line.quantity,
        })),
        metadata: {
          orderId: String(createdOrder.id),
          orderNumber: createdOrder.orderNumber,
        },
        success_url: `${baseUrl}/?checkout=success&order=${encodeURIComponent(
          createdOrder.orderNumber
        )}&token=${encodeURIComponent(trackingToken)}`,
        cancel_url: `${baseUrl}/?checkout=cancelled&order=${encodeURIComponent(
          createdOrder.orderNumber
        )}`,
      });

      await db
        .update(orders)
        .set({ stripeSessionId: session.id })
        .where(eq(orders.id, createdOrder.id));

      return res.status(201).json({
        mode: 'stripe_live',
        sessionId: session.id,
        checkoutUrl: session.url,
        order: { ...createdOrder, stripeSessionId: session.id, items: validatedLines },
        trackingToken,
      });
    }

    const sandboxSessionId = `cs_sandbox_${crypto.randomBytes(10).toString('hex')}`;
    await db
      .update(orders)
      .set({ stripeSessionId: sandboxSessionId })
      .where(eq(orders.id, createdOrder.id));

    return res.status(201).json({
      mode: 'stripe_sandbox_preview',
      sessionId: sandboxSessionId,
      order: { ...createdOrder, stripeSessionId: sandboxSessionId, items: validatedLines },
      trackingToken,
    });
  } catch (error: any) {
    const msg = String(error?.message || '');
    if (msg === 'INVALID_LINE_ITEM') {
      return res.status(400).json({ error: 'Invalid menu item or quantity.' });
    }
    if (msg.startsWith('ITEM_UNAVAILABLE:')) {
      return res.status(409).json({ error: 'One of the selected items is currently unavailable.' });
    }
    if (msg.startsWith('INSUFFICIENT_STOCK:')) {
      const itemName = msg.split(':')[1] || 'Item';
      return res.status(409).json({ error: `Insufficient kitchen stock for ${itemName}.` });
    }
    console.error('Checkout session error:', error);
    return res.status(500).json({ error: 'Failed to create checkout session.' });
  }
}

export async function confirmSandboxCheckoutHandler(
  req: Request,
  res: Response,
  hooks: BroadcastHooks
) {
  try {
    const { orderNumber, trackingToken, sessionId } = req.body || {};
    if (!orderNumber || !trackingToken || !sessionId) {
      return res.status(400).json({ error: 'Missing checkout verification parameters.' });
    }

    const [orderRow] = await db
      .select()
      .from(orders)
      .where(eq(orders.orderNumber, String(orderNumber)))
      .limit(1);

    if (!orderRow || orderRow.trackingToken !== String(trackingToken)) {
      return res.status(403).json({ error: 'Invalid order tracking token.' });
    }
    if (orderRow.stripeSessionId !== String(sessionId)) {
      return res.status(400).json({ error: 'Checkout session mismatch.' });
    }

    const confirmed = await confirmOrderPaymentAndNotify(
      orderRow.id,
      'paid_test_mode',
      `pi_sandbox_${crypto.randomBytes(8).toString('hex')}`,
      hooks
    );
    return res.json({ order: confirmed });
  } catch (error) {
    console.error('Sandbox confirmation error:', error);
    return res.status(500).json({ error: 'Failed to confirm test checkout.' });
  }
}

export async function stripeWebhookHandler(
  req: Request,
  res: Response,
  hooks: BroadcastHooks
) {
  const stripe = getStripeClient();
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
  const signature = req.headers['stripe-signature'];

  let event: Stripe.Event;

  try {
    if (stripe && webhookSecret && typeof signature === 'string') {
      event = stripe.webhooks.constructEvent(req.body, signature, webhookSecret);
    } else if (process.env.NODE_ENV !== 'production' && !webhookSecret) {
      const parsed = Buffer.isBuffer(req.body)
        ? JSON.parse(req.body.toString('utf8'))
        : req.body;
      event = parsed as Stripe.Event;
    } else {
      return res.status(400).json({ error: 'Missing Stripe webhook signature verification.' });
    }
  } catch (err: any) {
    console.error('Stripe webhook signature verification failed:', err?.message);
    return res.status(400).send(`Webhook Error: ${err?.message || 'Invalid signature'}`);
  }

  try {
    switch (event.type) {
      case 'checkout.session.completed': {
        const session = event.data.object as Stripe.Checkout.Session;
        const orderIdFromMeta = Number(session.metadata?.orderId);
        let targetOrderId = Number.isInteger(orderIdFromMeta) ? orderIdFromMeta : 0;

        if (!targetOrderId && session.id) {
          const [matched] = await db
            .select()
            .from(orders)
            .where(eq(orders.stripeSessionId, session.id))
            .limit(1);
          if (matched) targetOrderId = matched.id;
        }

        if (targetOrderId) {
          await confirmOrderPaymentAndNotify(
            targetOrderId,
            'paid',
            typeof session.payment_intent === 'string' ? session.payment_intent : null,
            hooks
          );
        }
        break;
      }

      case 'checkout.session.expired':
      case 'payment_intent.payment_failed': {
        const obj = event.data.object as { id?: string; metadata?: { orderId?: string } };
        const orderId = Number(obj?.metadata?.orderId);
        if (Number.isInteger(orderId) && orderId > 0) {
          const [failedOrder] = await db
            .update(orders)
            .set({ paymentStatus: 'failed', updatedAt: new Date() })
            .where(eq(orders.id, orderId))
            .returning();
          if (failedOrder) {
            hooks.broadcastOrderUpdate(failedOrder as unknown as Record<string, unknown>);
          }
        }
        break;
      }

      default:
        break;
    }

    return res.json({ received: true });
  } catch (err) {
    console.error('Stripe webhook processing error:', err);
    return res.status(500).json({ error: 'Webhook processing failed' });
  }
}
