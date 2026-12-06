import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  UnauthorizedException,
  ValidationPipe,
} from '@nestjs/common';
import {
  ChangePasswordDto,
  LoginDto,
  RefreshTokenDto,
  RegisterDto,
} from '../library.dto.js';
import { ActorUserId } from '../library/decorators/actor-role.decorator.js';
import { AllowPasswordChange } from '../library/guards/must-change-password.decorator.js';
import { Public } from '../library/guards/public.decorator.js';
import { AuthService } from './auth.service.js';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('register')
  @Public()
  @HttpCode(HttpStatus.CREATED)
  register(
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    userData: RegisterDto,
  ) {
    return this.authService.register(userData);
  }

  @Post('login')
  @Public()
  @HttpCode(HttpStatus.OK)
  login(
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    credentials: LoginDto,
  ) {
    return this.authService.login(credentials.email, credentials.password);
  }

  @Post('refresh')
  @Public()
  @HttpCode(HttpStatus.OK)
  refresh(
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    body: RefreshTokenDto,
  ) {
    return this.authService.refresh(body.refreshToken);
  }

  @Post('logout')
  @Public()
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    body: RefreshTokenDto,
  ): Promise<void> {
    await this.authService.logout(body.refreshToken);
  }

  @Post('change-password')
  @HttpCode(HttpStatus.OK)
  @AllowPasswordChange()
  changePassword(
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    body: ChangePasswordDto,
    @ActorUserId() userId?: number,
  ) {
    if (userId === undefined) {
      throw new UnauthorizedException('Invalid access token subject');
    }

    return this.authService.changePassword(
      userId,
      body.currentPassword,
      body.newPassword,
    );
  }
}