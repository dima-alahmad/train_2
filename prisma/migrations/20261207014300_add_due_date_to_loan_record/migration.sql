ALTER TABLE "LoanRecord"
ADD COLUMN "dueDate" TIMESTAMP(3);

UPDATE "LoanRecord"
SET "dueDate" = "borrowedAt" + INTERVAL '21 days'
WHERE "dueDate" IS NULL;

ALTER TABLE "LoanRecord"
ALTER COLUMN "dueDate" SET NOT NULL;
