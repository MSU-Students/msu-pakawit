import {
  Body,
  Controller,
  Delete,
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
import { ActiveUserGuard } from '../users/active-user.guard';
import { User, UserRole } from '../users/entities/user.entity';
import { Roles } from '../users/roles.decorator';
import { RolesGuard } from '../users/roles.guard';
import { ScheduleGuardService } from './schedule-guard.service';
import { OtpService } from './otp.service';
import { AcademicScheduleImportService } from './academic-schedule-import.service';
import { AcademicScheduleQueryService } from './academic-schedule-query.service';
import { TimeLockService } from './time-lock.service';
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
import { CreateTimeLockOverrideDto } from './dto/create-time-lock-override.dto';
import { ListTimeLockOverridesDto } from './dto/list-time-lock-overrides.dto';
import { ListTimeLockAuditDto } from './dto/list-time-lock-audit.dto';
import { TimeLockStatusQueryDto } from './dto/time-lock-status-query.dto';

type AuthenticatedRequest = Request & {
  user: AuthUser;
  currentUser?: User;
};

@ApiTags('Identity, Security & Guardrails (Team 4)')
@Controller('guardrails')
export class GuardrailsController {
  constructor(
    private readonly scheduleGuardService: ScheduleGuardService,
    private readonly otpService: OtpService,
    private readonly scheduleImportService: AcademicScheduleImportService,
    private readonly scheduleQueryService: AcademicScheduleQueryService,
    private readonly timeLockService: TimeLockService,
  ) {}

  @Get('schedule-lock')
  @ApiOperation({ summary: 'Check if courier is currently locked by academic class schedule' })
  async checkSchedule(@Query() query: CheckScheduleDto) {
    const targetDate = query.timestamp ? new Date(query.timestamp) : new Date();
    return this.scheduleGuardService.checkCourierScheduleLock(query.msuIdNumber, targetDate);
  }

  @Get('time-lock/status')
  @UseGuards(JwtAuthGuard, ActiveUserGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      'Evaluate the authenticated user role and active academic calendar for time-lock status',
  })
  async getTimeLockStatus(
    @Req() request: AuthenticatedRequest,
    @Query() query: TimeLockStatusQueryDto,
  ) {
    const userId = request.currentUser?.id ?? request.user.sub;
    return this.timeLockService.evaluateUserAccess(userId, {
      feature: 'TIME_LOCK_STATUS',
      timestamp: query.timestamp ? new Date(query.timestamp) : new Date(),
    });
  }

  @Post('time-lock/overrides')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN, UserRole.EMPLOYEE)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      'Grant a time-bound academic time-lock override (administrator or authorized staff only)',
  })
  async createTimeLockOverride(
    @Body() dto: CreateTimeLockOverrideDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.timeLockService.createOverride(request.user.sub, dto);
  }

  @Get('time-lock/overrides')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN, UserRole.EMPLOYEE)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      'List academic time-lock overrides (administrator or authorized staff only)',
  })
  async listTimeLockOverrides(@Query() query: ListTimeLockOverridesDto) {
    return this.timeLockService.listOverrides(query);
  }

  @Delete('time-lock/overrides/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN, UserRole.EMPLOYEE)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      'Revoke an academic time-lock override (administrator or authorized staff only)',
  })
  async revokeTimeLockOverride(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.timeLockService.revokeOverride(request.user.sub, id);
  }

  @Get('time-lock/audit')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN, UserRole.EMPLOYEE)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      'List academic time-lock decision audit logs (administrator or authorized staff only)',
  })
  async listTimeLockAudit(@Query() query: ListTimeLockAuditDto) {
    return this.timeLockService.listAuditLogs(query);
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
