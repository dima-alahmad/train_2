import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import { hashPassword } from '../auth/password-hash.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { UserChanges, UserId } from '../library/library.types.js';

const publicUserSelect = {
  id: true,
  name: true,
  email: true,
  role: true,
  passwordChangeRequired: true,
  createdAt: true,
  updatedAt: true,
} as const;

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async createUser(name: string, email: string, password: string) {
    const passwordHash = await hashPassword(password);
    return this.createAuthenticatedUser(
      name,
      email,
      passwordHash,
      'member',
      true,
    );
  }

  async createAuthenticatedUser(
    name: string,
    email: string,
    passwordHash: string,
    role?: 'admin' | 'member',
    passwordChangeRequired = false,
  ) {
    const normalizedEmail = email.trim().toLowerCase();

    const existing = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
      select: { id: true },
    });

    if (existing) {
      throw new ConflictException('An account with this email already exists');
    }

    return this.prisma.user.create({
      data: {
        name: name.trim(),
        email: normalizedEmail,
        passwordHash,
        passwordChangeRequired,
        ...(role !== undefined ? { role } : {}),
      },
      select: publicUserSelect,
    });
  }

  async findCredentialsByEmail(email: string) {
    const normalizedEmail = email.trim().toLowerCase();

    const user = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        passwordHash: true,
        passwordChangeRequired: true,
      },
    });

    if (!user || !user.passwordHash) {
      return undefined;
    }

    return {
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        passwordChangeRequired: user.passwordChangeRequired,
      },
      passwordHash: user.passwordHash,
    };
  }

  async findCredentialsById(id: UserId) {
    const numericId = Number(id);
    if (!Number.isInteger(numericId) || numericId <= 0) {
      return undefined;
    }

    const user = await this.prisma.user.findUnique({
      where: { id: numericId },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        passwordHash: true,
        passwordChangeRequired: true,
      },
    });

    if (!user || !user.passwordHash) {
      return undefined;
    }

    return {
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        passwordChangeRequired: user.passwordChangeRequired,
      },
      passwordHash: user.passwordHash,
    };
  }

  async findAuthenticatedUserById(id: UserId) {
    const numericId = Number(id);
    if (!Number.isInteger(numericId) || numericId <= 0) {
      return undefined;
    }

    const user = await this.prisma.user.findUnique({
      where: { id: numericId },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        passwordHash: true,
        passwordChangeRequired: true,
      },
    });

    if (!user || !user.passwordHash) {
      return undefined;
    }

    return {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      passwordChangeRequired: user.passwordChangeRequired,
    };
  }

  async findAll() {
    return this.prisma.user.findMany({
      orderBy: { id: 'asc' },
      select: publicUserSelect,
    });
  }

  async findById(id: UserId) {
    const numericId = Number(id);
    if (!Number.isInteger(numericId) || numericId <= 0) {
      throw new NotFoundException('User not found');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: numericId },
      select: publicUserSelect,
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    return user;
  }

  async existsById(id: UserId): Promise<boolean> {
    const numericId = Number(id);
    if (!Number.isSafeInteger(numericId) || numericId <= 0) {
      return false;
    }

    const user = await this.prisma.user.findUnique({
      where: { id: numericId },
      select: { id: true },
    });

    return user !== null;
  }

  async updateChanges(id: UserId, changes: UserChanges) {
    const numericId = Number(id);
    await this.findById(numericId);

    const normalizedEmail =
      changes.email !== undefined
        ? changes.email.trim().toLowerCase()
        : undefined;

    if (normalizedEmail !== undefined) {
      const conflict = await this.prisma.user.findFirst({
        where: {
          email: normalizedEmail,
          id: { not: numericId },
        },
        select: { id: true },
      });

      if (conflict) {
        throw new ConflictException('An account with this email already exists');
      }
    }

    return this.prisma.user.update({
      where: { id: numericId },
      data: {
        ...(changes.name !== undefined ? { name: changes.name.trim() } : {}),
        ...(normalizedEmail !== undefined ? { email: normalizedEmail } : {}),
      },
      select: publicUserSelect,
    });
  }
  async remove(id: UserId): Promise<void> {
    const numericId = Number(id);
    if (!Number.isInteger(numericId) || numericId <= 0) {
      throw new NotFoundException('User not found');
    }

    try {
      await this.prisma.$transaction(async (tx) => {
        const user = await tx.user.findUnique({
          where: { id: numericId },
          select: { id: true },
        });

        if (!user) {
          throw new NotFoundException('User not found');
        }

        const activeLoansCount = await tx.loanRecord.count({
          where: {
            userId: numericId,
            returnedAt: null,
          },
        });

        if (activeLoansCount > 0) {
          throw new ConflictException('Cannot delete a user with active loans');
        }

        await tx.loanRecord.deleteMany({
          where: {
            userId: numericId,
            returnedAt: { not: null },
          },
        });

        await tx.user.delete({
          where: { id: numericId },
        });
      });
    } catch (error: unknown) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2003'
      ) {
        const activeLoansCount = await this.prisma.loanRecord.count({
          where: {
            userId: numericId,
            returnedAt: null,
          },
        });

        if (activeLoansCount > 0) {
          throw new ConflictException('Cannot delete a user with active loans');
        }
      }

      throw error;
    }
  }
  async findWithActiveLoans() {
    return this.prisma.user.findMany({
      where: {
        loans: {
          some: {
            returnedAt: null,
          },
        },
      },
      orderBy: {
        id: 'asc',
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        createdAt: true,
        updatedAt: true,
        loans: {
          where: {
            returnedAt: null,
          },
          orderBy: {
            borrowedAt: 'desc',
          },
          select: {
            id: true,
            borrowableId: true,
            borrowedAt: true,
            returnedAt: true,
          },
        },
      },
    });
  }
}