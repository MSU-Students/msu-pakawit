jest.mock('../../shared/apiClient', () => ({
  apiClient: { post: jest.fn() },
}));

import { apiClient } from '../../shared/apiClient';
import { db } from '../db';
import { syncEngine } from '../syncEngine';

describe('SyncEngine errand order sync', () => {
  afterEach(async () => {
    await db.orders.clear();
    await db.syncQueue.clear();
    jest.restoreAllMocks();
  });

  it('creates queued orders through the errands API', async () => {
    const payload = {
      buyerStudentId: '2023-99999',
      storeId: 'store-1',
      items: [{ productId: 'item-1', name: 'Notebook', quantity: 1, unitPrice: 40 }],
      totalProductCost: 40,
      convenienceFee: 25,
      totalAmount: 65,
      dropZone: 'Science Complex Drop Hub',
    };
    await db.orders.put({
      id: 'local-order-1',
      buyerStudentId: '2023-99999',
      storeId: 'store-1',
      items: payload.items,
      totalProductCost: 40,
      convenienceFee: 25,
      totalAmount: 65,
      dropZone: payload.dropZone,
      status: 'PENDING',
      isSynced: false,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
    await db.queueSync({
      entityType: 'ERRAND_ORDER',
      entityId: 'local-order-1',
      action: 'CREATE',
      payload,
    });
    const post = jest.spyOn(apiClient, 'post').mockResolvedValue({
      success: true,
      data: { id: 'server-order-1' },
    });

    await expect(syncEngine.triggerSync()).resolves.toEqual({ successful: 1, failed: 0 });

    expect(post).toHaveBeenCalledWith('/errands', payload);
    await expect(db.orders.get('local-order-1')).resolves.toMatchObject({ isSynced: true });
    await expect(db.syncQueue.toArray()).resolves.toMatchObject([
      { entityType: 'ERRAND_ORDER', status: 'SYNCED' },
    ]);
  });
});
