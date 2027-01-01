import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Request } from 'express';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AcademicTimeLockGuard } from '../guardrails/academic-time-lock.guard';
import { TimeLockFeature } from '../guardrails/time-lock.decorator';
import { JwtAuthGuard } from '../shared/security/jwt-auth.guard';
import { ActiveUserGuard } from '../users/active-user.guard';
import { User } from '../users/entities/user.entity';
import { DispatchService } from './dispatch.service';
import { CreateErrandDto } from './dto/create-errand.dto';
import { ClaimErrandDto } from './dto/claim-errand.dto';
import { ErrandOrderStatus } from './entities/errand-order.entity';

type AuthenticatedRequest = Request & { currentUser: User };

@ApiTags('Dispatch & Courier Logistics (Team 2)')
@Controller('errands')
export class DispatchController {
  constructor(private readonly dispatchService: DispatchService) {}

  @Post()
  @ApiOperation({ summary: 'Create and broadcast new campus errand request' })
  createErrand(@Body() dto: CreateErrandDto) {
    return this.dispatchService.createErrandOrder(dto);
  }

  @Get('feed')
  @ApiOperation({ summary: 'Get open errand feed available for couriers' })
  findPendingErrands() {
    return this.dispatchService.findPendingErrands();
  }

  @Patch(':id/claim')
  @UseGuards(JwtAuthGuard, ActiveUserGuard, AcademicTimeLockGuard)
  @TimeLockFeature('ERRAND_CLAIM')
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      'Courier claims an open errand order (subject to academic time-lock rules)',
  })
  claimErrand(
    @Param('id') id: string,
    @Body() dto: ClaimErrandDto,
    @Req() request: AuthenticatedRequest,
  ) {
    if (request.currentUser.msuIdNumber !== dto.runnerStudentId) {
      throw new ForbiddenException(
        'runnerStudentId must match the authenticated courier account',
      );
    }
    return this.dispatchService.claimErrand(id, dto);
  }

  @Patch(':id/status')
  @ApiOperation({ summary: 'Update errand delivery lifecycle status' })
  updateStatus(
    @Param('id') id: string,
    @Body('status') status: ErrandOrderStatus,
  ) {
    return this.dispatchService.updateErrandStatus(id, status);
  }
}
