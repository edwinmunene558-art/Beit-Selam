import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Check,
  Inbox,
  Lock,
  Mail,
  MessageSquare,
  Package,
  Plus,
  RefreshCw,
  Send,
  Utensils,
} from 'lucide-react';
import {
  AnalyticsSummary,
  AuthActor,
  ChatMessage,
  MenuItemWithInventory,
  Order,
  Prospect,
  Reservation,
} from '../types.ts';
import { formatMoney } from '../utils/format.ts';
import { GmailWorkspacePanel } from './GmailWorkspacePanel.tsx';
import { GoogleSignInButton } from './GoogleSignInButton.tsx';

interface OwnerConsoleProps {
  prospect: Prospect;
  actor: AuthActor | null;
  authToken: string | null;
  gmailAccessToken: string | null;
  menuItems: MenuItemWithInventory[];
  onGoogleSignIn: () => Promise<void>;
  onOwnerTokenIssued: (token: string) => void;
  onRefreshMenu: () => Promise<void>;
}

export function OwnerConsole({
  prospect,
  actor,
  authToken,
  gmailAccessToken,
  menuItems,
  onGoogleSignIn,
  onOwnerTokenIssued,
  onRefreshMenu,
}: OwnerConsoleProps) {
  const [activeTab, setActiveTab] = useState<
    'analytics' | 'orders' | 'inventory' | 'reservations' | 'gmail'
  >('analytics');
  const [gmailPrefill, setGmailPrefill] = useState<{
    to: string;
    subject: string;
    body: string;
  }>({ to: '', subject: '', body: '' });
  const [ownerStatus, setOwnerStatus] = useState<{
    envPasscodeConfigured: boolean;
    ownerClaimed: boolean;
  } | null>(null);
  const [passcodeInput, setPasscodeInput] = useState('');
  const [authError, setAuthError] = useState('');
  const [authLoading, setAuthLoading] = useState(false);

  const [analytics, setAnalytics] = useState<AnalyticsSummary | null>(null);
  const [ordersList, setOrdersList] = useState<Order[]>([]);
  const [reservationsList, setReservationsList] = useState<Reservation[]>([]);
  const [messagesList, setMessagesList] = useState<ChatMessage[]>([]);
  const [selectedOrderNumber, setSelectedOrderNumber] = useState<string>('ORD-1042');
  const [ownerReply, setOwnerReply] = useState('');
  const [loadingData, setLoadingData] = useState(false);

  // Inventory inline edits
  const [stockDrafts, setStockDrafts] = useState<Record<number, { stockCount: number; priceKes: number }>>({});
  const [newDishOpen, setNewDishOpen] = useState(false);
  const [newDish, setNewDish] = useState({
    name: '',
    description: '',
    category: 'Mains',
    priceKes: 2200,
    stockCount: 20,
    supplier: 'Nairobi Fresh Farms',
  });

  const wsRef = useRef<WebSocket | null>(null);
  const isOwner = actor?.role === 'owner' && Boolean(authToken);

  useEffect(() => {
    fetch('/api/auth/owner-status')
      .then((r) => r.json())
      .then((d) => setOwnerStatus(d))
      .catch(() => {});
  }, []);

  const loadOwnerDashboardData = async () => {
    if (!authToken || !isOwner) return;
    setLoadingData(true);
    try {
      const headers = { Authorization: `Bearer ${authToken}` };
      const [anaRes, ordRes, resRes, msgRes] = await Promise.all([
        fetch('/api/analytics', { headers }),
        fetch('/api/orders', { headers }),
        fetch('/api/reservations', { headers }),
        fetch('/api/messages', { headers }),
      ]);

      if (anaRes.ok) setAnalytics(await anaRes.json());
      if (ordRes.ok) {
        const d = await ordRes.json();
        setOrdersList(d.orders || []);
        if (!selectedOrderNumber && d.orders?.length > 0) {
          setSelectedOrderNumber(d.orders[0].orderNumber);
        }
      }
      if (resRes.ok) {
        const d = await resRes.json();
        setReservationsList(d.reservations || []);
      }
      if (msgRes.ok) {
        const d = await msgRes.json();
        setMessagesList(d.messages || []);
      }
    } catch {
      // Handled gracefully
    } finally {
      setLoadingData(false);
    }
  };

  useEffect(() => {
    if (isOwner) {
      loadOwnerDashboardData();
    }
  }, [isOwner, authToken]);

  // Real-time WebSocket updates for Owner Console
  useEffect(() => {
    if (!isOwner || !authToken) return;
    let closed = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const connect = () => {
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        ws.send(JSON.stringify({ type: 'subscribe', token: authToken }));
      };

      ws.onmessage = (ev) => {
        try {
          const data = JSON.parse(ev.data);
          if (data.type === 'order:updated' && data.payload) {
            const ord = data.payload as Order;
            setOrdersList((prev) => {
              const exists = prev.some((o) => o.orderNumber === ord.orderNumber);
              return exists
                ? prev.map((o) => (o.orderNumber === ord.orderNumber ? ord : o))
                : [ord, ...prev];
            });
            loadOwnerDashboardData();
          } else if (data.type === 'message:created' && data.payload) {
            const msg = data.payload as ChatMessage;
            setMessagesList((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
          } else if (data.type === 'reservation:created' || data.type === 'reservation:updated') {
            loadOwnerDashboardData();
          } else if (data.type === 'inventory:updated') {
            onRefreshMenu();
          }
        } catch {
          // Ignore malformed WS message
        }
      };

      ws.onclose = () => {
        if (!closed) {
          timer = setTimeout(connect, 3000);
        }
      };
    };

    connect();
    return () => {
      closed = true;
      if (timer) clearTimeout(timer);
      wsRef.current?.close();
    };
  }, [isOwner, authToken]);

  const handlePasscodeAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthLoading(true);
    setAuthError('');
    try {
      const endpoint =
        ownerStatus && !ownerStatus.ownerClaimed && !ownerStatus.envPasscodeConfigured
          ? '/api/auth/claim-owner'
          : '/api/auth/owner-login';

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: passcodeInput }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Authentication failed.');
      }
      setPasscodeInput('');
      setOwnerStatus({ envPasscodeConfigured: false, ownerClaimed: true });
      onOwnerTokenIssued(data.token);
    } catch (err: any) {
      setAuthError(err?.message || 'Unable to verify owner credentials.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleOrderStatusChange = async (orderNumber: string, status: string) => {
    if (!authToken) return;
    await fetch(`/api/orders/${encodeURIComponent(orderNumber)}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({ status }),
    });
    await loadOwnerDashboardData();
  };

  const handleReservationStatusChange = async (code: string, status: string) => {
    if (!authToken) return;
    await fetch(`/api/reservations/${encodeURIComponent(code)}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({ status }),
    });
    await loadOwnerDashboardData();
  };

  const handleSaveInventoryRow = async (item: MenuItemWithInventory) => {
    if (!authToken) return;
    const draft = stockDrafts[item.id] || { stockCount: item.stockCount, priceKes: item.priceKes };
    await fetch(`/api/inventory/${item.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        stockCount: draft.stockCount,
        priceKes: draft.priceKes,
      }),
    });
    await onRefreshMenu();
    await loadOwnerDashboardData();
  };

  const handleToggleAvailability = async (item: MenuItemWithInventory) => {
    if (!authToken) return;
    await fetch(`/api/inventory/${item.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({ isAvailable: !item.isAvailable }),
    });
    await onRefreshMenu();
  };

  const handleCreateDish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken) return;
    const res = await fetch('/api/menu', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify(newDish),
    });
    if (res.ok) {
      setNewDishOpen(false);
      setNewDish({
        name: '',
        description: '',
        category: 'Mains',
        priceKes: 2200,
        stockCount: 20,
        supplier: 'Nairobi Fresh Farms',
      });
      await onRefreshMenu();
    }
  };

  const handleSendOwnerReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken || !ownerReply.trim() || !selectedOrderNumber) return;
    const res = await fetch('/api/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        orderNumber: selectedOrderNumber,
        body: ownerReply.trim(),
      }),
    });
    if (res.ok) {
      const d = await res.json();
      setMessagesList((prev) =>
        prev.some((m) => m.id === d.message.id) ? prev : [...prev, d.message]
      );
      setOwnerReply('');
    }
  };

  if (!isOwner) {
    const needsFirstRunClaim =
      ownerStatus && !ownerStatus.ownerClaimed && !ownerStatus.envPasscodeConfigured;

    return (
      <section id="owner-portal" className="py-16 sm:py-24 border-t border-neutral-200 bg-white">
        <div className="max-w-xl mx-auto px-4 sm:px-6">
          <div className="border border-neutral-200 rounded-xl p-6 sm:p-8 bg-[#FAFAFA] space-y-6">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-lg bg-neutral-900 text-white shrink-0">
                <Lock className="w-5 h-5" />
              </div>
              <div>
                <p className="text-xs font-medium text-neutral-500">
                  Protected Operations Console · {prospect.name}
                </p>
                <h2 className="text-2xl font-semibold text-neutral-950 mt-0.5">
                  {needsFirstRunClaim ? 'Set Initial Owner Password' : 'Owner Portal Sign-In'}
                </h2>
                <p className="text-sm text-neutral-600 mt-1">
                  {needsFirstRunClaim
                    ? 'Claim your owner console password to manage live inventory, Stripe orders, reservations, email alerts, and sales analytics.'
                    : 'Authenticate as the venue owner to unlock inventory controls, real-time order dispatch, and analytics.'}
                </p>
              </div>
            </div>

            <form onSubmit={handlePasscodeAuth} className="space-y-4">
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-neutral-700">
                  {needsFirstRunClaim ? 'Choose Owner Passcode (min 6 chars)' : 'Owner Passcode'}
                </span>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={passcodeInput}
                  onChange={(e) => setPasscodeInput(e.target.value)}
                  placeholder="Enter secure owner passcode"
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-neutral-300 bg-white focus:outline-none focus:border-neutral-900"
                />
              </label>

              {authError && (
                <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {authError}
                </p>
              )}

              <button
                type="submit"
                disabled={authLoading}
                className="w-full py-2.5 px-4 text-sm font-semibold text-white rounded-lg transition-opacity hover:opacity-90 disabled:opacity-60"
                style={{ backgroundColor: prospect.accentColor }}
              >
                {authLoading
                  ? 'Verifying...'
                  : needsFirstRunClaim
                  ? 'Claim Owner Console'
                  : 'Unlock Owner Console'}
              </button>
            </form>

            <div className="relative flex items-center py-1">
              <div className="flex-grow border-t border-neutral-200" />
              <span className="px-3 text-xs text-neutral-400">or</span>
              <div className="flex-grow border-t border-neutral-200" />
            </div>

            <GoogleSignInButton
              onClick={onGoogleSignIn}
              label="Sign in with Google (Owner & Gmail)"
              className="w-full"
            />
          </div>
        </div>
      </section>
    );
  }

  const maxBucketRev = Math.max(
    1,
    ...(analytics?.dayBuckets.map((b) => b.revenue) || [1])
  );
  const selectedThread = messagesList.filter((m) => m.orderNumber === selectedOrderNumber);

  return (
    <section id="owner-portal" className="py-16 sm:py-24 border-t border-neutral-200 bg-white">
      <div className="max-w-[1240px] mx-auto px-4 sm:px-8 space-y-8">
        {/* Console Header */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-6 border-b border-neutral-200">
          <div>
            <p className="text-xs font-medium text-neutral-500">
              Operations &amp; Analytics Console · {prospect.name}
            </p>
            <h2 className="text-3xl font-semibold tracking-tight text-neutral-950 mt-1">
              Sales performance, live inventory, and kitchen dispatch
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {[
              { id: 'analytics', label: 'Analytics', icon: BarChart3 },
              { id: 'orders', label: 'Orders & Chat', icon: MessageSquare },
              { id: 'inventory', label: 'Inventory', icon: Package },
              { id: 'reservations', label: 'Reservations & Emails', icon: Mail },
              { id: 'gmail', label: 'Gmail Inbox', icon: Inbox },
            ].map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id as any)}
                  className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-neutral-900 text-white'
                      : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {tab.label}
                </button>
              );
            })}
            <button
              type="button"
              onClick={loadOwnerDashboardData}
              aria-label="Refresh dashboard metrics"
              className="p-2 rounded-lg border border-neutral-200 text-neutral-600 hover:text-neutral-950 hover:bg-neutral-50"
            >
              <RefreshCw className={`w-4 h-4 ${loadingData ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* TAB 1: Analytics & Engagement */}
        {activeTab === 'analytics' && analytics && (
          <div className="space-y-8">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="border border-neutral-200 rounded-xl p-5 bg-[#FAFAFA]">
                <span className="text-xs text-neutral-500">Verified Sales Revenue</span>
                <p className="text-2xl font-semibold text-neutral-950 mt-2 tabular-nums">
                  {formatMoney(analytics.kpis.totalRevenueKes, 'KES')}
                </p>
                <span className="text-xs text-neutral-600 mt-1 block tabular-nums">
                  Across {analytics.kpis.totalOrders} total orders
                </span>
              </div>

              <div className="border border-neutral-200 rounded-xl p-5 bg-[#FAFAFA]">
                <span className="text-xs text-neutral-500">Active Kitchen Queue</span>
                <p className="text-2xl font-semibold text-neutral-950 mt-2 tabular-nums">
                  {analytics.kpis.activeOrders}
                </p>
                <span className="text-xs text-neutral-600 mt-1 block tabular-nums">
                  {analytics.kpis.totalReservations} table reservations logged
                </span>
              </div>

              <div className="border border-neutral-200 rounded-xl p-5 bg-[#FAFAFA]">
                <span className="text-xs text-neutral-500">Visitor Engagement</span>
                <p className="text-2xl font-semibold text-neutral-950 mt-2 tabular-nums">
                  {analytics.kpis.pageViews} views
                </p>
                <span className="text-xs text-neutral-600 mt-1 block tabular-nums">
                  {analytics.kpis.menuViews} menu clicks · {analytics.kpis.whatsappClicks} WhatsApp
                </span>
              </div>

              <div className="border border-neutral-200 rounded-xl p-5 bg-[#FAFAFA]">
                <span className="text-xs text-neutral-500">Visitor-to-Booking Rate</span>
                <p className="text-2xl font-semibold text-neutral-950 mt-2 tabular-nums">
                  {analytics.kpis.conversionRate}%
                </p>
                <span
                  className={`text-xs mt-1 block tabular-nums ${
                    analytics.kpis.lowStockCount > 0 ? 'text-amber-700 font-medium' : 'text-neutral-600'
                  }`}
                >
                  {analytics.kpis.lowStockCount} low-stock inventory alerts
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
              {/* 7-Day Revenue SVG Bar Chart */}
              <div className="lg:col-span-7 border border-neutral-200 rounded-xl p-6 bg-white space-y-5">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-base font-semibold text-neutral-950">
                      7-Day Sales Performance
                    </h3>
                    <p className="text-xs text-neutral-500">Daily verified checkout revenue (KES)</p>
                  </div>
                </div>

                <div className="h-56 flex items-end justify-between gap-3 pt-6 border-b border-neutral-200 pb-2">
                  {analytics.dayBuckets.map((bucket) => {
                    const pct = Math.max(6, Math.round((bucket.revenue / maxBucketRev) * 100));
                    return (
                      <div key={bucket.label} className="flex-1 flex flex-col items-center gap-2 h-full justify-end">
                        <span className="text-[11px] font-mono text-neutral-500 tabular-nums">
                          {bucket.revenue > 0 ? `${Math.round(bucket.revenue / 1000)}k` : '0'}
                        </span>
                        <div className="w-full max-w-[44px] h-36 flex items-end">
                          <div
                            className="w-full rounded-t-md transition-all"
                            style={{
                              height: `${pct}%`,
                              backgroundColor: bucket.revenue > 0 ? prospect.accentColor : '#E5E7EB',
                            }}
                            title={`${bucket.label}: KES ${bucket.revenue.toLocaleString()} (${bucket.orders} orders)`}
                          />
                        </div>
                        <span className="text-xs text-neutral-600 font-medium">{bucket.label}</span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Top Dishes & Low Stock Alerts */}
              <div className="lg:col-span-5 space-y-6">
                <div className="border border-neutral-200 rounded-xl p-6 bg-white space-y-4">
                  <h3 className="text-base font-semibold text-neutral-950">Top-Ordered Dishes</h3>
                  {analytics.topDishes.length === 0 ? (
                    <p className="text-xs text-neutral-500">No dish sales recorded yet.</p>
                  ) : (
                    <div className="divide-y divide-neutral-100">
                      {analytics.topDishes.map((dish) => (
                        <div key={dish.name} className="py-2.5 flex items-center justify-between gap-3 text-sm">
                          <span className="text-neutral-800 truncate">{dish.name}</span>
                          <span className="font-mono text-xs text-neutral-600 tabular-nums shrink-0">
                            {dish.quantity} sold
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="border border-neutral-200 rounded-xl p-6 bg-white space-y-3">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-600" />
                    <h3 className="text-base font-semibold text-neutral-950">Low-Stock Alerts</h3>
                  </div>
                  {analytics.lowStock.length === 0 ? (
                    <p className="text-xs text-neutral-500">All kitchen SKUs are above threshold.</p>
                  ) : (
                    <div className="space-y-2">
                      {analytics.lowStock.map((item) => (
                        <div
                          key={item.id}
                          className="flex items-center justify-between text-xs py-1.5 border-b border-neutral-100 last:border-0"
                        >
                          <span className="font-medium text-neutral-800">{item.name}</span>
                          <span className="font-mono text-amber-700 tabular-nums">
                            {item.stockCount} left (min {item.lowStockThreshold})
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: Live Orders & Buyer Chat */}
        {activeTab === 'orders' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-7 space-y-4">
              {ordersList.length === 0 ? (
                <div className="border border-neutral-200 rounded-xl p-10 text-center text-sm text-neutral-500">
                  No orders placed yet.
                </div>
              ) : (
                ordersList.map((ord) => (
                  <div
                    key={ord.orderNumber}
                    className={`border rounded-xl p-5 space-y-4 transition-colors ${
                      selectedOrderNumber === ord.orderNumber
                        ? 'border-neutral-900 bg-neutral-50'
                        : 'border-neutral-200 bg-white'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="text-xs font-mono text-neutral-500">
                          {ord.orderNumber} · {ord.fulfillmentType.replace('_', ' ')} ·{' '}
                          {ord.paymentStatus.replace(/_/g, ' ')}
                        </p>
                        <h4 className="text-base font-semibold text-neutral-950 mt-0.5">
                          {ord.customerName}
                        </h4>
                        <p className="text-xs text-neutral-500">
                          {ord.customerEmail} · {ord.customerPhone}
                        </p>
                      </div>
                      <div className="text-right">
                        <span className="text-base font-semibold text-neutral-950 tabular-nums">
                          {formatMoney(ord.totalAmount, ord.currency)}
                        </span>
                        <span className="block text-xs font-medium text-neutral-700 capitalize mt-0.5">
                          Status: {ord.status}
                        </span>
                      </div>
                    </div>

                    <div className="text-xs text-neutral-600">
                      {ord.items?.map((i) => `${i.quantity}x ${i.itemName}`).join(' · ')}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-neutral-200">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(['confirmed', 'preparing', 'ready', 'completed'] as const).map((st) => (
                          <button
                            key={st}
                            type="button"
                            onClick={() => handleOrderStatusChange(ord.orderNumber, st)}
                            className={`px-2.5 py-1.5 text-xs font-medium rounded-md capitalize transition-colors ${
                              ord.status === st
                                ? 'bg-neutral-900 text-white'
                                : 'bg-white border border-neutral-300 text-neutral-700 hover:bg-neutral-100'
                            }`}
                          >
                            {st}
                          </button>
                        ))}
                      </div>

                      <button
                        type="button"
                        onClick={() => setSelectedOrderNumber(ord.orderNumber)}
                        className="text-xs font-semibold text-neutral-800 underline underline-offset-4"
                      >
                        Open Buyer Chat
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Right 5 cols: Owner Reply Chat */}
            <div className="lg:col-span-5 border border-neutral-200 rounded-xl bg-white flex flex-col h-[500px]">
              <div className="px-5 py-4 border-b border-neutral-200 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <MessageSquare className="w-4 h-4 text-neutral-700" />
                  <h4 className="text-sm font-semibold text-neutral-950">Buyer Conversation</h4>
                </div>
                <span className="text-xs font-mono text-neutral-500">{selectedOrderNumber}</span>
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-neutral-50">
                {selectedThread.length === 0 ? (
                  <p className="text-xs text-neutral-500 text-center py-12">
                    No messages on {selectedOrderNumber} yet.
                  </p>
                ) : (
                  selectedThread.map((m) => (
                    <div
                      key={m.id}
                      className={`flex flex-col ${
                        m.senderRole === 'owner' ? 'items-end' : 'items-start'
                      }`}
                    >
                      <span className="text-[11px] text-neutral-500 mb-1">{m.senderName}</span>
                      <div
                        className={`max-w-[85%] px-3.5 py-2 rounded-xl text-sm ${
                          m.senderRole === 'owner'
                            ? 'bg-neutral-900 text-white'
                            : 'bg-white border border-neutral-200 text-neutral-900'
                        }`}
                      >
                        {m.body}
                      </div>
                    </div>
                  ))
                )}
              </div>

              <form
                onSubmit={handleSendOwnerReply}
                className="p-3 border-t border-neutral-200 flex items-center gap-2"
              >
                <input
                  type="text"
                  value={ownerReply}
                  onChange={(e) => setOwnerReply(e.target.value)}
                  placeholder={`Reply to ${selectedOrderNumber}...`}
                  className="flex-1 px-3 py-2 text-sm rounded-lg border border-neutral-300 focus:outline-none focus:border-neutral-900"
                />
                <button
                  type="submit"
                  disabled={!ownerReply.trim()}
                  aria-label="Send reply"
                  className="p-2.5 rounded-lg text-white disabled:opacity-40"
                  style={{ backgroundColor: prospect.accentColor }}
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </div>
          </div>
        )}

        {/* TAB 3: Inventory Management */}
        {activeTab === 'inventory' && (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <p className="text-sm text-neutral-600">
                Adjust portion counts, pricing, and availability. Changes sync live to the public menu.
              </p>
              <button
                type="button"
                onClick={() => setNewDishOpen(!newDishOpen)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white rounded-lg"
                style={{ backgroundColor: prospect.accentColor }}
              >
                <Plus className="w-3.5 h-3.5" /> Add Menu Dish
              </button>
            </div>

            {newDishOpen && (
              <form
                onSubmit={handleCreateDish}
                className="border border-neutral-200 rounded-xl p-5 bg-neutral-50 grid grid-cols-1 sm:grid-cols-3 gap-4"
              >
                <input
                  type="text"
                  required
                  placeholder="Dish name"
                  value={newDish.name}
                  onChange={(e) => setNewDish({ ...newDish, name: e.target.value })}
                  className="px-3 py-2 text-sm rounded-lg border border-neutral-300 bg-white"
                />
                <select
                  value={newDish.category}
                  onChange={(e) => setNewDish({ ...newDish, category: e.target.value })}
                  className="px-3 py-2 text-sm rounded-lg border border-neutral-300 bg-white"
                >
                  <option value="Starters">Starters</option>
                  <option value="Mains">Mains</option>
                  <option value="Patisserie & Cafe">Patisserie &amp; Cafe</option>
                  <option value="Beverages">Beverages</option>
                  <option value="Boutique Stays">Boutique Stays</option>
                </select>
                <input
                  type="number"
                  required
                  min={100}
                  placeholder="Price (KES)"
                  value={newDish.priceKes}
                  onChange={(e) => setNewDish({ ...newDish, priceKes: Number(e.target.value) })}
                  className="px-3 py-2 text-sm rounded-lg border border-neutral-300 bg-white tabular-nums"
                />
                <input
                  type="text"
                  required
                  placeholder="Short culinary description"
                  value={newDish.description}
                  onChange={(e) => setNewDish({ ...newDish, description: e.target.value })}
                  className="sm:col-span-2 px-3 py-2 text-sm rounded-lg border border-neutral-300 bg-white"
                />
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold text-white bg-neutral-900 rounded-lg"
                >
                  Create &amp; Stock Item
                </button>
              </form>
            )}

            <div className="overflow-x-auto border border-neutral-200 rounded-xl">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-neutral-200 bg-neutral-50 text-xs text-neutral-500">
                    <th className="py-3 px-4 font-medium">SKU</th>
                    <th className="py-3 px-4 font-medium">Dish</th>
                    <th className="py-3 px-4 font-medium">Supplier</th>
                    <th className="py-3 px-4 font-medium text-right">Price (KES)</th>
                    <th className="py-3 px-4 font-medium text-right">Stock</th>
                    <th className="py-3 px-4 font-medium">Status</th>
                    <th className="py-3 px-4 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200 bg-white">
                  {menuItems.map((item) => {
                    const draft = stockDrafts[item.id] || {
                      stockCount: item.stockCount,
                      priceKes: item.priceKes,
                    };
                    const isLow = item.stockCount <= item.lowStockThreshold;
                    return (
                      <tr key={item.id} className="hover:bg-neutral-50/70">
                        <td className="py-3 px-4 font-mono text-xs text-neutral-500">{item.sku}</td>
                        <td className="py-3 px-4 font-medium text-neutral-950">
                          <div className="flex items-center gap-2">
                            <Utensils className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
                            <span>{item.name}</span>
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs text-neutral-600">{item.supplier}</td>
                        <td className="py-3 px-4 text-right">
                          <input
                            type="number"
                            value={draft.priceKes}
                            onChange={(e) =>
                              setStockDrafts({
                                ...stockDrafts,
                                [item.id]: { ...draft, priceKes: Number(e.target.value) },
                              })
                            }
                            className="w-24 px-2 py-1 text-right text-xs font-mono border border-neutral-300 rounded tabular-nums"
                          />
                        </td>
                        <td className="py-3 px-4 text-right">
                          <input
                            type="number"
                            value={draft.stockCount}
                            onChange={(e) =>
                              setStockDrafts({
                                ...stockDrafts,
                                [item.id]: { ...draft, stockCount: Number(e.target.value) },
                              })
                            }
                            className={`w-20 px-2 py-1 text-right text-xs font-mono border rounded tabular-nums ${
                              isLow ? 'border-amber-500 text-amber-800 bg-amber-50' : 'border-neutral-300'
                            }`}
                          />
                        </td>
                        <td className="py-3 px-4 text-xs">
                          <button
                            type="button"
                            onClick={() => handleToggleAvailability(item)}
                            className={`font-medium ${
                              item.isAvailable ? 'text-emerald-700' : 'text-red-700'
                            }`}
                          >
                            {item.isAvailable ? 'Active' : 'Paused'}
                          </button>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => handleSaveInventoryRow(item)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-neutral-900 text-white rounded-md hover:bg-neutral-800"
                          >
                            <Check className="w-3 h-3" /> Save
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 4: Reservations & Automated Email Outbox */}
        {activeTab === 'reservations' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-7 space-y-4">
              <h3 className="text-base font-semibold text-neutral-950">
                Table &amp; Suite Reservations
              </h3>
              <div className="divide-y divide-neutral-200 border border-neutral-200 rounded-xl bg-white">
                {reservationsList.map((r) => (
                  <div key={r.confirmationCode} className="p-5 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-xs font-mono text-neutral-500">
                          {r.confirmationCode} · {r.reservationDate} at {r.reservationTime}
                        </p>
                        <h4 className="text-sm font-semibold text-neutral-950 mt-0.5">
                          {r.guestName} ({r.partySize} guests · {r.seatingZone})
                        </h4>
                        <p className="text-xs text-neutral-500">
                          {r.guestEmail} · {r.guestPhone}
                        </p>
                      </div>
                      <span className="text-xs font-medium capitalize text-neutral-800">
                        {r.status}
                      </span>
                    </div>
                    {r.specialRequests && (
                      <p className="text-xs text-neutral-600">Note: {r.specialRequests}</p>
                    )}
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      {(['confirmed', 'seated', 'completed', 'cancelled'] as const).map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => handleReservationStatusChange(r.confirmationCode, st)}
                          className={`px-2.5 py-1 text-xs font-medium rounded-md capitalize ${
                            r.status === st
                              ? 'bg-neutral-900 text-white'
                              : 'border border-neutral-300 text-neutral-700 hover:bg-neutral-100'
                          }`}
                        >
                          {st}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => {
                          setGmailPrefill({
                            to: r.guestEmail,
                            subject: `Reservation ${r.confirmationCode} — ${prospect.name}`,
                            body: `Hello ${r.guestName},\n\nThank you for booking a table for ${r.partySize} in our ${r.seatingZone} on ${r.reservationDate} at ${r.reservationTime}.\n\nWe look forward to hosting you at ${prospect.name}.\n\nWarm regards,\n${prospect.name}`,
                          });
                          setActiveTab('gmail');
                        }}
                        className="px-2.5 py-1 text-xs font-medium rounded-md border border-neutral-300 text-neutral-800 hover:bg-neutral-100"
                      >
                        Draft in Gmail
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-5 space-y-4">
              <h3 className="text-base font-semibold text-neutral-950">
                Automated Email Notification Outbox
              </h3>
              <div className="divide-y divide-neutral-200 border border-neutral-200 rounded-xl bg-[#FAFAFA] max-h-[560px] overflow-y-auto">
                {(analytics?.recentEmails || []).map((em) => (
                  <div key={em.id} className="p-4 space-y-1">
                    <div className="flex items-center justify-between gap-2 text-[11px] text-neutral-500">
                      <span className="truncate">{em.recipientEmail}</span>
                      <span className="font-mono shrink-0">{em.deliveryMode}</span>
                    </div>
                    <p className="text-xs font-semibold text-neutral-900">{em.subject}</p>
                    <p className="text-xs text-neutral-600 leading-relaxed">{em.bodyPreview}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* TAB 5: Gmail Workspace Integration */}
        {activeTab === 'gmail' && (
          <GmailWorkspacePanel
            prospect={prospect}
            gmailAccessToken={gmailAccessToken}
            onConnectGoogle={onGoogleSignIn}
            prefillRecipient={gmailPrefill.to}
            prefillSubject={gmailPrefill.subject}
            prefillBody={gmailPrefill.body}
          />
        )}
      </div>
    </section>
  );
}
