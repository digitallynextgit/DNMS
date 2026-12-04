-- Project cost > Fixed cost: each month's office running costs and the projects ticked as active,
-- which share them (per project hour = total / (projects x working days x 8)). Additive.

CREATE TABLE IF NOT EXISTS "fixed_cost_months" (
    "tenant_id"     TEXT NOT NULL DEFAULT '0197d1ab-0000-7000-8000-000000000001',
    "id"            TEXT NOT NULL,
    "month"         TEXT NOT NULL,
    "updated_by_id" TEXT,
    "created_at"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at"    TIMESTAMP(3) NOT NULL,

    CONSTRAINT "fixed_cost_months_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "fixed_cost_items" (
    "tenant_id"  TEXT NOT NULL DEFAULT '0197d1ab-0000-7000-8000-000000000001',
    "id"         TEXT NOT NULL,
    "month_id"   TEXT NOT NULL,
    "name"       TEXT NOT NULL,
    "amount"     DOUBLE PRECISION NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "fixed_cost_items_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "fixed_cost_projects" (
    "tenant_id"  TEXT NOT NULL DEFAULT '0197d1ab-0000-7000-8000-000000000001',
    "id"         TEXT NOT NULL,
    "month_id"   TEXT NOT NULL,
    "project_id" TEXT NOT NULL,

    CONSTRAINT "fixed_cost_projects_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "fixed_cost_months_tenant_id_month_key"
    ON "fixed_cost_months" ("tenant_id", "month");
CREATE INDEX IF NOT EXISTS "fixed_cost_months_tenant_id_idx" ON "fixed_cost_months" ("tenant_id");

CREATE INDEX IF NOT EXISTS "fixed_cost_items_month_id_idx" ON "fixed_cost_items" ("month_id");
CREATE INDEX IF NOT EXISTS "fixed_cost_items_tenant_id_idx" ON "fixed_cost_items" ("tenant_id");

CREATE UNIQUE INDEX IF NOT EXISTS "fixed_cost_projects_month_id_project_id_key"
    ON "fixed_cost_projects" ("month_id", "project_id");
CREATE INDEX IF NOT EXISTS "fixed_cost_projects_project_id_idx" ON "fixed_cost_projects" ("project_id");
CREATE INDEX IF NOT EXISTS "fixed_cost_projects_tenant_id_idx" ON "fixed_cost_projects" ("tenant_id");

ALTER TABLE "fixed_cost_items"
    ADD CONSTRAINT "fixed_cost_items_month_id_fkey"
    FOREIGN KEY ("month_id") REFERENCES "fixed_cost_months" ("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "fixed_cost_projects"
    ADD CONSTRAINT "fixed_cost_projects_month_id_fkey"
    FOREIGN KEY ("month_id") REFERENCES "fixed_cost_months" ("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "fixed_cost_projects"
    ADD CONSTRAINT "fixed_cost_projects_project_id_fkey"
    FOREIGN KEY ("project_id") REFERENCES "projects" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
