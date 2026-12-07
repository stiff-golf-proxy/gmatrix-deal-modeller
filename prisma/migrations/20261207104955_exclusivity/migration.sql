-- CreateTable
CREATE TABLE "Exclusivity" (
    "id" TEXT NOT NULL,
    "holder" TEXT NOT NULL,
    "entityId" TEXT,
    "dealId" TEXT,
    "product" TEXT NOT NULL,
    "sector" TEXT NOT NULL,
    "territory" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PROPOSED',
    "startDate" DATE,
    "termMonths" INTEGER,
    "fromMonth" INTEGER,
    "unitLabel" TEXT,
    "minimums" JSONB NOT NULL DEFAULT '[]',
    "triggers" JSONB NOT NULL DEFAULT '[]',
    "carveOuts" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Exclusivity_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Exclusivity_dealId_idx" ON "Exclusivity"("dealId");

-- AddForeignKey
ALTER TABLE "Exclusivity" ADD CONSTRAINT "Exclusivity_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "StructureEntity"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Exclusivity" ADD CONSTRAINT "Exclusivity_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "Deal"("id") ON DELETE SET NULL ON UPDATE CASCADE;
