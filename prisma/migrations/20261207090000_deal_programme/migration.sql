-- Programme model: multi-stream opportunity data on a deal (lib/programme).
ALTER TABLE "Deal" ADD COLUMN "programme" JSONB;
