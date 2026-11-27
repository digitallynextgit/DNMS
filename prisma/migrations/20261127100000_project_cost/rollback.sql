-- Undo 20261127100000_project_cost.
--
-- Prisma never runs this; apply it by hand only when the feature is being withdrawn:
--
--   psql "$DATABASE_URL" -f prisma/migrations/20261127100000_project_cost/rollback.sql
--   delete from _prisma_migrations where migration_name = '20261127100000_project_cost';
--
-- It drops ONLY the two tables this migration created. No other table was touched going in, so
-- nothing else has to be put back. Everything typed into the cost feature is lost - that is the
-- point of a rollback, so take a dump first if those hours are worth keeping:
--
--   pg_dump "$DATABASE_URL" -t employee_hour_entries -t employee_week_costs > cost-backup.sql

DROP TABLE IF EXISTS "employee_week_costs";
DROP TABLE IF EXISTS "employee_hour_entries";
