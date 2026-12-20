import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { Request } from 'express';
import { JwtAuthGuard } from '../shared/security/jwt-auth.guard';
import { AuthUser } from '../shared/security/auth-user';
import { Roles } from '../users/roles.decorator';
import { RolesGuard } from '../users/roles.guard';
import { UserRole } from '../users/entities/user.entity';
import { ScheduleGuardService } from './schedule-guard.service';
import { OtpService } from './otp.service';
import { AcademicScheduleImportService } from './academic-schedule-import.service';
import { AcademicScheduleQueryService } from './academic-schedule-query.service';
import { CheckScheduleDto } from './dto/check-schedule.dto';
import { VerifyOtpDto } from './dto/verify-otp.dto';
import { ImportAcademicScheduleDto } from './dto/import-academic-schedule.dto';
import {
  ListReviewFlagsDto,
  ResolveReviewFlagDto,
} from './dto/review-flags.dto';
import {
  GetAcademicEventsDto,
  GetStudentScheduleDto,
  ListScheduleImportsDto,
} from './dto/schedule-query.dto';

type AuthenticatedRequest = Request & { user: AuthUser };

@ApiTags('Identity, Security & Guardrails (Team 4)')
@Controller('guardrails')
export class GuardrailsController {
  constructor(
    private readonly scheduleGuardService: ScheduleGuardService,
    private readonly otpService: OtpService,
    private readonly scheduleImportService: AcademicScheduleImportService,
    private readonly scheduleQueryService: AcademicScheduleQueryService,
  ) {}

  @Get('schedule-lock')
  @ApiOperation({ summary: 'Check if courier is currently locked by academic class schedule' })
  async checkSchedule(@Query() query: CheckScheduleDto) {
    const targetDate = query.timestamp ? new Date(query.timestamp) : new Date();
    return this.scheduleGuardService.checkCourierScheduleLock(query.msuIdNumber, targetDate);
  }

  @Post(['schedules/import', 'schedules/sync'])
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      'Import or sync an MSU registrar academic calendar export (CSV/JSON) as a new schedule version',
  })
  async importSchedules(
    @Body() dto: ImportAcademicScheduleDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.scheduleImportService.importSchedule(dto, request.user?.sub);
  }

  @Get('schedules/imports')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List academic calendar import versions (administrator only)' })
  async listImports(@Query() query: ListScheduleImportsDto) {
    return this.scheduleImportService.listImports(query.term);
  }

  @Get('schedules/imports/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get one academic calendar import and its review flags' })
  async getImport(@Param('id', ParseUUIDPipe) id: string) {
    return this.scheduleImportService.getImport(id);
  }

  @Get('schedules/review-flags')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List missing or malformed schedule entries awaiting review' })
  async listReviewFlags(@Query() query: ListReviewFlagsDto) {
    return this.scheduleImportService.listReviewFlags({
      status: query.status,
      calendarId: query.calendarId,
    });
  }

  @Patch('schedules/review-flags/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Resolve or ignore a schedule review flag' })
  async resolveReviewFlag(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ResolveReviewFlagDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.scheduleImportService.resolveReviewFlag(id, dto, request.user?.sub);
  }

  @Get('academic-events')
  @ApiOperation({
    summary: 'Get parsed academic events (holidays, suspensions, exam periods) for the active calendar',
  })
  async getAcademicEvents(@Query() query: GetAcademicEventsDto) {
    return this.scheduleQueryService.getAcademicEvents({
      term: query.term,
      from: query.from,
      to: query.to,
    });
  }

  @Get('schedules/:msuIdNumber')
  @ApiOperation({
    summary:
      'Get the parsed active class schedule and academic events for a student (downstream read model)',
  })
  async getStudentSchedule(
    @Param('msuIdNumber') msuIdNumber: string,
    @Query() query: GetStudentScheduleDto,
  ) {
    return this.scheduleQueryService.getStudentSchedule(msuIdNumber, {
      term: query.term,
      at: query.at ? new Date(query.at) : undefined,
    });
  }

  @Post('otp/generate')
  @ApiOperation({ summary: 'Generate 4-digit OTP code for buyer drop-zone handoff' })
  async generateOtp(@Body('errandId') errandId: string) {
    const code = await this.otpService.generateOtp(errandId);
    return { errandId, otpCode: code, message: 'OTP generated. Buyer provides this code to courier at drop zone.' };
  }

  @Post('otp/verify')
  @ApiOperation({ summary: 'Verify 4-digit OTP code upon physical handoff at campus drop zone' })
  async verifyOtp(@Body() dto: VerifyOtpDto) {
    return this.otpService.verifyOtp(dto.errandId, dto.otpCode);
  }
}
