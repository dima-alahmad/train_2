CREATE UNIQUE INDEX "LoanRecord_active_user_borrowable_key"
ON "LoanRecord"("userId", "borrowableId")
WHERE "returnedAt" IS NULL;
