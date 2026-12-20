import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Store } from './entities/store.entity';
import { Product } from './entities/product.entity';
import { Cart } from './entities/cart.entity';
import { StorefrontController } from './storefront.controller';
import { StorefrontService } from './storefront.service';
import { CartController } from './cart.controller';
import { CartService } from './cart.service';
import { SecurityModule } from '../shared/security.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([Store, Product, Cart]),
    SecurityModule,
  ],
  controllers: [StorefrontController, CartController],
  providers: [StorefrontService, CartService],
  exports: [StorefrontService, CartService],
})
export class StorefrontModule {}