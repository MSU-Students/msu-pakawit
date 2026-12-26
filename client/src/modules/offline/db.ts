
import Dexie, { type Table } from 'dexie';
import type { CartItem } from '../storefront/types';
import type {
  LocalCartItem,
  LocalStore,
  LocalProduct,
  LocalErrandOrder,
  LocalAcademicSchedule,
  LocalUserProfile,
  SyncMetadataRecord,
  SyncQueueItem,
} from './types';

export interface LocalProfileImage {
  id: string;
  image: string;
  updatedAt: number;
}

export interface LocalSavedCart {
  id: 'active-cart';
  items: CartItem[];
  selectedDropZone: string;
  updatedAt: number;
}
type NewSyncQueueItem = Omit<
  SyncQueueItem,
  'id' | 'retryCount' | 'createdAt' | 'updatedAt' | 'status'
>;

export class MSUPakawitDatabase extends Dexie {
  stores!: Table<LocalStore, string>;
  products!: Table<LocalProduct, string>;
  offlineOrders!: Table<LocalErrandOrder, string>;
  cartItems!: Table<LocalCartItem, string>;
  userProfile!: Table<LocalUserProfile, string>;
  classSchedules!: Table<LocalAcademicSchedule, string>;
  syncQueue!: Table<SyncQueueItem, number>;
  profileImages!: Table<LocalProfileImage, string>;
  savedCarts!: Table<LocalSavedCart, string>;
  syncMetadata!: Table<SyncMetadataRecord, string>;

  get orders(): Table<LocalErrandOrder, string> {
    return this.offlineOrders;
  }

  get academicSchedules(): Table<LocalAcademicSchedule, string> {
    return this.classSchedules;
  }

  constructor(databaseName: string = 'MSUPakawitOfflineDB') {
    super(databaseName);

    this.version(1).stores({
      stores: 'id, hostStudentId, vendorOrigin, isActive, isSynced, updatedAt',
      products: 'id, storeId, category, isAvailable, isSynced, updatedAt',
      orders: 'id, buyerStudentId, runnerStudentId, storeId, status, isSynced, createdAt',
      academicSchedules: 'id, studentId, dayOfWeek, courseCode, isLocked',
      syncQueue: '++id, entityType, entityId, action, status, createdAt',
    });

    // Version 2: Add profile image storage.
    this.version(2).stores({
      stores: 'id, hostStudentId, vendorOrigin, isActive, isSynced, updatedAt',
      products: 'id, storeId, category, isAvailable, isSynced, updatedAt',
      orders: 'id, buyerStudentId, runnerStudentId, storeId, status, isSynced, createdAt',
      academicSchedules: 'id, studentId, dayOfWeek, courseCode, isLocked',
      syncQueue: '++id, entityType, entityId, action, status, createdAt',
      profileImages: 'id, updatedAt',
    });

    this.version(3).stores({
      stores: 'id, hostStudentId, vendorOrigin, isActive, isSynced, updatedAt',
      products: 'id, storeId, category, isAvailable, isSynced, updatedAt',
      orders: 'id, buyerStudentId, runnerStudentId, storeId, status, isSynced, createdAt',
      academicSchedules: 'id, studentId, dayOfWeek, courseCode, isLocked',
      savedCarts: 'id',
      syncQueue: '++id, entityType, entityId, clientOrderId, action, status, createdAt',
      profileImages: 'id, updatedAt',
    });

    this.version(4)
      .stores({
        stores: 'id, hostStudentId, vendorOrigin, physicalVendorName, lastSyncedAt, updatedAt',
        products: 'id, storeId, category, lastSyncedAt, updatedAt, [storeId+category]',
        orders: null,
        academicSchedules: null,
        offlineOrders: 'id, buyerStudentId, runnerStudentId, storeId, status, syncStatus, idempotencyKey, dropZoneId, createdAt, updatedAt, [buyerStudentId+createdAt]',
        cartItems: 'id, userId, storeId, productId, updatedAt, [storeId+productId], &[userId+storeId+productId], [userId+updatedAt]',
        userProfile: 'userId, role, updatedAt',
        classSchedules: 'id, studentId, dayOfWeek, courseCode, termEndsAt, [studentId+dayOfWeek]',
        syncQueue: '++id, entityType, entityId, clientOrderId, &idempotencyKey, dropZoneId, action, status, createdAt, updatedAt, [status+createdAt]',
        profileImages: 'id, updatedAt',
        syncMetadata: 'key, updatedAt',
        savedCarts: 'id',
      })
      .upgrade(async (transaction) => {
        const [legacyOrders, legacySchedules, queueItems] = await Promise.all([
          transaction.table('orders').toArray(),
          transaction.table('academicSchedules').toArray(),
          transaction.table('syncQueue').toArray(),
        ]);
        const now = Date.now();

        if (legacyOrders.length > 0) {
          await transaction.table('offlineOrders').bulkPut(
            legacyOrders.map((order: LocalErrandOrder) => ({
              ...order,
              idempotencyKey: order.idempotencyKey ?? order.clientOrderId ?? order.id,
              syncStatus: order.syncStatus ?? (order.isSynced ? 'SYNCED' : 'PENDING'),
            })),
          );
        }
        if (legacySchedules.length > 0) {
          await transaction.table('classSchedules').bulkPut(
            legacySchedules.map((schedule: LocalAcademicSchedule) => ({
              ...schedule,
              isActive: schedule.isActive ?? schedule.isLocked,
            })),
          );
        }
        if (queueItems.length > 0) {
          await transaction.table('syncQueue').bulkPut(
            queueItems.map((item: SyncQueueItem) => ({
              ...item,
              idempotencyKey: item.idempotencyKey ?? `legacy:${item.id}`,
              dropZoneId: item.dropZoneId ?? item.payload.dropZoneId,
            })),
          );
        }
        await transaction.table('syncMetadata').put({
          key: 'schemaVersion',
          value: 4,
          updatedAt: now,
        });
      });
  }

