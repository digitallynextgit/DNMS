-- Services switched off on a project's Services card (a subset of "services"; empty = all active).
ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "inactive_services" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
