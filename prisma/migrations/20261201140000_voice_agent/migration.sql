-- Voice agent: per-project settings, scripts, contacts and the call log (Project -> Voice Agent tab).
--
-- Purely additive. Four new tables and two enums, nothing existing is altered, so the release rolls
-- back by reverting the code and running rollback.sql in this folder.

DO $$ BEGIN
    CREATE TYPE "VoiceCallMode" AS ENUM ('TEST', 'REAL');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    CREATE TYPE "VoiceCallStatus" AS ENUM ('DIALING', 'IN_PROGRESS', 'COMPLETED', 'NO_ANSWER', 'BUSY', 'FAILED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "project_voice_agents" (
    "tenant_id"          TEXT NOT NULL DEFAULT '0197d1ab-0000-7000-8000-000000000001',
    "id"                 TEXT NOT NULL,
    "project_id"         TEXT NOT NULL,
    "enabled"            BOOLEAN NOT NULL DEFAULT false,
    "agent_name"         TEXT,
    "brand_name"         TEXT,
    "voice"              TEXT NOT NULL DEFAULT 'priya',
    "language"           TEXT NOT NULL DEFAULT 'en-IN',
    "disclose_ai"        BOOLEAN NOT NULL DEFAULT true,
    "call_window_start"  TEXT NOT NULL DEFAULT '10:00',
    "call_window_end"    TEXT NOT NULL DEFAULT '19:00',
    "call_days"          INTEGER[] DEFAULT ARRAY[1, 2, 3, 4, 5, 6]::INTEGER[],
    "max_call_minutes"   INTEGER NOT NULL DEFAULT 8,
    "ring_timeout_secs"  INTEGER NOT NULL DEFAULT 30,
    "max_real_attempts"  INTEGER NOT NULL DEFAULT 2,
    "test_numbers"       TEXT[] DEFAULT ARRAY[]::TEXT[],
    "real_calls_armed"   BOOLEAN NOT NULL DEFAULT false,
    "updated_by_id"      TEXT,
    "created_at"         TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at"         TIMESTAMP(3) NOT NULL,
    CONSTRAINT "project_voice_agents_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "project_voice_agents_project_id_key" ON "project_voice_agents" ("project_id");
CREATE INDEX IF NOT EXISTS "project_voice_agents_tenant_id_idx" ON "project_voice_agents" ("tenant_id");

CREATE TABLE IF NOT EXISTS "voice_scripts" (
    "tenant_id"      TEXT NOT NULL DEFAULT '0197d1ab-0000-7000-8000-000000000001',
    "id"             TEXT NOT NULL,
    "project_id"     TEXT NOT NULL,
    "name"           TEXT NOT NULL,
    "purpose"        TEXT NOT NULL DEFAULT 'CUSTOM',
    "language"       TEXT,
    "voice"          TEXT,
    "opening_line"   TEXT,
    "body"           TEXT NOT NULL,
    "outcomes"       TEXT[] DEFAULT ARRAY[]::TEXT[],
    "take_messages"  BOOLEAN NOT NULL DEFAULT false,
    "real_allowed"   BOOLEAN NOT NULL DEFAULT false,
    "is_active"      BOOLEAN NOT NULL DEFAULT true,
    "created_by_id"  TEXT,
    "created_at"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at"     TIMESTAMP(3) NOT NULL,
    CONSTRAINT "voice_scripts_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "voice_scripts_project_id_idx" ON "voice_scripts" ("project_id");
CREATE INDEX IF NOT EXISTS "voice_scripts_tenant_id_idx" ON "voice_scripts" ("tenant_id");

CREATE TABLE IF NOT EXISTS "voice_contacts" (
    "tenant_id"       TEXT NOT NULL DEFAULT '0197d1ab-0000-7000-8000-000000000001',
    "id"              TEXT NOT NULL,
    "project_id"      TEXT NOT NULL,
    "name"            TEXT NOT NULL,
    "phone"           TEXT NOT NULL,
    "tags"            TEXT[] DEFAULT ARRAY[]::TEXT[],
    "notes"           TEXT,
    "do_not_call"     BOOLEAN NOT NULL DEFAULT false,
    "do_not_call_at"  TIMESTAMP(3),
    "created_at"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at"      TIMESTAMP(3) NOT NULL,
    CONSTRAINT "voice_contacts_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "voice_contacts_project_id_phone_key" ON "voice_contacts" ("project_id", "phone");
CREATE INDEX IF NOT EXISTS "voice_contacts_tenant_id_idx" ON "voice_contacts" ("tenant_id");

CREATE TABLE IF NOT EXISTS "voice_calls" (
    "tenant_id"          TEXT NOT NULL DEFAULT '0197d1ab-0000-7000-8000-000000000001',
    "id"                 TEXT NOT NULL,
    "project_id"         TEXT NOT NULL,
    "script_id"          TEXT,
    "contact_id"         TEXT,
    "script_name"        TEXT NOT NULL,
    "name"               TEXT NOT NULL,
    "phone"              TEXT NOT NULL,
    "mode"               "VoiceCallMode" NOT NULL,
    "status"             "VoiceCallStatus" NOT NULL DEFAULT 'DIALING',
    "outcome"            TEXT,
    "summary"            TEXT,
    "message"            TEXT,
    "transcript"         TEXT,
    "duration_sec"       INTEGER,
    "error"              TEXT,
    "agent_ref"          TEXT,
    "result_token_hash"  TEXT,
    "placed_by_id"       TEXT,
    "connected_at"       TIMESTAMP(3),
    "ended_at"           TIMESTAMP(3),
    "created_at"         TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at"         TIMESTAMP(3) NOT NULL,
    CONSTRAINT "voice_calls_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "voice_calls_project_id_created_at_idx" ON "voice_calls" ("project_id", "created_at");
CREATE INDEX IF NOT EXISTS "voice_calls_project_id_phone_idx" ON "voice_calls" ("project_id", "phone");
CREATE INDEX IF NOT EXISTS "voice_calls_tenant_id_idx" ON "voice_calls" ("tenant_id");

-- Foreign keys last, so a half-applied run leaves no dangling constraint.
DO $$ BEGIN
    ALTER TABLE "project_voice_agents" ADD CONSTRAINT "project_voice_agents_project_id_fkey"
        FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    ALTER TABLE "voice_scripts" ADD CONSTRAINT "voice_scripts_project_id_fkey"
        FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    ALTER TABLE "voice_contacts" ADD CONSTRAINT "voice_contacts_project_id_fkey"
        FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    ALTER TABLE "voice_calls" ADD CONSTRAINT "voice_calls_project_id_fkey"
        FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    ALTER TABLE "voice_calls" ADD CONSTRAINT "voice_calls_script_id_fkey"
        FOREIGN KEY ("script_id") REFERENCES "voice_scripts"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    ALTER TABLE "voice_calls" ADD CONSTRAINT "voice_calls_contact_id_fkey"
        FOREIGN KEY ("contact_id") REFERENCES "voice_contacts"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    ALTER TABLE "voice_calls" ADD CONSTRAINT "voice_calls_placed_by_id_fkey"
        FOREIGN KEY ("placed_by_id") REFERENCES "employees"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
