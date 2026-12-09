-- Strategy allocation on deals and the regional pillars / sub-sets.
ALTER TABLE "Deal" ADD COLUMN "allocation" JSONB;

CREATE TABLE "StrategySegment" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "parentId" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "archived" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "StrategySegment_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "StrategySegment_parentId_idx" ON "StrategySegment"("parentId");

ALTER TABLE "StrategySegment" ADD CONSTRAINT "StrategySegment_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "StrategySegment"("id") ON DELETE SET NULL ON UPDATE CASCADE;
