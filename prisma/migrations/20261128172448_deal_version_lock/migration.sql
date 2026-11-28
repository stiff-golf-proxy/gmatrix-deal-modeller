-- AlterTable
ALTER TABLE "Deal" ADD COLUMN     "versionLockedAt" TIMESTAMP(3);

-- Deals already at Proposed or later have been issued: lock their current version.
UPDATE "Deal" SET "versionLockedAt" = "stageChangedAt"
WHERE "isCurrentVersion" = true AND "stage" IN ('PROPOSED', 'NEGOTIATION', 'AWAITING_APPROVAL', 'APPROVED');
