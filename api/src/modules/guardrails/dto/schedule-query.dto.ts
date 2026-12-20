import { IsDateString, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class GetStudentScheduleDto {
  @ApiPropertyOptional({ example: '2026-2027-1' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  @Matches(/^[A-Za-z0-9._-]{1,64}$/)
  term?: string;

  @ApiPropertyOptional({
    example: '2026-09-28',
    description: 'Evaluate which academic events are active on this date.',
  })
  @IsOptional()
  @IsDateString()
  at?: string;
}

export class GetAcademicEventsDto {
  @ApiPropertyOptional({ example: '2026-2027-1' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  term?: string;

  @ApiPropertyOptional({ example: '2026-09-01' })
  @IsOptional()
  @IsDateString()
  from?: string;

  @ApiPropertyOptional({ example: '2026-12-31' })
  @IsOptional()
  @IsDateString()
  to?: string;
}

export class ListScheduleImportsDto {
  @ApiPropertyOptional({ example: '2026-2027-1' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  term?: string;
}
