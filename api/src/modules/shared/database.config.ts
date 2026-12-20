import { CreateCarts1793600000000 } from '../../migrations/1793600000000-CreateCarts';
import { TypeOrmModuleOptions } from '@nestjs/typeorm';
import { CreateUserRoleAudits1792108800000 } from '../../migrations/1792108800000-CreateUserRoleAudits';
import { AddCollectedCodAmountToErrandOrders1793400000000 } from '../../migrations/1793400000000-AddCollectedCodAmountToErrandOrders';
import { ReconcileOfflineOrders1793500000000 } from '../../migrations/1793500000000-ReconcileOfflineOrders';

export const getDatabaseConfig = (): TypeOrmModuleOptions => {
  return {
    type: 'postgres',
    host: process.env.DATABASE_HOST || 'localhost',
    port: parseInt(process.env.DATABASE_PORT || '5432', 10),
    username: process.env.DATABASE_USER || 'postgres',
    password: process.env.DATABASE_PASSWORD || 'postgres',
    database: process.env.DATABASE_NAME || 'msu_pakawit_db',
    autoLoadEntities: true,
    migrations: [
      CreateUserRoleAudits1792108800000,
      AddCollectedCodAmountToErrandOrders1793400000000,
      ReconcileOfflineOrders1793500000000,
      CreateCarts1793600000000,
    ],
    migrationsRun: process.env.NODE_ENV === 'production',
    synchronize: process.env.DATABASE_SYNCHRONIZE === 'true' || process.env.NODE_ENV !== 'production',
    logging: process.env.NODE_ENV === 'development',
  };
};
