import "server-only"

import type { Session } from "next-auth"
import { PERMISSIONS, SYSTEM_ROLES } from "@/lib/constants"
import { hasPermission } from "@/lib/permissions"

const HR_ROLES: string[] = [SYSTEM_ROLES.HR_MANAGER, SYSTEM_ROLES.ADMIN, SYSTEM_ROLES.ADMIN_]
const ADMIN_ROLES: string[] = [SYSTEM_ROLES.ADMIN, SYSTEM_ROLES.ADMIN_]

const hasRole = (session: Session, roles: readonly string[]) =>
  (session.user.roles ?? []).some((r) => roles.includes(r))

/**
 * Money is the sensitive half. Salary figures and the fixed cost reach HR and payroll only; a
 * manager sees the hours their people allocated and nothing in rupees.
 */
export function canSeeMoney(session: Session): boolean {
  return hasRole(session, HR_ROLES) || hasPermission(session, PERMISSIONS.PAYROLL_WRITE)
}

/** Fixed cost (the rows, the active projects) is changed by admins only; HR and payroll look. */
export function canEditFixedCost(session: Session): boolean {
  return hasRole(session, ADMIN_ROLES)
}
