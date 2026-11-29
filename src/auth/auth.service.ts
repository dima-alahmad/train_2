import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  createHash,
  randomBytes,
  randomUUID,
  scrypt as scryptCallback,
  timingSafeEqual,
} from 'node:crypto';
import type { User } from '../library/library.models.js';
import { UsersService } from '../users/users.service.js';
import type { RegisterDto } from '../library.dto.js';

const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
const REFRESH_TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60;
const PASSWORD_HASH_BYTES = 64;

type TokenPair = {
  accessToken: string;
  refreshToken: string;
  tokenType: 'Bearer';
  expiresIn: number;
};

type RefreshPayload = {
  sub?: string;
  jti?: string;
  tokenUse?: string;
};

type StoredRefreshSession = {
  userId: number;
  expiresAt: number;
};

function scrypt(
  password: string,
  salt: Buffer,
  keyLength: number,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCallback(password, salt, keyLength, (error, derivedKey) => {
      if (error) {
        reject(error);
        return;
      }
      resolve(derivedKey);
    });
  });
}

async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scrypt(password, salt, PASSWORD_HASH_BYTES);
  return `scrypt$${salt.toString('base64url')}$${hash.toString('base64url')}`;
}

async function verifyPassword(
  password: string,
  encodedHash: string,
): Promise<boolean> {
  const [algorithm, encodedSalt, encodedExpectedHash, extra] =
    encodedHash.split('$');
  if (
    algorithm !== 'scrypt' ||
    !encodedSalt ||
    !encodedExpectedHash ||
    extra !== undefined
  ) {
    return false;
  }

  const salt = Buffer.from(encodedSalt, 'base64url');
  const expectedHash = Buffer.from(encodedExpectedHash, 'base64url');
  if (salt.length !== 16 || expectedHash.length !== PASSWORD_HASH_BYTES) {
    return false;
  }

  const actualHash = await scrypt(password, salt, PASSWORD_HASH_BYTES);
  return timingSafeEqual(actualHash, expectedHash);
}

function tokenDigest(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

@Injectable()
export class AuthService {
  private readonly accessTokenSecret: string;
  private readonly refreshTokenSecret: string;
  private readonly refreshSessions = new Map<string, StoredRefreshSession>();

  constructor(
    private readonly jwtService: JwtService,
    private readonly usersService: UsersService,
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
    const user = this.usersService.createAuthenticatedUser(
      userData.name,
      userData.email,
      passwordHash,
    );
    return this.issueTokenPair(user);
  }

  async login(email: string, password: string): Promise<TokenPair> {
    const credentials = this.usersService.findCredentialsByEmail(email);
    if (
      !credentials ||
      !(await verifyPassword(password, credentials.passwordHash))
    ) {
      throw new UnauthorizedException('Invalid email or password');
    }

    return this.issueTokenPair(credentials.user);
  }

  refresh(refreshToken: string): TokenPair {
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
    const session = this.refreshSessions.get(oldDigest);
    if (
      !session ||
      session.expiresAt <= Date.now() ||
      session.userId !== userId
    ) {
      this.refreshSessions.delete(oldDigest);
      throw new UnauthorizedException('Refresh token is no longer active');
    }

    const user = this.usersService.findAuthenticatedUserById(userId);
    if (!user) {
      this.refreshSessions.delete(oldDigest);
      throw new UnauthorizedException('Refresh token is no longer active');
    }

    this.refreshSessions.delete(oldDigest);
    return this.issueTokenPair(user);
  }

  logout(refreshToken: string): void {
    this.refreshSessions.delete(tokenDigest(refreshToken));
  }

  private issueTokenPair(user: User): TokenPair {
    const now = Date.now();
    for (const [digest, session] of this.refreshSessions) {
      if (session.expiresAt <= now) this.refreshSessions.delete(digest);
    }

    const subject = String(user.id);
    const accessToken = this.jwtService.sign(
      { sub: subject, role: user.role, tokenUse: 'access' },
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

    this.refreshSessions.set(tokenDigest(refreshToken), {
      userId: user.id,
      expiresAt: Date.now() + REFRESH_TOKEN_TTL_SECONDS * 1000,
    });

    return {
      accessToken,
      refreshToken,
      tokenType: 'Bearer',
      expiresIn: ACCESS_TOKEN_TTL_SECONDS,
    };
  }
}
