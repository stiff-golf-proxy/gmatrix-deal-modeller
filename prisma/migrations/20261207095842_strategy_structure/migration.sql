-- CreateTable
CREATE TABLE "StructureEntity" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "jurisdiction" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'EXISTING',
    "role" TEXT,
    "notes" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StructureEntity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Shareholding" (
    "id" TEXT NOT NULL,
    "holderId" TEXT NOT NULL,
    "heldId" TEXT NOT NULL,
    "pct" DECIMAL(7,4) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'EXISTING',
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Shareholding_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Shareholding_heldId_idx" ON "Shareholding"("heldId");

-- CreateIndex
CREATE UNIQUE INDEX "Shareholding_holderId_heldId_key" ON "Shareholding"("holderId", "heldId");

-- AddForeignKey
ALTER TABLE "Shareholding" ADD CONSTRAINT "Shareholding_holderId_fkey" FOREIGN KEY ("holderId") REFERENCES "StructureEntity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Shareholding" ADD CONSTRAINT "Shareholding_heldId_fkey" FOREIGN KEY ("heldId") REFERENCES "StructureEntity"("id") ON DELETE CASCADE ON UPDATE CASCADE;
