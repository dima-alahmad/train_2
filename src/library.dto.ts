import { Transform } from 'class-transformer';
import { IsDefined, IsInt, Min } from 'class-validator';
import type { BorrowableId, SearchCriteria } from './library/library.types.js';
import {
  IsEmail,
  IsNotEmpty,
  IsString,
  Matches,
  MinLength,
} from 'class-validator';

export class CreateUserDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: 'Name must be a string' })
  @IsNotEmpty({ message: 'Name is required' })
  @Matches(/^(?!\d+$).+$/, {
    message: 'Name cannot consist only of numbers',
  })
  name!: string;

  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsString({ message: 'Email must be a string' })
  @IsNotEmpty({ message: 'Email is required' })
  @IsEmail({}, { message: 'Valid email is required' })
  email!: string;
}

export class RegisterDto extends CreateUserDto {
  @IsString({ message: 'Password must be a string' })
  @MinLength(12, { message: 'Password must be at least 12 characters long' })
  password!: string;
}

export class ChangePasswordDto {
  @IsString({ message: 'Current password must be a string' })
  @MinLength(1, { message: 'Current password is required' })
  currentPassword!: string;

  @IsString({ message: 'New password must be a string' })
  @MinLength(12, { message: 'Password must be at least 12 characters long' })
  newPassword!: string;
}

export class LoginDto {
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsString({ message: 'Email must be a string' })
  @IsEmail({}, { message: 'Valid email is required' })
  email!: string;

  @IsString({ message: 'Password must be a string' })
  @MinLength(1, { message: 'Password is required' })
  password!: string;
}

export class RefreshTokenDto {
  @IsString({ message: 'Refresh token must be a string' })
  @IsNotEmpty({ message: 'Refresh token is required' })
  refreshToken!: string;
}

export type CreateBorrowableDto =
  | {
      type: 'book';
      title: string;
      totalCopies?: number;
      author: string;
      pages?: number;
      yearOfPublication?: number;
      release?: number;
    }
  | {
      type: 'dvd';
      title: string;
      totalCopies?: number;
      minutes?: number;
    }
  | {
      type: 'magazine';
      title: string;
      totalCopies?: number;
      pages?: number;
    };

export class UpdateBorrowableDto {
  title?: string;
  totalCopies?: number;
  author?: string;
  pages?: number;
  minutes?: number;
  yearOfPublication?: number;
  release?: number;
}

export class UpdateUserChangesDto {
  name?: string;
  email?: string;
  active?: boolean;
}

export class SearchBorrowableQueryDto {
  id?: number;
  title?: string;
  type?: 'book' | 'dvd' | 'magazine';
  author?: string;
  release?: number;
}

export class LoanActionDto {
  @IsInt({ message: 'userId must be a number' })
  @Min(1)
  userId!: number;

  @IsDefined()
  borrowableOrQuery!: BorrowableId | string | SearchCriteria;
}

export class ReturnLoanDto {
  @IsInt({ message: 'userId must be a number' })
  @Min(1)
  userId!: number;
}