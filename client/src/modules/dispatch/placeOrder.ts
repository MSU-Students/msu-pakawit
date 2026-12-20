import { apiClient } from '../shared/apiClient';
import { db } from '../offline/db';
import type { OrderItem } from './orderTypes';

export interface PlaceOrderData {
  storeId: string;
  dropZone: string;
  items: OrderItem[];
  totalProductCost: number;
  convenienceFee: number;
  totalAmount: number;
}

interface CreatedErrand {
  id: string;
}

const createLocalOrderId = () =>
  `ERR-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

export async function placeOrder(
  order: PlaceOrderData,
  buyerStudentId: string,
  submitToApi = false,
): Promise<string> {
  const payload = {
    buyerStudentId,
    storeId: order.storeId,
    items: order.items,
    totalProductCost: order.totalProductCost,
    convenienceFee: order.convenienceFee,
    totalAmount: order.totalAmount,
    dropZone: order.dropZone,
  };
  let orderId = createLocalOrderId();
  let isSynced = false;

  if (submitToApi) {
    const response = await apiClient.post<CreatedErrand>('/errands', payload);
    if (!response.success || !response.data?.id) {
      throw new Error(response.error || 'The server did not confirm the order.');
    }
    orderId = response.data.id;
    isSynced = true;
  }

  const now = Date.now();
  await db.transaction('rw', db.orders, db.syncQueue, async () => {
    await db.orders.put({
      id: orderId,
      buyerStudentId,
      storeId: order.storeId,
      items: order.items,
      totalProductCost: order.totalProductCost,
      convenienceFee: order.convenienceFee,
      totalAmount: order.totalAmount,
      dropZone: order.dropZone,
      buyerName: 'Current Student User',
      status: 'PENDING',
      otpCode: '7429',
      isSynced,
      createdAt: now,
      updatedAt: now,
    });

    if (!isSynced) {
      await db.queueSync({
        entityType: 'ERRAND_ORDER',
        entityId: orderId,
        action: 'CREATE',
        payload,
      });
    }
  });

  return orderId;
}
