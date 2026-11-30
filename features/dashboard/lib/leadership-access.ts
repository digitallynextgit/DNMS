import { PERMISSIONS, SYSTEM_ROLES } from "@/lib/constants"

// Who gets the leadership dashboard, and which of its HR parts they see. Pure: the page, the
// API route, the client and the AI connector all decide the same way.

/** Whose home page is the company view. By role, not permission: hr_manager keeps their own. */
export const LEADERSHIP_DASHBOARD_ROLES: readonly string[] = [
  SYSTEM_ROLES.ADMIN_,
  SYSTEM_ROLES.ADMIN,
  SYSTEM_ROLES.PROJECT_CONTROLLER,
]

export function seesLeadershipDashboard(roles: readonly string[]): boolean {
  return roles.some((r) => LEADERSHIP_DASHBOARD_ROLES.includes(r))
}

/**
 * Each HR part of the dashboard and the scope that guards its own module. Without it the part is
 * neither read nor sent, so a Project Controller gets only the project panels. Admin holds them all.
 */
export const LEADERSHIP_SECTION_SCOPES = {
  /** In today, not in yet, half day: the attendance directory. */
  attendance: PERMISSIONS.ATTENDANCE_WRITE,
  /** Away today (with the headcount) and leave waiting for a decision. */
  leave: PERMISSIONS.LEAVE_APPROVE,
  /** Working from home today and WFH waiting for a decision. */
  wfh: PERMISSIONS.WFH_APPROVE,
  /** Resignations waiting and people serving notice. */
  resignations: PERMISSIONS.RESIGNATION_READ,
  /** Joiners this month and today's birthdays: the employee directory. */
  people: PERMISSIONS.EMPLOYEE_READ,
  onboarding: PERMISSIONS.ONBOARDING_READ,
  /** Open jobs and this month's applicants. */
  hiring: PERMISSIONS.RECRUITMENT_READ,
  payroll: PERMISSIONS.PAYROLL_WRITE,
} as const

export type LeadershipSection = keyof typeof LEADERSHIP_SECTION_SCOPES

export type LeadershipSections = Record<LeadershipSection, boolean>

/** Which HR parts this viewer may see; `can` is their permission check (admin_ passes all). */
export function leadershipSections(can: (scope: string) => boolean): LeadershipSections {
  const out = {} as LeadershipSections
  for (const [section, scope] of Object.entries(LEADERSHIP_SECTION_SCOPES)) {
    out[section as LeadershipSection] = can(scope)
  }
  return out
}
