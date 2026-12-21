import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  ConflictException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ErrandOrder, ErrandOrderStatus } from './entities/errand-order.entity';
import { CreateErrandDto } from './dto/create-errand.dto';
import { ClaimErrandDto } from './dto/claim-errand.dto';
import { CancelErrandDto } from './dto/cancel-errand.dto';

@Injectable()
export class DispatchService {
  constructor(
    @InjectRepository(ErrandOrder)
    private readonly orderRepo: Repository<ErrandOrder>,
  ) {}

  async createErrandOrder(dto: CreateErrandDto): Promise<ErrandOrder> {
    const order = this.orderRepo.create({
      ...dto,
      status: ErrandOrderStatus.PENDING,
    });
    return this.orderRepo.save(order);
  }

  async findPendingErrands(): Promise<ErrandOrder[]> {
    return this.orderRepo.find({
      where: { status: ErrandOrderStatus.PENDING },
      order: { createdAt: 'DESC' },
    });
  }

  async findErrandById(id: string): Promise<ErrandOrder> {
    const errand = await this.orderRepo.findOne({ where: { id } });
    if (!errand) {
      throw new NotFoundException(`Errand order ${id} not found`);
    }
    return errand;
  }

  async claimErrand(errandId: string, dto: ClaimErrandDto): Promise<ErrandOrder> {
    const errand = await this.findErrandById(errandId);
    if (errand.status !== ErrandOrderStatus.PENDING) {
      throw new BadRequestException(`Errand order is no longer pending (current status: ${errand.status})`);
    }

    // Only succeeds if the order is still pending at the moment of writing
    const result = await this.orderRepo.update(
      { id: errandId, status: ErrandOrderStatus.PENDING },
      {
        runnerStudentId: dto.runnerStudentId,
        collectedCodAmount: dto.collectedCodAmount,
        status: ErrandOrderStatus.ACCEPTED,
      },
    );
    if (!result.affected) {
      throw new ConflictException('Errand order is no longer pending');
    }
    return this.findErrandById(errandId);
  }

  async cancelErrand(
    errandId: string,
    buyerStudentId: string,
    dto: CancelErrandDto,
  ): Promise<ErrandOrder> {
    const errand = await this.findErrandById(errandId);
    if (errand.buyerStudentId !== buyerStudentId) {
      throw new ForbiddenException('You can only cancel your own order');
    }
    if (errand.status === ErrandOrderStatus.CANCELLED) {
      return errand; // repeat request: keep the first reason and time
    }

    const result = await this.orderRepo.update(
      { id: errandId, status: ErrandOrderStatus.PENDING },
      {
        status: ErrandOrderStatus.CANCELLED,
        cancellationReason: dto.reason,
        cancellationNote: dto.reason === 'OTHER' ? dto.note?.trim() || null : null,
        cancelledAt: new Date(),
      },
    );
    const latest = await this.findErrandById(errandId);
    if (!result.affected && latest.status !== ErrandOrderStatus.CANCELLED) {
      throw new ConflictException('This order was already accepted and can no longer be cancelled');
    }
    return latest;
  }

  async updateErrandStatus(errandId: string, status: ErrandOrderStatus): Promise<ErrandOrder> {
    if (status === ErrandOrderStatus.CANCELLED) {
      throw new BadRequestException('Use the cancel endpoint to cancel an order');
    }
    const errand = await this.findErrandById(errandId);
    if (errand.status === ErrandOrderStatus.CANCELLED) {
      throw new ConflictException('A cancelled order cannot be changed');
    }
    const result = await this.orderRepo.update(
      { id: errandId, status: errand.status },
      { status },
    );
    if (!result.affected) {
      throw new ConflictException('Order status changed, please refresh');
    }
    return this.findErrandById(errandId);
  }
}