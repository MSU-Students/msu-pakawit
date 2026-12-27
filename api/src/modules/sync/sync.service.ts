import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, Repository } from 'typeorm';
import { ErrandOrder, ErrandOrderStatus } from '../dispatch/entities/errand-order.entity';
import { Product } from '../storefront/entities/product.entity';
import { Store } from '../storefront/entities/store.entity';
import { SyncBatchDto, SyncBatchItemDto } from './dto/sync-batch.dto';
import { SyncJournal, SyncJournalStatus } from './entities/sync-journal.entity';

type ReconciliationStatus =
  | 'COMMITTED'
  | 'DUPLICATE_SKIPPED'
  | 'MODIFIED'
  | 'CONFLICT_REJECTED'
  | 'FAILED_RETRYABLE';

interface OrderItemPayload {
  productId: string;
  name?: string;
  quantity: number;
  unitPrice: number;
}

interface OrderPayload {
  clientOrderId: string;
  buyerStudentId: string;
  storeId: string;
  items: OrderItemPayload[];
  totalProductCost: number;
  convenienceFee: number;
  totalAmount: number;
  dropZone: string;
}

interface ReconciliationOutcome {
  status: ReconciliationStatus;
  serverOrderId?: string;
  reasonCode?: string;
  message: string;
  proposedPayload?: OrderPayload;
  conflictDetails?: Record<string, unknown>;
  ruleApplied: string;
  journalId?: string;
}

class InvalidOrderPayloadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidOrderPayloadError';
  }
}

@Injectable()
export class SyncService {
  private readonly logger = new Logger(SyncService.name);

  constructor(
    @InjectRepository(SyncJournal)
    private readonly journalRepo: Repository<SyncJournal>,
    @InjectDataSource()
    private readonly dataSource: DataSource,
  ) {}

  async processBatchSync(dto: SyncBatchDto) {
    const results = [];

    for (const item of dto.batch) {
      if (item.entityType === 'ERRAND_ORDER' && item.action === 'CREATE') {
        results.push(await this.reconcileErrandOrder(item));
        continue;
      }

      this.logger.log(`Processing offline sync for ${item.entityType} #${item.entityId} (${item.action})`);
      const journalEntry = this.journalRepo.create({
        clientMutationId: item.id?.toString() || `${item.entityType}-${item.entityId}-${Date.now()}`,
        entityType: item.entityType,
        entityId: item.entityId,
        action: item.action,
        payload: item.payload,
        status: SyncJournalStatus.APPLIED,
        resolutionMessage: 'Successfully reconciled into central database',
      });
      const saved = await this.journalRepo.save(journalEntry);
      results.push({
        clientSyncId: item.id,
        entityId: item.entityId,
        status: 'SYNCED',
        journalId: saved.id,
      });
    }

    return {
      syncedCount: results.filter((result) =>
        result.status === 'SYNCED' ||
        result.status === 'COMMITTED' ||
        result.status === 'DUPLICATE_SKIPPED',
      ).length,
      processedAt: new Date().toISOString(),
      results,
    };
  }

  private async reconcileErrandOrder(item: SyncBatchItemDto) {
    const clientOrderId = item.clientOrderId ?? item.payload.clientOrderId ?? item.entityId;
    const userId = typeof item.payload.buyerStudentId === 'string'
      ? item.payload.buyerStudentId
      : null;

    let outcome: ReconciliationOutcome;
    try {
      outcome = await this.dataSource.transaction((manager) =>
        this.reconcileInTransaction(manager, item, clientOrderId),
      );
    } catch (error) {
      if (this.isUniqueViolation(error)) {
        const existing = await this.dataSource.getRepository(ErrandOrder).findOne({
          where: { clientOrderId },
        });
        if (existing) {
          outcome = await this.resolveExistingOrder(
            item,
            clientOrderId,
            existing,
            this.journalRepo,
          );
        } else {
          outcome = this.retryableOutcome(error);
        }
      } else {
        outcome = this.retryableOutcome(error);
      }
    }

    this.logger.log(JSON.stringify({
      event: 'offline_order_reconciliation',
      client_order_id: clientOrderId,
      server_order_id: outcome.serverOrderId ?? null,
      user_id: userId,
      timestamp: new Date().toISOString(),
      final_status: outcome.status,
      conflict_details: outcome.conflictDetails ?? null,
      rule_applied: outcome.ruleApplied,
      reason_code: outcome.reasonCode ?? null,
    }));

    return {
      clientSyncId: item.id,
      clientOrderId,
      entityId: item.entityId,
      status: outcome.status,
      serverOrderId: outcome.serverOrderId,
      reasonCode: outcome.reasonCode,
      message: outcome.message,
      proposedPayload: outcome.proposedPayload,
      journalId: outcome.journalId,
    };
  }

