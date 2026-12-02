-- Analytics > Growth review per project (the H2S weekly review sheet). Additive, so the live build
-- keeps working before the new code is deployed. Hand-written; apply with `npx prisma migrate deploy`.

CREATE TABLE IF NOT EXISTS "project_growth_reviews" (
    "tenant_id"     TEXT NOT NULL DEFAULT '0197d1ab-0000-7000-8000-000000000001',
    "id"            TEXT NOT NULL,
    "project_id"    TEXT NOT NULL,
    "previous_from" DATE,
    "previous_to"   DATE,
    "current_from"  DATE,
    "current_to"    DATE,
    "metric_keys"   TEXT[] DEFAULT ARRAY[]::TEXT[],
    "created_at"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at"    TIMESTAMP(3) NOT NULL,

    CONSTRAINT "project_growth_reviews_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "project_growth_reviews_project_id_key"
    ON "project_growth_reviews"("project_id");
CREATE INDEX IF NOT EXISTS "project_growth_reviews_tenant_id_idx"
    ON "project_growth_reviews"("tenant_id");

CREATE TABLE IF NOT EXISTS "project_growth_values" (
    "tenant_id"     TEXT NOT NULL DEFAULT '0197d1ab-0000-7000-8000-000000000001',
    "id"            TEXT NOT NULL,
    "project_id"    TEXT NOT NULL,
    "metric_key"    TEXT NOT NULL,
    "previous"      TEXT NOT NULL DEFAULT '',
    "current"       TEXT NOT NULL DEFAULT '',
    "updated_by_id" TEXT,
    "created_at"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at"    TIMESTAMP(3) NOT NULL,

    CONSTRAINT "project_growth_values_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "project_growth_values_project_id_metric_key_key"
    ON "project_growth_values"("project_id", "metric_key");
CREATE INDEX IF NOT EXISTS "project_growth_values_tenant_id_idx"
    ON "project_growth_values"("tenant_id");

ALTER TABLE "project_growth_reviews"
    ADD CONSTRAINT "project_growth_reviews_project_id_fkey"
    FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "project_growth_values"
    ADD CONSTRAINT "project_growth_values_project_id_fkey"
    FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "project_growth_values"
    ADD CONSTRAINT "project_growth_values_updated_by_id_fkey"
    FOREIGN KEY ("updated_by_id") REFERENCES "employees"("id") ON DELETE SET NULL ON UPDATE CASCADE;
