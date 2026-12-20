import { Module } from '@nestjs/common';
import { DispatchModule } from '../dispatch/dispatch.module';
import { OrdersController } from './orders.controller';
import { OrdersService } from './orders.service';

@Module({
  imports: [DispatchModule],
  controllers: [OrdersController],
  providers: [OrdersService],
})
export class OrdersModule {}