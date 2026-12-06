-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('admin', 'member');

-- CreateEnum
CREATE TYPE "BorrowableType" AS ENUM ('BOOK', 'MAGAZINE', 'DVD');

-- CreateTable
CREATE TABLE "User" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" "UserRole" NOT NULL DEFAULT 'member',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RefreshToken" (
    "id" SERIAL NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "userId" INTEGER NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RefreshToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Borrowable" (
    "id" SERIAL NOT NULL,
    "title" TEXT NOT NULL,
    "type" "BorrowableType" NOT NULL,
    "totalCopies" INTEGER NOT NULL,
    "copiesNumber" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Borrowable_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Book" (
    "id" SERIAL NOT NULL,
    "borrowableId" INTEGER NOT NULL,
    "pages" INTEGER NOT NULL,
    "author" TEXT NOT NULL,
    "yearOfPublication" INTEGER NOT NULL,
    "release" INTEGER NOT NULL,

    CONSTRAINT "Book_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Magazine" (
    "id" SERIAL NOT NULL,
    "borrowableId" INTEGER NOT NULL,
    "pages" INTEGER NOT NULL,

    CONSTRAINT "Magazine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DVD" (
    "id" SERIAL NOT NULL,
    "borrowableId" INTEGER NOT NULL,
    "minutes" INTEGER NOT NULL,

    CONSTRAINT "DVD_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LoanRecord" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "borrowableId" INTEGER NOT NULL,
    "borrowedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "returnedAt" TIMESTAMP(3),

    CONSTRAINT "LoanRecord_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "RefreshToken_tokenHash_key" ON "RefreshToken"("tokenHash");

-- CreateIndex
CREATE INDEX "RefreshToken_userId_idx" ON "RefreshToken"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "Book_borrowableId_key" ON "Book"("borrowableId");

-- CreateIndex
CREATE UNIQUE INDEX "Magazine_borrowableId_key" ON "Magazine"("borrowableId");

-- CreateIndex
CREATE UNIQUE INDEX "DVD_borrowableId_key" ON "DVD"("borrowableId");

-- CreateIndex
CREATE INDEX "LoanRecord_userId_idx" ON "LoanRecord"("userId");

-- CreateIndex
CREATE INDEX "LoanRecord_borrowableId_idx" ON "LoanRecord"("borrowableId");

-- AddForeignKey
ALTER TABLE "RefreshToken" ADD CONSTRAINT "RefreshToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Book" ADD CONSTRAINT "Book_borrowableId_fkey" FOREIGN KEY ("borrowableId") REFERENCES "Borrowable"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Magazine" ADD CONSTRAINT "Magazine_borrowableId_fkey" FOREIGN KEY ("borrowableId") REFERENCES "Borrowable"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DVD" ADD CONSTRAINT "DVD_borrowableId_fkey" FOREIGN KEY ("borrowableId") REFERENCES "Borrowable"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LoanRecord" ADD CONSTRAINT "LoanRecord_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LoanRecord" ADD CONSTRAINT "LoanRecord_borrowableId_fkey" FOREIGN KEY ("borrowableId") REFERENCES "Borrowable"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
