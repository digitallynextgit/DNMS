-- Undo 20261127150000_quiz_scorecard.
--
-- Prisma never runs this; apply it by hand only when the feature is being withdrawn:
--
--   psql "$DATABASE_URL" -f prisma/migrations/20261127150000_quiz_scorecard/rollback.sql
--   delete from _prisma_migrations where migration_name = '20261127150000_quiz_scorecard';
--
-- It drops ONLY the three tables this migration created; nothing else was touched going in. Every
-- quiz score is lost, so take a dump first if they are worth keeping:
--
--   pg_dump "$DATABASE_URL" -t quiz_scorecards -t quiz_scorecard_rounds \
--           -t quiz_scorecard_columns > quiz-backup.sql

DROP TABLE IF EXISTS "quiz_scorecard_rounds";
DROP TABLE IF EXISTS "quiz_scorecards";
DROP TABLE IF EXISTS "quiz_scorecard_columns";
