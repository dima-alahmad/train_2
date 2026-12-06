import {
  BadRequestException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { createHash, randomUUID } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service.js';
import { UsersService } from '../users/users.service.js';
import type { RegisterDto } from '../library.dto.js';
import { hashPassword, verifyPassword } from './password-hash.js';

const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
const REFRESH_TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60;

type TokenPair = {
  accessToken: string;
  refreshToken: string;
  tokenType: 'Bearer';
  expiresIn: number;
  passwordChangeRequired: boolean;
};

type RefreshPayload = {
  sub?: string;
  jti?: string;
  tokenUse?: string;
};

type AuthenticatedTokenUser = {
  id: number;
  role: string;
  passwordChangeRequired: boolean;
};

function tokenDigest(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

@Injectable()
export class AuthService {
  private readonly accessTokenSecret: string;
  private readonly refreshTokenSecret: string;

  constructor(
    private readonly jwtService: JwtService,
    private readonly usersService: UsersService,
    private readonly prisma: PrismaService,
  ) {
    this.accessTokenSecret =
      process.env.JWT_ACCESS_SECRET ?? process.env.JWT_SECRET ?? '';
    this.refreshTokenSecret = process.env.JWT_REFRESH_SECRET ?? '';

    if (!this.accessTokenSecret || !this.refreshTokenSecret) {
      throw new Error(
        'JWT_ACCESS_SECRET (or JWT_SECRET) and JWT_REFRESH_SECRET must be configured',
      );
    }
    if (
      Buffer.byteLength(this.accessTokenSecret, 'utf8') < 32 ||
      Buffer.byteLength(this.refreshTokenSecret, 'utf8') < 32
    ) {
      throw new Error('JWT access and refresh secrets must be at least 32 bytes');
    }
    if (this.accessTokenSecret === this.refreshTokenSecret) {
      throw new Error('JWT access and refresh secrets must be different');
    }
  }

  async register(userData: RegisterDto): Promise<TokenPair> {
    const passwordHash = await hashPassword(userData.password);
    const user = await this.usersService.createAuthenticatedUser(
      userData.name,
      userData.email,
      passwordHash,
    );
    return this.issueTokenPair(user);
  }

  async login(email: string, password: string): Promise<TokenPair> {
    const credentials = await this.usersService.findCredentialsByEmail(email);
    if (
      !credentials ||
      !(await verifyPassword(password, credentials.passwordHash))
    ) {
      throw new UnauthorizedException('Invalid email or password');
    }

    return this.issueTokenPair(credentials.user);
  }

  async changePassword(
    userId: number,
    currentPassword: string,
    newPassword: string,
  ): Promise<TokenPair> {
    const credentials = await this.usersService.findCredentialsById(userId);
    if (
      !credentials ||
      !(await verifyPassword(currentPassword, credentials.passwordHash))
    ) {
      throw new UnauthorizedException('Invalid current password');
    }
    if (newPassword === currentPassword) {
      throw new BadRequestException('New password must be different');
    }

    const passwordHash = await hashPassword(newPassword);
    const user = await this.prisma.$transaction(async (tx) => {
      const updatedUser = await tx.user.update({
        where: { id: userId },
        data: {
          passwordHash,
          passwordChangeRequired: false,
        },
        select: {
          id: true,
          role: true,
          passwordChangeRequired: true,
        },
      });

      await tx.refreshToken.deleteMany({
        where: { userId },
      });

      return updatedUser;
    });

    return this.issueTokenPair(user);
  }

  async refresh(refreshToken: string): Promise<TokenPair> {
    let payload: RefreshPayload;
    try {
      payload = this.jwtService.verify<RefreshPayload>(refreshToken, {
        secret: this.refreshTokenSecret,
        algorithms: ['HS256'],
      });
    } catch {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    const userId =
      typeof payload.sub === 'string' ? Number(payload.sub) : Number.NaN;
    if (
      payload.tokenUse !== 'refresh' ||
      !payload.jti ||
      !Number.isSafeInteger(userId) ||
      userId < 1
    ) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    const oldDigest = tokenDigest(refreshToken);
    const session = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: oldDigest },
    });

    if (
      !session ||
      session.expiresAt.getTime() <= Date.now() ||
      session.userId !== userId
    ) {
      if (session) {
        await this.prisma.refreshToken.deleteMany({
          where: { tokenHash: oldDigest },
        });
      }
      throw new UnauthorizedException('Refresh token is no longer active');
    }

    const user = await this.usersService.findAuthenticatedUserById(userId);
    if (!user) {
      await this.prisma.refreshToken.deleteMany({
        where: { tokenHash: oldDigest },
      });
      throw new UnauthorizedException('Refresh token is no longer active');
    }

    await this.prisma.refreshToken.deleteMany({
      where: { tokenHash: oldDigest },
    });
    return this.issueTokenPair(user);
  }

  async logout(refreshToken: string): Promise<void> {
    const digest = tokenDigest(refreshToken);
    await this.prisma.refreshToken.deleteMany({
      where: { tokenHash: digest },
    });
  }

  private async issueTokenPair(user: AuthenticatedTokenUser): Promise<TokenPair> {
    const now = new Date();
    await this.prisma.refreshToken.deleteMany({
      where: { expiresAt: { lte: now } },
    });

    const subject = String(user.id);
    const accessToken = this.jwtService.sign(
      {
        sub: subject,
        role: user.role,
        tokenUse: 'access',
        passwordChangeRequired: user.passwordChangeRequired,
      },
      {
        secret: this.accessTokenSecret,
        expiresIn: ACCESS_TOKEN_TTL_SECONDS,
        algorithm: 'HS256',
      },
    );
    const jti = randomUUID();
    const refreshToken = this.jwtService.sign(
      { sub: subject, jti, tokenUse: 'refresh' },
      {
        secret: this.refreshTokenSecret,
        expiresIn: REFRESH_TOKEN_TTL_SECONDS,
        algorithm: 'HS256',
      },
    );

    await this.prisma.refreshToken.create({
      data: {
        tokenHash: tokenDigest(refreshToken),
        userId: user.id,
        expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_SECONDS * 1000),
      },
    });

    return {
      accessToken,
      refreshToken,
      tokenType: 'Bearer',
      expiresIn: ACCESS_TOKEN_TTL_SECONDS,
      passwordChangeRequired: user.passwordChangeRequired,
    };
  }
}