import {
  Injectable,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import type { BorrowableId, SearchCriteria } from '../library/library.types.js';
import type {
  CreateBorrowableDto,
  UpdateBorrowableDto,
} from '../library.dto.js';

export interface PaginatedBorrowablesQuery {
  page?: number;
  limit?: number;
  type?: 'BOOK' | 'MAGAZINE' | 'DVD' | 'book' | 'magazine' | 'dvd';
  id?: number | string;
  title?: string;
  author?: string;
  release?: number | string;
  sortBy?: string;
  order?: string;
}

interface BookFieldsInput {
  author?: unknown;
  pages?: unknown;
  yearOfPublication?: unknown;
  release?: unknown;
}

interface DvdFieldsInput {
  minutes?: unknown;
}

interface MagazineFieldsInput {
  pages?: unknown;
}

function requireNonNegativeInteger(
  value: unknown,
  fallback: number,
  fieldName: string,
): number {
  if (value === undefined) {
    return fallback;
  }

  const labels: Record<string, string> = {
    totalCopies: 'copies',
    pages: 'pages',
    minutes: 'minutes',
    release: 'release',
  };

  const label = labels[fieldName] ?? fieldName;

  if (typeof value !== 'number') {
    throw new BadRequestException(`Please provide a valid number of ${label}`);
  }

  if (!Number.isFinite(value) || !Number.isInteger(value) || value < 0) {
    throw new BadRequestException(`Please provide a valid number of ${label}`);
  }

  return value;
}
function requirePositiveInteger(
  value: unknown,
  fallback: number,
  fieldName: string,
): number {
  if (value === undefined) {
    return fallback;
  }

  const labels: Record<string, string> = {
    totalCopies: 'copies',
  };

  const label = labels[fieldName] ?? fieldName;

  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    !Number.isInteger(value) ||
    value <= 0
  ) {
    throw new BadRequestException(
      `Please provide a valid positive number of ${label}`,
    );
  }

  return value;
}

function mapTypeToPrisma(rawType: unknown): 'BOOK' | 'DVD' | 'MAGAZINE' {
  if (typeof rawType !== 'string') {
    throw new BadRequestException('Please choose book dvd or magazine');
  }

  const normalized = rawType.trim().toUpperCase();
  if (
    normalized === 'BOOK' ||
    normalized === 'DVD' ||
    normalized === 'MAGAZINE'
  ) {
    return normalized;
  }

  throw new BadRequestException('Please choose book dvd or magazine');
}

@Injectable()
export class BorrowablesService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateBorrowableDto) {
    if (typeof dto.title !== 'string' || dto.title.trim().length === 0) {
      throw new BadRequestException('Please provide a title');
    }

    const prismaType = mapTypeToPrisma(dto.type);
   const totalCopies = requirePositiveInteger(
  dto.totalCopies,
  1,
  'totalCopies',
);
    const title = dto.title.trim();

    if (prismaType === 'BOOK') {
      const bookDto = dto as BookFieldsInput;

      if (
        typeof bookDto.author !== 'string' ||
        bookDto.author.trim().length === 0
      ) {
        throw new BadRequestException('Please provide an author');
      }

      const author = bookDto.author.trim();
      const pages = requireNonNegativeInteger(bookDto.pages, 100, 'pages');
      const yearOfPublication =
        bookDto.yearOfPublication !== undefined
          ? requireNonNegativeInteger(
              bookDto.yearOfPublication,
              new Date().getFullYear(),
              'yearOfPublication',
            )
          : new Date().getFullYear();
      const release =
        bookDto.release !== undefined
          ? requireNonNegativeInteger(bookDto.release, 0, 'release')
          : 0;

      return this.prisma.borrowable.create({
        data: {
          title,
          type: 'BOOK',
          totalCopies,
          copiesNumber: totalCopies,
          book: {
            create: {
              author,
              pages,
              yearOfPublication,
              release,
            },
          },
        },
        include: { book: true },
      });
    }

    if (prismaType === 'DVD') {
      const dvdDto = dto as DvdFieldsInput;
      const minutes = requireNonNegativeInteger(dvdDto.minutes, 90, 'minutes');

      return this.prisma.borrowable.create({
        data: {
          title,
          type: 'DVD',
          totalCopies,
          copiesNumber: totalCopies,
          dvd: {
            create: {
              minutes,
            },
          },
        },
        include: { dvd: true },
      });
    }

