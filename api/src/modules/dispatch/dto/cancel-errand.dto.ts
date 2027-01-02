import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export const CANCEL_REASONS = [
  'NOT_NEEDED',
  'WRONG_DETAILS',
  'WRONG_LOCATION',
  'DUPLICATE',
  'OTHER_ARRANGEMENTS',
  'OTHER',
] as const;

export type CancelReason = (typeof CANCEL_REASONS)[number];

export class CancelErrandDto {
  @ApiProperty({ enum: CANCEL_REASONS })
  @IsIn(CANCEL_REASONS)
  reason: CancelReason;

  @ApiPropertyOptional({ description: 'Optional explanation', maxLength: 255 })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  note?: string;
}