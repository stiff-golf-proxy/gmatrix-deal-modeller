-- AlterTable
ALTER TABLE "AdvisorConversation" ADD COLUMN     "model" TEXT,
ADD COLUMN     "systemPrompt" TEXT;

-- AlterTable
ALTER TABLE "AdvisorUsage" ADD COLUMN     "cacheReadTokens" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "requests" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "AdvisorAction" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "turnId" TEXT NOT NULL,
    "tool" TEXT NOT NULL,
    "input" JSONB NOT NULL,
    "summary" TEXT NOT NULL,
    "dealId" TEXT,
    "undo" JSONB,
    "status" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdvisorAction_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AdvisorAction_conversationId_turnId_idx" ON "AdvisorAction"("conversationId", "turnId");

-- CreateIndex
CREATE INDEX "AdvisorConversation_userId_updatedAt_idx" ON "AdvisorConversation"("userId", "updatedAt");

-- CreateIndex
CREATE INDEX "AdvisorConversation_dealId_idx" ON "AdvisorConversation"("dealId");

-- AddForeignKey
ALTER TABLE "AdvisorAction" ADD CONSTRAINT "AdvisorAction_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "AdvisorConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
