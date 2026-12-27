import { Injectable } from '@nestjs/common';
import { DispatchService } from '../dispatch/dispatch.service';
import { ErrandOrder } from '../dispatch/entities/errand-order.entity';
import { CheckoutDto } from './dto/checkout.dto';

const CONVENIENCE_FEE = 35;

@Injectable()
export class OrdersService {
  constructor(private readonly dispatchService: DispatchService) {}

  async checkout(dto: CheckoutDto) {
    const totalProductCost = dto.items.reduce(
      (sum, i) => sum + i.unitPrice * i.quantity,
      0,
    );
    const errand = await this.dispatchService.createErrandOrder({
      buyerStudentId: dto.buyerStudentId,
      storeId: dto.storeId,
      items: dto.items,
      totalProductCost,
      convenienceFee: CONVENIENCE_FEE,
      totalAmount: totalProductCost + CONVENIENCE_FEE,
      dropZone: dto.dropZone,
    });
    return this.toReceipt(errand);
  }

  async findOne(id: string) {
    return this.toReceipt(await this.dispatchService.findErrandById(id));
  }

  private toReceipt(e: ErrandOrder) {
    return {
      orderId: e.id,
      createdAt: e.createdAt,
      status: e.status,
      buyerStudentId: e.buyerStudentId,
      storeId: e.storeId,
      dropZone: e.dropZone,
      items: e.items,
      subtotal: Number(e.totalProductCost),
      convenienceFee: Number(e.convenienceFee),
      total: Number(e.totalAmount),
    };
  }
}