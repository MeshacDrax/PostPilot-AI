CREATE TABLE "Payment" (
  "reference" TEXT PRIMARY KEY,
  "userId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "plan" "Plan" NOT NULL,
  "amount" INTEGER NOT NULL CHECK ("amount" > 0),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "appliedAt" TIMESTAMP(3)
);
CREATE INDEX "Payment_userId_idx" ON "Payment"("userId");
