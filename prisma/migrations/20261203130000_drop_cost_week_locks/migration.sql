-- Project Cost no longer locks weeks: every figure is read live from the My Work sheet and today's
-- salary structures, so the snapshot table goes. Nothing else read or wrote it.
--
-- It held no rows in production when this was written (checked 3 Dec 2026), so nothing is lost.
-- Its indexes and foreign keys go with it. To undo, re-run the employee_week_costs part of
-- 20261127100000_project_cost/migration.sql (the CREATE TABLE, its indexes and its three keys).

DROP TABLE IF EXISTS "employee_week_costs";