    const magazineDto = dto as MagazineFieldsInput;
    const pages = requireNonNegativeInteger(magazineDto.pages, 50, 'pages');

    return this.prisma.borrowable.create({
      data: {
        title,
        type: 'MAGAZINE',
        totalCopies,
        copiesNumber: totalCopies,
        magazine: {
          create: {
            pages,
          },
        },
      },
      include: { magazine: true },
    });
  }

  async replace(id: BorrowableId, dto: CreateBorrowableDto) {
    const numericId = Number(id);
    const existing = await this.findById(numericId);

    const activeLoansCount = await this.prisma.loanRecord.count({
      where: {
        borrowableId: numericId,
        returnedAt: null,
      },
    });

    if (activeLoansCount > 0 || existing.copiesNumber < existing.totalCopies) {
      throw new BadRequestException(
        'Cannot replace an item while copies are currently borrowed',
      );
    }

    if (typeof dto.title !== 'string' || dto.title.trim().length === 0) {
      throw new BadRequestException('Please provide a title');
    }

    const prismaType = mapTypeToPrisma(dto.type);
    const totalCopies = requirePositiveInteger(
  dto.totalCopies,
  1,
  'totalCopies',
);
    const title = dto.title.trim();

    if (prismaType === 'BOOK') {
      const bookDto = dto as BookFieldsInput;

      if (
        typeof bookDto.author !== 'string' ||
        bookDto.author.trim().length === 0
      ) {
        throw new BadRequestException('Please provide an author');
      }

      const author = bookDto.author.trim();
      const pages = requireNonNegativeInteger(bookDto.pages, 100, 'pages');
      const yearOfPublication =
        bookDto.yearOfPublication !== undefined
          ? requireNonNegativeInteger(
              bookDto.yearOfPublication,
              new Date().getFullYear(),
              'yearOfPublication',
            )
          : new Date().getFullYear();
      const release =
        bookDto.release !== undefined
          ? requireNonNegativeInteger(bookDto.release, 0, 'release')
          : 0;

      return this.prisma.$transaction(async (tx) => {
        await tx.book.deleteMany({ where: { borrowableId: numericId } });
        await tx.dVD.deleteMany({ where: { borrowableId: numericId } });
        await tx.magazine.deleteMany({ where: { borrowableId: numericId } });

        return tx.borrowable.update({
          where: { id: numericId },
          data: {
            title,
            type: 'BOOK',
            totalCopies,
            copiesNumber: totalCopies,
            book: {
              create: {
                author,
                pages,
                yearOfPublication,
                release,
              },
            },
          },
          include: { book: true },
        });
      });
    }

    if (prismaType === 'DVD') {
      const dvdDto = dto as DvdFieldsInput;
      const minutes = requireNonNegativeInteger(dvdDto.minutes, 90, 'minutes');

      return this.prisma.$transaction(async (tx) => {
        await tx.book.deleteMany({ where: { borrowableId: numericId } });
        await tx.dVD.deleteMany({ where: { borrowableId: numericId } });
        await tx.magazine.deleteMany({ where: { borrowableId: numericId } });

        return tx.borrowable.update({
          where: { id: numericId },
          data: {
            title,
            type: 'DVD',
            totalCopies,
            copiesNumber: totalCopies,
            dvd: {
              create: {
                minutes,
              },
            },
          },
          include: { dvd: true },
        });
      });
    }

    const magazineDto = dto as MagazineFieldsInput;
    const pages = requireNonNegativeInteger(magazineDto.pages, 50, 'pages');

    return this.prisma.$transaction(async (tx) => {
      await tx.book.deleteMany({ where: { borrowableId: numericId } });
      await tx.dVD.deleteMany({ where: { borrowableId: numericId } });
      await tx.magazine.deleteMany({ where: { borrowableId: numericId } });

      return tx.borrowable.update({
        where: { id: numericId },
        data: {
          title,
          type: 'MAGAZINE',
          totalCopies,
          copiesNumber: totalCopies,
          magazine: {
            create: {
              pages,
            },
          },
        },
        include: { magazine: true },
      });
    });
  }

  async update(id: BorrowableId, changes: UpdateBorrowableDto) {
    const numericId = Number(id);
    const item = await this.findById(numericId);
    const patch = changes as BookFieldsInput &
      DvdFieldsInput &
      MagazineFieldsInput & {
        title?: unknown;
        totalCopies?: unknown;
      };

    let nextTitle: string | undefined;
    if (patch.title !== undefined) {
      if (typeof patch.title !== 'string' || patch.title.trim().length === 0) {
        throw new BadRequestException('Please provide a title');
      }
      nextTitle = patch.title.trim();
    }

    let nextTotalCopies = item.totalCopies;
    let nextCopiesNumber = item.copiesNumber;

    if (patch.totalCopies !== undefined) {
      nextTotalCopies = requirePositiveInteger(
        patch.totalCopies,
        item.totalCopies,
        'totalCopies',
      );
      const borrowedCount = item.totalCopies - item.copiesNumber;
      if (nextTotalCopies < borrowedCount) {
        throw new BadRequestException(
          'There are more copies borrowed than the number requested',
        );
      }
      nextCopiesNumber = nextTotalCopies - borrowedCount;
    }

    if (item.type === 'BOOK') {
      let nextAuthor: string | undefined;
      if (patch.author !== undefined) {
        if (
          typeof patch.author !== 'string' ||
          patch.author.trim().length === 0
        ) {
          throw new BadRequestException('Please provide an author');
        }
        nextAuthor = patch.author.trim();
      }

      const nextPages =
        patch.pages !== undefined
          ? requireNonNegativeInteger(
              patch.pages,
              item.book?.pages ?? 100,
              'pages',
            )
          : undefined;

      let nextYear: number | undefined;
      if (patch.yearOfPublication !== undefined) {
        const year = requireNonNegativeInteger(
          patch.yearOfPublication,
          new Date().getFullYear(),
          'yearOfPublication',
        );
        if (year < 1000 || year > new Date().getFullYear()) {
          throw new BadRequestException(
            'Please provide a valid publication year',
          );
        }
        nextYear = year;
      }

      const nextRelease =
        patch.release !== undefined
          ? requireNonNegativeInteger(patch.release, 0, 'release')
          : undefined;

      return this.prisma.borrowable.update({
        where: { id: numericId },
        data: {
          ...(nextTitle !== undefined ? { title: nextTitle } : {}),
          totalCopies: nextTotalCopies,
          copiesNumber: nextCopiesNumber,
          book: {
            update: {
              ...(nextAuthor !== undefined ? { author: nextAuthor } : {}),
              ...(nextPages !== undefined ? { pages: nextPages } : {}),
              ...(nextYear !== undefined ? { yearOfPublication: nextYear } : {}),
              ...(nextRelease !== undefined ? { release: nextRelease } : {}),
            },
          },
        },
        include: { book: true },
      });
    }

    if (item.type === 'DVD') {
      const nextMinutes =
        patch.minutes !== undefined
          ? requireNonNegativeInteger(
              patch.minutes,
              item.dvd?.minutes ?? 90,
              'minutes',
            )
          : undefined;

      return this.prisma.borrowable.update({
        where: { id: numericId },
        data: {
          ...(nextTitle !== undefined ? { title: nextTitle } : {}),
          totalCopies: nextTotalCopies,
          copiesNumber: nextCopiesNumber,
          dvd: {
            update: {
              ...(nextMinutes !== undefined ? { minutes: nextMinutes } : {}),
            },
          },
        },
        include: { dvd: true },
      });
    }

    const nextPages =
      patch.pages !== undefined
        ? requireNonNegativeInteger(
            patch.pages,
            item.magazine?.pages ?? 50,
            'pages',
          )
        : undefined;

    return this.prisma.borrowable.update({
      where: { id: numericId },
      data: {
        ...(nextTitle !== undefined ? { title: nextTitle } : {}),
        totalCopies: nextTotalCopies,
        copiesNumber: nextCopiesNumber,
        magazine: {
          update: {
            ...(nextPages !== undefined ? { pages: nextPages } : {}),
          },
        },
      },
      include: { magazine: true },
    });
  }

  async findById(id: BorrowableId) {
    const numericId = Number(id);
    if (!Number.isInteger(numericId) || numericId <= 0) {
      throw new NotFoundException('We could not find that item');
    }

   
    const item = await this.prisma.borrowable.findFirst({
      where: { id: numericId, isDeleted: false },
      include: {
        book: true,
        dvd: true,
        magazine: true,
      },
    });

    if (!item) {
      throw new NotFoundException('We could not find that item');
    }

    return item;
  }

  async findPaginated(query: PaginatedBorrowablesQuery) {
    const rawPage =
      query.page !== undefined && !Number.isNaN(Number(query.page))
        ? Number(query.page)
        : 1;
    const rawLimit =
      query.limit !== undefined && !Number.isNaN(Number(query.limit))
        ? Number(query.limit)
        : 10;

    const page = Math.max(1, Math.floor(rawPage));
    const limit = Math.min(50, Math.max(1, Math.floor(rawLimit)));
    const skip = (page - 1) * limit;

    const normalizedType =
      query.type !== undefined ? mapTypeToPrisma(query.type) : undefined;

    const numericId = query.id !== undefined ? Number(query.id) : undefined;
    const numericRelease =
      query.release !== undefined ? Number(query.release) : undefined;

    const where = {isDeleted: false,
      ...(numericId !== undefined && Number.isInteger(numericId)
        ? { id: numericId }
        : {}),
      ...(normalizedType !== undefined ? { type: normalizedType } : {}),
      ...(query.title
        ? {
            title: {
               contains: query.title.trim(),
              mode: 'insensitive' as const,
            },
          }
        : {}),
      ...(query.author ||
      (numericRelease !== undefined && !Number.isNaN(numericRelease))
        ? {
            book: {
              ...(query.author
                ? {
                    author: {
                      contains: query.author.trim(),
                      mode: 'insensitive' as const,
                    },
                  }
                : {}),
              ...(numericRelease !== undefined && !Number.isNaN(numericRelease)
                ? { release: numericRelease }
                : {}),
            },
          }
        : {}),
    };

    const allowedFields = ['id', 'title', 'totalCopies', 'copiesNumber'];
    const sortField = allowedFields.includes(query.sortBy ?? '')
      ? query.sortBy!
      : 'id';
    const sortDirection =
      query.order?.toLowerCase() === 'desc' ? 'desc' : 'asc';

    const [items, total] = await Promise.all([
      this.prisma.borrowable.findMany({
        where,
        skip,
        take: limit,
        orderBy: { [sortField]: sortDirection },
        include: {
          book: true,
          magazine: true,
          dvd: true,
        },
      }),
      this.prisma.borrowable.count({ where }),
    ]);

    const totalPages = total === 0 ? 0 : Math.ceil(total / limit);

    return {
      items,
      meta: {
        total,
        page,
        limit,
        totalPages,
        hasNextPage: page < totalPages,
        hasPrevPage: page > 1,
      },
    };
  }

  async findByCriteria(criteria: SearchCriteria) {
    const normalizedType =
      criteria.type !== undefined ? mapTypeToPrisma(criteria.type) : undefined;
    const numericId =
      criteria.id !== undefined ? Number(criteria.id) : undefined;
    const numericRelease =
      criteria.release !== undefined && String(criteria.release).trim() !== ''
        ? Number(criteria.release)
        : undefined;

    const items = await this.prisma.borrowable.findMany({
      where: {
        isDeleted: false,
        ...(numericId !== undefined && Number.isInteger(numericId)
          ? { id: numericId }
          : {}),
        ...(normalizedType !== undefined ? { type: normalizedType } : {}),
        ...(criteria.title
          ? {
              title: {
                contains: criteria.title.trim(),
                mode: 'insensitive' as const,
              },
            }
          : {}),
        ...(criteria.author ||
        (numericRelease !== undefined && !Number.isNaN(numericRelease))
          ? {
              book: {
                ...(criteria.author
                  ? {
                      author: {
                        contains: criteria.author.trim(),
                        mode: 'insensitive' as const,
                      },
                    }
                  : {}),
                ...(numericRelease !== undefined && !Number.isNaN(numericRelease)
                  ? { release: numericRelease }
                  : {}),
              },
            }
          : {}),
      },
      orderBy: { id: 'asc' },
      include: {
        book: true,
        magazine: true,
        dvd: true,
      },
    });

    return this.rankByTitleRelevance(items, criteria.title);
  }

 async findBorrowableOrThrow(
    target: BorrowableId | string | SearchCriteria,
  ) {
    if (typeof target === 'number') {
      return this.findById(target);
    }

    const criteria: SearchCriteria =
      typeof target === 'string' ? { title: target } : target;

    const hasId =
      criteria.id !== undefined &&
      String(criteria.id).trim() !== '' &&
      Number.isInteger(Number(criteria.id)) &&
      Number(criteria.id) > 0;

    if (hasId) {
      return this.findById(Number(criteria.id));
    }

    const normalizedTitle =
      typeof criteria.title === 'string' ? criteria.title.trim() : '';

    if (!normalizedTitle) {
      throw new BadRequestException('Please provide a title');
    }

    const matches = await this.findByCriteria({
      ...criteria,
      title: normalizedTitle,
    });

    if (matches.length === 0) {
      throw new NotFoundException('No item matches that title');
    }

    if (matches.length > 1) {
      throw new BadRequestException(
        'More than one item matches please specify an author or release or choose an item by its ID',
      );
    }

    return matches[0];
  }  private rankByTitleRelevance<T extends { title: string; id: number }>(
    items: T[],
    rawQuery?: string,
  ): T[] {
    if (!rawQuery || rawQuery.trim().length === 0) {
      return [...items].sort((a, b) => a.id - b.id);
    }

    const q = rawQuery.trim().toLowerCase();
    const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const wordBoundaryRegex = new RegExp(`(^|[^\\p{L}\\p{N}_])${escaped}([^\\p{L}\\p{N}_]|$)`, 'iu');

    const score = (title: string): number => {
      const t = title.toLowerCase();
      if (t === q) return 0;
      if (t.startsWith(q)) return 1;
      if (wordBoundaryRegex.test(t)) return 2;
      return 3;
    };

    return [...items].sort((a, b) => {
      const diff = score(a.title) - score(b.title);
      if (diff !== 0) return diff;

      const lenDiff = a.title.length - b.title.length;
      if (lenDiff !== 0) return lenDiff;

      return a.title.localeCompare(b.title);
    });
  }

 async remove(id: BorrowableId): Promise<void> {
    const numericId = Number(id);
    await this.findById(numericId);

    await this.prisma.$transaction(async (tx) => {
      const currentItem = await tx.borrowable.findFirst({
        where: {
          id: numericId,
          isDeleted: false,
        },
      });

      if (!currentItem) {
        throw new NotFoundException('We could not find that item');
      }

      const activeLoansCount = await tx.loanRecord.count({
        where: {
          borrowableId: numericId,
          returnedAt: null,
        },
      });

      if (
        activeLoansCount > 0 ||
        currentItem.copiesNumber < currentItem.totalCopies
      ) {
        throw new BadRequestException(
          'Cannot delete an item while copies are currently borrowed',
        );
      }

      const updated = await tx.borrowable.updateMany({
        where: {
          id: numericId,
          isDeleted: false,
        },
        data: {
          isDeleted: true,
          deletedAt: new Date(),
          copiesNumber: 0,
        },
      });

      if (updated.count === 0) {
        throw new NotFoundException('We could not find that item');
      }
    });
  }
   
   findSummaryList() {
    return this.prisma.borrowable.findMany({
      where: { isDeleted: false },
      orderBy: { title: 'asc' },
      select: {
        id: true,
        title: true,
        type: true,
        copiesNumber: true,
      },
    });
  }
  getBorrowableTotals() {
    return this.prisma.borrowable.aggregate({
      where: { isDeleted: false },
      _count: { _all: true },
      _sum: {
        totalCopies: true,
        copiesNumber: true,
      },
      _max: {
        copiesNumber: true,
      },
    });
  }

  groupBorrowablesByType() {
    return this.prisma.borrowable.groupBy({
      by: ['type'],
      where: { isDeleted: false },
      _count: { _all: true },
      _sum: {
        copiesNumber: true,
      },
      orderBy: {
        type: 'asc',
      },
    });
  }
}