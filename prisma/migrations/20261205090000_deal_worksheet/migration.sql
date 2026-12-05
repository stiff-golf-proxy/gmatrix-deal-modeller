-- Deal worksheet: sizing drivers, dollar costs, margin pricing, services and payment milestones.
ALTER TABLE "DealScenario" ADD COLUMN "worksheet" JSONB;
ALTER TABLE "DealLine" ADD COLUMN "meta" JSONB;
