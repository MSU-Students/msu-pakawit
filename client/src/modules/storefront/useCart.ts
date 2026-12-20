import { useCallback, useEffect, useReducer, useRef } from 'react';
import { apiClient } from '../shared/apiClient';
import { cartReducer } from './cartReducer';
import type { CartLine } from './cartReducer';
import type { ProductItem } from './types';

const storageKey = (storeId: string) => `pakawit_cart_${storeId}`;

function isCartLine(value: unknown): value is CartLine {
  const line = value as CartLine;
  return (
    !!line &&
    typeof line.quantity === 'number' &&
    line.quantity > 0 &&
    !!line.product &&
    typeof line.product.id === 'string' &&
    typeof line.product.markupPrice === 'number' &&
    typeof line.product.basePrice === 'number'
  );
}

export function loadCart(storeId: string): CartLine[] {
  try {
    const raw = sessionStorage.getItem(storageKey(storeId));
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(isCartLine) : [];
  } catch {
    return []; // storage blocked or corrupted JSON
  }
}

async function saveCartToServer(storeId: string, cart: CartLine[]) {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  if (!apiClient.hasAccessToken) return;

  await apiClient.put(`/cart/${storeId}`, {
    items: cart.map((line) => ({
      productId: line.product.id,
      quantity: line.quantity,
    })),
    clientUpdatedAt: new Date().toISOString(),
  });
}

export function useCart(storeId: string) {
  const [cart, dispatch] = useReducer(cartReducer, storeId, loadCart);
  const isFirstRender = useRef(true);

  useEffect(() => {
    try {
      sessionStorage.setItem(storageKey(storeId), JSON.stringify(cart));
    } catch {
      /* ignore quota / privacy-mode errors */
    }

    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }

    void saveCartToServer(storeId, cart);
  }, [cart, storeId]);

  const addItem = useCallback(
    (product: ProductItem) => dispatch({ type: 'ADD', product }),
    []
  );
  const removeItem = useCallback(
    (productId: string) => dispatch({ type: 'REMOVE', productId }),
    []
  );
  const setQuantity = useCallback(
    (productId: string, quantity: number) =>
      dispatch({ type: 'SET_QUANTITY', productId, quantity }),
    []
  );
  const clearCart = useCallback(() => dispatch({ type: 'CLEAR' }), []);

  return { cart, addItem, removeItem, setQuantity, clearCart };
}