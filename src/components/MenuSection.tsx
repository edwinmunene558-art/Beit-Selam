import { useMemo, useState } from 'react';
import { Minus, Plus, Search, ShoppingBag } from 'lucide-react';
import { CartItem, MenuItemWithInventory } from '../types.ts';
import { formatMoney, getMenuPrice } from '../utils/format.ts';
import { ImageWithFallback } from './ImageWithFallback.tsx';

interface MenuSectionProps {
  items: MenuItemWithInventory[];
  loading: boolean;
  currency: 'KES' | 'USD';
  accentColor: string;
  cart: CartItem[];
  onAddToCart: (item: MenuItemWithInventory) => void;
  onUpdateCartQty: (menuItemId: number, delta: number) => void;
  onOpenCart: () => void;
  onTrackMenuView: (category: string) => void;
}

const CATEGORIES = ['All', 'Starters', 'Mains', 'Patisserie & Cafe', 'Beverages', 'Boutique Stays'];

export function MenuSection({
  items,
  loading,
  currency,
  accentColor,
  cart,
  onAddToCart,
  onUpdateCartQty,
  onOpenCart,
  onTrackMenuView,
}: MenuSectionProps) {
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      const catMatch = selectedCategory === 'All' || item.category === selectedCategory;
      const searchMatch =
        !q ||
        item.name.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.dietary.toLowerCase().includes(q);
      return catMatch && searchMatch;
    });
  }, [items, selectedCategory, searchQuery]);

  const totalBagItems = cart.reduce((sum, c) => sum + c.quantity, 0);

  return (
    <section id="menu" className="py-16 sm:py-24 border-t border-neutral-200 bg-white">
      <div className="max-w-[1240px] mx-auto px-4 sm:px-8">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-10">
          <div className="space-y-2 max-w-2xl">
            <p className="text-xs font-medium text-neutral-500">
              Live Kitchen Inventory · Seasonal Menu
            </p>
            <h2 className="text-3xl sm:text-4xl font-semibold tracking-tight text-neutral-950">
              Prepared fresh to order, synced with kitchen stock
            </h2>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <div className="relative">
              <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search dishes or dietary..."
                aria-label="Search menu items"
                className="w-full sm:w-64 pl-9 pr-3 py-2 text-sm rounded-lg border border-neutral-300 bg-neutral-50 focus:bg-white focus:outline-none focus:border-neutral-900"
              />
            </div>

            <button
              type="button"
              onClick={onOpenCart}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-semibold text-white rounded-lg transition-opacity hover:opacity-90 whitespace-nowrap shrink-0 tabular-nums"
              style={{ backgroundColor: accentColor }}
            >
              <ShoppingBag className="w-4 h-4" />
              Order Bag ({totalBagItems})
            </button>
          </div>
        </div>

        {/* Category Segmented Controls */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-2 mb-8">
          {CATEGORIES.map((cat) => {
            const active = selectedCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => {
                  setSelectedCategory(cat);
                  onTrackMenuView(cat);
                }}
                className={`px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-neutral-900 text-white'
                    : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200 hover:text-neutral-950'
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 sm:gap-8">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div
                key={idx}
                className="border border-neutral-200 rounded-xl overflow-hidden bg-neutral-50 animate-pulse h-[380px]"
              />
            ))}
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="border border-neutral-200 rounded-xl p-12 text-center bg-neutral-50">
            <p className="text-base font-medium text-neutral-900">No dishes match your filter</p>
            <p className="text-sm text-neutral-500 mt-1">
              Clear your search term or switch categories to view our full kitchen selection.
            </p>
            <button
              type="button"
              onClick={() => {
                setSelectedCategory('All');
                setSearchQuery('');
              }}
              className="mt-4 px-4 py-2 text-xs font-medium bg-neutral-900 text-white rounded-lg"
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 sm:gap-8">
            {filteredItems.map((item) => {
              const unitPrice = getMenuPrice(item, currency);
              const cartEntry = cart.find((c) => c.menuItem.id === item.id);
              const qtyInCart = cartEntry?.quantity || 0;
              const soldOut = !item.isAvailable || item.stockCount <= 0;
              const lowStock = !soldOut && item.stockCount <= item.lowStockThreshold;

              return (
                <article
                  key={item.id}
                  className="group border border-neutral-200 rounded-xl overflow-hidden bg-white flex flex-col transition-transform duration-200 hover:-translate-y-0.5"
                >
                  <div className="aspect-[4/3] w-full overflow-hidden bg-neutral-100">
                    <ImageWithFallback
                      src={item.imageUrl}
                      alt={item.name}
                      className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                  </div>

                  <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                    <div className="space-y-2">
                      <p className="text-xs text-neutral-500 truncate">
                        {item.category}
                        {item.dietary ? ` · ${item.dietary}` : ''}
                      </p>

                      <div className="flex items-start justify-between gap-3">
                        <h3 className="text-base font-semibold text-neutral-950 leading-snug">
                          {item.name}
                        </h3>
                        <span className="text-[15px] font-semibold text-neutral-950 tabular-nums whitespace-nowrap shrink-0">
                          {formatMoney(unitPrice, currency)}
                        </span>
                      </div>

                      <p className="text-sm text-neutral-600 leading-relaxed line-clamp-2">
                        {item.description}
                      </p>
                    </div>

                    <div className="pt-3 border-t border-neutral-100 flex items-center justify-between gap-3">
                      <span
                        className={`text-xs font-medium tabular-nums ${
                          soldOut
                            ? 'text-red-700'
                            : lowStock
                            ? 'text-amber-700'
                            : 'text-neutral-500'
                        }`}
                      >
                        {soldOut
                          ? 'Sold out'
                          : lowStock
                          ? `Only ${item.stockCount} left · ${item.prepMinutes} min`
                          : `${item.stockCount} available · ${item.prepMinutes} min`}
                      </span>

                      {qtyInCart > 0 ? (
                        <div className="inline-flex items-center border border-neutral-300 rounded-lg overflow-hidden">
                          <button
                            type="button"
                            onClick={() => onUpdateCartQty(item.id, -1)}
                            aria-label={`Remove one ${item.name}`}
                            className="p-2 text-neutral-700 hover:bg-neutral-100 transition-colors"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="px-2.5 text-xs font-semibold tabular-nums text-neutral-900">
                            {qtyInCart}
                          </span>
                          <button
                            type="button"
                            disabled={qtyInCart >= item.stockCount}
                            onClick={() => onUpdateCartQty(item.id, 1)}
                            aria-label={`Add one more ${item.name}`}
                            className="p-2 text-neutral-700 hover:bg-neutral-100 disabled:opacity-40 transition-colors"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={soldOut}
                          onClick={() => onAddToCart(item)}
                          className="px-3.5 py-2 text-xs font-semibold rounded-lg text-white disabled:bg-neutral-200 disabled:text-neutral-500 transition-opacity hover:opacity-90 whitespace-nowrap shrink-0"
                          style={!soldOut ? { backgroundColor: accentColor } : undefined}
                        >
                          {soldOut ? 'Unavailable' : 'Add to Order'}
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
