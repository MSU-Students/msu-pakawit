import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { randomBytes } from 'crypto';
import * as argon2 from 'argon2';
import { UserService } from '../users/user.service';
import { LoginDto } from './dto/login.dto';
import { ChangePasswordDto } from './dto/change-password.dto';

@Injectable()
export class AuthService {
  
  private readonly dummyPasswordHash = argon2.hash(randomBytes(32), { type: argon2.argon2id });

  constructor(
    private readonly userService: UserService,
    private readonly jwtService: JwtService,
    private readonly config: ConfigService,
  ) {}

  async changePassword(dto: ChangePasswordDto) {
    // Implement the logic to change the password of the authenticated user
    if (!dto.oldPassword || !dto.newPassword) {
      throw new UnauthorizedException('Old password and new password are required');
    }
    if (dto.oldPassword === dto.newPassword) {
      throw new UnauthorizedException('New password must be different from the old password');
    }
    const user = await this.userService.findByUsernameForAuth(dto.username);
    if (!user) {
      throw new UnauthorizedException('User not found');
    }
    if (!(await argon2.verify(user.passwordHash, dto.oldPassword))) {
      throw new UnauthorizedException('Old password is incorrect');
    }
    const newPasswordHash = await argon2.hash(dto.newPassword, { type: argon2.argon2id });
    await this.userService.updatePassword(user.id, newPasswordHash);
    return { message: 'Password changed successfully' };   
  }
  async login(dto: LoginDto) {
    const user = await this.userService.findByUsernameForAuth(dto.username);
    let passwordMatches: boolean;
    try {
      const hashToVerify = user?.passwordHash ?? (await this.dummyPasswordHash);
      passwordMatches = await argon2.verify(hashToVerify, dto.password);
    } catch {
      passwordMatches = false;
    }

    if (!user || !user.isActive || !passwordMatches) throw new UnauthorizedException('Invalid username or password');

    const expiresIn = Number(this.config.get('JWT_ACCESS_TOKEN_TTL_SECONDS') ?? 3600);
    const accessToken = await this.jwtService.signAsync({
      sub: user.id,
      username: user.username,
      role: user.role,
    });

    return {
      accessToken,
      tokenType: 'Bearer',
      expiresIn,
      user: {
        id: user.id,
        username: user.username,
        fullName: user.fullName,
        role: user.role,
      },
    };
  }
}