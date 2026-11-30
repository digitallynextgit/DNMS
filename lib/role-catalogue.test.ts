import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { describe, expect, it } from "vitest"
import { HIDDEN_ROLES, PERMISSION_DEFINITIONS, ROLE_LABELS, SYSTEM_ROLES } from "./constants"
import { PROJECT_CONTROLLER_PERMISSIONS, ROLE_CATALOGUE } from "./role-catalogue"

const role = (name: string) => {
  const found = ROLE_CATALOGUE.find((r) => r.name === name)
  if (!found) throw new Error(`no catalogue role "${name}"`)
  return found
}
const scopesOf = (name: string): string[] => {
  const p = role(name).permissions
  return p === "ALL" ? PERMISSION_DEFINITIONS.map((d) => d.scope) : [...p]
}

const PROJECT_AND_CLIENT = [
  "project:read",
  "project:view_all",
  "project:write",
  "project:delete",
  "client:read",
  "client:write",
]

// The HRMS and admin scopes a Project Controller must never hold. dashboard:read is not here: it
// is in every employee's self-service set, which the role has to include.
const HR_AND_ADMIN = [
  "employee:read",
  "employee:write",
  "employee:delete",
  "attendance:write",
  "holiday:write",
  "leave:approve",
  "leave:policy",
  "wfh:approve",
  "payroll:write",
  "payroll:process",
  "performance:review",
  "recruitment:read",
  "recruitment:write",
  "resignation:read",
  "resignation:approve",
  "onboarding:read",
  "onboarding:write",
  "exit:read",
  "exit:write",
  "document:write",
  "document:delete",
  "analytics:read",
  "role:read",
  "role:write",
  "audit:read",
  "email_template:read",
  "email_template:write",
  "settings:write",
  "announcement:write",
  "gallery:write",
]

const MIGRATION = fileURLToPath(
  new URL(
    "../prisma/migrations/20261130100000_project_controller_role/migration.sql",
    import.meta.url,
  ),
)

describe("Project Controller role", () => {
  const pc = role(SYSTEM_ROLES.PROJECT_CONTROLLER)
  const grants = scopesOf(SYSTEM_ROLES.PROJECT_CONTROLLER)

  it("is a visible system role with a label", () => {
    expect(pc.isSystem).toBe(true)
    expect(pc.displayName).toBe("Project Controller")
    expect(ROLE_LABELS[SYSTEM_ROLES.PROJECT_CONTROLLER]).toBe("Project Controller")
    expect(HIDDEN_ROLES as readonly string[]).not.toContain(SYSTEM_ROLES.PROJECT_CONTROLLER)
  })

  it("keeps every self-service scope of the employee role", () => {
    const missing = scopesOf(SYSTEM_ROLES.EMPLOYEE).filter((s) => !grants.includes(s))
    expect(missing).toEqual([])
  })

  it("has every project and client scope", () => {
    expect(PROJECT_AND_CLIENT.filter((s) => !grants.includes(s))).toEqual([])
  })

  it("has no HRMS or admin scope", () => {
    expect(grants.filter((s) => HR_AND_ADMIN.includes(s))).toEqual([])
  })

  it("is exactly employee self-service plus projects and clients", () => {
    const expected = new Set([...scopesOf(SYSTEM_ROLES.EMPLOYEE), ...PROJECT_AND_CLIENT])
    expect([...grants].sort()).toEqual([...expected].sort())
    expect(new Set(grants).size).toBe(grants.length)
  })

  it("only grants scopes that exist", () => {
    const known = new Set<string>(PERMISSION_DEFINITIONS.map((d) => d.scope))
    expect(grants.filter((s) => !known.has(s))).toEqual([])
  })

  it("is what the migration creates in every company", () => {
    const sql = readFileSync(MIGRATION, "utf8")
    const list = sql.match(/"scope" IN \(([^)]*)\)/)?.[1] ?? ""
    const migrated = [...list.matchAll(/'([a-z_]+:[a-z_]+)'/g)].map((m) => m[1])
    expect([...migrated].sort()).toEqual([...PROJECT_CONTROLLER_PERMISSIONS].sort())
    expect(sql).toContain(`'${pc.name}', '${pc.displayName}'`)
    expect(sql).toContain(`'${pc.description}'`)
  })
})
