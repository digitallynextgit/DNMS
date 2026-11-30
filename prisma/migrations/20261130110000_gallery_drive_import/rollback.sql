-- Undo 20261130110000_gallery_drive_import.
--
-- Prisma never runs this; apply it by hand only when the feature is being withdrawn:
--
--   psql "$DATABASE_URL" -f prisma/migrations/20261130110000_gallery_drive_import/rollback.sql
--   delete from _prisma_migrations where migration_name = '20261130110000_gallery_drive_import';
--
-- It drops the two import tables (the import history is lost; imported photos stay in their
-- albums) and the photos column with its unique index. Revert the code first, or a running
-- import tick fails on the missing tables.

DROP TABLE IF EXISTS "gallery_import_items";
DROP TABLE IF EXISTS "gallery_imports";
DROP INDEX IF EXISTS "photos_album_id_source_drive_file_id_key";
ALTER TABLE "photos" DROP COLUMN IF EXISTS "source_drive_file_id";
