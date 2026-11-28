-- AlterTable
ALTER TABLE "Deal" ADD COLUMN     "agreementSetup" JSONB,
ADD COLUMN     "features" TEXT[] DEFAULT ARRAY[]::TEXT[];
