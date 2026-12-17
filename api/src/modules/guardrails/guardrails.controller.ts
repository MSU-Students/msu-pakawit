import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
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
import { TimeLockService } from './time-lock.service';
import { CheckScheduleDto } from './dto/check-schedule.dto';
import { VerifyOtpDto } from './dto/verify-otp.dto';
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
      'Evaluate the authenticated user role and academic schedule for time-lock status',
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
