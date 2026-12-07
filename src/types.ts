export interface Prospect {
  id: number;
  slug: string;
  name: string;
  category: string;
  neighborhood: string;
  address: string;
  phone: string;
  whatsapp: string;
  tagline: string;
  heroHeadline: string;
  heroSubheadline: string;
  accentColor: string;
  currency: 'KES' | 'USD';
  pitchSummary: string;
  heroImage: string;
}

export interface MenuItemWithInventory {
  id: number;
  slug: string;
  name: string;
  description: string;
  category: string;
  priceKes: number;
  priceUsdCents: number;
  imageUrl: string;
  dietary: string;
  prepMinutes: number;
  isAvailable: boolean;
  featured: boolean;
  sku: string;
  stockCount: number;
  lowStockThreshold: number;
  unit: string;
  supplier: string;
  lastRestockedAt: string;
}

export interface CartItem {
  menuItem: MenuItemWithInventory;
  quantity: number;
}

export interface OrderItem {
  id?: number;
  menuItemId: number;
  itemName: string;
  quantity: number;
  unitPrice: number;
}

export interface Order {
  id: number;
  orderNumber: string;
  userUid: string;
  trackingToken: string;
  prospectSlug: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  fulfillmentType: 'dine_in' | 'pickup' | 'delivery';
  deliveryAddress: string;
  currency: 'KES' | 'USD';
  totalAmount: number;
  paymentStatus: string;
  status: 'pending' | 'confirmed' | 'preparing' | 'ready' | 'completed' | 'cancelled';
  notes: string;
  createdAt: string;
  updatedAt: string;
  items: OrderItem[];
}

export interface Reservation {
  id: number;
  confirmationCode: string;
  prospectSlug: string;
  guestName: string;
  guestEmail: string;
  guestPhone: string;
  partySize: number;
  reservationDate: string;
  reservationTime: string;
  seatingZone: string;
  specialRequests: string;
  status: 'pending' | 'confirmed' | 'seated' | 'completed' | 'cancelled';
  createdAt: string;
}

export interface ChatMessage {
  id: number;
  orderId?: number | null;
  orderNumber: string;
  userUid: string;
  senderRole: 'buyer' | 'owner';
  senderName: string;
  body: string;
  createdAt: string;
}

export interface EmailNotificationLog {
  id: number;
  recipientEmail: string;
  subject: string;
  bodyPreview: string;
  eventType: string;
  deliveryMode: string;
  status: string;
  createdAt: string;
}

export interface AnalyticsSummary {
  kpis: {
    totalRevenueKes: number;
    totalOrders: number;
    activeOrders: number;
    totalReservations: number;
    lowStockCount: number;
    pageViews: number;
    menuViews: number;
    galleryOpens: number;
    whatsappClicks: number;
    conversionRate: number;
  };
  dayBuckets: { label: string; revenue: number; orders: number }[];
  topDishes: { name: string; quantity: number; revenue: number }[];
  lowStock: { id: number; name: string; stockCount: number; lowStockThreshold: number }[];
  recentEmails: EmailNotificationLog[];
  eventCounts: Record<string, number>;
}

export interface AuthActor {
  uid: string;
  email: string;
  name: string;
  role: 'buyer' | 'owner';
  authType: 'firebase' | 'owner_token';
}
