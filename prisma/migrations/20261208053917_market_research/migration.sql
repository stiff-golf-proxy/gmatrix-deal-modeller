-- CreateEnum
CREATE TYPE "MarketStage" AS ENUM ('CANDIDATE', 'SHORTLISTED', 'PROFILED', 'ACTIVE', 'PARKED');

-- CreateEnum
CREATE TYPE "MarketFactor" AS ENUM ('SEVERITY', 'NETWORK', 'ABILITY_TO_PAY', 'EASE_OF_ENTRY', 'COVERAGE', 'PROFILE');

-- CreateEnum
CREATE TYPE "NetworkCoverage" AS ENUM ('UNKNOWN', 'NONE', 'PARTIAL', 'LIVE');

-- CreateEnum
CREATE TYPE "CandidateCategory" AS ENUM ('SECURITY_INTEGRATOR', 'IOT_TELEMETRY', 'SIGFOX_PARTNER', 'LORAWAN_PARTNER', 'UTILITY_CONTRACTOR', 'OTHER');

-- CreateEnum
CREATE TYPE "CandidateStatus" AS ENUM ('FOUND', 'QUALIFIED', 'APPROVED', 'REJECTED', 'CONVERTED');

-- CreateEnum
CREATE TYPE "ResearchRunType" AS ENUM ('COUNTRY_SCORES', 'COUNTRY_PROFILE', 'COVERAGE_CHECK', 'FIND_RESELLERS', 'CANDIDATE_PROFILE');

-- CreateEnum
CREATE TYPE "ResearchRunStatus" AS ENUM ('RUNNING', 'SUCCEEDED', 'FAILED');

-- AlterTable
ALTER TABLE "Reseller" ADD COLUMN     "source" TEXT,
ADD COLUMN     "website" TEXT;

-- CreateTable
CREATE TABLE "MarketCountry" (
    "id" TEXT NOT NULL,
    "countryCode" TEXT NOT NULL,
    "severity" DOUBLE PRECISION,
    "easeOfEntry" DOUBLE PRECISION,
    "network" DOUBLE PRECISION,
    "abilityToPay" DOUBLE PRECISION,
    "weightedScore" DOUBLE PRECISION,
    "suggestions" JSONB,
    "sigfoxStatus" "NetworkCoverage" NOT NULL DEFAULT 'UNKNOWN',
    "sigfoxOperator" TEXT,
    "lorawanStatus" "NetworkCoverage" NOT NULL DEFAULT 'UNKNOWN',
    "lorawanBand" TEXT,
    "coverageCheckedAt" TIMESTAMP(3),
    "coverageAlert" TEXT,
    "shortlisted" BOOLEAN NOT NULL DEFAULT false,
    "stage" "MarketStage" NOT NULL DEFAULT 'CANDIDATE',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MarketCountry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketEvidence" (
    "id" TEXT NOT NULL,
    "countryId" TEXT NOT NULL,
    "factor" "MarketFactor" NOT NULL,
    "profileField" TEXT,
    "candidateId" TEXT,
    "claim" TEXT NOT NULL,
    "value" DOUBLE PRECISION,
    "unit" TEXT,
    "sourceUrl" TEXT,
    "sourceTitle" TEXT,
    "retrievedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "confirmedById" TEXT,
    "confirmedByName" TEXT,
    "confirmedAt" TIMESTAMP(3),
    "runId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MarketEvidence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketProfile" (
    "id" TEXT NOT NULL,
    "countryId" TEXT NOT NULL,
    "cableOwners" TEXT,
    "targetBuyers" TEXT,
    "typeApproval" TEXT,
    "importRules" TEXT,
    "usdPayment" TEXT,
    "language" TEXT,
    "summary" TEXT,
    "proposed" JSONB,
    "updatedByName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MarketProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ResellerCandidate" (
    "id" TEXT NOT NULL,
    "countryId" TEXT NOT NULL,
    "companyName" TEXT NOT NULL,
    "website" TEXT,
    "domain" TEXT,
    "contactEmail" TEXT,
    "category" "CandidateCategory" NOT NULL DEFAULT 'OTHER',
    "sectors" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "fitSectors" DOUBLE PRECISION,
    "fitInstall" DOUBLE PRECISION,
    "fitFinance" DOUBLE PRECISION,
    "fitNetwork" DOUBLE PRECISION,
    "fitScore" DOUBLE PRECISION,
    "suggestedFit" JSONB,
    "profileSummary" TEXT,
    "introEmail" TEXT,
    "introSentAt" TIMESTAMP(3),
    "status" "CandidateStatus" NOT NULL DEFAULT 'FOUND',
    "resellerId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ResellerCandidate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ResearchRun" (
    "id" TEXT NOT NULL,
    "type" "ResearchRunType" NOT NULL,
    "countryId" TEXT,
    "candidateId" TEXT,
    "startedById" TEXT,
    "startedBy" TEXT,
    "status" "ResearchRunStatus" NOT NULL DEFAULT 'RUNNING',
    "progress" TEXT,
    "model" TEXT,
    "inputTokens" INTEGER NOT NULL DEFAULT 0,
    "outputTokens" INTEGER NOT NULL DEFAULT 0,
    "searches" INTEGER NOT NULL DEFAULT 0,
    "costZar" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "outcome" TEXT,
    "error" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "ResearchRun_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "MarketCountry_countryCode_key" ON "MarketCountry"("countryCode");

-- CreateIndex
CREATE INDEX "MarketEvidence_countryId_factor_idx" ON "MarketEvidence"("countryId", "factor");

-- CreateIndex
CREATE INDEX "MarketEvidence_candidateId_idx" ON "MarketEvidence"("candidateId");

-- CreateIndex
CREATE UNIQUE INDEX "MarketProfile_countryId_key" ON "MarketProfile"("countryId");

-- CreateIndex
CREATE INDEX "ResellerCandidate_countryId_idx" ON "ResellerCandidate"("countryId");

-- CreateIndex
CREATE INDEX "ResellerCandidate_domain_idx" ON "ResellerCandidate"("domain");

-- CreateIndex
CREATE INDEX "ResearchRun_countryId_startedAt_idx" ON "ResearchRun"("countryId", "startedAt");

-- CreateIndex
CREATE INDEX "ResearchRun_status_idx" ON "ResearchRun"("status");

-- AddForeignKey
ALTER TABLE "MarketEvidence" ADD CONSTRAINT "MarketEvidence_countryId_fkey" FOREIGN KEY ("countryId") REFERENCES "MarketCountry"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketEvidence" ADD CONSTRAINT "MarketEvidence_candidateId_fkey" FOREIGN KEY ("candidateId") REFERENCES "ResellerCandidate"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketEvidence" ADD CONSTRAINT "MarketEvidence_runId_fkey" FOREIGN KEY ("runId") REFERENCES "ResearchRun"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketProfile" ADD CONSTRAINT "MarketProfile_countryId_fkey" FOREIGN KEY ("countryId") REFERENCES "MarketCountry"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResellerCandidate" ADD CONSTRAINT "ResellerCandidate_countryId_fkey" FOREIGN KEY ("countryId") REFERENCES "MarketCountry"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResellerCandidate" ADD CONSTRAINT "ResellerCandidate_resellerId_fkey" FOREIGN KEY ("resellerId") REFERENCES "Reseller"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResearchRun" ADD CONSTRAINT "ResearchRun_countryId_fkey" FOREIGN KEY ("countryId") REFERENCES "MarketCountry"("id") ON DELETE CASCADE ON UPDATE CASCADE;
