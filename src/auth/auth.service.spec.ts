import { UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from './auth.service.js';

const ACCESS_SECRET = 'test-access-secret-that-is-long-enough';
const REFRESH_SECRET = 'test-refresh-secret-that-is-different';

type TestUser = {
  id: number;
  name: string;
  email: string;
  passwordHash: string;
  role: 'member';
  passwordChangeRequired: boolean;
};

describe('AuthService', () => {
  const originalAccessSecret = process.env.JWT_ACCESS_SECRET;
  const originalJwtSecret = process.env.JWT_SECRET;
  const originalRefreshSecret = process.env.JWT_REFRESH_SECRET;
  let authService: AuthService;
  let jwtService: JwtService;
  let user: TestUser | undefined;
  let refreshSessions: Map<
    string,
    { tokenHash: string; userId: number; expiresAt: Date }
  >;

  const usersService = {
    createAuthenticatedUser: vi.fn(),
    findCredentialsByEmail: vi.fn(),
    findAuthenticatedUserById: vi.fn(),
  };
  const prisma = {
    refreshToken: {
      findUnique: vi.fn(),
      create: vi.fn(),
      deleteMany: vi.fn(),
    },
  };

  beforeEach(() => {
    process.env.JWT_ACCESS_SECRET = ACCESS_SECRET;
    delete process.env.JWT_SECRET;
    process.env.JWT_REFRESH_SECRET = REFRESH_SECRET;
    vi.clearAllMocks();
    user = undefined;
    refreshSessions = new Map();
    jwtService = new JwtService();

    usersService.createAuthenticatedUser.mockImplementation(
      async (name: string, email: string, passwordHash: string) => {
        user = {
          id: 7,
          name,
          email: email.trim().toLowerCase(),
          passwordHash,
          role: 'member',
          passwordChangeRequired: false,
        };
        return {
          id: user.id,
          role: user.role,
          passwordChangeRequired: user.passwordChangeRequired,
        };
      },
    );
    usersService.findCredentialsByEmail.mockImplementation(
      async (email: string) => {
        if (!user || user.email !== email.trim().toLowerCase()) {
          return undefined;
        }
        return {
          user: {
            id: user.id,
            name: user.name,
            email: user.email,
            role: user.role,
            passwordChangeRequired: user.passwordChangeRequired,
          },
          passwordHash: user.passwordHash,
        };
      },
    );
    usersService.findAuthenticatedUserById.mockImplementation(
      async (id: number) => {
        if (!user || user.id !== id) return undefined;
        return {
          id: user.id,
          role: user.role,
          passwordChangeRequired: user.passwordChangeRequired,
        };
      },
    );
    prisma.refreshToken.findUnique.mockImplementation(
      async ({ where }: { where: { tokenHash: string } }) =>
        refreshSessions.get(where.tokenHash) ?? null,
    );
    prisma.refreshToken.create.mockImplementation(
      async ({ data }: { data: { tokenHash: string; userId: number; expiresAt: Date } }) => {
        refreshSessions.set(data.tokenHash, data);
        return { id: refreshSessions.size };
      },
    );
    prisma.refreshToken.deleteMany.mockImplementation(
      async ({
        where,
      }: {
        where: {
          tokenHash?: string;
          expiresAt?: { lte: Date };
        };
      }) => {
        if (where.tokenHash) {
          const existed = refreshSessions.delete(where.tokenHash);
          return { count: Number(existed) };
        }
        if (where.expiresAt) {
          let count = 0;
          for (const [hash, session] of refreshSessions) {
            if (session.expiresAt <= where.expiresAt.lte) {
              refreshSessions.delete(hash);
              count += 1;
            }
          }
          return { count };
        }
        return { count: 0 };
      },
    );

    authService = new AuthService(
      jwtService,
      usersService as never,
      prisma as never,
    );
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
      passwordChangeRequired: false,
    });
    expect(refreshPayload).toMatchObject({ tokenUse: 'refresh' });
    expect(tokens.expiresIn).toBe(900);

    const rotatedTokens = await authService.refresh(tokens.refreshToken);
    expect(rotatedTokens.refreshToken).not.toBe(tokens.refreshToken);
    await expect(authService.refresh(tokens.refreshToken)).rejects.toThrow(
      UnauthorizedException,
    );

    await authService.logout(rotatedTokens.refreshToken);
    await expect(authService.refresh(rotatedTokens.refreshToken)).rejects.toThrow(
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
