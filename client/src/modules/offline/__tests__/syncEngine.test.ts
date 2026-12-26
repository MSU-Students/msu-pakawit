import { db } from '../db';
import { SyncEngine } from '../syncEngine';

describe('SyncEngine order reconciliation', () => {
  const entityIds = ['local-order-modified', 'local-order-rejected'];
  let queueIds: number[] = [];
  let eventListener: jest.Mock = jest.fn();
  let originalFetch: typeof fetch | undefined;

  afterEach(async () => {
    jest.restoreAllMocks();
    window.removeEventListener('order-reconciliation-notification', eventListener);
    await db.syncQueue.bulkDelete(queueIds);
    await db.orders.bulkDelete(entityIds);
    queueIds = [];
    if (originalFetch) {
      Object.defineProperty(global, 'fetch', { configurable: true, writable: true, value: originalFetch });
    } else {
      Reflect.deleteProperty(global, 'fetch');
    }
    originalFetch = undefined;
  });

  it('updates local order status and notifies the user about modified and rejected orders', async () => {
    const queuedIds = await Promise.all(entityIds.map((entityId) => db.queueSync({
      entityType: 'ERRAND_ORDER',
      entityId,
      action: 'CREATE',
      payload: {
        clientOrderId: `client-${entityId}`,
        buyerStudentId: 'student-1',
        storeId: 'store-1',
        items: [],
        totalProductCost: 10,
        convenienceFee: 2,
        totalAmount: 12,
        dropZone: 'Hub',
      },
    })));
    queueIds = queuedIds;
    await Promise.all(entityIds.map((id) => db.orders.put({
      id,
      buyerStudentId: 'student-1',
      customerName: 'Student',
      customerPhone: '',
      deliveryAddress: '',
      storeId: 'store-1',
      items: [],
      totalProductCost: 10,
      convenienceFee: 2,
      totalAmount: 12,
      dropZone: 'Hub',
      status: 'PENDING',
      isSynced: false,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    })));
    eventListener = jest.fn();
    window.addEventListener('order-reconciliation-notification', eventListener);
    originalFetch = global.fetch;
    Object.defineProperty(global, 'fetch', {
      configurable: true,
      writable: true,
      value: jest.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          results: [
            {
              clientSyncId: queuedIds[0],
              entityId: entityIds[0],
              status: 'MODIFIED',
              reasonCode: 'SERVER_PRICE_CHANGED',
              message: 'Review the updated total.',
              proposedPayload: { totalAmount: 15 },
            },
            {
              clientSyncId: queuedIds[1],
              entityId: entityIds[1],
              status: 'CONFLICT_REJECTED',
              reasonCode: 'PRODUCT_OUT_OF_STOCK',
              message: 'The selected product is no longer available.',
            },
          ],
        }),
      } as Response),
    });

    const engine = new SyncEngine('https://api.example.test');
    await expect(engine.triggerSync()).resolves.toEqual({ successful: 0, failed: 2 });

    const modifiedQueueItem = await db.syncQueue.get(queuedIds[0]);
    const rejectedQueueItem = await db.syncQueue.get(queuedIds[1]);
    const modifiedOrder = await db.orders.get(entityIds[0]);
    const rejectedOrder = await db.orders.get(entityIds[1]);
    expect(modifiedQueueItem?.status).toBe('MODIFIED');
    expect(modifiedQueueItem?.proposedPayload?.totalAmount).toBe(15);
    expect(rejectedQueueItem?.status).toBe('CONFLICT_REJECTED');
    expect(modifiedOrder?.reconciliationStatus).toBe('MODIFIED');
    expect(rejectedOrder?.reconciliationStatus).toBe('CONFLICT_REJECTED');
    expect(eventListener).toHaveBeenCalledTimes(2);
    expect(eventListener.mock.calls.map(([event]) => (event as CustomEvent<{ status: string }>).detail.status)).toEqual([
      'MODIFIED',
      'CONFLICT_REJECTED',
    ]);
  });
});
