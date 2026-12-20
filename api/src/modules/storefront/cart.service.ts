import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Cart } from './entities/cart.entity';
import { SaveCartDto } from './dto/save-cart.dto';

@Injectable()
export class CartService {
  constructor(
    @InjectRepository(Cart)
    private readonly cartRepository: Repository<Cart>,
  ) {}

  async getCart(userId: string, storeId: string): Promise<Cart | null> {
    return this.cartRepository.findOne({ where: { userId, storeId } });
  }

  async saveCart(
    userId: string,
    storeId: string,
    dto: SaveCartDto,
  ): Promise<Cart> {
    const incomingDate = new Date(dto.clientUpdatedAt);
    const existing = await this.cartRepository.findOne({
      where: { userId, storeId },
    });

    if (!existing) {
      const created = this.cartRepository.create({
        userId,
        storeId,
        items: dto.items,
        clientUpdatedAt: incomingDate,
      });
      return this.cartRepository.save(created);
    }

    // Last-write-wins: only overwrite if incoming timestamp is newer or equal
    if (incomingDate.getTime() >= existing.clientUpdatedAt.getTime()) {
      existing.items = dto.items;
      existing.clientUpdatedAt = incomingDate;
      return this.cartRepository.save(existing);
    }

    return existing;
  }
}