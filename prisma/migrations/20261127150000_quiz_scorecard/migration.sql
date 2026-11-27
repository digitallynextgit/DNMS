-- Quiz scorecard: a recurring quiz scored 1-5 per column, one round per quiz period.
--
-- Purely additive. Three new tables, nothing existing is altered, so the release rolls back by
-- reverting the code and running rollback.sql in this folder.

CREATE TABLE IF NOT EXISTS "quiz_scorecards" (
    "tenant_id"     TEXT NOT NULL DEFAULT '0197d1ab-0000-7000-8000-000000000001',
    "id"            TEXT NOT NULL,
    "employee_id"   TEXT NOT NULL,
    "created_by_id" TEXT,
    "created_at"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at"    TIMESTAMP(3) NOT NULL,
    CONSTRAINT "quiz_scorecards_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "quiz_scorecards_employee_id_key" ON "quiz_scorecards" ("employee_id");
CREATE INDEX IF NOT EXISTS "quiz_scorecards_tenant_id_idx" ON "quiz_scorecards" ("tenant_id");

CREATE TABLE IF NOT EXISTS "quiz_scorecard_rounds" (
    "tenant_id"     TEXT NOT NULL DEFAULT '0197d1ab-0000-7000-8000-000000000001',
    "id"            TEXT NOT NULL,
    "scorecard_id"  TEXT NOT NULL,
    "round_number"  INTEGER NOT NULL,
    "start_date"    DATE NOT NULL,
    "end_date"      DATE NOT NULL,
    "columns"       JSONB NOT NULL,
    "scores"        JSONB,
    "note"          TEXT,
    "scored_by_id"  TEXT,
    "scored_at"     TIMESTAMP(3),
    "created_at"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at"    TIMESTAMP(3) NOT NULL,
    CONSTRAINT "quiz_scorecard_rounds_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "quiz_scorecard_rounds_scorecard_id_round_number_key"
    ON "quiz_scorecard_rounds" ("scorecard_id", "round_number");
CREATE INDEX IF NOT EXISTS "quiz_scorecard_rounds_start_date_idx" ON "quiz_scorecard_rounds" ("start_date");
CREATE INDEX IF NOT EXISTS "quiz_scorecard_rounds_tenant_id_idx" ON "quiz_scorecard_rounds" ("tenant_id");

CREATE TABLE IF NOT EXISTS "quiz_scorecard_columns" (
    "tenant_id"     TEXT NOT NULL DEFAULT '0197d1ab-0000-7000-8000-000000000001',
    "id"            TEXT NOT NULL,
    "key"           TEXT NOT NULL,
    "label"         TEXT NOT NULL,
    "display_order" INTEGER NOT NULL DEFAULT 0,
    "is_active"     BOOLEAN NOT NULL DEFAULT true,
    "created_at"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at"    TIMESTAMP(3) NOT NULL,
    CONSTRAINT "quiz_scorecard_columns_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "quiz_scorecard_columns_tenant_id_key_key"
    ON "quiz_scorecard_columns" ("tenant_id", "key");
CREATE INDEX IF NOT EXISTS "quiz_scorecard_columns_tenant_id_idx" ON "quiz_scorecard_columns" ("tenant_id");

-- Foreign keys last, so a half-applied run leaves no dangling constraint.
DO $$ BEGIN
    ALTER TABLE "quiz_scorecards" ADD CONSTRAINT "quiz_scorecards_employee_id_fkey"
        FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    ALTER TABLE "quiz_scorecard_rounds" ADD CONSTRAINT "quiz_scorecard_rounds_scorecard_id_fkey"
        FOREIGN KEY ("scorecard_id") REFERENCES "quiz_scorecards"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    ALTER TABLE "quiz_scorecard_rounds" ADD CONSTRAINT "quiz_scorecard_rounds_scored_by_id_fkey"
        FOREIGN KEY ("scored_by_id") REFERENCES "employees"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
