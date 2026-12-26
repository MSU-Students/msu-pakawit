import Dexie from 'dexie';
import { MSUPakawitDatabase } from '../modules/offline/db';

describe('Dexie.js Offline Database & Outbox Queue', () => {
  let testDb: MSUPakawitDatabase;

  beforeEach(async () => {
    testDb = new MSUPakawitDatabase(`test-db-${Math.random()}`);
    await testDb.open();
  });

  afterEach(async () => {
    if (testDb.isOpen()) {
      await testDb.delete();
    }
  });

  it('stores and retrieves virtual store entities', async () => {
    await testDb.stores.put({
      id: 'store-1',
      hostStudentId: '2023-01001',
      name: 'Campus Corner',
      vendorOrigin: 'Commercial Center',
      defaultConvenienceFee: 30,
      markupPercentage: 10,
      isActive: true,
      isSynced: true,
      updatedAt: Date.now(),
    });

    const store = await testDb.stores.get('store-1');
    expect(store).toBeDefined();
    expect(store?.name).toBe('Campus Corner');
  });

  it('saves and retrieves profile images by local profile ID', async () => {
    const image = 'data:image/png;base64,cHJvZmlsZQ==';

    await testDb.saveProfileImage(image, 'local-demo-profile');

    await expect(testDb.getProfileImage('local-demo-profile')).resolves.toBe(image);
    await expect(testDb.getProfileImage('another-local-profile')).resolves.toBeNull();

    await testDb.deleteProfileImage('local-demo-profile');

    await expect(testDb.getProfileImage('local-demo-profile')).resolves.toBeNull();
  });

  it('saves and restores cart items and the selected drop zone', async () => {
    const items = [{
      product: {
        id: 'product-1',
        storeId: 'store-1',
        name: 'Notebook',
        category: 'School Supplies',
        description: 'A ruled notebook.',
        basePrice: 100,
        markupPrice: 110,
        isAvailable: true,
      },
      quantity: 2,
    }];

    await testDb.saveCart(items, 'CNSM Main Lobby');

    await expect(testDb.getSavedCart()).resolves.toMatchObject({
      id: 'active-cart',
      items,
      selectedDropZone: 'CNSM Main Lobby',
    });
  });

  it('queues outbox mutation items for offline sync', async () => {
    await testDb.queueSync({
      entityType: 'STORE',
      entityId: 'store-1',
      action: 'CREATE',
      payload: { name: 'Campus Corner' },
    });

    const pending = await testDb.getPendingSyncItems();
    expect(pending.length).toBe(1);
    expect(pending[0].entityType).toBe('STORE');
    expect(pending[0].status).toBe('PENDING');
  });

  it('assigns a stable client order ID when an offline order is queued', async () => {
    await testDb.queueSync({
      entityType: 'ERRAND_ORDER',
      entityId: 'offline-order-1',
      action: 'CREATE',
      payload: { totalAmount: 134 },
    });

    const queued = (await testDb.getPendingSyncItems())[0];

    expect(queued.clientOrderId).toBe('offline-order-1');
    expect(queued.payload.clientOrderId).toBe('offline-order-1');
  });

  it('writes an offline order and its outbox item atomically with one idempotency key', async () => {
    await testDb.createOfflineOrder({
      id: 'offline-order-2',
      buyerStudentId: 'student-1',
      customerName: 'Student',
      customerPhone: '',
      deliveryAddress: '',
      storeId: 'store-1',
      items: [],
      totalProductCost: 10,
      convenienceFee: 2,
      totalAmount: 12,
      dropZone: 'Campus Hub',
      status: 'PENDING',
      isSynced: false,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    }, {
      entityType: 'ERRAND_ORDER',
      entityId: 'offline-order-2',
      action: 'CREATE',
      payload: { totalAmount: 12 },
    });

    const order = await testDb.offlineOrders.get('offline-order-2');
    const queueItem = (await testDb.syncQueue.toArray())[0];
    expect(order?.idempotencyKey).toBe(queueItem.idempotencyKey);
    expect(queueItem.status).toBe('PENDING');
  });

  it('migrates legacy orders and schedules into their canonical tables', async () => {
    const databaseName = `legacy-db-${Math.random()}`;
    const legacyDb = new Dexie(databaseName);
    legacyDb.version(3).stores({
      stores: 'id, hostStudentId, vendorOrigin, isActive, isSynced, updatedAt',
      products: 'id, storeId, category, isAvailable, isSynced, updatedAt',
      orders: 'id, buyerStudentId, runnerStudentId, storeId, status, isSynced, createdAt',
      academicSchedules: 'id, studentId, dayOfWeek, courseCode, isLocked',
      syncQueue: '++id, entityType, entityId, clientOrderId, action, status, createdAt',
      profileImages: 'id, updatedAt',
    });
    await legacyDb.open();
    await legacyDb.table('orders').put({
      id: 'legacy-order',
      buyerStudentId: 'student-1',
      customerName: 'Student',
      customerPhone: '',
      deliveryAddress: '',
      storeId: 'store-1',
      items: [],
      totalProductCost: 10,
      convenienceFee: 2,
      totalAmount: 12,
      dropZone: 'Campus Hub',
      status: 'PENDING',
      isSynced: false,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
    await legacyDb.table('academicSchedules').put({
      id: 'legacy-schedule',
      studentId: 'student-1',
      dayOfWeek: 1,
      startTime: '08:00',
      endTime: '09:00',
      courseCode: 'CS101',
      room: 'Lab',
      isLocked: true,
    });
    legacyDb.close();

    const migratedDb = new MSUPakawitDatabase(databaseName);
    await migratedDb.open();
    try {
      const order = await migratedDb.offlineOrders.get('legacy-order');
      const schedule = await migratedDb.classSchedules.get('legacy-schedule');
      expect(order?.dropZone).toBe('Campus Hub');
      expect(order?.idempotencyKey).toBe('legacy-order');
      expect(order?.syncStatus).toBe('PENDING');
      expect(schedule?.isActive).toBe(true);
    } finally {
      await migratedDb.delete();
    }
  });
});
