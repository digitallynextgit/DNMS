// The Targets popup's data: each project's monthly targets, their service parts, and the numbers
// entered day by day. Names follow the Goals tab's GoalNode (actualValue, paceValue, progress).

import type { GoalVerdict } from "@/features/projects/lib/goal-accountability"
import type { GoalActualSource, GoalStatusValue } from "@/features/projects/lib/goal-derivation"

/** Mine: the parts they own. Managed: projects they account-manage. All: every project. */
export type TargetScope = "mine" | "managed" | "all"

/** PRIMARY: owns the part, or its service. SECONDARY: the service's always-on secondary owner. */
export type ViewerRole = "PRIMARY" | "SECONDARY"

export interface TargetPerson {
  id: string
  firstName: string
  lastName: string
  photo: string | null
}

/** One number entered against a part, or one day of Meta purchases on a part that reads Meta. */
export interface TargetResult {
  id: string
  /** yyyy-MM-dd: the day the number is for. */
  recordedFor: string
  /** Units: what the goal counts. */
  value: number
  /** The orders those units came in (a trio pack = 3 units, 1 order). Null: not given, or Meta. */
  orders: number | null
  note: string | null
  /** Who typed it in; "Meta Ads" for a synced day. */
  enteredByName: string | null
  /** ISO. Null for a Meta day. */
  createdAt: string | null
}

/** A row of a goal's parts table: one service's share, or the goal itself when it is not split. */
export interface TargetPart {
  /** The goal its numbers are posted to. */
  id: string
  /** The goal itself (not split by service). */
  self: boolean
  service: string | null
  title: string
  /** Null: nobody is named, so the account manager answers for it. */
  owner: TargetPerson | null
  viewerRole: ViewerRole | null
  /** Shown on the viewer's Mine tab. */
  mine: boolean
  metricLabel: string | null
  /** Target units. */
  targetValue: number | null
  /** Achieved units. */
  actualValue: number
  /** The orders the achieved units came in. Null when no entry gave orders (and on Meta parts). */
  ordersValue: number | null
  /** Where it should be by today at a steady rate. */
  paceValue: number | null
  /** 0-100, the Goals tab's own figure. */
  progress: number
  status: GoalStatusValue
  verdict: GoalVerdict | null
  actualSource: GoalActualSource
  /** Entered for today (India). */
  todayValue: number
  /**
   * Entered for the days in the response's range. A repeating target also counts its other months'
   * editions for days outside this month.
   */
  rangeValue: number
  /** yyyy-MM-dd of the newest number. */
  lastResultOn: string | null
  /** ISO: when the newest number was typed in. */
  lastResultAt: string | null
  /** The viewer may add numbers to it: the result route would accept them. */
  canEnter: boolean
  /** Filled by hand, open today, and nothing entered for today yet. */
  missingToday: boolean
  /** The day-by-day log, newest day first. */
  results: TargetResult[]
}

/** A main goal with a number, for one month. */
export interface TargetGoal {
  id: string
  title: string
  metricLabel: string
  /** Target units. */
  targetValue: number
  /** Achieved units. */
  actualValue: number
  /** Its parts' orders added up. Null when none of them has any. */
  ordersValue: number | null
  paceValue: number | null
  progress: number
  status: GoalStatusValue
  /** Behind the calendar without anyone having flagged it. */
  slipping: boolean
  verdict: GoalVerdict | null
  actualSource: GoalActualSource
  /** A monthly edition of a repeating goal. */
  recurring: boolean
  periodStart: string | null
  periodEnd: string | null
  targetDate: string | null
  /** Everything entered for today across its parts. */
  todayValue: number
  /** Everything entered for the range across its parts. */
  rangeValue: number
  /** Split by service. False: the goal takes its numbers itself. */
  split: boolean
  /** The month closed more than a week ago: only managers can still add numbers. */
  closedForOwners: boolean
  parts: TargetPart[]
}

export interface TargetProject {
  id: string
  name: string
  code: string
  slug: string | null
  /** The project's Goals tab, on this month. */
  goalsHref: string
  /** The viewer is one of its Account Managers. */
  managed: boolean
  /** The primary Account Manager. */
  accountManager: TargetPerson | null
  goals: TargetGoal[]
}

/** GET /api/goals/targets?month=YYYY-MM&from=yyyy-MM-dd&to=yyyy-MM-dd */
export interface TargetsResponse {
  /** "2026-12" */
  month: string
  /** Today in India, yyyy-MM-dd. */
  today: string
  /** The days rangeValue adds up, yyyy-MM-dd, both ends included. Today when none was asked for. */
  range: { from: string; to: string }
  /** The days a number can be entered for in this month. Null before the month starts. */
  entryDays: { from: string; to: string } | null
  scopes: TargetScope[]
  defaultScope: TargetScope | null
  /** In the Projects tab's order. */
  projects: TargetProject[]
}

/** GET /api/goals/targets?summary=1, for the floating button. */
export interface TargetsSummary {
  /** They have a target this month in some scope, or can see every project. */
  visible: boolean
  /** Parts on projects they account-manage that they may fill in and that have nothing for today. */
  badge: number
}
