"use client"

import { usePermissions } from "@/features/admin/hooks/use-permissions"
import { PERMISSIONS, SYSTEM_ROLES } from "@/lib/constants"

const MONEY_ROLES: string[] = [SYSTEM_ROLES.HR_MANAGER, SYSTEM_ROLES.ADMIN, SYSTEM_ROLES.ADMIN_]

/**
 * HR, payroll and admins: who sees money on Project cost, the Fixed cost tab and a project's
 * earnings. The same rule as the server's canSeeMoney, which refuses everyone else anyway.
 */
export function useCanSeeMoney(): { money: boolean; isLoading: boolean } {
  const { roles, can, isLoading } = usePermissions()
  return {
    money: roles.some((r) => MONEY_ROLES.includes(r)) || can(PERMISSIONS.PAYROLL_WRITE),
    isLoading,
  }
}
