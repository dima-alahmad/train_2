import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';

import { BorrowablesService } from '../borrowables/borrowable.service.js';
import { UsersService } from '../users/users.service.js';

import { DEFAULT_LOAN_DAYS, LOAN_DAYS } from '../library/library.types.js';
import type {
  LoanPolicy,
  LoanRecord,
  BorrowableId,
  SearchCriteria,
  UserId,
} from '../library/library.types.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

function normalizeUserId(userId: unknown): number {
  const numericUserId =
    typeof userId === 'number'
      ? userId
      : typeof userId === 'string' && userId.trim() !== ''
        ? Number(userId)
        : NaN;

  if (!Number.isInteger(numericUserId) || numericUserId <= 0) {
    throw new BadRequestException('Please provide a valid user ID');
  }

  return numericUserId;
}

function validateBorrowableTarget(
  target: unknown,
): BorrowableId | string | SearchCriteria {
  if (target === null || target === undefined) {
    throw new BadRequestException('Please provide a valid item or search query');
  }

  if (typeof target === 'number') {
    if (!Number.isInteger(target) || target <= 0) {
      throw new BadRequestException('Please provide a valid item ID');
    }
    return target;
  }

  if (typeof target === 'string') {
    const trimmed = target.trim();
    if (trimmed.length === 0) {
      throw new BadRequestException('Please provide a valid item title');
    }
    return trimmed;
  }

  if (typeof target === 'object' && !Array.isArray(target)) {
    const record = target as Record<string, unknown>;
    const sanitized: SearchCriteria = {};

    if (record.id !== undefined) {
      const idNum =
        typeof record.id === 'number'
          ? record.id
          : typeof record.id === 'string' && record.id.trim() !== ''
            ? Number(record.id)
            : NaN;
      if (!Number.isInteger(idNum) || idNum <= 0) {
        throw new BadRequestException('Please provide a valid item ID');
      }
      sanitized.id = idNum;
    }

    if (record.title !== undefined) {
      if (typeof record.title !== 'string') {
        throw new BadRequestException('Title must be a valid string');
      }
      const trimmedTitle = record.title.trim();
      if (trimmedTitle.length > 0) {
        sanitized.title = trimmedTitle;
      }
    }

    if (record.author !== undefined) {
      if (typeof record.author !== 'string') {
        throw new BadRequestException('Author must be a valid string');
      }
      const trimmedAuthor = record.author.trim();
      if (trimmedAuthor.length > 0) {
        sanitized.author = trimmedAuthor;
      }
    }

    if (record.release !== undefined) {
      const releaseNum =
        typeof record.release === 'number'
          ? record.release
          : typeof record.release === 'string' && record.release.trim() !== ''
            ? Number(record.release)
            : NaN;
      if (!Number.isFinite(releaseNum) || !Number.isInteger(releaseNum) || releaseNum < 0) {
        throw new BadRequestException('Release must be a valid number');
      }
      sanitized.release = releaseNum;
    }

    if (record.type !== undefined) {
      if (typeof record.type !== 'string') {
        throw new BadRequestException('Type must be a valid string');
      }
      const normalizedType = record.type.trim().toLowerCase();
      if (
        normalizedType === 'book' ||
        normalizedType === 'dvd' ||
        normalizedType === 'magazine'
      ) {
        sanitized.type = normalizedType;
      } else {
        throw new BadRequestException('Please choose book dvd or magazine');
      }
    }

    return sanitized;
  }

  throw new BadRequestException('Please provide a valid item or search query');
}

@Injectable()
export class LoansService {
  private readonly logger = new Logger(LoansService.name);
  private readonly loanDays: LoanPolicy;

  constructor(
    private readonly borrowablesService: BorrowablesService,
    private readonly usersService: UsersService,
    private readonly prisma: PrismaService,
    @Optional() @Inject(LOAN_DAYS) loanDays?: number,
  ) {
    this.loanDays = loanDays ?? DEFAULT_LOAN_DAYS;
  }

