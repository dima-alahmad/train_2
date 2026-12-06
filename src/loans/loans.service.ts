import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';

import { BorrowablesService } from '../borrowables/borrowable.service.js';
import { UsersService } from '../users/users.service.js';

import { errorMessage } from '../library/library.helpers.js';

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

@Injectable()
export class LoansService {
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
      console.log('[library] borrowAsync');
      const numericUserId = Number(userId);
      await this.usersService.findById(userId);
      const item =
        await this.borrowablesService.findBorrowableOrThrow(borrowableOrQuery);
      const numericBorrowableId = Number(item.id);

      const dueDate = new Date();
      dueDate.setDate(dueDate.getDate() + this.loanDays);

      await this.prisma.$transaction(async (tx) => {
        const updatedBorrowable = await tx.borrowable.updateMany({
          where: {
            id: numericBorrowableId,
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

      const loan: LoanRecord = [item.id, userId, dueDate];
      await Promise.resolve();
      return loan;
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
      throw new BadRequestException(`Borrow failed: ${errorMessage(error)}`, {
        errorCode: 'BORROW_FAILED',
      });
    }
  }

  async returnAsync(
    userId: UserId,
    borrowableOrQuery: BorrowableId | string | SearchCriteria,
  ): Promise<void> {
    try {
      console.log('[library] returnAsync');
      const numericUserId = Number(userId);
      await this.usersService.findById(userId);
      const item =
        await this.borrowablesService.findBorrowableOrThrow(borrowableOrQuery);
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

      await Promise.resolve();
    } catch (error: unknown) {
      if (
        error instanceof NotFoundException ||
        error instanceof BadRequestException
      ) {
        throw error;
      }
      throw new BadRequestException(`Return failed: ${errorMessage(error)}`, {
        errorCode: 'RETURN_FAILED',
      });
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