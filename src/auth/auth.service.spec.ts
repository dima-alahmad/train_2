import { UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { UsersService } from '../users/users.service.js';
import { AuthService } from './auth.service.js';

const ACCESS_SECRET = 'test-access-secret-that-is-long-enough';
const REFRESH_SECRET = 'test-refresh-secret-that-is-different';

describe('AuthService', () => {
  const originalAccessSecret = process.env.JWT_ACCESS_SECRET;
  const originalJwtSecret = process.env.JWT_SECRET;
  const originalRefreshSecret = process.env.JWT_REFRESH_SECRET;
  let authService: AuthService;
  let jwtService: JwtService;
  let usersService: UsersService;

  beforeEach(() => {
    process.env.JWT_ACCESS_SECRET = ACCESS_SECRET;
    delete process.env.JWT_SECRET;
    process.env.JWT_REFRESH_SECRET = REFRESH_SECRET;
    jwtService = new JwtService();
    usersService = new UsersService();
    authService = new AuthService(jwtService, usersService);
  });

  afterEach(() => {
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

  it('issues separate access and refresh tokens and rotates refresh tokens once', async () => {
    const tokens = await authService.register({
      name: 'Member',
      email: 'member@example.com',
      password: 'a-long-enough-password',
    });

    const accessPayload = jwtService.verify(tokens.accessToken, {
      secret: ACCESS_SECRET,
      algorithms: ['HS256'],
    });
    const refreshPayload = jwtService.verify(tokens.refreshToken, {
      secret: REFRESH_SECRET,
      algorithms: ['HS256'],
    });

    expect(accessPayload).toMatchObject({
      role: 'member',
      tokenUse: 'access',
    });
    expect(refreshPayload).toMatchObject({ tokenUse: 'refresh' });
    expect(tokens.expiresIn).toBe(900);

    const rotatedTokens = authService.refresh(tokens.refreshToken);
    expect(rotatedTokens.refreshToken).not.toBe(tokens.refreshToken);
    expect(() => authService.refresh(tokens.refreshToken)).toThrow(
      UnauthorizedException,
    );

    authService.logout(rotatedTokens.refreshToken);
    expect(() => authService.refresh(rotatedTokens.refreshToken)).toThrow(
      UnauthorizedException,
    );
  });

  it('authenticates with the registered password and rejects invalid credentials', async () => {
    await authService.register({
      name: 'Member',
      email: 'member@example.com',
      password: 'a-long-enough-password',
    });

    await expect(
      authService.login('member@example.com', 'incorrect-password'),
    ).rejects.toThrow(UnauthorizedException);

    await expect(
      authService.login('member@example.com', 'a-long-enough-password'),
    ).resolves.toMatchObject({ tokenType: 'Bearer' });
  });
});
