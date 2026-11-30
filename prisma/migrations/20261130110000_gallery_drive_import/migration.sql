-- Photo Gallery: import a Google Drive folder into a new album. The import and one row per photo
-- are the work queue the scheduler drains, so a restart mid-import just resumes.
--
-- Purely additive: two new tables, plus one nullable column on photos with a unique index on it
-- (existing rows are all NULL, which never collide). Re-runnable. Hand-written; apply with
-- `npx prisma migrate deploy`. rollback.sql in this folder undoes it.

ALTER TABLE "photos" ADD COLUMN IF NOT EXISTS "source_drive_file_id" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "photos_album_id_source_drive_file_id_key"
    ON "photos" ("album_id", "source_drive_file_id");

CREATE TABLE IF NOT EXISTS "gallery_imports" (
    "tenant_id"          TEXT NOT NULL DEFAULT '0197d1ab-0000-7000-8000-000000000001',
    "id"                 TEXT NOT NULL,
    "album_id"           TEXT NOT NULL,
    "source_url"         TEXT NOT NULL,
    "folder_id"          TEXT NOT NULL,
    "resource_key"       TEXT,
    "folder_name"        TEXT NOT NULL,
    "include_subfolders" BOOLEAN NOT NULL DEFAULT false,
    "status"             TEXT NOT NULL DEFAULT 'QUEUED',
    "total"              INTEGER NOT NULL DEFAULT 0,
    "imported"           INTEGER NOT NULL DEFAULT 0,
    "skipped"            INTEGER NOT NULL DEFAULT 0,
    "failed"             INTEGER NOT NULL DEFAULT 0,
    "unsupported"        INTEGER NOT NULL DEFAULT 0,
    "truncated"          BOOLEAN NOT NULL DEFAULT false,
    "error"              TEXT,
    "created_by_id"      TEXT,
    "created_at"         TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "started_at"         TIMESTAMP(3),
    "finished_at"        TIMESTAMP(3),
    CONSTRAINT "gallery_imports_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "gallery_imports_album_id_created_at_idx"
    ON "gallery_imports" ("album_id", "created_at");
CREATE INDEX IF NOT EXISTS "gallery_imports_status_idx" ON "gallery_imports" ("status");
CREATE INDEX IF NOT EXISTS "gallery_imports_tenant_id_idx" ON "gallery_imports" ("tenant_id");

CREATE TABLE IF NOT EXISTS "gallery_import_items" (
    "tenant_id"     TEXT NOT NULL DEFAULT '0197d1ab-0000-7000-8000-000000000001',
    "id"            TEXT NOT NULL,
    "import_id"     TEXT NOT NULL,
    "drive_file_id" TEXT NOT NULL,
    "resource_key"  TEXT,
    "name"          TEXT NOT NULL,
    "mime_type"     TEXT NOT NULL,
    "size"          INTEGER,
    "position"      INTEGER NOT NULL DEFAULT 0,
    "status"        TEXT NOT NULL DEFAULT 'PENDING',
    "error"         TEXT,
    "photo_id"      TEXT,
    "claimed_at"    TIMESTAMP(3),
    "attempts"      INTEGER NOT NULL DEFAULT 0,
    "created_at"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "gallery_import_items_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "gallery_import_items_import_id_drive_file_id_key"
    ON "gallery_import_items" ("import_id", "drive_file_id");
CREATE INDEX IF NOT EXISTS "gallery_import_items_import_id_status_position_idx"
    ON "gallery_import_items" ("import_id", "status", "position");
CREATE INDEX IF NOT EXISTS "gallery_import_items_status_claimed_at_idx"
    ON "gallery_import_items" ("status", "claimed_at");
CREATE INDEX IF NOT EXISTS "gallery_import_items_tenant_id_idx" ON "gallery_import_items" ("tenant_id");

-- Foreign keys last, so a half-applied run leaves no dangling constraint. The tenant ones are SQL
-- only: tenantId stays a plain scalar in the Prisma schema.
DO $$ BEGIN
    ALTER TABLE "gallery_imports" ADD CONSTRAINT "gallery_imports_album_id_fkey"
        FOREIGN KEY ("album_id") REFERENCES "photo_albums"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    ALTER TABLE "gallery_imports" ADD CONSTRAINT "gallery_imports_tenant_id_fkey"
        FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    ALTER TABLE "gallery_import_items" ADD CONSTRAINT "gallery_import_items_import_id_fkey"
        FOREIGN KEY ("import_id") REFERENCES "gallery_imports"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    ALTER TABLE "gallery_import_items" ADD CONSTRAINT "gallery_import_items_tenant_id_fkey"
        FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
