import { ApiProperty } from '@nestjs/swagger';
import { IsEnum } from 'class-validator';
import { ErrandOrderStatus } from '../entities/errand-order.entity';

export class UpdateErrandStatusDto {
  @ApiProperty({
    enum: [ErrandOrderStatus.PURCHASED, ErrandOrderStatus.DELIVERING],
    example: ErrandOrderStatus.PURCHASED,
  })
  @IsEnum(ErrandOrderStatus)
  status: ErrandOrderStatus;
}
