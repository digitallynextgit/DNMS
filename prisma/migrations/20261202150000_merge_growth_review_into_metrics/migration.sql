-- Analytics: the Growth review tab is merged into Metrics (now "Growth metrics"), which keeps every
-- week instead of two free-typed periods. Hand-written; apply with `npx prisma migrate deploy`.
--
-- 1. The Growth review's own tables go. They held no numbers anywhere when this was written
--    (checked on 2 Dec 2026: 0 reviews, 0 values), so nothing moves across.
DROP TABLE IF EXISTS "project_growth_values";
DROP TABLE IF EXISTS "project_growth_reviews";

-- 2. The PR row was renamed when the sheet gained a "Branded search impressions" row next to it.
--    Skipped for a project that somehow already has the new name, so no project gets two.
UPDATE "project_metrics" AS m
SET "name" = 'Branded search clicks', "updated_at" = CURRENT_TIMESTAMP
WHERE m."name" = 'Branded search lift'
  AND m."channel" = 'PR'
  AND NOT EXISTS (
    SELECT 1 FROM "project_metrics" AS o
    WHERE o."project_id" = m."project_id" AND o."name" = 'Branded search clicks'
  );
