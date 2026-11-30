-- Project Controller: a system role with every project and client permission, as admin holds
-- them, plus the plain employee's self-service (a person holds one role, so without it their own
-- leave, payslips and documents would break). No HR scope. Data only and idempotent: no schema
-- change, so the build running before this deploy is unaffected.
-- The scope list must match PROJECT_CONTROLLER_PERMISSIONS in lib/role-catalogue.ts (a test checks).

-- One per company. A company that already has a role by this name keeps that row (and still gets
-- the grants below).
INSERT INTO "roles" ("tenant_id", "id", "name", "display_name", "description", "is_system", "created_at", "updated_at")
SELECT t."id", gen_random_uuid()::text, 'project_controller', 'Project Controller',
       'Everything in Projects and Clients, like an admin, without HRMS.', true, now(), now()
FROM "tenants" t
ON CONFLICT ("tenant_id", "name") DO NOTHING;

-- Its grants, in every company. Scopes missing from "permissions" are added later by
-- `pnpm db:permissions`, which tops the same list up.
INSERT INTO "role_permissions" ("tenant_id", "role_id", "permission_id")
SELECT r."tenant_id", r."id", p."id"
FROM "roles" r
JOIN "permissions" p ON p."scope" IN (
    'dashboard:read',
    'attendance:read',
    'leave:read',
    'leave:write',
    'wfh:read',
    'wfh:write',
    'payroll:read',
    'document:read',
    'performance:read',
    'performance:write',
    'project:read',
    'project:view_all',
    'project:write',
    'project:delete',
    'client:read',
    'client:write'
)
WHERE r."name" = 'project_controller'
ON CONFLICT DO NOTHING;
