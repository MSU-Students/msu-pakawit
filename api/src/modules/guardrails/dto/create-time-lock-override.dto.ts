import {
  IsDateString,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateTimeLockOverrideDto {
  @ApiProperty({
    example: '2023-01429',
    description: 'MSU ID number of the user receiving the time-lock override',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  msuIdNumber: string;

  @ApiProperty({
    example: 'Approved off-campus academic activity with the college dean.',
    description: 'Audit reason for granting the override',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  reason: string;

  @ApiPropertyOptional({
    example: '2026-09-28T08:00:00.000Z',
    description: 'When the override becomes effective (defaults to now)',
  })
  @IsOptional()
  @IsDateString()
  startsAt?: string;

  @ApiProperty({
    example: '2026-09-28T12:00:00.000Z',
    description: 'When the override expires',
  })
  @IsDateString()
  expiresAt: string;
}
