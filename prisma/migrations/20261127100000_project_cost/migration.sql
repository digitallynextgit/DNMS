-- Project cost: what an employee costs each project, from the hours they log against it.
--
-- Purely additive. Two new tables, nothing existing is altered, renamed or rewritten, so the
-- release can be rolled back by reverting the code and running rollback.sql in this folder.

CREATE TABLE IF NOT EXISTS "employee_hour_entries" (
    "tenant_id"     TEXT NOT NULL DEFAULT '0197d1ab-0000-7000-8000-000000000001',
    "id"            TEXT NOT NULL,
    "employee_id"   TEXT NOT NULL,
    "project_id"    TEXT,
    "worked_on"     DATE NOT NULL,
    "hours"         DOUBLE PRECISION NOT NULL,
    "note"          TEXT,
    "created_by_id" TEXT,
    "created_at"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at"    TIMESTAMP(3) NOT NULL,
    CONSTRAINT "employee_hour_entries_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "employee_hour_entries_employee_id_worked_on_project_id_key"
    ON "employee_hour_entries" ("employee_id", "worked_on", "project_id");
-- Postgres treats NULLs as distinct, so the unique index above cannot stop two no-project rows on
-- one day. This one does; the service relies on both.
CREATE UNIQUE INDEX IF NOT EXISTS "employee_hour_entries_adhoc_key"
    ON "employee_hour_entries" ("employee_id", "worked_on") WHERE "project_id" IS NULL;
CREATE INDEX IF NOT EXISTS "employee_hour_entries_employee_id_worked_on_idx"
    ON "employee_hour_entries" ("employee_id", "worked_on");
CREATE INDEX IF NOT EXISTS "employee_hour_entries_project_id_worked_on_idx"
    ON "employee_hour_entries" ("project_id", "worked_on");
CREATE INDEX IF NOT EXISTS "employee_hour_entries_tenant_id_idx"
    ON "employee_hour_entries" ("tenant_id");

CREATE TABLE IF NOT EXISTS "employee_week_costs" (
    "tenant_id"    TEXT NOT NULL DEFAULT '0197d1ab-0000-7000-8000-000000000001',
    "id"           TEXT NOT NULL,
    "employee_id"  TEXT NOT NULL,
    "week_start"   DATE NOT NULL,
    "project_id"   TEXT,
    "hours"        DOUBLE PRECISION NOT NULL,
    "weekly_cost"  DOUBLE PRECISION NOT NULL,
    "cost"         DOUBLE PRECISION NOT NULL,
    "locked_at"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "locked_by_id" TEXT,
    CONSTRAINT "employee_week_costs_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "employee_week_costs_employee_id_week_start_project_id_key"
    ON "employee_week_costs" ("employee_id", "week_start", "project_id");
CREATE UNIQUE INDEX IF NOT EXISTS "employee_week_costs_overhead_key"
    ON "employee_week_costs" ("employee_id", "week_start") WHERE "project_id" IS NULL;
CREATE INDEX IF NOT EXISTS "employee_week_costs_week_start_idx"
    ON "employee_week_costs" ("week_start");
CREATE INDEX IF NOT EXISTS "employee_week_costs_project_id_week_start_idx"
    ON "employee_week_costs" ("project_id", "week_start");
CREATE INDEX IF NOT EXISTS "employee_week_costs_tenant_id_idx"
    ON "employee_week_costs" ("tenant_id");

-- Foreign keys last, so a half-applied run leaves no dangling constraint. ON DELETE CASCADE from
-- the employee and the project; the author and the locker only go null.
DO $$ BEGIN
    ALTER TABLE "employee_hour_entries"
        ADD CONSTRAINT "employee_hour_entries_employee_id_fkey"
        FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    ALTER TABLE "employee_hour_entries"
        ADD CONSTRAINT "employee_hour_entries_project_id_fkey"
        FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    ALTER TABLE "employee_hour_entries"
        ADD CONSTRAINT "employee_hour_entries_created_by_id_fkey"
        FOREIGN KEY ("created_by_id") REFERENCES "employees"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    ALTER TABLE "employee_week_costs"
        ADD CONSTRAINT "employee_week_costs_employee_id_fkey"
        FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    ALTER TABLE "employee_week_costs"
        ADD CONSTRAINT "employee_week_costs_project_id_fkey"
        FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    ALTER TABLE "employee_week_costs"
        ADD CONSTRAINT "employee_week_costs_locked_by_id_fkey"
        FOREIGN KEY ("locked_by_id") REFERENCES "employees"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
