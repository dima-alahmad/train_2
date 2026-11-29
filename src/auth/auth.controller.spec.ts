import { INestApplication } from '@nestjs/common';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { Reflector } from '@nestjs/core';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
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
  let app: INestApplication;

  beforeAll(async () => {
    process.env.JWT_ACCESS_SECRET = ACCESS_SECRET;
    delete process.env.JWT_SECRET;
    process.env.JWT_REFRESH_SECRET = REFRESH_SECRET;

    const moduleRef = await Test.createTestingModule({
      imports: [JwtModule.register({})],
      controllers: [AuthController, UsersController],
      providers: [AuthService, UsersService],
    }).compile();

    app = moduleRef.createNestApplication();
    const reflector = app.get(Reflector);
    app.useGlobalGuards(
      new JwtAuthGuard(app.get(JwtService), reflector),
      new RolesGuard(reflector),
    );
    await app.init();
  });

  afterAll(async () => {
    await app.close();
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

  it('registers publicly and rotates then revokes the refresh token', async () => {
    const registration = await request(app.getHttpServer())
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

    const user = app
      .get(UsersService)
      .findCredentialsByEmail('member@example.com')?.user;
    if (!user) throw new Error('Registered user was not persisted in memory');

    const refreshAsAccessToken = await request(app.getHttpServer())
      .get(`/users/${user.id}`)
      .set('Authorization', `Bearer ${registration.body.refreshToken}`);
    expect(refreshAsAccessToken.status).toBe(401);

    const accessTokenWorks = await request(app.getHttpServer())
      .get(`/users/${user.id}`)
      .set('Authorization', `Bearer ${registration.body.accessToken}`);
    expect(accessTokenWorks.status).toBe(200);

    const refresh = await request(app.getHttpServer())
      .post('/auth/refresh')
      .send({ refreshToken: registration.body.refreshToken });

    expect(refresh.status).toBe(200);
    expect(refresh.body.refreshToken).not.toBe(registration.body.refreshToken);

    const replay = await request(app.getHttpServer())
      .post('/auth/refresh')
      .send({ refreshToken: registration.body.refreshToken });
    expect(replay.status).toBe(401);

    const logout = await request(app.getHttpServer())
      .post('/auth/logout')
      .send({ refreshToken: refresh.body.refreshToken });
    expect(logout.status).toBe(204);

    const afterLogout = await request(app.getHttpServer())
      .post('/auth/refresh')
      .send({ refreshToken: refresh.body.refreshToken });
    expect(afterLogout.status).toBe(401);
  });
});