  async getSavedCart(): Promise<LocalSavedCart | undefined> {
    return await this.savedCarts.get('active-cart');
  }

  async saveCart(items: CartItem[], selectedDropZone: string): Promise<void> {
    await this.savedCarts.put({
      id: 'active-cart',
      items,
      selectedDropZone,
      updatedAt: Date.now(),
    });
  }

  async saveProfileImage(image: string, userId: string) {
    await this.profileImages.put({
      id: userId,
      image,
      updatedAt: Date.now(),
    });
  }

  async getProfileImage(userId: string): Promise<string | null> {
    const profile = await this.profileImages.get(userId);
    return profile?.image ?? null;
  }

  async deleteProfileImage(userId: string): Promise<void> {
    await this.profileImages.delete(userId);
  }

  async queueSync(
    item: NewSyncQueueItem
  ) {
    const now = Date.now();
    const clientOrderId = item.entityType === 'ERRAND_ORDER'
      ? item.clientOrderId ?? item.payload.clientOrderId ?? item.entityId
      : item.clientOrderId;
    const payload = clientOrderId
      ? { ...item.payload, clientOrderId }
      : item.payload;

    return await this.syncQueue.add({
      ...item,
      idempotencyKey: item.idempotencyKey ?? createIdempotencyKey(),
      ...(clientOrderId ? { clientOrderId } : {}),
      ...(item.dropZoneId || payload.dropZoneId
        ? { dropZoneId: item.dropZoneId ?? payload.dropZoneId }
        : {}),
      payload,
      status: 'PENDING',
      retryCount: 0,
      createdAt: now,
      updatedAt: now,
    });
  }

  async createOfflineOrder(order: LocalErrandOrder, syncItem: NewSyncQueueItem): Promise<number> {
    const idempotencyKey =
      order.idempotencyKey ?? syncItem.idempotencyKey ?? order.clientOrderId ?? order.id;

    return this.transaction('rw', this.offlineOrders, this.syncQueue, async () => {
      await this.offlineOrders.put({
        ...order,
        idempotencyKey,
        syncStatus: order.syncStatus ?? 'PENDING',
      });
      return this.queueSync({ ...syncItem, idempotencyKey });
    });
  }

  async getPendingSyncItems() {
    return await this.syncQueue
      .where('status')
      .anyOf('PENDING', 'FAILED')
      .toArray();
  }
}

function createIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `sync-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export const db = new MSUPakawitDatabase();
