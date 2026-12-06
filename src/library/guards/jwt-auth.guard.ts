import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { UsersService } from '../../users/users.service.js';
import { parseActorUserId } from '../decorators/actor-role.decorator.js';
import { MUST_CHANGE_PASSWORD_KEY } from './must-change-password.decorator.js';
import { IS_PUBLIC_KEY } from './public.decorator.js';

type JwtPayload = {
  sub?: string | number;
  role?: string;
  roles?: string[];
  tokenUse?: string;
  passwordChangeRequired?: boolean;
};

type RequestWithAuth = {
  headers?: Record<string, string | string[] | undefined>;
  user?: JwtPayload;
};

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    private readonly reflector: Reflector,
    private readonly usersService: UsersService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const isPasswordChangeRoute =
      this.reflector.getAllAndOverride<boolean>(MUST_CHANGE_PASSWORD_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) ?? false;

    const request = context.switchToHttp().getRequest<RequestWithAuth>();
    const authHeader = request.headers?.['authorization'];

    if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException('Missing or invalid Authorization header');
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      throw new UnauthorizedException('Missing JWT token');
    }

    let payload: JwtPayload;
    try {
      payload = await this.jwtService.verifyAsync<JwtPayload>(token, {
        secret: process.env.JWT_ACCESS_SECRET ?? process.env.JWT_SECRET,
        algorithms: ['HS256'],
      });
    } catch {
      throw new UnauthorizedException('Invalid or expired token');
    }

    if (payload.tokenUse !== 'access') {
      throw new UnauthorizedException('Invalid access token');
    }

    const userId = parseActorUserId(payload.sub);
    if (userId === undefined) {
      throw new UnauthorizedException('Invalid access token subject');
    }

    if (!(await this.usersService.existsById(userId))) {
      throw new UnauthorizedException('Account no longer exists');
    }

    if (payload.passwordChangeRequired && !isPasswordChangeRoute) {
      throw new ForbiddenException(
        'Change your password before accessing this route',
        { errorCode: 'PASSWORD_CHANGE_REQUIRED' },
      );
    }

    request.user = payload;
    return true;
  }
}