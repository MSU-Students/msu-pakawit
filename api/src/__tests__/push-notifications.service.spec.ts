import { ConfigService } from '@nestjs/config';
import { Repository } from 'typeorm';
import * as webPush from 'web-push';
import { PushSubscription } from '../modules/notifications/entities/push-subscription.entity';
import { PushNotificationsService } from '../modules/notifications/push-notifications.service';
import { User } from '../modules/users/entities/user.entity';
import { ErrandOrder, ErrandOrderStatus } from '../modules/dispatch/entities/errand-order.entity';

jest.mock('web-push', () => ({
  setVapidDetails: jest.fn(),
  sendNotification: jest.fn().mockResolvedValue(undefined),
}));

describe('PushNotificationsService', () => {
  let service: PushNotificationsService;
  let userRepo: jest.Mocked<Pick<Repository<User>, 'findOneBy'>>;
  let subscriptionRepo: jest.Mocked<Pick<Repository<PushSubscription>, 'findBy' | 'delete'>>;

  const errand: ErrandOrder = {
    id: 'errand-123',
    buyerStudentId: 'buyer-001',
    runnerStudentId: 'runner-002',
    storeId: 'store-001',
    items: [],
    totalProductCost: 0,
    convenienceFee: 0,
    totalAmount: 0,
    dropZone: 'Science Complex',
    status: ErrandOrderStatus.DELIVERING,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const makeUser = (id: string, statusChanges: boolean, assignments: boolean): User => ({
    id,
    notifyOnErrandStatusChanges: statusChanges,
    notifyOnErrandAssignments: assignments,
  } as User);

  beforeEach(() => {
    jest.clearAllMocks();
    const config = {
      get: (key: string) => ({
        VAPID_PUBLIC_KEY: 'public-key',
        VAPID_PRIVATE_KEY: 'private-key',
        VAPID_SUBJECT: 'mailto:admin@example.com',
      }[key]),
    } as ConfigService;
    userRepo = {
      findOneBy: jest.fn(),
    } as jest.Mocked<Pick<Repository<User>, 'findOneBy'>>;
    subscriptionRepo = {
      findBy: jest.fn().mockResolvedValue([{
        id: 'subscription-001',
        userId: 'user-001',
        endpoint: 'https://push.example/subscription',
        keys: { p256dh: 'public', auth: 'secret' },
        expirationTime: null,
      } as PushSubscription]),
      delete: jest.fn(),
    } as jest.Mocked<Pick<Repository<PushSubscription>, 'findBy' | 'delete'>>;

    service = new PushNotificationsService(
      config,
      userRepo as unknown as Repository<User>,
      subscriptionRepo as unknown as Repository<PushSubscription>,
    );
  });

  it('sends status updates with the errand identifier and current status to the buyer and runner', async () => {
    userRepo.findOneBy
      .mockResolvedValueOnce(makeUser('buyer-user', true, true))
      .mockResolvedValueOnce(makeUser('runner-user', true, true));

    await service.notifyErrandStatusChanged(errand);

    const sendNotification = jest.mocked(webPush.sendNotification);
    expect(userRepo.findOneBy).toHaveBeenCalledTimes(2);
    expect(userRepo.findOneBy).toHaveBeenCalledWith({ msuIdNumber: errand.buyerStudentId });
    expect(userRepo.findOneBy).toHaveBeenCalledWith({ msuIdNumber: errand.runnerStudentId });
    expect(sendNotification).toHaveBeenCalledTimes(2);
    const payloads = sendNotification.mock.calls.map(([, body]) => JSON.parse(String(body)));
    expect(payloads).toHaveLength(2);
    payloads.forEach((payload) => {
      expect(payload.data).toEqual(expect.objectContaining({
        type: 'status',
        errandId: errand.id,
        status: ErrandOrderStatus.DELIVERING,
        url: `/errands/${errand.id}`,
      }));
    });
  });

  it('sends assignment notifications to the assigned courier with the errand details', async () => {
    userRepo.findOneBy.mockResolvedValue(makeUser('runner-user', true, true));

    await service.notifyErrandAssigned(errand);

    const sendNotification = jest.mocked(webPush.sendNotification);
    expect(userRepo.findOneBy).toHaveBeenCalledWith({ msuIdNumber: errand.runnerStudentId });
    expect(sendNotification).toHaveBeenCalledTimes(1);
    const payload = JSON.parse(String(sendNotification.mock.calls[0][1]));
    expect(payload.data).toEqual(expect.objectContaining({
      type: 'assignment',
      errandId: errand.id,
      status: ErrandOrderStatus.DELIVERING,
    }));
  });

  it('respects disabled status notification preferences', async () => {
    userRepo.findOneBy
      .mockResolvedValueOnce(makeUser('buyer-user', false, true))
      .mockResolvedValueOnce(makeUser('runner-user', false, true));

    await service.notifyErrandStatusChanged(errand);

    expect(webPush.sendNotification).not.toHaveBeenCalled();
  });
});
