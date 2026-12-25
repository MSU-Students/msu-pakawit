import { Test, TestingModule } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import * as request from 'supertest';
import { PayloadTooLargeException } from '@nestjs/common';
import { UserController } from '../modules/users/user.controller';
import { UserRole } from '../modules/users/entities/user.entity';
import { ActiveUserGuard } from '../modules/users/active-user.guard';
import { RolesGuard } from '../modules/users/roles.guard';
import { JwtAuthGuard } from '../modules/shared/security/jwt-auth.guard';
import { UserService } from '../modules/users/user.service';

describe('UserController authorization', () => {
  let app;
  const user = {
    id: 'user-1',
    msuIdNumber: '2026-01429',
    username: 'amina.radiamoda',
    passwordHash: 'never-return-this-hash',
    fullName: 'Amina Radiamoda',
    email: 'amina@msumain.edu.ph',
    phone: '+63 912 345 6789',
    alternativeEmail: 'amina.personal@example.com',
    role: UserRole.ADMIN,
    isCourierVerified: false,
    isActive: true,
    profilePicture: null,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  };
  const userService = {
    findById: jest.fn(),
    findByIdWithProfilePicture: jest.fn().mockResolvedValue(user),
    saveProfilePicture: jest.fn(),
    deleteProfilePicture: jest.fn(),
    createUser: jest.fn().mockResolvedValue(user),
    assignRole: jest.fn(),
  };
  const jwtService = {
    verifyAsync: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [UserController],
      providers: [
        { provide: UserService, useValue: userService },
        { provide: JwtService, useValue: jwtService },
        JwtAuthGuard,
        RolesGuard,
        ActiveUserGuard,
      ],
    }).compile();

    app = module.createNestApplication();
    await app.init();
  });

  afterEach(async () => {
    await app.close();
    jest.clearAllMocks();
  });

  it('rejects account provisioning without authentication', async () => {
    await request(app.getHttpServer()).post('/users').send({}).expect(401);
  });

  it('rejects a non-admin even if the token contains an ADMIN claim', async () => {
    jwtService.verifyAsync.mockResolvedValue({ sub: 'user-1', username: user.username, role: UserRole.ADMIN });
    userService.findById.mockResolvedValue({ ...user, role: UserRole.STUDENT });
    userService.findByIdWithProfilePicture.mockResolvedValue({ ...user, role: UserRole.STUDENT });

    await request(app.getHttpServer())
      .post('/users')
      .set('Authorization', 'Bearer signed-token')
      .send({})
      .expect(403);
    expect(userService.createUser).not.toHaveBeenCalled();
  });

  it('allows an active admin and never returns the password hash', async () => {
    jwtService.verifyAsync.mockResolvedValue({ sub: 'user-1', username: user.username, role: UserRole.ADMIN });
    userService.findById.mockResolvedValue(user);
    userService.findByIdWithProfilePicture.mockResolvedValue(user);

    const response = await request(app.getHttpServer())
      .post('/users')
      .set('Authorization', 'Bearer signed-token')
      .send({})
      .expect(201);

    expect(response.body.username).toBe(user.username);
    expect(response.body.passwordHash).toBeUndefined();
  });

  it('returns the authenticated profile fields without requiring an administrator role', async () => {
    jwtService.verifyAsync.mockResolvedValue({ sub: 'user-1', username: user.username, role: UserRole.STUDENT });
    userService.findById.mockResolvedValue({ ...user, role: UserRole.STUDENT });
    userService.findByIdWithProfilePicture.mockResolvedValue({ ...user, role: UserRole.STUDENT });

    const response = await request(app.getHttpServer())
      .get('/users/me')
      .set('Authorization', 'Bearer signed-token')
      .expect(200);

    expect(response.body).toMatchObject({
      fullName: user.fullName,
      email: user.email,
      phone: user.phone,
      alternativeEmail: user.alternativeEmail,
      role: UserRole.STUDENT,
    });
    expect(response.body.passwordHash).toBeUndefined();
  });

  it('returns null contact values when the user has no contact details', async () => {
    jwtService.verifyAsync.mockResolvedValue({ sub: 'user-1', username: user.username, role: UserRole.STUDENT });
    userService.findById.mockResolvedValue({ ...user, phone: null, alternativeEmail: null });
    userService.findByIdWithProfilePicture.mockResolvedValue({ ...user, phone: null, alternativeEmail: null });

    const response = await request(app.getHttpServer())
      .get('/users/me')
      .set('Authorization', 'Bearer signed-token')
      .expect(200);

    expect(response.body.phone).toBeNull();
    expect(response.body.alternativeEmail).toBeNull();
  });

  it('saves and deletes the authenticated user profile picture', async () => {
    const image = 'data:image/png;base64,cHJvZmlsZQ==';
    jwtService.verifyAsync.mockResolvedValue({ sub: 'user-1', username: user.username, role: UserRole.STUDENT });
    userService.findById.mockResolvedValue(user);
    userService.saveProfilePicture.mockResolvedValue({ ...user, profilePicture: image });

    await request(app.getHttpServer())
      .post('/users/me/profile-picture')
      .set('Authorization', 'Bearer signed-token')
      .send({ image })
      .expect(201, { profilePicture: image });

    userService.deleteProfilePicture.mockResolvedValue({ ...user, profilePicture: null });
    await request(app.getHttpServer())
      .delete('/users/me/profile-picture')
      .set('Authorization', 'Bearer signed-token')
      .expect(200, { profilePicture: null });
  });

  it('returns HTTP 413 when profile picture storage rejects an oversized image', async () => {
    jwtService.verifyAsync.mockResolvedValue({ sub: 'user-1', username: user.username, role: UserRole.STUDENT });
    userService.findById.mockResolvedValue(user);
    userService.saveProfilePicture.mockRejectedValue(new PayloadTooLargeException());

    await request(app.getHttpServer())
      .post('/users/me/profile-picture')
      .set('Authorization', 'Bearer signed-token')
      .send({ image: 'data:image/png;base64,cHJvZmlsZQ==' })
      .expect(413);
  });

  it('passes the authenticated administrator as the role-change audit actor', async () => {
    const targetUserId = '00000000-0000-4000-8000-000000000001';
    jwtService.verifyAsync.mockResolvedValue({ sub: 'admin-user', username: user.username, role: UserRole.ADMIN });
    userService.findById.mockResolvedValue(user);
    userService.assignRole.mockResolvedValue({ ...user, id: targetUserId, role: UserRole.COURIER });

    await request(app.getHttpServer())
      .patch(`/users/${targetUserId}/role`)
      .set('Authorization', 'Bearer test-token')
      .send({ role: UserRole.COURIER })
      .expect(200);

    expect(userService.assignRole).toHaveBeenCalledWith('admin-user', targetUserId, UserRole.COURIER);
  });
});