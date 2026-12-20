import { Type } from 'class-transformer';
import {
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { TimeLockAuditAction } from '../entities/time-lock-audit-log.entity';

export class ListTimeLockAuditDto {
  @ApiPropertyOptional({ description: 'Filter audit rows by target user ID' })
  @IsOptional()
  @IsUUID()
  userId?: string;

  @ApiPropertyOptional({ description: 'Filter audit rows by target MSU ID number' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  msuIdNumber?: string;

  @ApiPropertyOptional({ enum: TimeLockAuditAction })
  @IsOptional()
  @IsEnum(TimeLockAuditAction)
  action?: TimeLockAuditAction;

  @ApiPropertyOptional({ example: 'ERRAND_CLAIM' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  feature?: string;

  @ApiPropertyOptional({ description: 'Only include logs created at or after this ISO timestamp' })
  @IsOptional()
  @IsDateString()
  from?: string;

  @ApiPropertyOptional({ description: 'Only include logs created at or before this ISO timestamp' })
  @IsOptional()
  @IsDateString()
  to?: string;

  @ApiPropertyOptional({ default: 100, maximum: 500 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  limit?: number;
}
