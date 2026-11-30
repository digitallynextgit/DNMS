import type { Prisma } from "@prisma/client"
import { PERMISSIONS } from "@/lib/constants"

// The colleague list behind the project, client, campaign and lead pickers (GET /api/people/options).
// It is not the directory: GET /api/employees and its HR fields stay with employee:read.

/** Any one of these: HR, or anyone who staffs projects and clients. */
export const PEOPLE_OPTIONS_SCOPES: readonly string[] = [
  PERMISSIONS.EMPLOYEE_READ,
  PERMISSIONS.PROJECT_WRITE,
  PERMISSIONS.PROJECT_VIEW_ALL,
  PERMISSIONS.CLIENT_WRITE,
]

/** More words than this is not a name. */
const MAX_WORDS = 5

/** "sachin ku": every word must match a first name, last name or employee code. */
export function peopleSearchWhere(search: string | undefined): Prisma.EmployeeWhereInput {
  const words = (search ?? "").trim().split(/\s+/).filter(Boolean).slice(0, MAX_WORDS)
  if (words.length === 0) return {}
  return {
    AND: words.map((word) => ({
      OR: [
        { firstName: { contains: word, mode: "insensitive" as const } },
        { lastName: { contains: word, mode: "insensitive" as const } },
        { employeeNo: { contains: word, mode: "insensitive" as const } },
      ],
    })),
  }
}