  private async reconcileInTransaction(
    manager: EntityManager,
    item: SyncBatchItemDto,
    clientOrderId: string,
  ): Promise<ReconciliationOutcome> {
    const orderRepo = manager.getRepository(ErrandOrder);
    const storeRepo = manager.getRepository(Store);
    const productRepo = manager.getRepository(Product);
    const journalRepo = manager.getRepository(SyncJournal);
    const existing = await orderRepo.findOne({
      where: { clientOrderId },
      lock: { mode: 'pessimistic_write' },
    });

    if (existing) {
      return this.resolveExistingOrder(item, clientOrderId, existing, journalRepo);
    }

    let payload: OrderPayload;
    try {
      payload = this.parseOrderPayload(item.payload, clientOrderId);
    } catch (error) {
      return this.recordOutcome(journalRepo, item, clientOrderId, {
        status: 'CONFLICT_REJECTED',
        reasonCode: 'INVALID_ORDER_PAYLOAD',
        message: error instanceof Error ? error.message : 'The order payload is invalid.',
        conflictDetails: { error: error instanceof Error ? error.message : String(error) },
        ruleApplied: 'Reject malformed orders before any server-side write.',
      });
    }

    const store = await storeRepo.findOne({
      where: { id: payload.storeId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!store || !store.isActive) {
      return this.recordOutcome(journalRepo, item, clientOrderId, {
        status: 'CONFLICT_REJECTED',
        reasonCode: 'STORE_UNAVAILABLE',
        message: 'This store is no longer available. Choose an active store and place the order again.',
        conflictDetails: { storeId: payload.storeId, active: store?.isActive ?? false },
        ruleApplied: 'Reject orders for missing or inactive stores.',
      }, payload.buyerStudentId);
    }

    const productIds = [...new Set(payload.items.map((orderItem) => orderItem.productId))];
    const products = await productRepo.find({
      where: { id: In(productIds) },
      lock: { mode: 'pessimistic_write' },
    });
    const productsById = new Map(products.map((product) => [product.id, product]));
    for (const orderItem of payload.items) {
      if (!Number.isInteger(orderItem.quantity) || orderItem.quantity <= 0) {
        return this.recordOutcome(journalRepo, item, clientOrderId, {
          status: 'CONFLICT_REJECTED',
          reasonCode: 'INVALID_QUANTITY',
          message: `The quantity for product ${orderItem.productId} is invalid.`,
          conflictDetails: { productId: orderItem.productId, quantity: orderItem.quantity },
          ruleApplied: 'Require a positive integer quantity for every product.',
        }, payload.buyerStudentId);
      }
      const product = productsById.get(orderItem.productId);
      if (!product || product.storeId !== store.id) {
        return this.recordOutcome(journalRepo, item, clientOrderId, {
          status: 'CONFLICT_REJECTED',
          reasonCode: 'PRODUCT_NOT_AVAILABLE',
          message: `A selected product is no longer available from this store.`,
          conflictDetails: { productId: orderItem.productId },
          ruleApplied: 'Reject missing products and products belonging to another store.',
        }, payload.buyerStudentId);
      }
      if (!product.isAvailable) {
        return this.recordOutcome(journalRepo, item, clientOrderId, {
          status: 'CONFLICT_REJECTED',
          reasonCode: 'PRODUCT_OUT_OF_STOCK',
          message: `${product.name} is no longer available. Remove it or choose another product.`,
          conflictDetails: { productId: product.id, productName: product.name },
          ruleApplied: 'Reject orders containing unavailable products.',
        }, payload.buyerStudentId);
      }
    }

    const pricedItems = payload.items.map((orderItem) => {
      const product = productsById.get(orderItem.productId)!;
      return {
        productId: product.id,
        name: product.name,
        quantity: orderItem.quantity,
        unitPrice: Number(product.markupPrice),
      };
    });
    const totalProductCost = this.roundMoney(
      pricedItems.reduce((sum, orderItem) => sum + orderItem.unitPrice * orderItem.quantity, 0),
    );
    const convenienceFee = Number(store.defaultConvenienceFee);
    const totalAmount = this.roundMoney(totalProductCost + convenienceFee);
    const proposedPayload: OrderPayload = {
      ...payload,
      items: pricedItems,
      totalProductCost,
      convenienceFee,
      totalAmount,
    };
    const priceChanges = this.getPriceChanges(payload, proposedPayload);
    if (priceChanges.length > 0) {
      return this.recordOutcome(journalRepo, item, clientOrderId, {
        status: 'MODIFIED',
        reasonCode: 'SERVER_PRICE_CHANGED',
        message: `The server price changed. Review the updated total of ${totalAmount.toFixed(2)} and accept it before the order is submitted.`,
        proposedPayload,
        conflictDetails: { changes: priceChanges },
        ruleApplied: 'Server prices and fees are authoritative; require user approval before committing a changed total.',
      }, payload.buyerStudentId);
    }

    const order = orderRepo.create({
      ...proposedPayload,
      clientOrderId,
      status: ErrandOrderStatus.PENDING,
    });
    const savedOrder = await orderRepo.save(order);
    return this.recordOutcome(journalRepo, item, clientOrderId, {
      status: 'COMMITTED',
      serverOrderId: savedOrder.id,
      message: 'Order reconciled and committed.',
      ruleApplied: 'Verified current store and product state and committed the order atomically.',
    }, payload.buyerStudentId);
  }

  private async resolveExistingOrder(
    item: SyncBatchItemDto,
    clientOrderId: string,
    existing: ErrandOrder,
    journalRepo: Repository<SyncJournal>,
  ): Promise<ReconciliationOutcome> {
    let matches = false;
    try {
      matches = this.ordersMatch(
        this.parseOrderPayload(item.payload, clientOrderId),
        existing,
      );
    } catch {
      matches = false;
    }

    if (!matches) {
      return this.recordOutcome(journalRepo, item, clientOrderId, {
        status: 'CONFLICT_REJECTED',
        serverOrderId: existing.id,
        reasonCode: 'IDEMPOTENCY_KEY_REUSED',
        message: 'This order ID is already associated with a different order. Start a new order or contact support; do not retry with this ID.',
        conflictDetails: { existingStatus: existing.status },
        ruleApplied: 'Never overwrite an order when a client order ID is reused with a different payload.',
      }, existing.buyerStudentId);
    }

    if (existing.status !== ErrandOrderStatus.PENDING) {
      return this.recordOutcome(journalRepo, item, clientOrderId, {
        status: 'CONFLICT_REJECTED',
        serverOrderId: existing.id,
        reasonCode: 'SERVER_ORDER_ALREADY_PROCESSED',
        message: `The existing server order is ${existing.status.toLowerCase()}; its state was preserved. Review that order instead of submitting it again.`,
        conflictDetails: { existingStatus: existing.status },
        ruleApplied: 'Preserve already processed or cancelled server orders and report a conflict.',
      }, existing.buyerStudentId);
    }

    return this.recordOutcome(journalRepo, item, clientOrderId, {
      status: 'DUPLICATE_SKIPPED',
      serverOrderId: existing.id,
      message: 'This order was already synchronized; no duplicate was created.',
      ruleApplied: 'Reuse the existing pending server order for a matching client order ID and payload.',
    }, existing.buyerStudentId);
  }

  private async recordOutcome(
    journalRepo: Repository<SyncJournal>,
    item: SyncBatchItemDto,
    clientOrderId: string,
    outcome: ReconciliationOutcome,
    userId: string | null = null,
  ): Promise<ReconciliationOutcome> {
    const status = outcome.status === 'CONFLICT_REJECTED'
      ? SyncJournalStatus.REJECTED
      : outcome.status === 'MODIFIED'
        ? SyncJournalStatus.CONFLICT
        : SyncJournalStatus.APPLIED;
    const entry = journalRepo.create({
      clientMutationId: clientOrderId,
      clientOrderId,
      serverOrderId: outcome.serverOrderId ?? null,
      userId,
      finalStatus: outcome.status,
      conflictDetails: outcome.conflictDetails ?? null,
      ruleApplied: outcome.ruleApplied,
      entityType: item.entityType,
      entityId: item.entityId,
      action: item.action,
      payload: item.payload,
      status,
      resolutionMessage: outcome.message,
    });
    const saved = await journalRepo.save(entry);
    return { ...outcome, journalId: saved.id };
  }

  private parseOrderPayload(
    raw: Record<string, any>,
    clientOrderId: string,
  ): OrderPayload {
    if (
      typeof raw.buyerStudentId !== 'string' ||
      raw.buyerStudentId.trim().length === 0 ||
      typeof raw.storeId !== 'string' ||
      raw.storeId.trim().length === 0 ||
      typeof raw.dropZone !== 'string' ||
      raw.dropZone.trim().length === 0 ||
      !Array.isArray(raw.items) ||
      !Number.isFinite(Number(raw.totalProductCost)) ||
      !Number.isFinite(Number(raw.convenienceFee)) ||
      !Number.isFinite(Number(raw.totalAmount)) ||
      Number(raw.totalProductCost) < 0 ||
      Number(raw.convenienceFee) < 0 ||
      Number(raw.totalAmount) < 0
    ) {
      throw new InvalidOrderPayloadError('The queued order is missing required checkout fields.');
    }
    const items = raw.items.map((item: Record<string, any>) => {
      if (
        typeof item.productId !== 'string' ||
        !Number.isFinite(Number(item.quantity)) ||
        !Number.isFinite(Number(item.unitPrice)) ||
        Number(item.unitPrice) < 0
      ) {
        throw new InvalidOrderPayloadError('Each order item must include a product ID, quantity, and unit price.');
      }
      return {
        productId: item.productId,
        name: typeof item.name === 'string' ? item.name : undefined,
        quantity: Number(item.quantity),
        unitPrice: Number(item.unitPrice),
      };
    });
    if (items.length === 0) {
      throw new InvalidOrderPayloadError('An order must contain at least one product.');
    }
    return {
      clientOrderId,
      buyerStudentId: raw.buyerStudentId,
      storeId: raw.storeId,
      items,
      totalProductCost: Number(raw.totalProductCost),
      convenienceFee: Number(raw.convenienceFee),
      totalAmount: Number(raw.totalAmount),
      dropZone: raw.dropZone,
    };
  }

  private ordersMatch(payload: OrderPayload, existing: ErrandOrder): boolean {
    const normalizedItems = (items: OrderItemPayload[]) => items
      .map(({ productId, quantity, unitPrice }) => ({
        productId,
        quantity: Number(quantity),
        unitPrice: this.roundMoney(Number(unitPrice)),
      }))
      .sort((left, right) => left.productId.localeCompare(right.productId));
    return JSON.stringify({
      buyerStudentId: payload.buyerStudentId,
      storeId: payload.storeId,
      dropZone: payload.dropZone,
      items: normalizedItems(payload.items),
      totalProductCost: this.roundMoney(payload.totalProductCost),
      convenienceFee: this.roundMoney(payload.convenienceFee),
      totalAmount: this.roundMoney(payload.totalAmount),
    }) === JSON.stringify({
      buyerStudentId: existing.buyerStudentId,
      storeId: existing.storeId,
      dropZone: existing.dropZone,
      items: normalizedItems(existing.items),
      totalProductCost: this.roundMoney(Number(existing.totalProductCost)),
      convenienceFee: this.roundMoney(Number(existing.convenienceFee)),
      totalAmount: this.roundMoney(Number(existing.totalAmount)),
    });
  }

  private getPriceChanges(original: OrderPayload, proposed: OrderPayload) {
    const changes: Array<Record<string, unknown>> = [];
    for (const proposedItem of proposed.items) {
      const submittedItem = original.items.find((item) => item.productId === proposedItem.productId);
      if (submittedItem && this.roundMoney(submittedItem.unitPrice) !== proposedItem.unitPrice) {
        changes.push({
          productId: proposedItem.productId,
          submittedUnitPrice: submittedItem.unitPrice,
          serverUnitPrice: proposedItem.unitPrice,
        });
      }
    }
    if (this.roundMoney(original.convenienceFee) !== proposed.convenienceFee) {
      changes.push({
        field: 'convenienceFee',
        submitted: original.convenienceFee,
        server: proposed.convenienceFee,
      });
    }
    if (this.roundMoney(original.totalProductCost) !== proposed.totalProductCost) {
      changes.push({
        field: 'totalProductCost',
        submitted: original.totalProductCost,
        server: proposed.totalProductCost,
      });
    }
    if (this.roundMoney(original.totalAmount) !== proposed.totalAmount) {
      changes.push({
        field: 'totalAmount',
        submitted: original.totalAmount,
        server: proposed.totalAmount,
      });
    }
    return changes;
  }

  private roundMoney(value: number): number {
    return Math.round((value + Number.EPSILON) * 100) / 100;
  }

  private retryableOutcome(error: unknown): ReconciliationOutcome {
    const message = error instanceof Error ? error.message : 'Unexpected database error during order reconciliation.';
    this.logger.error(JSON.stringify({
      event: 'offline_order_reconciliation',
      timestamp: new Date().toISOString(),
      final_status: 'FAILED_RETRYABLE',
      error: message,
    }));
    return {
      status: 'FAILED_RETRYABLE',
      reasonCode: 'RECONCILIATION_RETRYABLE',
      message: 'The order could not be reconciled due to a temporary server error. It will be retried.',
      conflictDetails: { error: message },
      ruleApplied: 'Retry temporary reconciliation failures without changing the order.',
    };
  }

  private isUniqueViolation(error: unknown): boolean {
    return typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      (error as { code?: string }).code === '23505';
  }

  async getSyncHistory(): Promise<SyncJournal[]> {
    return this.journalRepo.find({
      order: { syncedAt: 'DESC' },
      take: 50,
    });
  }
}
