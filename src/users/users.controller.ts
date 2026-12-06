import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Body,
  HttpCode,
  HttpStatus,
  Res,
  ValidationPipe,
} from '@nestjs/common';
import type { Response } from 'express';
import { RegisterDto, UpdateUserChangesDto } from '../library.dto.js';
import { UsersService } from './users.service.js';
import { DbIntPipe } from '../library/pipes/intpipe.js';
import { Roles } from '../library/guards/roles.decorator.js';
import { UpdateUserPipe } from '../library/pipes/update-user.pipe.js';
import {
  ActorRole,
  ActorUserId,
} from '../library/decorators/actor-role.decorator.js';
import type { UserRole } from '../library/library.types.js';
import { assertUserAccess } from '../library/library.helpers.js';

@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  @Roles(['admin'])
  findAllUsers() {
    return this.usersService.findAll();
  }

  @Get('with-active-loans')
  @Roles(['admin'])
  findUsersWithActiveLoans() {
    return this.usersService.findWithActiveLoans();
  }

  @Get(':id')
  @Roles(['admin', 'member'])
  findUser(
    @Param('id', DbIntPipe) id: number,
    @ActorRole() actorRole?: UserRole,
    @ActorUserId() actorUserId?: number,
  ) {
    assertUserAccess(id, actorRole, actorUserId);
    return this.usersService.findById(id);
  }

  @Post()
  @Roles(['admin'])
  @HttpCode(HttpStatus.CREATED)
  createUser(
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    userData: RegisterDto,
  ) {
    return this.usersService.createUser(
      userData.name,
      userData.email,
      userData.password,
    );
  }

  @Patch(':id')
  @Roles(['admin'])
  updateUserChanges(
    @Param('id', DbIntPipe) id: number,
    @Body(UpdateUserPipe) changes: UpdateUserChangesDto,
  ) {
    return this.usersService.updateChanges(id, changes);
  }

  @Delete(':id')
  @Roles(['admin'])
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteUser(
    @Param('id', DbIntPipe) id: number,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    await this.usersService.remove(id);
    res.setHeader('X-Removed-User-Id', String(id));
  }
}