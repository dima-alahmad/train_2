import { INestApplication } from '@nestjs/common';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { Reflector } from '@nestjs/core';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { JwtAuthGuard } from '../library/guards/jwt-auth.guard.js';
import { RolesGuard } from '../library/guards/roles.js';
import { UsersController } from '../users/users.controller.js';
import { UsersService } from '../users/users.service.js';

const ACCESS_SECRET = 'test-access-secret-that-is-long-enough';
const REFRESH_SECRET = 'test-refresh-secret-that-is-different';

describe('AuthController', () => {
  const originalAccessSecret = process.env.JWT_ACCESS_SECRET;
  const originalJwtSecret = process.env.JWT_SECRET;
  const originalRefreshSecret = process.env.JWT_REFRESH_SECRET;
  let app: INestApplication | undefined;

  const authService = {
    register: vi.fn(),
    login: vi.fn(),
    refresh: vi.fn(),
    logout: vi.fn(),
    changePassword: vi.fn(),
  };
  const usersService = {
    existsById: vi.fn().mockResolvedValue(true),
    findById: vi.fn(async (id: number) => ({ id, name: 'Member' })),
  };

  beforeAll(async () => {
    process.env.JWT_ACCESS_SECRET = ACCESS_SECRET;
    delete process.env.JWT_SECRET;
    process.env.JWT_REFRESH_SECRET = REFRESH_SECRET;

    const moduleRef = await Test.createTestingModule({
      imports: [JwtModule.register({})],
      controllers: [AuthController, UsersController],
      providers: [
        { provide: AuthService, useValue: authService },
        { provide: UsersService, useValue: usersService },
      ],
    }).compile();

    const jwtService = moduleRef.get(JwtService);
    const accessToken = jwtService.sign(
      { sub: '7', role: 'member', tokenUse: 'access' },
      { secret: ACCESS_SECRET, algorithm: 'HS256' },
    );
    const registrationTokens = {
      accessToken,
      refreshToken: 'first-refresh-token',
      tokenType: 'Bearer' as const,
      expiresIn: 900,
      passwordChangeRequired: false,
    };
    authService.register.mockResolvedValue(registrationTokens);
    authService.login.mockResolvedValue(registrationTokens);
    authService.refresh.mockResolvedValue({
      ...registrationTokens,
      refreshToken: 'next-refresh-token',
    });
    authService.logout.mockResolvedValue(undefined);

    app = moduleRef.createNestApplication();
    const reflector = app.get(Reflector);
    app.useGlobalGuards(
      new JwtAuthGuard(jwtService, reflector, usersService as never),
      new RolesGuard(reflector),
    );
    await app.init();
  });

  afterAll(async () => {
    if (app) await app.close();
    if (originalAccessSecret === undefined) {
      delete process.env.JWT_ACCESS_SECRET;
    } else {
      process.env.JWT_ACCESS_SECRET = originalAccessSecret;
    }
    if (originalJwtSecret === undefined) {
      delete process.env.JWT_SECRET;
    } else {
      process.env.JWT_SECRET = originalJwtSecret;
    }
    if (originalRefreshSecret === undefined) {
      delete process.env.JWT_REFRESH_SECRET;
    } else {
      process.env.JWT_REFRESH_SECRET = originalRefreshSecret;
    }
  });

  it('dispatches public auth routes and accepts its issued access token', async () => {
    const registration = await request(app!.getHttpServer())
      .post('/auth/register')
      .send({
        name: 'Member',
        email: 'member@example.com',
        password: 'a-long-enough-password',
      });

    expect(registration.status).toBe(201);
    expect(registration.body).toMatchObject({
      tokenType: 'Bearer',
      expiresIn: 900,
    });

    const accessTokenWorks = await request(app!.getHttpServer())
      .get('/users/7')
      .set('Authorization', `Bearer ${registration.body.accessToken}`);
    expect(accessTokenWorks.status).toBe(200);
    expect(usersService.existsById).toHaveBeenCalledWith(7);

    const login = await request(app!.getHttpServer())
      .post('/auth/login')
      .send({ email: 'member@example.com', password: 'password' });
    expect(login.status).toBe(200);

    const refresh = await request(app!.getHttpServer())
      .post('/auth/refresh')
      .send({ refreshToken: registration.body.refreshToken });
    expect(refresh.status).toBe(200);
    expect(refresh.body.refreshToken).not.toBe(registration.body.refreshToken);

    const logout = await request(app!.getHttpServer())
      .post('/auth/logout')
      .send({ refreshToken: refresh.body.refreshToken });
    expect(logout.status).toBe(204);

    expect(authService.register).toHaveBeenCalledOnce();
    expect(authService.login).toHaveBeenCalledOnce();
    expect(authService.refresh).toHaveBeenCalledOnce();
    expect(authService.logout).toHaveBeenCalledOnce();
  });
});
