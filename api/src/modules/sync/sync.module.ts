import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SyncJournal } from './entities/sync-journal.entity';
import { ErrandOrder } from '../dispatch/entities/errand-order.entity';
import { Store } from '../storefront/entities/store.entity';
import { Product } from '../storefront/entities/product.entity';
import { SyncController } from './sync.controller';
import { SyncService } from './sync.service';

@Module({
  imports: [TypeOrmModule.forFeature([SyncJournal, ErrandOrder, Store, Product])],
  controllers: [SyncController],
  providers: [SyncService],
  exports: [SyncService],
})
export class SyncModule {}
