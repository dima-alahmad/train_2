import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  ValidationPipe,
} from '@nestjs/common';
import {
  LoginDto,
  RefreshTokenDto,
  RegisterDto,
} from '../library.dto.js';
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
  logout(
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    body: RefreshTokenDto,
  ): void {
    this.authService.logout(body.refreshToken);
  }
}
