import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class ListTimeLockOverridesDto {
  @ApiPropertyOptional({ description: 'Filter overrides by target user ID' })
  @IsOptional()
  @IsUUID()
  userId?: string;

  @ApiPropertyOptional({ description: 'Filter overrides by target MSU ID number' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  msuIdNumber?: string;

  @ApiPropertyOptional({ description: 'Filter by active/revoked state' })
  @IsOptional()
  @Transform(({ value }) => {
    if (value === 'true' || value === true) return true;
    if (value === 'false' || value === false) return false;
    return value;
  })
  @IsBoolean()
  isActive?: boolean;
}
