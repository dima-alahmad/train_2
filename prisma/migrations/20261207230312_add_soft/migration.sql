-- DropForeignKey
ALTER TABLE "LoanRecord" DROP CONSTRAINT "LoanRecord_borrowableId_fkey";

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "deletedAt" TIMESTAMP(3),
ADD COLUMN     "isDeleted" BOOLEAN NOT NULL DEFAULT false;

-- AddForeignKey
ALTER TABLE "LoanRecord" ADD CONSTRAINT "LoanRecord_borrowableId_fkey" FOREIGN KEY ("borrowableId") REFERENCES "Borrowable"("id") ON DELETE CASCADE ON UPDATE CASCADE;
