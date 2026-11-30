import "server-only"

import type { Session } from "next-auth"
import { db } from "@/server/db"
import { VISIBLE_EMPLOYEE_FILTER } from "@/server/selects"
import { hasAnyPermission } from "@/lib/permissions"
import { ActionError, ok, runAction, type ActionResult } from "@/server/action-result"
import { PEOPLE_OPTIONS_SCOPES, peopleSearchWhere } from "../lib/people-options"
import { peopleOptionsQuerySchema } from "../schemas/people-options.schema"

/** A colleague as a picker shows them: never contact, pay, address or document details. */
export interface PersonOption {
  id: string
  firstName: string
  lastName: string
  employeeNo: string
  profilePhoto: string | null
  designation: { title: string } | null
}

/** Active colleagues by name or employee code, A to Z, for pickers outside HR. */
export async function listPeopleOptions(
  input: unknown,
  session: Session,
): Promise<ActionResult<PersonOption[]>> {
  return runAction(async () => {
    if (!hasAnyPermission(session, [...PEOPLE_OPTIONS_SCOPES])) {
      throw new ActionError("Forbidden: insufficient permissions", 403)
    }
    const q = peopleOptionsQuerySchema.parse(input)

    const people = await db.employee.findMany({
      // Deactivated people can't be picked; the silent admin_ account is never listed.
      where: { isActive: true, ...VISIBLE_EMPLOYEE_FILTER, ...peopleSearchWhere(q.search) },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        employeeNo: true,
        profilePhoto: true,
        designation: { select: { title: true } },
      },
      orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
      take: q.limit,
    })
    return ok(people)
  })
}
