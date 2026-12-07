import React, { useEffect, useRef, useState } from 'react';
import { Check, MessageSquare, Search, Send, UserCheck } from 'lucide-react';
import { AuthActor, ChatMessage, Order, Prospect } from '../types.ts';
import { formatMoney } from '../utils/format.ts';

interface BuyerOrderDashboardProps {
  prospect: Prospect;
  actor: AuthActor | null;
  authToken: string | null;
  initialOrderNumber?: string;
  initialTrackingToken?: string;
  onGoogleSignIn: () => Promise<void>;
}

const ORDER_STAGES = [
  { key: 'confirmed', label: 'Confirmed' },
  { key: 'preparing', label: 'Preparing' },
  { key: 'ready', label: 'Ready' },
  { key: 'completed', label: 'Completed' },
] as const;

export function BuyerOrderDashboard({
  prospect,
  actor,
  authToken,
  initialOrderNumber = 'ORD-1042',
  initialTrackingToken = '',
  onGoogleSignIn,
}: BuyerOrderDashboardProps) {
  const [orderLookup, setOrderLookup] = useState(initialOrderNumber);
  const [trackingToken, setTrackingToken] = useState(initialTrackingToken);
  const [activeOrder, setActiveOrder] = useState<Order | null>(null);
  const [myOrders, setMyOrders] = useState<Order[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [messageDraft, setMessageDraft] = useState('');
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [wsConnected, setWsConnected] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    if (initialOrderNumber) setOrderLookup(initialOrderNumber);
    if (initialTrackingToken) setTrackingToken(initialTrackingToken);
  }, [initialOrderNumber, initialTrackingToken]);

  const loadOrderAndMessages = async (orderNum: string, tokenStr: string) => {
    if (!orderNum.trim()) return;
    setLoading(true);
    setError('');
    try {
      const headers: Record<string, string> = {};
      if (authToken) headers['Authorization'] = `Bearer ${authToken}`;

      const params = new URLSearchParams({ orderNumber: orderNum.trim() });
      if (tokenStr.trim()) params.set('trackingToken', tokenStr.trim());

      const [ordRes, msgRes] = await Promise.all([
        fetch(`/api/orders/track?${params.toString()}`, { headers }),
        fetch(`/api/messages?${params.toString()}`, { headers }),
      ]);

      const ordData = await ordRes.json();
      if (!ordRes.ok) {
        throw new Error(ordData.error || 'Order could not be loaded.');
      }
      setActiveOrder(ordData.order);

      if (msgRes.ok) {
        const msgData = await msgRes.json();
        setMessages(msgData.messages || []);
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to track order.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOrderAndMessages(orderLookup, trackingToken);
  }, [authToken]);

  useEffect(() => {
    if (!authToken) {
      setMyOrders([]);
      return;
    }
    fetch('/api/orders/mine', {
      headers: { Authorization: `Bearer ${authToken}` },
    })
      .then((r) => (r.ok ? r.json() : { orders: [] }))
      .then((d) => {
        if (Array.isArray(d.orders)) {
          setMyOrders(d.orders);
        }
      })
      .catch(() => {});
  }, [authToken]);

  // Real-time WebSocket subscription for live order status & buyer-owner messages
  useEffect(() => {
    let closedByUser = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const connect = () => {
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        setWsConnected(true);
        ws.send(
          JSON.stringify({
            type: 'subscribe',
            orderNumber: activeOrder?.orderNumber || orderLookup,
            trackingToken: trackingToken || activeOrder?.trackingToken || '',
            token: authToken || '',
          })
        );
      };

      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          if (data.type === 'order:updated' && data.payload) {
            const updated = data.payload as Order;
            setActiveOrder((prev) =>
              prev && prev.orderNumber === updated.orderNumber ? updated : prev
            );
            setMyOrders((prev) =>
              prev.map((o) => (o.orderNumber === updated.orderNumber ? updated : o))
            );
          } else if (data.type === 'message:created' && data.payload) {
            const incoming = data.payload as ChatMessage;
            if (activeOrder && incoming.orderNumber === activeOrder.orderNumber) {
              setMessages((prev) =>
                prev.some((m) => m.id === incoming.id) ? prev : [...prev, incoming]
              );
            }
          }
        } catch {
          // Ignore malformed frame
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
        if (!closedByUser) {
          reconnectTimer = setTimeout(connect, 3000);
        }
      };
    };

    connect();

    return () => {
      closedByUser = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, [activeOrder?.orderNumber, trackingToken, authToken]);

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrder || !messageDraft.trim()) return;
    setSending(true);
    setError('');
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (authToken) headers['Authorization'] = `Bearer ${authToken}`;

      const res = await fetch('/api/messages', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          orderNumber: activeOrder.orderNumber,
          trackingToken: trackingToken || activeOrder.trackingToken,
          body: messageDraft.trim(),
          senderName: actor?.name || activeOrder.customerName,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not send message.');
      }
      setMessages((prev) =>
        prev.some((m) => m.id === data.message.id) ? prev : [...prev, data.message]
      );
      setMessageDraft('');
    } catch (err: any) {
      setError(err?.message || 'Message failed to send.');
    } finally {
      setSending(false);
    }
  };

  const currentStageIndex = activeOrder
    ? Math.max(
        0,
        ORDER_STAGES.findIndex((s) => s.key === activeOrder.status)
      )
    : 0;

  return (
    <section id="track-order" className="py-16 sm:py-24 border-t border-neutral-200 bg-[#FAFAFA]">
      <div className="max-w-[1240px] mx-auto px-4 sm:px-8 space-y-8">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <p className="text-xs font-medium text-neutral-500">
              Buyer Portal · Real-Time Kitchen Tracking &amp; Direct Owner Concierge
            </p>
            <h2 className="text-3xl sm:text-4xl font-semibold tracking-tight text-neutral-950">
              Track your order live and message the kitchen
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {actor ? (
              <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-neutral-200 bg-white text-xs font-medium text-neutral-800">
                <UserCheck className="w-4 h-4 text-emerald-700" />
                Signed in as {actor.name || actor.email}
              </div>
            ) : (
              <button
                type="button"
                onClick={onGoogleSignIn}
                className="px-4 py-2 text-xs font-semibold border border-neutral-300 bg-white rounded-lg text-neutral-900 hover:bg-neutral-100 transition-colors whitespace-nowrap"
              >
                Sign in with Google to Sync Orders
              </button>
            )}
          </div>
        </div>

        {/* Lookup Bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            loadOrderAndMessages(orderLookup, trackingToken);
          }}
          className="border border-neutral-200 rounded-xl bg-white p-4 sm:p-5 flex flex-col md:flex-row items-stretch md:items-center gap-3"
        >
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={orderLookup}
              onChange={(e) => setOrderLookup(e.target.value)}
              placeholder="Order number (e.g. ORD-1042)"
              className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-neutral-300 font-mono uppercase focus:outline-none focus:border-neutral-900"
            />
          </div>
          <input
            type="text"
            value={trackingToken}
            onChange={(e) => setTrackingToken(e.target.value)}
            placeholder="Tracking token (auto-filled after checkout)"
            className="md:w-72 px-3 py-2 text-sm rounded-lg border border-neutral-300 font-mono focus:outline-none focus:border-neutral-900"
          />
          <button
            type="submit"
            disabled={loading}
            className="px-5 py-2 text-xs font-semibold text-white rounded-lg whitespace-nowrap shrink-0"
            style={{ backgroundColor: prospect.accentColor }}
          >
            {loading ? 'Loading...' : 'Track Order'}
          </button>
          <button
            type="button"
            onClick={() => {
              setOrderLookup('ORD-1042');
              setTrackingToken('');
              loadOrderAndMessages('ORD-1042', '');
            }}
            className="px-4 py-2 text-xs font-medium text-neutral-700 border border-neutral-300 rounded-lg hover:bg-neutral-50 whitespace-nowrap shrink-0"
          >
            Load Sample ORD-1042
          </button>
        </form>

        {myOrders.length > 0 && (
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            <span className="text-xs text-neutral-500 whitespace-nowrap">Your Recent Orders:</span>
            {myOrders.map((ord) => (
              <button
                key={ord.orderNumber}
                type="button"
                onClick={() => {
                  setOrderLookup(ord.orderNumber);
                  setTrackingToken(ord.trackingToken);
                  loadOrderAndMessages(ord.orderNumber, ord.trackingToken);
                }}
                className={`px-3 py-1.5 text-xs font-mono rounded-lg border whitespace-nowrap shrink-0 ${
                  activeOrder?.orderNumber === ord.orderNumber
                    ? 'border-neutral-900 bg-neutral-900 text-white'
                    : 'border-neutral-200 bg-white text-neutral-700 hover:border-neutral-400'
                }`}
              >
                {ord.orderNumber} · {ord.status}
              </button>
            ))}
          </div>
        )}

        {error && (
          <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-3">
            {error}
          </p>
        )}

        {activeOrder && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Left 7 cols: Live Order Progress & Receipt */}
            <div className="lg:col-span-7 border border-neutral-200 rounded-xl bg-white p-6 sm:p-8 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-neutral-200 pb-5">
                <div>
                  <p className="text-xs font-mono text-neutral-500">
                    {activeOrder.orderNumber} · {activeOrder.fulfillmentType.replace('_', ' ')}
                  </p>
                  <h3 className="text-xl font-semibold text-neutral-950 mt-1">
                    {activeOrder.customerName}
                  </h3>
                  <p className="text-xs text-neutral-500 mt-0.5">
                    Payment: {activeOrder.paymentStatus.replace(/_/g, ' ')} ·{' '}
                    {wsConnected ? 'Live sync connected' : 'Connecting live updates...'}
                  </p>
                </div>
                <div className="text-right">
                  <span className="text-xs text-neutral-500 block">Total</span>
                  <span className="text-xl font-semibold text-neutral-950 tabular-nums">
                    {formatMoney(activeOrder.totalAmount, activeOrder.currency)}
                  </span>
                </div>
              </div>

              {/* 4-Step Live Status Stepper */}
              {activeOrder.status === 'cancelled' ? (
                <div className="border border-red-200 bg-red-50 rounded-lg p-4 text-sm text-red-800 font-medium">
                  This order was cancelled. Please contact the venue concierge below for details.
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {ORDER_STAGES.map((stage, idx) => {
                    const reached = idx <= currentStageIndex;
                    const current = idx === currentStageIndex;
                    return (
                      <div
                        key={stage.key}
                        className={`p-3.5 rounded-lg border transition-colors ${
                          current
                            ? 'border-neutral-900 bg-neutral-900 text-white'
                            : reached
                            ? 'border-neutral-300 bg-neutral-100 text-neutral-900'
                            : 'border-neutral-200 bg-white text-neutral-400'
                        }`}
                      >
                        <div className="flex items-center justify-between mb-1.5">
                          <span className="text-[11px] font-mono tabular-nums">0{idx + 1}</span>
                          {reached && <Check className="w-3.5 h-3.5" />}
                        </div>
                        <p className="text-xs font-semibold">{stage.label}</p>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Order Items */}
              <div className="space-y-3">
                <h4 className="text-xs font-semibold text-neutral-500">Order Summary</h4>
                <div className="divide-y divide-neutral-100 border border-neutral-200 rounded-lg">
                  {activeOrder.items?.map((line, i) => (
                    <div
                      key={line.id || i}
                      className="px-4 py-3 flex items-center justify-between text-sm"
                    >
                      <span className="text-neutral-800">
                        <span className="font-mono text-xs text-neutral-500 mr-2 tabular-nums">
                          {line.quantity}x
                        </span>
                        {line.itemName}
                      </span>
                      <span className="font-medium text-neutral-950 tabular-nums">
                        {formatMoney(line.unitPrice * line.quantity, activeOrder.currency)}
                      </span>
                    </div>
                  ))}
                </div>
                {activeOrder.notes && (
                  <p className="text-xs text-neutral-600">
                    Kitchen Note: {activeOrder.notes}
                  </p>
                )}
              </div>
            </div>

            {/* Right 5 cols: Direct Buyer-to-Owner Live Chat */}
            <div className="lg:col-span-5 border border-neutral-200 rounded-xl bg-white flex flex-col h-[460px]">
              <div className="px-5 py-4 border-b border-neutral-200 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <MessageSquare className="w-4 h-4 text-neutral-700" />
                  <h4 className="text-sm font-semibold text-neutral-950">
                    Direct Message with Owner
                  </h4>
                </div>
                <span className="text-xs font-mono text-neutral-500">{activeOrder.orderNumber}</span>
              </div>

              <div className="flex-1 overflow-y-auto p-5 space-y-3 bg-neutral-50">
                {messages.length === 0 ? (
                  <p className="text-xs text-neutral-500 text-center py-12">
                    Need to adjust dietary notes, pickup timing, or delivery instructions? Send a
                    direct message to the venue team below.
                  </p>
                ) : (
                  messages.map((m) => {
                    const isBuyer = m.senderRole === 'buyer';
                    return (
                      <div
                        key={m.id}
                        className={`flex flex-col ${isBuyer ? 'items-end' : 'items-start'}`}
                      >
                        <span className="text-[11px] text-neutral-500 mb-1">
                          {m.senderName} ·{' '}
                          {new Date(m.createdAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                        <div
                          className={`max-w-[85%] px-3.5 py-2.5 rounded-xl text-sm leading-relaxed ${
                            isBuyer
                              ? 'bg-neutral-900 text-white'
                              : 'bg-white border border-neutral-200 text-neutral-900'
                          }`}
                        >
                          {m.body}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              <form
                onSubmit={handleSendMessage}
                className="p-3 border-t border-neutral-200 bg-white flex items-center gap-2"
              >
                <input
                  type="text"
                  value={messageDraft}
                  onChange={(e) => setMessageDraft(e.target.value)}
                  placeholder="Write a message to the owner..."
                  className="flex-1 px-3 py-2 text-sm rounded-lg border border-neutral-300 focus:outline-none focus:border-neutral-900"
                />
                <button
                  type="submit"
                  disabled={sending || !messageDraft.trim()}
                  aria-label="Send message"
                  className="p-2.5 rounded-lg text-white disabled:opacity-40 transition-opacity"
                  style={{ backgroundColor: prospect.accentColor }}
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
