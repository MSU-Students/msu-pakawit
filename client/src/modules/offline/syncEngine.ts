import { db } from './db';
import { apiClient } from '../shared/apiClient';

export class SyncEngine {
  private isSyncing = false;
  private onlineListener: (() => void) | null = null;
  private apiEndpoint = '/api/sync/batch';

  constructor(customApiUrl?: string) {
    if (customApiUrl) {
      this.apiEndpoint = `${customApiUrl}/sync/batch`;
    }
  }

  /**
   * Initialize network online listener to auto-sync when connection restores
   */
  initAutoSync(onSyncComplete?: (results: { successful: number; failed: number }) => void) {
    if (typeof window !== 'undefined') {
      this.onlineListener = async () => {
        if (navigator.onLine) {
          const res = await this.triggerSync();
          onSyncComplete?.(res);
        }
      };
      window.addEventListener('online', this.onlineListener);
    }
  }

  /**
   * Trigger processing of all pending outbox queue items
   */
  async triggerSync(): Promise<{ successful: number; failed: number }> {
    if (this.isSyncing) return { successful: 0, failed: 0 };
    this.isSyncing = true;

    let successful = 0;
    let failed = 0;

    try {
      const pendingItems = await db.getPendingSyncItems();
      if (pendingItems.length === 0) {
        this.isSyncing = false;
        return { successful: 0, failed: 0 };
      }

      // Mark all as SYNCING
      for (const item of pendingItems) {
        if (item.id) {
          await db.syncQueue.update(item.id, { status: 'SYNCING', updatedAt: Date.now() });
        }
      }

      const orderItems = pendingItems.filter(
        (item) => item.entityType === 'ERRAND_ORDER' && item.action === 'CREATE',
      );
      const batchItems = pendingItems.filter(
        (item) => item.entityType !== 'ERRAND_ORDER' || item.action !== 'CREATE',
      );

      for (const item of orderItems) {
        if (!item.id) continue;

        try {
          const response = await apiClient.post<{ id: string }>('/errands', item.payload);
          if (!response.success || !response.data?.id) {
            throw new Error(response.error || 'The server did not confirm the order.');
          }

          await db.syncQueue.update(item.id, { status: 'SYNCED', updatedAt: Date.now() });
          await db.orders.update(item.entityId, { isSynced: true, updatedAt: Date.now() });
          successful++;
        } catch (error) {
          await db.syncQueue.update(item.id, {
            status: 'FAILED',
            retryCount: item.retryCount + 1,
            errorMessage: error instanceof Error ? error.message : 'Order sync failed',
            updatedAt: Date.now(),
          });
          failed++;
        }
      }

      if (batchItems.length > 0) {
        try {
          const response = await fetch(this.apiEndpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ batch: batchItems }),
          });

          if (!response.ok) {
            throw new Error(`Sync API responded with status ${response.status}`);
          }

          await response.json();
          for (const item of batchItems) {
            if (item.id) {
              await db.syncQueue.update(item.id, { status: 'SYNCED', updatedAt: Date.now() });
              successful++;
            }
          }
        } catch (error) {
          for (const item of batchItems) {
            if (item.id) {
              await db.syncQueue.update(item.id, {
                status: 'FAILED',
                retryCount: item.retryCount + 1,
                errorMessage: error instanceof Error ? error.message : 'Network error during sync',
                updatedAt: Date.now(),
              });
              failed++;
            }
          }
        }
      }
    } finally {
      this.isSyncing = false;
    }

    return { successful, failed };
  }

  cleanup() {
    if (typeof window !== 'undefined' && this.onlineListener) {
      window.removeEventListener('online', this.onlineListener);
    }
  }
}

export const syncEngine = new SyncEngine();
