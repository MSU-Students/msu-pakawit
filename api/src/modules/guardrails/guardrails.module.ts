import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UserModule } from '../users/user.module';
import { AcademicSchedule } from './entities/academic-schedule.entity';
import { OTPLog } from './entities/otp-log.entity';
import { TimeLockAuditLog } from './entities/time-lock-audit-log.entity';
import { TimeLockOverride } from './entities/time-lock-override.entity';
import { ScheduleGuardService } from './schedule-guard.service';
import { OtpService } from './otp.service';
import { TimeLockService } from './time-lock.service';
import { AcademicTimeLockGuard } from './academic-time-lock.guard';
import { GuardrailsController } from './guardrails.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      AcademicSchedule,
      OTPLog,
      TimeLockOverride,
      TimeLockAuditLog,
    ]),
    UserModule,
  ],
  controllers: [GuardrailsController],
  providers: [
    ScheduleGuardService,
    OtpService,
    TimeLockService,
    AcademicTimeLockGuard,
  ],
  exports: [
    ScheduleGuardService,
    OtpService,
    TimeLockService,
    AcademicTimeLockGuard,
  ],
})
export class GuardrailsModule {}
