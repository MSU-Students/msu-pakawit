import {
  Body,
  Controller,
  Get,
  Param,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { JwtAuthGuard } from '../shared/security/jwt-auth.guard';
import { AuthUser } from '../shared/security/auth-user';
import { CartService } from './cart.service';
import { SaveCartDto } from './dto/save-cart.dto';

type AuthenticatedRequest = Request & { user: AuthUser };

@ApiTags('Storefront Cart')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('cart')
export class CartController {
  constructor(private readonly cartService: CartService) {}

  @Get(':storeId')
  @ApiOperation({ summary: 'Get the authenticated user cart for a store' })
  async getCart(
    @Req() request: AuthenticatedRequest,
    @Param('storeId') storeId: string,
  ) {
    const cart = await this.cartService.getCart(request.user.sub, storeId);
    if (!cart) {
      return { storeId, items: [], clientUpdatedAt: null };
    }
    return {
      storeId: cart.storeId,
      items: cart.items,
      clientUpdatedAt: cart.clientUpdatedAt.toISOString(),
    };
  }

  @Put(':storeId')
  @ApiOperation({
    summary: 'Save the authenticated user cart for a store (last-write-wins)',
  })
  async saveCart(
    @Req() request: AuthenticatedRequest,
    @Param('storeId') storeId: string,
    @Body() dto: SaveCartDto,
  ) {
    const cart = await this.cartService.saveCart(
      request.user.sub,
      storeId,
      dto,
    );
    return {
      storeId: cart.storeId,
      items: cart.items,
      clientUpdatedAt: cart.clientUpdatedAt.toISOString(),
    };
  }
}