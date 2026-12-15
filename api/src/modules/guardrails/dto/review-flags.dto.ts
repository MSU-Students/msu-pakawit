import { IsEnum, IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ScheduleReviewStatus } from '../entities/schedule-review-flag.entity';

export class ListReviewFlagsDto {
  @ApiPropertyOptional({ enum: ScheduleReviewStatus })
  @IsOptional()
  @IsEnum(ScheduleReviewStatus)
  status?: ScheduleReviewStatus;

  @ApiPropertyOptional({ description: 'Filter flags by academic calendar import ID' })
  @IsOptional()
  @IsUUID()
  calendarId?: string;
}

export class ResolveReviewFlagDto {
  @ApiProperty({
    enum: [ScheduleReviewStatus.RESOLVED, ScheduleReviewStatus.IGNORED],
  })
  @IsIn([ScheduleReviewStatus.RESOLVED, ScheduleReviewStatus.IGNORED])
  status: ScheduleReviewStatus.RESOLVED | ScheduleReviewStatus.IGNORED;

  @ApiPropertyOptional({ example: 'Confirmed with the registrar; room is TBA this term.' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;
}
