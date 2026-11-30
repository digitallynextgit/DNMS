import { describe, expect, it } from "vitest"
import { SYSTEM_ROLES } from "@/lib/constants"
import { PROJECT_CONTROLLER_PERMISSIONS, ROLE_CATALOGUE } from "@/lib/role-catalogue"
import { PEOPLE_OPTIONS_MAX, peopleOptionsQuerySchema } from "../schemas/people-options.schema"
import { PEOPLE_OPTIONS_SCOPES, peopleSearchWhere } from "./people-options"

const mayList = (scopes: readonly string[]) => PEOPLE_OPTIONS_SCOPES.some((s) => scopes.includes(s))

describe("who may list colleagues for a picker", () => {
  it("a Project Controller, without the HR directory", () => {
    expect(mayList(PROJECT_CONTROLLER_PERMISSIONS)).toBe(true)
    expect(PROJECT_CONTROLLER_PERMISSIONS).not.toContain("employee:read")
  })

  it("HR, through employee:read", () => {
    expect(mayList(["employee:read"])).toBe(true)
  })

  it("not a plain employee", () => {
    const employee = ROLE_CATALOGUE.find((r) => r.name === SYSTEM_ROLES.EMPLOYEE)!.permissions
    expect(employee).not.toBe("ALL")
    expect(mayList(employee as readonly string[])).toBe(false)
  })
})

describe("people search", () => {
  it("matches everyone without words", () => {
    expect(peopleSearchWhere(undefined)).toEqual({})
    expect(peopleSearchWhere("   ")).toEqual({})
  })

  it("needs every word to match a name or code", () => {
    const where = peopleSearchWhere("  sachin   ku ")
    expect(where.AND).toHaveLength(2)
    expect(where).toEqual({
      AND: ["sachin", "ku"].map((word) => ({
        OR: [
          { firstName: { contains: word, mode: "insensitive" } },
          { lastName: { contains: word, mode: "insensitive" } },
          { employeeNo: { contains: word, mode: "insensitive" } },
        ],
      })),
    })
  })

  it("stops at five words", () => {
    expect(peopleSearchWhere("a b c d e f g").AND).toHaveLength(5)
  })
})

describe("people options query", () => {
  it("defaults to 20 and reads numbers from the query string", () => {
    expect(peopleOptionsQuerySchema.parse({})).toEqual({ limit: 20 })
    expect(peopleOptionsQuerySchema.parse({ limit: "50", search: " riya " })).toEqual({
      limit: 50,
      search: "riya",
    })
  })

  it("caps the list", () => {
    expect(peopleOptionsQuerySchema.parse({ limit: String(PEOPLE_OPTIONS_MAX) }).limit).toBe(
      PEOPLE_OPTIONS_MAX,
    )
    expect(peopleOptionsQuerySchema.safeParse({ limit: PEOPLE_OPTIONS_MAX + 1 }).success).toBe(
      false,
    )
    expect(peopleOptionsQuerySchema.safeParse({ limit: "0" }).success).toBe(false)
  })
})
