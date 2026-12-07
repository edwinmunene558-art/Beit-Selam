import { relations } from 'drizzle-orm';
import {
  boolean,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  name: text('name').notNull().default(''),
  phone: text('phone').notNull().default(''),
  role: text('role').notNull().default('buyer'), // 'buyer' | 'owner'
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const ownerSettings = pgTable('owner_settings', {
  id: serial('id').primaryKey(),
  key: text('key').notNull().unique(),
  valueHash: text('value_hash').notNull(),
  salt: text('salt').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const prospects = pgTable('prospects', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  category: text('category').notNull(),
  neighborhood: text('neighborhood').notNull(),
  address: text('address').notNull(),
  phone: text('phone').notNull(),
  whatsapp: text('whatsapp').notNull(),
  tagline: text('tagline').notNull(),
  heroHeadline: text('hero_headline').notNull(),
  heroSubheadline: text('hero_subheadline').notNull(),
  accentColor: text('accent_color').notNull().default('#14532D'),
  currency: text('currency').notNull().default('KES'),
  pitchSummary: text('pitch_summary').notNull(),
  heroImage: text('hero_image').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const menuItems = pgTable('menu_items', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  description: text('description').notNull(),
  category: text('category').notNull(),
  priceKes: integer('price_kes').notNull(),
  priceUsdCents: integer('price_usd_cents').notNull(),
  imageUrl: text('image_url').notNull(),
  dietary: text('dietary').notNull().default(''),
  prepMinutes: integer('prep_minutes').notNull().default(18),
  isAvailable: boolean('is_available').notNull().default(true),
  featured: boolean('featured').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const inventory = pgTable('inventory', {
  id: serial('id').primaryKey(),
  menuItemId: integer('menu_item_id')
    .references(() => menuItems.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  sku: text('sku').notNull().unique(),
  stockCount: integer('stock_count').notNull().default(25),
  lowStockThreshold: integer('low_stock_threshold').notNull().default(5),
  unit: text('unit').notNull().default('portions'),
  supplier: text('supplier').notNull().default('Nairobi Fresh Farms'),
  lastRestockedAt: timestamp('last_restocked_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const orders = pgTable('orders', {
  id: serial('id').primaryKey(),
  orderNumber: text('order_number').notNull().unique(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
  userUid: text('user_uid').notNull(),
  trackingToken: text('tracking_token').notNull(),
  prospectSlug: text('prospect_slug').notNull(),
  customerName: text('customer_name').notNull(),
  customerEmail: text('customer_email').notNull(),
  customerPhone: text('customer_phone').notNull(),
  fulfillmentType: text('fulfillment_type').notNull().default('dine_in'),
  deliveryAddress: text('delivery_address').notNull().default(''),
  currency: text('currency').notNull().default('KES'),
  totalAmount: integer('total_amount').notNull(), // KES whole shillings or USD cents matching currency
  stripeAmountSmallestUnit: integer('stripe_amount_smallest_unit').notNull(),
  stripeSessionId: text('stripe_session_id').unique(),
  stripePaymentIntentId: text('stripe_payment_intent_id'),
  paymentStatus: text('payment_status').notNull().default('pending'), // 'pending' | 'paid' | 'paid_test_mode' | 'pay_on_arrival' | 'failed'
  status: text('status').notNull().default('pending'), // 'pending' | 'confirmed' | 'preparing' | 'ready' | 'completed' | 'cancelled'
  notes: text('notes').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const orderItems = pgTable('order_items', {
  id: serial('id').primaryKey(),
  orderId: integer('order_id')
    .references(() => orders.id, { onDelete: 'cascade' })
    .notNull(),
  menuItemId: integer('menu_item_id')
    .references(() => menuItems.id)
    .notNull(),
  itemName: text('item_name').notNull(),
  quantity: integer('quantity').notNull(),
  unitPrice: integer('unit_price').notNull(),
});

export const reservations = pgTable('reservations', {
  id: serial('id').primaryKey(),
  confirmationCode: text('confirmation_code').notNull().unique(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
  userUid: text('user_uid').notNull().default('guest'),
  prospectSlug: text('prospect_slug').notNull(),
  guestName: text('guest_name').notNull(),
  guestEmail: text('guest_email').notNull(),
  guestPhone: text('guest_phone').notNull(),
  partySize: integer('party_size').notNull(),
  reservationDate: text('reservation_date').notNull(),
  reservationTime: text('reservation_time').notNull(),
  seatingZone: text('seating_zone').notNull(),
  specialRequests: text('special_requests').notNull().default(''),
  status: text('status').notNull().default('confirmed'), // 'pending' | 'confirmed' | 'seated' | 'completed' | 'cancelled'
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const messages = pgTable('messages', {
  id: serial('id').primaryKey(),
  orderId: integer('order_id').references(() => orders.id, { onDelete: 'cascade' }),
  orderNumber: text('order_number').notNull().default('GENERAL'),
  userUid: text('user_uid').notNull(),
  senderRole: text('sender_role').notNull(), // 'buyer' | 'owner'
  senderName: text('sender_name').notNull(),
  body: text('body').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const emailNotifications = pgTable('email_notifications', {
  id: serial('id').primaryKey(),
  recipientEmail: text('recipient_email').notNull(),
  subject: text('subject').notNull(),
  bodyPreview: text('body_preview').notNull(),
  eventType: text('event_type').notNull(),
  deliveryMode: text('delivery_mode').notNull().default('logged_preview'),
  status: text('status').notNull().default('sent'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const analyticsEvents = pgTable('analytics_events', {
  id: serial('id').primaryKey(),
  prospectSlug: text('prospect_slug').notNull(),
  eventType: text('event_type').notNull(),
  metadata: text('metadata').notNull().default('{}'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// Drizzle Relations
export const usersRelations = relations(users, ({ many }) => ({
  orders: many(orders),
  reservations: many(reservations),
}));

export const menuItemsRelations = relations(menuItems, ({ one, many }) => ({
  inventory: one(inventory, {
    fields: [menuItems.id],
    references: [inventory.menuItemId],
  }),
  orderItems: many(orderItems),
}));

export const inventoryRelations = relations(inventory, ({ one }) => ({
  menuItem: one(menuItems, {
    fields: [inventory.menuItemId],
    references: [menuItems.id],
  }),
}));

export const ordersRelations = relations(orders, ({ one, many }) => ({
  user: one(users, {
    fields: [orders.userId],
    references: [users.id],
  }),
  items: many(orderItems),
  messages: many(messages),
}));

export const orderItemsRelations = relations(orderItems, ({ one }) => ({
  order: one(orders, {
    fields: [orderItems.orderId],
    references: [orders.id],
  }),
  menuItem: one(menuItems, {
    fields: [orderItems.menuItemId],
    references: [menuItems.id],
  }),
}));

export const reservationsRelations = relations(reservations, ({ one }) => ({
  user: one(users, {
    fields: [reservations.userId],
    references: [users.id],
  }),
}));

export const messagesRelations = relations(messages, ({ one }) => ({
  order: one(orders, {
    fields: [messages.orderId],
    references: [orders.id],
  }),
}));
