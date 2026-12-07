-- Reseller location for the Strategy network map.
ALTER TABLE "Reseller" ADD COLUMN "country" TEXT;
ALTER TABLE "Reseller" ADD COLUMN "city" TEXT;
ALTER TABLE "Reseller" ADD COLUMN "latitude" DOUBLE PRECISION;
ALTER TABLE "Reseller" ADD COLUMN "longitude" DOUBLE PRECISION;
