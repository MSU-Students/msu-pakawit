import { Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { ErrandOrder, ErrandOrderStatus } from '../modules/dispatch/entities/errand-order.entity';
import { Product } from '../modules/storefront/entities/product.entity';
import { Store } from '../modules/storefront/entities/store.entity';
import { SyncService } from '../modules/sync/sync.service';
import { SyncJournal } from '../modules/sync/entities/sync-journal.entity';

describe('SyncService offline order reconciliation', () => {
  const clientOrderId = 'client-order-1';
  const payload = {
    clientOrderId,
    buyerStudentId: '2023-99999',
    storeId: 'store-1',
    items: [{ productId: 'product-1', name: 'Notebook', quantity: 2, unitPrice: 49.5 }],
    totalProductCost: 99,
    convenienceFee: 35,
    totalAmount: 134,
    dropZone: 'Science Complex',
  };
  let service: SyncService;
  let orderRepo: any;
  let storeRepo: any;
  let productRepo: any;
  let journalRepo: any;
  let dataSource: DataSource;
  let logSpy: jest.SpyInstance;

  const request = (orderPayload = payload) => ({
    batch: [{
      id: 7,
      entityType: 'ERRAND_ORDER',
      entityId: 'ERR-local-1',
      clientOrderId,
      action: 'CREATE',
      payload: orderPayload,
    }],
  });

  beforeEach(() => {
    orderRepo = {
      findOne: jest.fn().mockResolvedValue(null),
      create: jest.fn((value) => value),
      save: jest.fn(async (value) => ({ ...value, id: 'server-order-1' })),
    };
    storeRepo = {
      findOne: jest.fn().mockResolvedValue({
        id: 'store-1',
        isActive: true,
        defaultConvenienceFee: 35,
      }),
    };
    productRepo = {
      find: jest.fn().mockResolvedValue([{
        id: 'product-1',
        storeId: 'store-1',
        name: 'Notebook',
        markupPrice: 49.5,
        isAvailable: true,
      }]),
    };
    journalRepo = {
      create: jest.fn((value) => value),
      save: jest.fn(async (value) => ({ ...value, id: 'journal-1' })),
      find: jest.fn().mockResolvedValue([]),
    };
    const repositories = new Map<Function, any>([
      [ErrandOrder, orderRepo],
      [Store, storeRepo],
      [Product, productRepo],
      [SyncJournal, journalRepo],
    ]);
    const manager = {
      getRepository: jest.fn((entity) => repositories.get(entity)),
    };
    dataSource = {
      transaction: jest.fn((runInTransaction) => runInTransaction(manager)),
      getRepository: jest.fn(),
    } as unknown as DataSource;
    service = new SyncService(journalRepo, dataSource);
    logSpy = jest.spyOn(Logger.prototype, 'log').mockImplementation();
  });

  afterEach(() => {
    logSpy.mockRestore();
  });

  it('commits a verified offline order in the transaction', async () => {
    const result = await service.processBatchSync(request());

    expect(dataSource.transaction).toHaveBeenCalledTimes(1);
    expect(orderRepo.save).toHaveBeenCalledWith(expect.objectContaining({
      clientOrderId,
      buyerStudentId: payload.buyerStudentId,
      status: ErrandOrderStatus.PENDING,
    }));
    expect(result.results[0]).toEqual(expect.objectContaining({
      status: 'COMMITTED',
      serverOrderId: 'server-order-1',
    }));
  });

  it('skips a replay when the client order ID and payload already exist', async () => {
    orderRepo.findOne.mockResolvedValue({
      ...payload,
      id: 'server-order-existing',
      status: ErrandOrderStatus.PENDING,
    });

    const result = await service.processBatchSync(request());

    expect(orderRepo.save).not.toHaveBeenCalled();
    expect(result.results[0]).toEqual(expect.objectContaining({
      status: 'DUPLICATE_SKIPPED',
      serverOrderId: 'server-order-existing',
    }));
  });

  it('returns a modified proposal without committing when current pricing changed', async () => {
    productRepo.find.mockResolvedValue([{
      id: 'product-1',
      storeId: 'store-1',
      name: 'Notebook',
      markupPrice: 50,
      isAvailable: true,
    }]);

    const result = await service.processBatchSync(request());

    expect(orderRepo.save).not.toHaveBeenCalled();
    expect(result.results[0]).toEqual(expect.objectContaining({
      status: 'MODIFIED',
      reasonCode: 'SERVER_PRICE_CHANGED',
      proposedPayload: expect.objectContaining({ totalAmount: 135 }),
    }));
  });

  it('rejects unavailable products with a stable reason code', async () => {
    productRepo.find.mockResolvedValue([{
      id: 'product-1',
      storeId: 'store-1',
      name: 'Notebook',
      markupPrice: 49.5,
      isAvailable: false,
    }]);

    const result = await service.processBatchSync(request());

    expect(orderRepo.save).not.toHaveBeenCalled();
    expect(result.results[0]).toEqual(expect.objectContaining({
      status: 'CONFLICT_REJECTED',
      reasonCode: 'PRODUCT_OUT_OF_STOCK',
    }));
  });

  it('rejects a reused client order ID with a different payload', async () => {
    orderRepo.findOne.mockResolvedValue({
      ...payload,
      id: 'server-order-existing',
      status: ErrandOrderStatus.PENDING,
      dropZone: 'Different destination',
    });

    const result = await service.processBatchSync(request());

    expect(orderRepo.save).not.toHaveBeenCalled();
    expect(result.results[0]).toEqual(expect.objectContaining({
      status: 'CONFLICT_REJECTED',
      reasonCode: 'IDEMPOTENCY_KEY_REUSED',
    }));
  });

  it('preserves an already cancelled server order and reports a conflict', async () => {
    orderRepo.findOne.mockResolvedValue({
      ...payload,
      id: 'server-order-cancelled',
      status: ErrandOrderStatus.CANCELLED,
    });

    const result = await service.processBatchSync(request());

    expect(orderRepo.save).not.toHaveBeenCalled();
    expect(result.results[0]).toEqual(expect.objectContaining({
      status: 'CONFLICT_REJECTED',
      reasonCode: 'SERVER_ORDER_ALREADY_PROCESSED',
      serverOrderId: 'server-order-cancelled',
    }));
  });

  it('emits a structured reconciliation log for each order attempt', async () => {
    await service.processBatchSync(request());

    const logMessage = logSpy.mock.calls
      .map(([message]) => message)
      .find((message) => typeof message === 'string' && message.includes('"event":"offline_order_reconciliation"'));
    expect(JSON.parse(logMessage)).toEqual(expect.objectContaining({
      client_order_id: clientOrderId,
      server_order_id: 'server-order-1',
      user_id: payload.buyerStudentId,
      final_status: 'COMMITTED',
      rule_applied: expect.any(String),
    }));
  });
});
