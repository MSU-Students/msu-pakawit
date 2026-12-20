import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { AcademicEventType } from '../entities/academic-event.entity';

export class AcademicEventInputDto {
  @ApiProperty({ example: 'Founding Anniversary' })
  @IsString()
  @MinLength(1)
  @MaxLength(160)
  title: string;

  @ApiPropertyOptional({ example: 'Campus-wide holiday; no classes and no courier shifts.' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @ApiProperty({ enum: AcademicEventType, example: AcademicEventType.HOLIDAY })
  @IsEnum(AcademicEventType)
  eventType: AcademicEventType;

  @ApiProperty({ example: '2026-09-27' })
  @IsDateString()
  startsOn: string;

  @ApiProperty({ example: '2026-09-27' })
  @IsDateString()
  endsOn: string;

  @ApiPropertyOptional({
    description: 'Whether this event participates in the academic time-lock guard.',
  })
  @IsOptional()
  @IsBoolean()
  affectsTimeLock?: boolean;
}

export class ImportAcademicScheduleDto {
  @ApiProperty({ example: '2026-2027-1', description: 'Academic term identifier' })
  @IsString()
  @Matches(/^[A-Za-z0-9._-]{1,64}$/)
  term: string;

  @ApiProperty({ enum: ['CSV', 'JSON'], example: 'CSV' })
  @IsIn(['CSV', 'JSON'])
  format: 'CSV' | 'JSON';

  @ApiProperty({
    description:
      'Raw registrar export. CSV supports class rows and optional EVENT rows. JSON supports an array or { classes, events }.',
  })
  @IsString()
  @MinLength(1)
  @MaxLength(2000000)
  content: string;

  @ApiPropertyOptional({
    type: [AcademicEventInputDto],
    description: 'Additional academic events to merge into this import.',
  })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AcademicEventInputDto)
  events?: AcademicEventInputDto[];

  @ApiPropertyOptional({
    description: 'Parse and report issues without persisting the import.',
    default: false,
  })
  @IsOptional()
  @IsBoolean()
  dryRun?: boolean;
}
