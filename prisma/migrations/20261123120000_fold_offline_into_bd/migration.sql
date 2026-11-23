-- Offline Marketing (OFF) is no longer its own service: BD/Offline covers both. Everything that
-- held the OFF code moves to BD. Offline calendars keep their own names, now under BD/Offline.

UPDATE "projects"
SET "services" = ARRAY(SELECT DISTINCT unnest(array_replace("services", 'OFF', 'BD')))
WHERE 'OFF' = ANY("services");

-- A project that owned both keeps the BD owner; the OFF row would collide on (project, service).
DELETE FROM "project_service_owners" o
WHERE o."service" = 'OFF'
  AND EXISTS (
    SELECT 1 FROM "project_service_owners" b
    WHERE b."project_id" = o."project_id" AND b."service" = 'BD'
  );

UPDATE "project_service_owners" SET "service" = 'BD' WHERE "service" = 'OFF';

UPDATE "project_workbooks" SET "service" = 'BD' WHERE "service" = 'OFF';

UPDATE "planner_campaigns"
SET "services" = ARRAY(SELECT DISTINCT unnest(array_replace("services", 'OFF', 'BD')))
WHERE 'OFF' = ANY("services");

UPDATE "project_goals" SET "service" = 'BD' WHERE "service" = 'OFF';
