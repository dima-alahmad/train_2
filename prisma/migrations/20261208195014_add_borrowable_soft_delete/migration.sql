-- DropForeignKey
ALTER TABLE "LoanRecord" DROP CONSTRAINT "LoanRecord_borrowableId_fkey";

-- AlterTable
ALTER TABLE "Borrowable" ADD COLUMN     "deletedAt" TIMESTAMP(3),
ADD COLUMN     "isDeleted" BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE INDEX "Borrowable_isDeleted_idx" ON "Borrowable"("isDeleted");

-- AddForeignKey
ALTER TABLE "LoanRecord" ADD CONSTRAINT "LoanRecord_borrowableId_fkey" FOREIGN KEY ("borrowableId") REFERENCES "Borrowable"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
