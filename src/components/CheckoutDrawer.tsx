import React, { useState } from 'react';
import { CreditCard, Lock, Minus, Plus, ShieldCheck, Trash2, X } from 'lucide-react';
import { CartItem, Order, Prospect } from '../types.ts';
import { formatMoney, getMenuPrice } from '../utils/format.ts';

interface CheckoutDrawerProps {
  open: boolean;
  onClose: () => void;
  cart: CartItem[];
  prospect: Prospect;
  authToken: string | null;
  defaultEmail?: string;
  defaultName?: string;
  onUpdateQty: (menuItemId: number, delta: number) => void;
  onClearCart: () => void;
  onOrderCompleted: (order: Order, trackingToken: string) => void;
}

export function CheckoutDrawer({
  open,
  onClose,
  cart,
  prospect,
  authToken,
  defaultEmail = '',
  defaultName = '',
  onUpdateQty,
  onClearCart,
  onOrderCompleted,
}: CheckoutDrawerProps) {
  const [customerName, setCustomerName] = useState(defaultName);
  const [customerEmail, setCustomerEmail] = useState(defaultEmail);
  const [customerPhone, setCustomerPhone] = useState('');
  const [fulfillmentType, setFulfillmentType] = useState<'dine_in' | 'pickup' | 'delivery'>('pickup');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [notes, setNotes] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'stripe' | 'pay_on_arrival'>('stripe');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // Sandbox Stripe verification step if STRIPE_SECRET_KEY isn't configured in environment
  const [sandboxPending, setSandboxPending] = useState<{
    order: Order;
    sessionId: string;
    trackingToken: string;
  } | null>(null);

  if (!open) return null;

  const subtotal = cart.reduce(
    (sum, entry) => sum + getMenuPrice(entry.menuItem, prospect.currency) * entry.quantity,
    0
  );

  const handleCheckoutSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cart.length === 0) return;
    setSubmitting(true);
    setError('');

    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (authToken) headers['Authorization'] = `Bearer ${authToken}`;

      const res = await fetch('/api/checkout/create-session', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          prospectSlug: prospect.slug,
          items: cart.map((c) => ({ menuItemId: c.menuItem.id, quantity: c.quantity })),
          customerName,
          customerEmail,
          customerPhone,
          fulfillmentType,
          deliveryAddress,
          notes,
          paymentMethod,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Checkout could not be initiated.');
      }

      if (data.mode === 'stripe_live' && data.checkoutUrl) {
        onClearCart();
        window.location.assign(data.checkoutUrl);
        return;
      }

      if (data.mode === 'stripe_sandbox_preview') {
        setSandboxPending({
          order: data.order,
          sessionId: data.sessionId,
          trackingToken: data.trackingToken,
        });
        return;
      }

      // Pay on arrival confirmed immediately
      onClearCart();
      onOrderCompleted(data.order, data.trackingToken);
    } catch (err: any) {
      setError(err?.message || 'Unable to process checkout.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmSandboxStripe = async () => {
    if (!sandboxPending) return;
    setSubmitting(true);
    setError('');
    try {
      const res = await fetch('/api/checkout/confirm-sandbox', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderNumber: sandboxPending.order.orderNumber,
          trackingToken: sandboxPending.trackingToken,
          sessionId: sandboxPending.sessionId,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Payment confirmation failed.');
      }
      const token = sandboxPending.trackingToken;
      setSandboxPending(null);
      onClearCart();
      onOrderCompleted(data.order, token);
    } catch (err: any) {
      setError(err?.message || 'Sandbox payment failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-[2px]">
      <div className="w-full max-w-md bg-white h-full overflow-y-auto border-l border-neutral-200 flex flex-col">
        <div className="px-6 py-5 border-b border-neutral-200 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-neutral-950">
              {sandboxPending ? 'Stripe Checkout Verification' : 'Your Order Bag'}
            </h2>
            <p className="text-xs text-neutral-500">{prospect.name}</p>
          </div>
          <button
            type="button"
            onClick={() => {
              setSandboxPending(null);
              onClose();
            }}
            aria-label="Close checkout drawer"
            className="p-2 rounded-lg text-neutral-500 hover:text-neutral-900 hover:bg-neutral-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 p-6 overflow-y-auto">
          {sandboxPending ? (
            <div className="space-y-6">
              <div className="border border-neutral-200 rounded-xl p-5 bg-neutral-50 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-mono text-neutral-500">
                    {sandboxPending.order.orderNumber}
                  </span>
                  <span className="text-xs font-medium text-neutral-700">Stripe Test Mode</span>
                </div>
                <p className="text-2xl font-semibold text-neutral-950 tabular-nums">
                  {formatMoney(sandboxPending.order.totalAmount, sandboxPending.order.currency)}
                </p>
                <p className="text-xs text-neutral-600">
                  Stripe CheckoutSession <span className="font-mono">{sandboxPending.sessionId}</span>{' '}
                  is ready. Confirm the test card payment below to trigger order confirmation,
                  inventory commit, and live tracking.
                </p>
              </div>

              <div className="border border-neutral-200 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between text-xs font-medium text-neutral-700">
                  <span className="inline-flex items-center gap-1.5">
                    <CreditCard className="w-4 h-4" /> Test Visa Card
                  </span>
                  <span className="font-mono">4242 •••• •••• 4242</span>
                </div>
                <div className="flex items-center justify-between text-xs text-neutral-500 font-mono">
                  <span>EXP 12/29</span>
                  <span>CVC 424</span>
                </div>
              </div>

              {error && (
                <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {error}
                </p>
              )}

              <button
                type="button"
                disabled={submitting}
                onClick={handleConfirmSandboxStripe}
                className="w-full py-3 px-4 text-sm font-semibold text-white rounded-lg inline-flex items-center justify-center gap-2 transition-opacity hover:opacity-90 disabled:opacity-60"
                style={{ backgroundColor: prospect.accentColor }}
              >
                <Lock className="w-4 h-4" />
                {submitting ? 'Authorizing Payment...' : 'Authorize & Complete Order'}
              </button>
            </div>
          ) : cart.length === 0 ? (
            <div className="text-center py-16 space-y-3">
              <p className="text-base font-semibold text-neutral-900">Your bag is empty</p>
              <p className="text-sm text-neutral-500">
                Add dishes from our live kitchen menu to place a pickup, dine-in, or delivery order.
              </p>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-semibold text-white rounded-lg"
                style={{ backgroundColor: prospect.accentColor }}
              >
                Browse Menu
              </button>
            </div>
          ) : (
            <form id="checkout-form" onSubmit={handleCheckoutSubmit} className="space-y-6">
              {/* Itemized list */}
              <div className="divide-y divide-neutral-200 border border-neutral-200 rounded-xl">
                {cart.map(({ menuItem, quantity }) => {
                  const unitPrice = getMenuPrice(menuItem, prospect.currency);
                  return (
                    <div key={menuItem.id} className="p-4 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-neutral-900 truncate">
                          {menuItem.name}
                        </p>
                        <p className="text-xs text-neutral-500 tabular-nums">
                          {formatMoney(unitPrice, prospect.currency)} each
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <div className="inline-flex items-center border border-neutral-300 rounded-lg">
                          <button
                            type="button"
                            onClick={() => onUpdateQty(menuItem.id, -1)}
                            aria-label="Decrease quantity"
                            className="p-1.5 text-neutral-700 hover:bg-neutral-100"
                          >
                            {quantity === 1 ? (
                              <Trash2 className="w-3.5 h-3.5 text-red-600" />
                            ) : (
                              <Minus className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <span className="px-2 text-xs font-semibold tabular-nums">{quantity}</span>
                          <button
                            type="button"
                            disabled={quantity >= menuItem.stockCount}
                            onClick={() => onUpdateQty(menuItem.id, 1)}
                            aria-label="Increase quantity"
                            className="p-1.5 text-neutral-700 hover:bg-neutral-100 disabled:opacity-40"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Fulfillment type */}
              <div className="space-y-2">
                <span className="text-xs font-medium text-neutral-700 block">Order Fulfillment</span>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'pickup', label: 'Pickup' },
                    { id: 'dine_in', label: 'Dine-In' },
                    { id: 'delivery', label: 'Delivery' },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setFulfillmentType(opt.id as any)}
                      className={`py-2 px-3 text-xs font-medium rounded-lg border transition-colors ${
                        fulfillmentType === opt.id
                          ? 'border-neutral-900 bg-neutral-900 text-white'
                          : 'border-neutral-300 text-neutral-700 hover:border-neutral-400'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-3">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-neutral-700">Your Name</span>
                  <input
                    type="text"
                    required
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Full name"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-neutral-300 focus:outline-none focus:border-neutral-900"
                  />
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-neutral-700">Email (for alerts)</span>
                    <input
                      type="email"
                      required
                      value={customerEmail}
                      onChange={(e) => setCustomerEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full px-3 py-2 text-sm rounded-lg border border-neutral-300 focus:outline-none focus:border-neutral-900"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-neutral-700">Phone Number</span>
                    <input
                      type="tel"
                      required
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      placeholder="+254 7XX XXXXXX"
                      className="w-full px-3 py-2 text-sm rounded-lg border border-neutral-300 focus:outline-none focus:border-neutral-900 tabular-nums"
                    />
                  </label>
                </div>

                {fulfillmentType === 'delivery' && (
                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-neutral-700">Delivery Address</span>
                    <input
                      type="text"
                      required
                      value={deliveryAddress}
                      onChange={(e) => setDeliveryAddress(e.target.value)}
                      placeholder="Building, street, or estate in Nairobi"
                      className="w-full px-3 py-2 text-sm rounded-lg border border-neutral-300 focus:outline-none focus:border-neutral-900"
                    />
                  </label>
                )}

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-neutral-700">Kitchen Notes</span>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Spice preference, allergies, or table number"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-neutral-300 focus:outline-none focus:border-neutral-900"
                  />
                </label>
              </div>

              <div className="space-y-2">
                <span className="text-xs font-medium text-neutral-700 block">Payment Method</span>
                <div className="grid grid-cols-1 gap-2">
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('stripe')}
                    className={`p-3 rounded-lg border text-left flex items-center justify-between ${
                      paymentMethod === 'stripe'
                        ? 'border-neutral-900 bg-neutral-50'
                        : 'border-neutral-200'
                    }`}
                  >
                    <div>
                      <p className="text-xs font-semibold text-neutral-900">
                        Card Payment via Stripe Checkout
                      </p>
                      <p className="text-xs text-neutral-500">
                        Encrypted Stripe CheckoutSession with instant confirmation
                      </p>
                    </div>
                    <CreditCard className="w-4 h-4 text-neutral-700 shrink-0" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setPaymentMethod('pay_on_arrival')}
                    className={`p-3 rounded-lg border text-left flex items-center justify-between ${
                      paymentMethod === 'pay_on_arrival'
                        ? 'border-neutral-900 bg-neutral-50'
                        : 'border-neutral-200'
                    }`}
                  >
                    <div>
                      <p className="text-xs font-semibold text-neutral-900">
                        Pay at Venue / M-Pesa on Pickup
                      </p>
                      <p className="text-xs text-neutral-500">
                        Confirm kitchen ticket immediately and settle on arrival
                      </p>
                    </div>
                    <ShieldCheck className="w-4 h-4 text-neutral-700 shrink-0" />
                  </button>
                </div>
              </div>

              {error && (
                <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {error}
                </p>
              )}
            </form>
          )}
        </div>

        {!sandboxPending && cart.length > 0 && (
          <div className="px-6 py-4 border-t border-neutral-200 bg-neutral-50 space-y-3">
            <div className="flex items-center justify-between text-sm">
              <span className="text-neutral-600">Order Total</span>
              <span className="text-lg font-semibold text-neutral-950 tabular-nums">
                {formatMoney(subtotal, prospect.currency)}
              </span>
            </div>
            <button
              type="submit"
              form="checkout-form"
              disabled={submitting}
              className="w-full py-3 px-4 text-sm font-semibold text-white rounded-lg transition-opacity hover:opacity-90 disabled:opacity-60"
              style={{ backgroundColor: prospect.accentColor }}
            >
              {submitting
                ? 'Creating Checkout Session...'
                : paymentMethod === 'stripe'
                ? 'Proceed to Stripe Checkout'
                : 'Confirm Order'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
