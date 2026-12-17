import { IsDateString, IsOptional } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class TimeLockStatusQueryDto {
  @ApiPropertyOptional({
    example: '2026-09-28T09:15:00Z',
    description: 'Optional ISO timestamp used to evaluate the schedule (defaults to now)',
  })
  @IsOptional()
  @IsDateString()
  timestamp?: string;
}
