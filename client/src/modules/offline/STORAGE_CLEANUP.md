# IndexedDB Storage Cleanup & Eviction Policy

This policy applies to the `MSUPakawitOfflineDB` database managed in
[`db.ts`](./db.ts). IndexedDB is a best-effort browser store: it is not a
replacement for server persistence, and users may clear site data or the browser
may evict an origin under device pressure. The app must preserve unsynchronized
work locally and explain that browser-level eviction is outside its control.

## Retention policy

All timestamps are Unix epoch milliseconds. Catalog age is measured from
`lastSyncedAt`, falling back to `updatedAt` for records created by older clients.

| Data | Retention and deletion rule |
| --- | --- |
| `stores` and `products` | Regenerable, server-synced cache. Delete synced catalog records older than 90 days during normal cleanup; use 30 days at 80–89.99% quota and 7 days at 90% or more. Deleting a stale store also deletes its synced products. Unsynced local catalog mutations are retained. Product stock is informational; virtual storefront products are not removed just because stock is zero. |
| `cartItems` | Delete only entries not updated for 30 days. Entries updated within 30 days are treated as active. |
| `syncQueue` | Delete successful entries (`SYNCED`, `DUPLICATE_SKIPPED`) after 30 days. Retain `MODIFIED` and `CONFLICT_REJECTED` until an explicit resolution policy exists. Never delete `PENDING`, `SYNCING`, or `FAILED` entries; those represent work that is not safely reconciled. |
| `offlineOrders` | Delete only orders older than 90 days that are `COMPLETED` or `CANCELLED`, marked `isSynced`, and have no failed/unresolved sync status. Retain all other orders. |
| `classSchedules` | Delete only records explicitly marked `isActive: false` whose term ended more than 30 days ago. If there is no `termEndsAt`, use `updatedAt` older than 30 days. Records with `isActive` missing are retained conservatively. |
| `profileImages` | Cached image data older than 90 days may be removed; profile metadata is not stored here. |
| `userProfile`, `syncMetadata` | Do not remove during automatic cleanup. These small records support identity/role behavior and migrations/sync checkpoints. |

Cart entries should use a stable item ID per user/store/product and have
`updatedAt` refreshed on every edit. Callers must store quantity and price
snapshots so COD totals can be recalculated while offline. A successful order
must be persisted to `offlineOrders` and `syncQueue` transactionally by the
order-creation flow.

## Quota monitoring and cleanup levels

`cleanupLocalStorage()` calls `navigator.storage.estimate()` when supported.
Quota levels are based on `usage / quota`:

* **Below 80% (normal):** Apply normal TTLs.
* **80% to below 90% (warning):** Return a warning-level report and shorten
  catalog retention to 30 days. The caller should show a non-blocking notice
  and schedule a catalog refresh when online.
* **90% or above (aggressive):** Shorten catalog retention to 7 days and report
  the aggressive level. The caller should warn that offline catalog coverage
  may be reduced. Protected order/cart/schedule rules do not change.

If quota estimates are unavailable, cleanup still applies normal TTL rules and
returns `level: "normal"` without usage values. Cleanup errors must be surfaced
to the caller; do not treat a failed cleanup as success. This policy does not
attempt to estimate exact per-record bytes because IndexedDB implementations
do not expose reliable per-table storage accounting.

## Protected data guarantees

Automatic application cleanup **never deletes**:

* Orders or sync-queue entries that are `PENDING`, `SYNCING`, or `FAILED`.
* Active cart entries (updated within the previous 30 days).
* Active class schedules (`isActive !== false`).
* User role/profile metadata or sync/schema metadata.
* Unsynced local store or product mutations.
* Catalog items based on a zero stock count alone.

Browser/user-initiated “clear site data” and browser origin eviction can still
remove any client-side data. Warn users not to rely on this device as the sole
copy of pending orders and make synchronization status visible.

## Execution points

Run cleanup:

1. Once after database initialization/app startup.
2. After a successful background or foreground sync, so newly terminal queue
   entries can be retained according to the policy.
3. Before a known large cache write if a fresh estimate may cross a threshold.

Cleanup should be serialized with local writes through Dexie transactions.
Do not delete pending work to make a quota error go away; surface the error and
ask the user to free device storage or reconnect so data can sync first.
There is no broadly supported browser event for IndexedDB storage pressure, so
do not rely on a low-storage event; query `estimate()` at the execution points
above and expose an app-owned signal only if a platform integration provides
one.

## Schema evolution

Keep schema changes in incrementing Dexie versions in `db.ts`. Add a new
`version(n).stores(...)` definition and an explicit `.upgrade()` migration for
renames or data-shape changes. Never rewrite historical version declarations:
existing installs execute the upgrade path. Update the `schemaVersion` entry in
`syncMetadata`, preserve unknown fields when migrating, and add migration tests
for populated old databases.
