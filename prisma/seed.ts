import 'dotenv/config';
import { randomBytes, scrypt as scryptCallback } from 'node:crypto';
import { Pool } from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import {
  PrismaClient,
  BorrowableType,
  UserRole,
} from '../generated/prisma/client.js';

const PASSWORD_HASH_BYTES = 64;
const DEFAULT_SEED_LOAN_DAYS = 14;

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error('DATABASE_URL is not defined in environment variables');
}

const pool = new Pool({ connectionString });
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

function scryptAsync(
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
  const derivedKey = await scryptAsync(password, salt, PASSWORD_HASH_BYTES);
  return `scrypt$${salt.toString('base64url')}$${derivedKey.toString('base64url')}`;
}

async function main() {
  const defaultPasswordHash = await hashPassword('123456');

  const admin = await prisma.user.upsert({
    where: { email: 'admin@example.com' },
    update: {},
    create: {
      name: 'Library Admin',
      email: 'admin@example.com',
      passwordHash: defaultPasswordHash,
      role: UserRole.admin,
    },
  });

  const member = await prisma.user.upsert({
    where: { email: 'member@example.com' },
    update: {},
    create: {
      name: 'Student Member',
      email: 'member@example.com',
      passwordHash: defaultPasswordHash,
      role: UserRole.member,
    },
  });

  const existingBook = await prisma.borrowable.findFirst({
    where: {
      title: 'an title',
      type: BorrowableType.BOOK,
      isDeleted: false,
    },
  });

  const book =
    existingBook ??
    (await prisma.borrowable.create({
      data: {
        title: 'an title',
        type: BorrowableType.BOOK,
        totalCopies: 5,
        copiesNumber: 4,
        book: {
          create: {
            pages: 316,
            author: 'an author',
            yearOfPublication: 2001,
            release: 1,
          },
        },
      },
    }));

  const existingMagazine = await prisma.borrowable.findFirst({
    where: {
      title: 'an magazine',
      type: BorrowableType.MAGAZINE,
      isDeleted: false,
    },
  });

  const magazine =
    existingMagazine ??
    (await prisma.borrowable.create({
      data: {
        title: 'an magazine',
        type: BorrowableType.MAGAZINE,
        totalCopies: 3,
        copiesNumber: 3,
        magazine: {
          create: {
            pages: 34,
          },
        },
      },
    }));

  const existingDvd = await prisma.borrowable.findFirst({
    where: {
      title: 'an dvd',
      type: BorrowableType.DVD,
      isDeleted: false,
    },
  });

  const dvd =
    existingDvd ??
    (await prisma.borrowable.create({
      data: {
        title: 'an dvd',
        type: BorrowableType.DVD,
        totalCopies: 2,
        copiesNumber: 2,
        dvd: {
          create: {
            minutes: 148,
          },
        },
      },
    }));

  const existingLoan = await prisma.loanRecord.findFirst({
    where: {
      userId: member.id,
      borrowableId: book.id,
      returnedAt: null,
    },
  });

  if (!existingLoan) {
    const dueDate = new Date();
    dueDate.setDate(dueDate.getDate() + DEFAULT_SEED_LOAN_DAYS);

    await prisma.loanRecord.create({
      data: {
        userId: member.id,
        borrowableId: book.id,
        dueDate,
      },
    });
  }

  console.log('Seed completed:', {
    adminId: admin.id,
    memberId: member.id,
    bookId: book.id,
    magazineId: magazine.id,
    dvdId: dvd.id,
  });
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
    await pool.end();
  });