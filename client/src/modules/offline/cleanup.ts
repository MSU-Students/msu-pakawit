import type { MSUPakawitDatabase } from './db';
import { db as defaultDb } from './db';
import type { LocalAcademicSchedule, LocalErrandOrder } from './types';

const DAY_MS = 24 * 60 * 60 * 1000;
const WARNING_THRESHOLD = 0.8;
const AGGRESSIVE_THRESHOLD = 0.9;

export interface CleanupReport {
  level: 'normal' | 'warning' | 'aggressive';
  usageBytes?: number;
  quotaBytes?: number;
  usageRatio?: number;
  deleted: {
    cartItems: number;
    syncQueue: number;
    offlineOrders: number;
    stores: number;
    products: number;
    classSchedules: number;
    profileImages: number;
  };
}

export async function cleanupLocalStorage(
  database: MSUPakawitDatabase = defaultDb,
  now: number = Date.now(),
): Promise<CleanupReport> {
  const estimate = typeof navigator !== 'undefined' && navigator.storage?.estimate
    ? await navigator.storage.estimate()
    : undefined;
  const usageRatio = estimate?.usage !== undefined && estimate.quota
    ? estimate.usage / estimate.quota
    : undefined;
  const level = usageRatio !== undefined && usageRatio >= AGGRESSIVE_THRESHOLD
    ? 'aggressive'
    : usageRatio !== undefined && usageRatio >= WARNING_THRESHOLD
      ? 'warning'
      : 'normal';
  const catalogRetentionDays = level === 'aggressive' ? 7 : level === 'warning' ? 30 : 90;
  const catalogCutoff = now - catalogRetentionDays * DAY_MS;
  const cartCutoff = now - 30 * DAY_MS;
  const queueCutoff = cartCutoff;
  const orderCutoff = now - 90 * DAY_MS;
  const scheduleCutoff = cartCutoff;
  const imageCutoff = now - 90 * DAY_MS;
  const deleted: CleanupReport['deleted'] = {
    cartItems: 0,
    syncQueue: 0,
    offlineOrders: 0,
    stores: 0,
    products: 0,
    classSchedules: 0,
    profileImages: 0,
  };

  await database.transaction(
    'rw',
    [
      database.cartItems,
      database.syncQueue,
      database.offlineOrders,
      database.stores,
      database.products,
      database.classSchedules,
      database.profileImages,
    ],
    async () => {
      const [oldCartKeys, oldQueueKeys, oldOrders, oldStores, oldProducts, oldSchedules, oldImages] =
        await Promise.all([
          database.cartItems
            .where('updatedAt')
            .below(cartCutoff)
            .primaryKeys(),
          database.syncQueue
            .where('status')
            .anyOf('SYNCED', 'DUPLICATE_SKIPPED')
            .filter((item) => item.createdAt < queueCutoff)
            .primaryKeys(),
          database.offlineOrders
            .filter((order) => isRetainableCompletedOrder(order, orderCutoff))
            .primaryKeys(),
          database.stores
            .filter((store) => store.isSynced && (store.lastSyncedAt ?? store.updatedAt) < catalogCutoff)
            .primaryKeys(),
          database.products
            .filter((product) => product.isSynced && (product.lastSyncedAt ?? product.updatedAt) < catalogCutoff)
            .primaryKeys(),
          database.classSchedules
            .filter((schedule) => isExpiredInactiveSchedule(schedule, scheduleCutoff))
            .primaryKeys(),
          database.profileImages
            .where('updatedAt')
            .below(imageCutoff)
            .primaryKeys(),
        ]);

      const oldStoreIds = new Set(oldStores);
      const orphanedProductKeys = await database.products
        .filter((product) => product.isSynced && oldStoreIds.has(product.storeId))
        .primaryKeys();
      const productKeys = Array.from(new Set([...oldProducts, ...orphanedProductKeys]));
      const queueKeys = oldQueueKeys.filter((key): key is number => typeof key === 'number');

      await Promise.all([
        database.cartItems.bulkDelete(oldCartKeys),
        database.syncQueue.bulkDelete(queueKeys),
        database.offlineOrders.bulkDelete(oldOrders),
        database.stores.bulkDelete(oldStores),
        database.products.bulkDelete(productKeys),
        database.classSchedules.bulkDelete(oldSchedules),
        database.profileImages.bulkDelete(oldImages),
      ]);

      deleted.cartItems = oldCartKeys.length;
      deleted.syncQueue = queueKeys.length;
      deleted.offlineOrders = oldOrders.length;
      deleted.stores = oldStores.length;
      deleted.products = productKeys.length;
      deleted.classSchedules = oldSchedules.length;
      deleted.profileImages = oldImages.length;
    },
  );

  return {
    level,
    ...(estimate?.usage !== undefined ? { usageBytes: estimate.usage } : {}),
    ...(estimate?.quota !== undefined ? { quotaBytes: estimate.quota } : {}),
    ...(usageRatio !== undefined ? { usageRatio } : {}),
    deleted,
  };
}

function isRetainableCompletedOrder(order: LocalErrandOrder, cutoff: number): boolean {
  const terminalOrder = order.status === 'COMPLETED' || order.status === 'CANCELLED';
  const syncStatus = order.syncStatus ?? order.reconciliationStatus;
  const successfullySynced = syncStatus === undefined
    || syncStatus === 'SYNCED'
    || syncStatus === 'DUPLICATE_SKIPPED';
  return order.createdAt < cutoff && terminalOrder && order.isSynced && successfullySynced;
}

function isExpiredInactiveSchedule(
  schedule: LocalAcademicSchedule,
  cutoff: number,
): boolean {
  if (schedule.isActive !== false) return false;
  return schedule.termEndsAt !== undefined
    ? schedule.termEndsAt < cutoff
    : (schedule.updatedAt ?? Number.POSITIVE_INFINITY) < cutoff;
}
