import { SetMetadata } from '@nestjs/common';

export const MUST_CHANGE_PASSWORD_KEY = 'mustChangePassword';
export const AllowPasswordChange = () =>
  SetMetadata(MUST_CHANGE_PASSWORD_KEY, true);
