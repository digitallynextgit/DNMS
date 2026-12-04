-- Project cost: what the company earns from a project (rupees), entered by admins and HR on the
-- project's Overview. Profitability = earnings - total cost. Additive, nullable.
ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "earnings" DOUBLE PRECISION;
ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "earnings_updated_at" TIMESTAMP(3);
ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "earnings_updated_by_id" TEXT;
