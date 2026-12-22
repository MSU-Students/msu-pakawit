import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../offline/db';
import React, { useState, useEffect } from 'react';
import { Store, ShoppingCart, MapPin, Percent, Info, Minus, Plus, Trash2 } from 'lucide-react';
import { Card } from '../shared/Card';
import { Badge } from '../shared/Badge';
import { Button } from '../shared/Button';
import { ProductCard } from './ProductCard';
import { calculateOrderPricing } from './pricingCalculator';
import { getItemCount } from './cartReducer';
import { useCart } from './useCart';
import type { OrderSubmission, ProductItem, VirtualStore } from './types';

export interface StoreCatalogProps {
  store: VirtualStore;
  products: ProductItem[];
  onPlaceOrder?: (orderData: OrderSubmission) => void | Promise<void>;
}

export const StoreCatalog: React.FC<StoreCatalogProps> = ({
  store,
  products,
  onPlaceOrder,
}) => {
  const { cart, addItem, removeItem, setQuantity, clearCart } = useCart(store.id);
  const [selectedDropZone, setSelectedDropZone] = useState('Science Complex Drop Hub');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [isOnline, setIsOnline] = useState(
    typeof navigator === 'undefined' ? true : navigator.onLine
  );

  const cachedProducts = useLiveQuery(
    () => db.products.where('storeId').equals(store.id).toArray(),
    [store.id],
    []
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    if (!isOnline || products.length === 0) return;

    const cacheProducts = async () => {
      await db.products.bulkPut(
        products.map((product) => ({
          ...product,
          isSynced: true,
          updatedAt: Date.now(),
        }))
      );
    };

    void cacheProducts().catch((error) => {
      console.error('Failed to cache catalog products:', error);
    });
  }, [isOnline, products]);

  const catalogProducts: ProductItem[] = isOnline
    ? products
    : cachedProducts.map(({ id, storeId, name, category, basePrice, markupPrice, isAvailable }) => ({
        id,
        storeId,
        name,
        category,
        basePrice,
        markupPrice,
        isAvailable,
      }));

  const dropZones = [
    'Science Complex Drop Hub',
    'Kasadpan Hall Runner Point',
    'CNSM Main Lobby',
    'MSU Main Library Kiosk',
    'College of Engineering Quadrangle',
  ];

  const itemCount = getItemCount(cart);

  const pricingItems = cart.map((item: { product: { basePrice: any; }; quantity: any; }) => ({
    basePrice: item.product.basePrice,
    quantity: item.quantity,
  }));

  const pricingBreakdown = calculateOrderPricing(
    pricingItems,
    store.markupPercentage,
    store.defaultConvenienceFee
  );

  const handleCheckout = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (cart.length === 0) return;
    if (!customerName.trim() || !customerPhone.trim() || !deliveryAddress.trim()) {
      setCheckoutError('Enter your name, phone number, and delivery address to place the order.');
      return;
    }

    setCheckoutError(null);
    setIsSubmitting(true);
    const orderData: OrderSubmission = {
      storeId: store.id,
      customerName: customerName.trim(),
      customerPhone: customerPhone.trim(),
      deliveryAddress: deliveryAddress.trim(),
      dropZone: selectedDropZone,
      items: cart.map((item) => ({
        productId: item.product.id,
        name: item.product.name,
        quantity: item.quantity,
        unitPrice: item.product.markupPrice,
      })),
      totalProductCost: pricingBreakdown.subtotal,
      convenienceFee: pricingBreakdown.convenienceFee,
      totalAmount: pricingBreakdown.grandTotal,
    };

    try {
      await onPlaceOrder?.(orderData);
      clearCart();
      setCustomerName('');
      setCustomerPhone('');
      setDeliveryAddress('');
    } catch (error) {
      setCheckoutError(error instanceof Error ? error.message : 'Unable to place the errand request.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Store Header Banner */}
      <Card className="bg-gradient-to-r from-red-900 to-msu-maroon text-white p-6 border-0 shadow-md">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-2">
              <Store className="w-6 h-6 text-msu-gold" />
              <h2 className="text-2xl font-bold tracking-tight">{store.name}</h2>
              <Badge variant="warning" size="sm" className="bg-msu-gold/20 text-msu-gold border-msu-gold/30">
                Zero-Capital Host
              </Badge>
            </div>
            <p className="text-red-100 text-sm flex items-center gap-2">
              <MapPin className="w-4 h-4 text-msu-gold" />
              Source Vendor: <strong>{store.vendorOrigin}</strong> | Host: {store.hostName} ({store.hostStudentId})
            </p>
          </div>

          <div className="flex items-center gap-4 bg-black/20 p-3 rounded-lg backdrop-blur-sm">
            <div className="text-center">
              <div className="text-xs text-red-200">Convenience Fee</div>
              <div className="text-lg font-bold text-msu-gold">₱{store.defaultConvenienceFee.toFixed(2)}</div>
            </div>
            <div className="h-8 w-px bg-white/20" />
            <div className="text-center">
              <div className="text-xs text-red-200">Host Markup</div>
              <div className="text-lg font-bold text-msu-gold flex items-center justify-center gap-0.5">
                <Percent className="w-3.5 h-3.5" />
                {store.markupPercentage}%
              </div>
            </div>
          </div>
        </div>
      </Card>

    {!isOnline && (
    <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800">
            You are offline. Showing cached products saved on this device.
      </div>
            )}

      {/* Main Grid: Catalog Products vs Cart */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-bold text-slate-800">
              Campus Curated Catalog ({catalogProducts.length})
            </h3>
            <span className="text-xs text-slate-500">
              On-demand purchase by peer student couriers
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {catalogProducts.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                onAddToCart={addItem}
              />
            ))}
          </div>
        </div>

        {/* Errand Cart & Drop Hub Selection */}
        <div className="space-y-4">
          <Card className="sticky top-20 border-slate-300">
            <form onSubmit={handleCheckout}>
              <div className="flex items-center justify-between pb-3 border-b border-slate-200">
                <div className="flex items-center gap-2">
                  <ShoppingCart className="w-5 h-5 text-msu-maroon" />
                  <h4 className="font-bold text-slate-900">Your Errand Cart</h4>
                </div>
                <Badge variant="neutral" size="sm">
                  {itemCount} items
                </Badge>
              </div>

              {cart.length > 0 ? (
                <div className="space-y-2 py-3 border-b border-slate-200">
                  {cart.map((item) => (
                    <div key={item.product.id} className="flex items-center gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-slate-800">{item.product.name}</p>
                        <p className="text-xs text-slate-500">₱{item.product.markupPrice.toFixed(2)} each</p>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          aria-label={`Decrease ${item.product.name} quantity`}
                          className="h-7 w-7 rounded border border-slate-300 flex items-center justify-center"
                          onClick={() => setQuantity(item.product.id, item.quantity - 1)}
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="w-6 text-center text-sm" aria-label={`${item.product.name} quantity`}>
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          aria-label={`Increase ${item.product.name} quantity`}
                          className="h-7 w-7 rounded border border-slate-300 flex items-center justify-center"
                          onClick={() => setQuantity(item.product.id, item.quantity + 1)}
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Remove ${item.product.name}`}
                          className="h-7 w-7 rounded text-slate-500 hover:text-rose-700 flex items-center justify-center"
                          onClick={() => removeItem(item.product.id)}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="py-3 text-sm text-slate-500 border-b border-slate-200">
                  Your cart is empty.
                </p>
              )}

              <div>

                  <div className="space-y-3 border-t border-slate-200 pt-3">
                    <h5 className="text-sm font-semibold text-slate-800">Customer details</h5>
                    <div>
                      <label htmlFor="customer-name" className="block text-xs font-semibold text-slate-700 mb-1">
                        Full name
                      </label>
                      <input
                        id="customer-name"
                        name="customerName"
                        autoComplete="name"
                        required
                        className="w-full text-sm p-2 border border-slate-300 rounded-lg bg-white focus:ring-1 focus:ring-msu-maroon"
                        value={customerName}
                        onChange={(event) => setCustomerName(event.target.value)}
                      />
                    </div>
                    <div>
                      <label htmlFor="customer-phone" className="block text-xs font-semibold text-slate-700 mb-1">
                        Phone number
                      </label>
                      <input
                        id="customer-phone"
                        name="customerPhone"
                        type="tel"
                        autoComplete="tel"
                        required
                        className="w-full text-sm p-2 border border-slate-300 rounded-lg bg-white focus:ring-1 focus:ring-msu-maroon"
                        value={customerPhone}
                        onChange={(event) => setCustomerPhone(event.target.value)}
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="delivery-drop-zone" className="block text-xs font-semibold text-slate-700 mb-1">
                      Campus delivery location
                    </label>
                    <select
                      id="delivery-drop-zone"
                      className="w-full text-sm p-2 border border-slate-300 rounded-lg bg-white focus:ring-1 focus:ring-msu-maroon"
                      value={selectedDropZone}
                      onChange={(event) => setSelectedDropZone(event.target.value)}
                    >
                      {dropZones.map((zone) => (
                        <option key={zone} value={zone}>
                          {zone}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="delivery-address" className="block text-xs font-semibold text-slate-700 mb-1">
                      Delivery address details
                    </label>
                    <textarea
                      id="delivery-address"
                      name="deliveryAddress"
                      autoComplete="street-address"
                      required
                      rows={2}
                      placeholder="Building, room, or nearby landmark"
                      className="w-full text-sm p-2 border border-slate-300 rounded-lg bg-white focus:ring-1 focus:ring-msu-maroon"
                      value={deliveryAddress}
                      onChange={(event) => setDeliveryAddress(event.target.value)}
                    />
                  </div>

                  {/* Cost Breakdown */}
                  <div className="pt-3 border-t border-slate-200 text-xs space-y-1.5 text-slate-600">
                    <div className="flex justify-between">
                      <span>Base Vendor Total:</span>
                      <span>₱{pricingBreakdown.basePrice.toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between text-slate-500">
                      <span>Store Markup ({store.markupPercentage}%):</span>
                      <span>₱{pricingBreakdown.markupAmount.toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between font-medium text-slate-800">
                      <span>Items Subtotal:</span>
                      <span>₱{pricingBreakdown.subtotal.toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between text-msu-maroon font-semibold">
                      <span>Courier Errand Fee:</span>
                      <span>₱{pricingBreakdown.convenienceFee.toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between font-bold text-slate-900 text-sm pt-2 border-t border-slate-300">
                      <span>Grand Total (COD):</span>
                      <span className="text-msu-maroon text-base">₱{pricingBreakdown.grandTotal.toFixed(2)}</span>
                    </div>
                  </div>

                  <Button
                    type="submit"
                    variant="primary"
                    className="w-full"
                    isLoading={isSubmitting}
                  >
                    Place Errand Request (COD)
                  </Button>

                  {checkoutError && (
                    <p role="alert" className="text-sm text-rose-700">
                      {checkoutError}
                    </p>
                  )}

                  <div className="flex items-center gap-1.5 text-[11px] text-slate-500 bg-slate-50 p-2 rounded">
                    <Info className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span>Verified with 4-Digit OTP handoff at drop zone.</span>
                  </div>
                </div>

            </form>
          </Card>
        </div>
      </div>
    </div>
  );
};