-- Project earnings history: every change, applying from the India day it was made, so earlier days
-- keep their figure on Project cost. Additive. Any figure already set becomes its project's first
-- change (effective from the day it was set, and covering earlier days as a first figure does).

CREATE TABLE IF NOT EXISTS "project_earnings_changes" (
    "tenant_id"      TEXT NOT NULL DEFAULT '0197d1ab-0000-7000-8000-000000000001',
    "id"             TEXT NOT NULL,
    "project_id"     TEXT NOT NULL,
    "earnings"       DOUBLE PRECISION,
    "previous"       DOUBLE PRECISION,
    "effective_from" DATE NOT NULL,
    "changed_by_id"  TEXT,
    "changed_at"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "project_earnings_changes_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "project_earnings_changes_project_id_effective_from_idx"
    ON "project_earnings_changes" ("project_id", "effective_from");
CREATE INDEX IF NOT EXISTS "project_earnings_changes_tenant_id_idx"
    ON "project_earnings_changes" ("tenant_id");

ALTER TABLE "project_earnings_changes"
    ADD CONSTRAINT "project_earnings_changes_project_id_fkey"
    FOREIGN KEY ("project_id") REFERENCES "projects" ("id") ON DELETE CASCADE ON UPDATE CASCADE;

INSERT INTO "project_earnings_changes"
    ("tenant_id", "id", "project_id", "earnings", "previous", "effective_from", "changed_by_id", "changed_at")
SELECT p."tenant_id", gen_random_uuid()::text, p."id", p."earnings", NULL,
       (COALESCE(p."earnings_updated_at", CURRENT_TIMESTAMP) + INTERVAL '5 hours 30 minutes')::date,
       p."earnings_updated_by_id", COALESCE(p."earnings_updated_at", CURRENT_TIMESTAMP)
  FROM "projects" p
 WHERE p."earnings" IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM "project_earnings_changes" c WHERE c."project_id" = p."id");
