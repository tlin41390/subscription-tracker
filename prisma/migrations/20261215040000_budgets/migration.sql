-- CreateEnum
CREATE TYPE "SubscriptionCategory" AS ENUM ('STREAMING', 'MUSIC', 'GAMING', 'FITNESS', 'FOOD', 'LEARNING', 'OTHER');

-- AlterTable
ALTER TABLE "Subscription" ADD COLUMN     "category" "SubscriptionCategory" NOT NULL DEFAULT 'OTHER';

-- CreateTable
CREATE TABLE "Budget" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "category" "SubscriptionCategory",
    "monthlyLimit" DECIMAL(12,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Budget_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Budget_userId_idx" ON "Budget"("userId");

-- AddForeignKey
ALTER TABLE "Budget" ADD CONSTRAINT "Budget_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

