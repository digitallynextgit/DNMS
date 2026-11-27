-- Project Cost now reads the hours people already type into the HRS column of the My Work sheet,
-- so its own capture table is redundant and goes. Nothing else read or wrote it.
--
-- The table never reached production use: it was created four hours earlier in
-- 20261127100000_project_cost and only ever held demo-workspace rows. employee_week_costs, which
-- holds the locked-week snapshots, is untouched.
--
-- To undo, re-run the CREATE TABLE and index block from 20261127100000_project_cost/migration.sql;
-- the rows are not recoverable, which is why this waited until the table was known to be empty of
-- anything real.

DROP TABLE IF EXISTS "employee_hour_entries";
