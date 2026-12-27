import { MSUPakawitDatabase } from '../db';
import { cleanupLocalStorage } from '../cleanup';

describe('offline storage cleanup', () => {
  let testDb: MSUPakawitDatabase;

  beforeEach(async () => {
    testDb = new MSUPakawitDatabase(`cleanup-test-${Math.random()}`);
    await testDb.open();
  });

  afterEach(async () => {
    if (testDb.isOpen()) await testDb.delete();
  });

  it('removes expired disposable data but retains unsynced work and active schedules', async () => {
    const now = Date.now();
    const old = now - 100 * 24 * 60 * 60 * 1000;

    await testDb.cartItems.bulkPut([
      {
        id: 'expired-cart', userId: 'student-1', storeId: 'store-1',
        productId: 'product-1', productName: 'Notebook', quantity: 1,
        unitPrice: 10, basePrice: 10, convenienceFeeSnapshot: 2, updatedAt: old,
      },
      {
        id: 'active-cart', userId: 'student-1', storeId: 'store-1',
        productId: 'product-2', productName: 'Pen', quantity: 1,
        unitPrice: 5, basePrice: 5, convenienceFeeSnapshot: 2, updatedAt: now,
      },
    ]);
    await testDb.syncQueue.bulkPut([
      {
        id: 1, idempotencyKey: 'pending-key', entityType: 'ERRAND_ORDER',
        entityId: 'pending-order', action: 'CREATE', payload: {}, status: 'PENDING',
        retryCount: 0, createdAt: old, updatedAt: old,
      },
      {
        id: 2, idempotencyKey: 'failed-key', entityType: 'ERRAND_ORDER',
        entityId: 'failed-order', action: 'CREATE', payload: {}, status: 'FAILED',
        retryCount: 3, createdAt: old, updatedAt: old,
      },
      {
        id: 3, idempotencyKey: 'synced-key', entityType: 'ERRAND_ORDER',
        entityId: 'synced-order', action: 'CREATE', payload: {}, status: 'SYNCED',
        retryCount: 0, createdAt: old, updatedAt: old,
      },
    ]);
    await testDb.classSchedules.bulkPut([
      {
        id: 'active-class', studentId: 'student-1', dayOfWeek: 1,
        startTime: '08:00', endTime: '09:00', courseCode: 'CS101',
        room: 'Lab', isLocked: true, isActive: true, termEndsAt: old,
      },
      {
        id: 'inactive-class', studentId: 'student-1', dayOfWeek: 2,
        startTime: '08:00', endTime: '09:00', courseCode: 'CS102',
        room: 'Lab', isLocked: false, isActive: false, termEndsAt: old,
      },
    ]);
    await testDb.offlineOrders.bulkPut([
      {
        id: 'unsynced-order', buyerStudentId: 'student-1', customerName: 'Student',
        customerPhone: '', deliveryAddress: '', storeId: 'store-1', items: [],
        totalProductCost: 10, convenienceFee: 2, totalAmount: 12, dropZone: 'Hub',
        status: 'COMPLETED', isSynced: false, createdAt: old, updatedAt: old,
      },
      {
        id: 'synced-order', buyerStudentId: 'student-1', customerName: 'Student',
        customerPhone: '', deliveryAddress: '', storeId: 'store-1', items: [],
        totalProductCost: 10, convenienceFee: 2, totalAmount: 12, dropZone: 'Hub',
        status: 'COMPLETED', syncStatus: 'SYNCED', isSynced: true,
        createdAt: old, updatedAt: old,
      },
    ]);

    const report = await cleanupLocalStorage(testDb, now);

    expect(report.deleted).toMatchObject({
      cartItems: 1,
      syncQueue: 1,
      offlineOrders: 1,
      classSchedules: 1,
    });
    await expect(testDb.cartItems.get('active-cart')).resolves.toBeDefined();
    await expect(testDb.syncQueue.get(1)).resolves.toBeDefined();
    await expect(testDb.syncQueue.get(2)).resolves.toBeDefined();
    await expect(testDb.offlineOrders.get('unsynced-order')).resolves.toBeDefined();
    await expect(testDb.classSchedules.get('active-class')).resolves.toBeDefined();
  });

  it('switches catalog retention at the 80% and 90% quota thresholds', async () => {
    const now = Date.now();
    const tenDaysAgo = now - 10 * 24 * 60 * 60 * 1000;
    const originalStorage = Object.getOwnPropertyDescriptor(navigator, 'storage');
    const estimate = jest.fn()
      .mockResolvedValueOnce({ usage: 80, quota: 100 })
      .mockResolvedValueOnce({ usage: 90, quota: 100 });
    Object.defineProperty(navigator, 'storage', {
      configurable: true,
      value: { estimate },
    });

    try {
      await testDb.stores.put({
        id: 'stale-store',
        hostStudentId: 'student-1',
        name: 'Cached Store',
        vendorOrigin: 'Campus',
        defaultConvenienceFee: 2,
        markupPercentage: 10,
        isActive: true,
        isSynced: true,
        lastSyncedAt: tenDaysAgo,
        updatedAt: tenDaysAgo,
      });

      const warningReport = await cleanupLocalStorage(testDb, now);
      expect(warningReport.level).toBe('warning');
      await expect(testDb.stores.get('stale-store')).resolves.toBeDefined();

      const aggressiveReport = await cleanupLocalStorage(testDb, now);
      expect(aggressiveReport.level).toBe('aggressive');
      await expect(testDb.stores.get('stale-store')).resolves.toBeUndefined();
    } finally {
      if (originalStorage) {
        Object.defineProperty(navigator, 'storage', originalStorage);
      } else {
        Reflect.deleteProperty(navigator, 'storage');
      }
    }
  });
});
