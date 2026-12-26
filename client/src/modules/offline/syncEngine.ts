import { db } from './db';
import { cleanupLocalStorage } from './cleanup';
import type { SyncQueueItem, SyncStatus } from './types';

type ReconciliationResult = {
  clientSyncId?: number;
  entityId: string;
  status: 'COMMITTED' | 'DUPLICATE_SKIPPED' | 'MODIFIED' | 'CONFLICT_REJECTED' | 'FAILED_RETRYABLE' | 'SYNCED';
  serverOrderId?: string;
  reasonCode?: string;
  message?: string;
  proposedPayload?: Record<string, any>;
};

function localStatus(status: ReconciliationResult['status']): SyncStatus {
  switch (status) {
    case 'COMMITTED':
    case 'SYNCED':
      return 'SYNCED';
    case 'DUPLICATE_SKIPPED':
      return 'DUPLICATE_SKIPPED';
    case 'MODIFIED':
      return 'MODIFIED';
    case 'CONFLICT_REJECTED':
      return 'CONFLICT_REJECTED';
    case 'FAILED_RETRYABLE':
      return 'FAILED';
  }
}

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

      // Send to API batch endpoint
      try {
        const response = await fetch(this.apiEndpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ batch: pendingItems }),
        });

        if (!response.ok) {
          throw new Error(`Sync API responded with status ${response.status}`);
        }
        const body = await response.json() as { results?: ReconciliationResult[] };
        const results = new Map<number | undefined, ReconciliationResult>(
          (body.results ?? []).map((result): [number | undefined, ReconciliationResult] => [
            result.clientSyncId,
            result,
          ]),
        );
        for (const item of pendingItems) {
          if (!item.id) continue;
          const result = results.get(item.id);
          if (!result) {
            throw new Error(`Sync API omitted a result for queue item ${item.id}`);
          }
          const status = localStatus(result.status);
          const updates: Partial<SyncQueueItem> = {
            status,
            serverOrderId: result.serverOrderId,
            errorMessage: result.message,
            reasonCode: result.reasonCode,
            proposedPayload: result.proposedPayload,
            retryCount: status === 'FAILED' ? item.retryCount + 1 : item.retryCount,
            updatedAt: Date.now(),
          };
          await db.syncQueue.update(item.id, updates);
          if (status === 'SYNCED' || status === 'DUPLICATE_SKIPPED') successful++;
          else if (status === 'FAILED' || status === 'MODIFIED' || status === 'CONFLICT_REJECTED') failed++;

          if (item.entityType === 'ERRAND_ORDER') {
            await db.orders.update(item.entityId, {
              ...(result.serverOrderId ? { serverOrderId: result.serverOrderId } : {}),
              syncStatus: status,
              reconciliationStatus: status,
              reconciliationMessage: result.message,
              isSynced: status === 'SYNCED' || status === 'DUPLICATE_SKIPPED',
              updatedAt: Date.now(),
            });
            if (status === 'MODIFIED' || status === 'CONFLICT_REJECTED') {
              window.dispatchEvent(new CustomEvent('order-reconciliation-notification', {
                detail: {
                  clientOrderId: item.clientOrderId ?? item.payload.clientOrderId ?? item.entityId,
                  status,
                  message: result.message ?? 'Your queued order needs attention.',
                  reasonCode: result.reasonCode,
                },
              }));
            }
          }
        }
      } catch (err: unknown) {
        // Handle failure - mark back to PENDING or increment retry
        for (const item of pendingItems) {
          if (item.id) {
            await db.syncQueue.update(item.id, {
              status: 'FAILED',
              retryCount: item.retryCount + 1,
              errorMessage: err instanceof Error ? err.message : 'Network error during sync',
              updatedAt: Date.now(),
            });
            failed++;
          }
        }
      }
    } finally {
      this.isSyncing = false;
    }

    if (successful > 0) {
      void cleanupLocalStorage()
        .then((report) => {
          if (report.level !== 'normal') {
            console.warn(`Local storage cleanup ran at ${report.level} quota level.`, report);
          }
        })
        .catch((error: unknown) => {
          console.error('Failed to clean up local storage after sync', error);
        });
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
