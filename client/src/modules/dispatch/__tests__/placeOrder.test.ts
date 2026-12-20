jest.mock('../../shared/apiClient', () => ({
  apiClient: { post: jest.fn() },
}));

import { db } from '../../offline/db';
import { placeOrder } from '../placeOrder';
import { apiClient } from '../../shared/apiClient';

describe('placeOrder', () => {
  afterEach(async () => {
    await db.orders.clear();
    await db.syncQueue.clear();
    jest.restoreAllMocks();
  });

  const order = {
      storeId: 'store-1',
      dropZone: 'Science Complex Drop Hub',
      items: [{ productId: 'item-1', name: 'Notebook', unitPrice: 40, quantity: 2 }],
      totalProductCost: 80,
      convenienceFee: 25,
      totalAmount: 105,
  };

  it('saves an offline order with the API payload in the outbox', async () => {
    const orderId = await placeOrder(order, '2023-99999');

    const savedOrder = await db.orders.get(orderId);
    const [queuedOrder] = await db.getPendingSyncItems();

    expect(savedOrder).toMatchObject({
      buyerStudentId: '2023-99999',
      storeId: order.storeId,
      dropZone: order.dropZone,
      isSynced: false,
    });
    expect(queuedOrder).toMatchObject({
      entityType: 'ERRAND_ORDER',
      entityId: orderId,
      action: 'CREATE',
      payload: {
        buyerStudentId: '2023-99999',
        storeId: order.storeId,
        items: order.items,
        totalProductCost: order.totalProductCost,
        convenienceFee: order.convenienceFee,
        totalAmount: order.totalAmount,
        dropZone: order.dropZone,
      },
      status: 'PENDING',
    });
  });

  it('posts online orders and stores them as synced without queueing', async () => {
    const post = jest.spyOn(apiClient, 'post').mockResolvedValue({
      success: true,
      data: { id: 'server-order-id' },
    });

    const orderId = await placeOrder(order, '2023-99999', true);

    expect(post).toHaveBeenCalledWith('/errands', {
      buyerStudentId: '2023-99999',
      storeId: order.storeId,
      items: order.items,
      totalProductCost: order.totalProductCost,
      convenienceFee: order.convenienceFee,
      totalAmount: order.totalAmount,
      dropZone: order.dropZone,
    });
    expect(orderId).toBe('server-order-id');
    await expect(db.orders.get(orderId)).resolves.toMatchObject({ isSynced: true });
    await expect(db.syncQueue.count()).resolves.toBe(0);
  });

  it('surfaces API errors without creating a local order', async () => {
    jest.spyOn(apiClient, 'post').mockResolvedValue({
      success: false,
      error: 'Request failed',
    });

    await expect(placeOrder(order, '2023-99999', true)).rejects.toThrow('Request failed');
    await expect(db.orders.count()).resolves.toBe(0);
    await expect(db.syncQueue.count()).resolves.toBe(0);
  });
});
