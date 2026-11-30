import { describe, expect, it } from "vitest"
import { PERMISSION_DEFINITIONS, SYSTEM_ROLES } from "@/lib/constants"
import { PROJECT_CONTROLLER_PERMISSIONS, ROLE_CATALOGUE } from "@/lib/role-catalogue"
import {
  LEADERSHIP_SECTION_SCOPES,
  leadershipSections,
  seesLeadershipDashboard,
  type LeadershipSection,
} from "./leadership-access"

const ALL_SCOPES = PERMISSION_DEFINITIONS.map((d) => d.scope as string)
const holding = (scopes: readonly string[]) => (scope: string) => scopes.includes(scope)
const catalogueScopes = (name: string): readonly string[] => {
  const p = ROLE_CATALOGUE.find((r) => r.name === name)?.permissions ?? []
  return p === "ALL" ? ALL_SCOPES : p
}
const SECTIONS = Object.keys(LEADERSHIP_SECTION_SCOPES) as LeadershipSection[]

describe("who gets the leadership dashboard", () => {
  it("admins and Project Controllers", () => {
    expect(seesLeadershipDashboard([SYSTEM_ROLES.ADMIN])).toBe(true)
    expect(seesLeadershipDashboard([SYSTEM_ROLES.ADMIN_])).toBe(true)
    expect(seesLeadershipDashboard([SYSTEM_ROLES.PROJECT_CONTROLLER])).toBe(true)
    expect(seesLeadershipDashboard([SYSTEM_ROLES.EMPLOYEE, SYSTEM_ROLES.ADMIN])).toBe(true)
  })

  it("not HR, employees or custom roles, whatever they may do", () => {
    expect(seesLeadershipDashboard([SYSTEM_ROLES.HR_MANAGER])).toBe(false)
    expect(seesLeadershipDashboard([SYSTEM_ROLES.HR_EMPLOYEE])).toBe(false)
    expect(seesLeadershipDashboard([SYSTEM_ROLES.EMPLOYEE])).toBe(false)
    expect(seesLeadershipDashboard(["projects_admin"])).toBe(false)
    expect(seesLeadershipDashboard([])).toBe(false)
  })
})

describe("which HR parts of it they see", () => {
  it("everything for an admin, who holds every scope", () => {
    const see = leadershipSections(holding(ALL_SCOPES))
    expect(SECTIONS.filter((s) => !see[s])).toEqual([])
  })

  it("none for a Project Controller", () => {
    const see = leadershipSections(holding(PROJECT_CONTROLLER_PERMISSIONS))
    expect(SECTIONS.filter((s) => see[s])).toEqual([])
  })

  it("each part follows its own scope", () => {
    const see = leadershipSections(holding(catalogueScopes(SYSTEM_ROLES.HR_EMPLOYEE)))
    // hr_employee approves leave and WFH and reads people, hiring and exits, but runs no payroll
    // and does not edit attendance.
    expect(see).toEqual({
      attendance: false,
      leave: true,
      wfh: true,
      resignations: true,
      people: true,
      onboarding: true,
      hiring: true,
      payroll: false,
    })
  })

  it("guards every part with a real HR scope, never a project or client one", () => {
    const known = new Set<string>(ALL_SCOPES)
    for (const scope of Object.values(LEADERSHIP_SECTION_SCOPES)) {
      expect(known.has(scope)).toBe(true)
      expect(scope.startsWith("project:") || scope.startsWith("client:")).toBe(false)
    }
  })
})