  async getActiveLoansFromDb() {
    return this.prisma.loanRecord.findMany({
      where: {
        returnedAt: null,
      },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
        borrowable: {
          select: {
            id: true,
            title: true,
            type: true,
            copiesNumber: true,
          },
        },
      },
      orderBy: {
        borrowedAt: 'desc',
      },
    });
  }

 async borrowAsync(
    userId: UserId,
    borrowableOrQuery: BorrowableId | string | SearchCriteria,
  ): Promise<LoanRecord> {
    try {
      const numericUserId = normalizeUserId(userId);
      const validTarget = validateBorrowableTarget(borrowableOrQuery);

      await this.usersService.findById(numericUserId);
      const item =
        await this.borrowablesService.findBorrowableOrThrow(validTarget);
      const numericBorrowableId = Number(item.id);

      const dueDate = new Date();
      dueDate.setDate(dueDate.getDate() + this.loanDays);

      await this.prisma.$transaction(async (tx) => {
        const updatedBorrowable = await tx.borrowable.updateMany({
          where: {
            id: numericBorrowableId,
            isDeleted: false,
            copiesNumber: { gt: 0 },
          },
          data: {
            copiesNumber: { decrement: 1 },
          },
        });

        if (updatedBorrowable.count === 0) {
          throw new BadRequestException('No available copies for this item', {
            errorCode: 'NO_COPIES_AVAILABLE',
          });
        }

        await tx.loanRecord.create({
          data: {
            userId: numericUserId,
            borrowableId: numericBorrowableId,
            dueDate,
          },
        });
      });

      return [item.id, numericUserId, dueDate];
    } catch (error: unknown) {
      if (
        error instanceof NotFoundException ||
        error instanceof BadRequestException
      ) {
        throw error;
      }
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new BadRequestException(
          'User already borrowed a copy of this item',
          { errorCode: 'ALREADY_BORROWED' },
        );
      }

      this.logger.error(
        'Unexpected error in borrowAsync',
        error instanceof Error ? error.stack : String(error),
      );

      throw new BadRequestException(
        'Unable to complete borrow operation due to an unexpected error',
        { errorCode: 'BORROW_FAILED' },
      );
    }
  }

  async returnAsync(
    userId: UserId,
    borrowableOrQuery: BorrowableId | string | SearchCriteria,
  ): Promise<void> {
    try {
      const numericUserId = normalizeUserId(userId);
      const validTarget = validateBorrowableTarget(borrowableOrQuery);

      await this.usersService.findById(numericUserId);
      const item =
        await this.borrowablesService.findBorrowableOrThrow(validTarget);
      const numericBorrowableId = Number(item.id);

      await this.prisma.$transaction(async (tx) => {
        const returnedLoan = await tx.loanRecord.updateMany({
          where: {
            userId: numericUserId,
            borrowableId: numericBorrowableId,
            returnedAt: null,
          },
          data: { returnedAt: new Date() },
        });

        if (returnedLoan.count !== 1) {
          throw new BadRequestException('This user does not have this item', {
            errorCode: 'LOAN_NOT_FOUND',
          });
        }

        await tx.borrowable.update({
          where: { id: numericBorrowableId },
          data: { copiesNumber: { increment: 1 } },
        });
      });
    } catch (error: unknown) {
      if (
        error instanceof NotFoundException ||
        error instanceof BadRequestException
      ) {
        throw error;
      }

      this.logger.error(
        'Unexpected error in returnAsync',
        error instanceof Error ? error.stack : String(error),
      );

      throw new BadRequestException(
        'Unable to complete return operation due to an unexpected error',
        { errorCode: 'RETURN_FAILED' },
      );
    }
  }

  async countActiveLoansByUser(userId: number) {
    return this.prisma.loanRecord.count({
      where: {
        userId,
        returnedAt: null,
      },
    });
  }

  getUserActiveLoans(userId: number) {
    return this.prisma.loanRecord.findMany({
      where: {
        userId,
        returnedAt: null,
      },
      include: {
        borrowable: true,
      },
    });
  }
}