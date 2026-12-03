// The rules behind the Targets popup, PURE so the query, the popup and the tests read them alike:
// which tabs someone gets, which rows a goal shows, who may add numbers (mirroring the result route),
// what "not updated today" means, the badge, and each tab's view.

import { daysFromTo } from "@/lib/dates"
import { lastDayOf, type DayRange } from "@/lib/day-range"
import { compareProjectImportance } from "@/features/projects/lib/project-order"
import { SERVICE_CATALOGUE } from "@/features/projects/lib/project-services"
import { ordersError, ordersFromInput } from "@/features/projects/lib/goal-results"
import type { TargetPart, TargetProject, TargetScope, ViewerRole } from "../types"

// The day-range helpers moved to lib/day-range (Project cost uses them too); the popup's code
// still imports them from here.
export {
  RANGE_PRESETS,
  lastDayOf,
  monthOf,
  presetRange,
  rangeLabel,
  shiftDay,
  shiftMonthKey,
  type DayRange,
  type RangePresetKey,
} from "@/lib/day-range"

export const SCOPE_LABEL: Record<TargetScope, string> = {
  mine: "Mine",
  managed: "My projects",
  all: "All projects",
}

/** The order the tabs read in. */
const SCOPE_ORDER: readonly TargetScope[] = ["mine", "managed", "all"]

/**
 * The tabs someone gets. All: project:write or project:view_all. My projects: they account-manage a
 * project. Mine: they own a service or a goal somewhere.
 */
export function availableScopes(v: {
  seesAll: boolean
  leadsAny: boolean
  ownsAny: boolean
}): TargetScope[] {
  const has: Record<TargetScope, boolean> = {
    mine: v.ownsAny,
    managed: v.leadsAny,
    all: v.seesAll,
  }
  return SCOPE_ORDER.filter((s) => has[s])
}

/** Widest first: All projects, then My projects, then Mine. */
const DEFAULT_ORDER: readonly TargetScope[] = ["all", "managed", "mine"]

/**
 * The tab the popup opens on: the widest they have that holds a target this month, so leading a
 * quiet project doesn't open on an empty tab while their own parts sit in Mine. With none holding
 * one, simply the widest.
 */
export function defaultScope(
  scopes: readonly TargetScope[],
  hasTargets: (scope: TargetScope) => boolean = () => true,
): TargetScope | null {
  const offered = DEFAULT_ORDER.filter((s) => scopes.includes(s))
  return offered.find(hasTargets) ?? offered[0] ?? null
}

/** The Projects tab's order (listProjects' comparator, same inputs): status, priority, workload, name. */
export function orderProjects<
  T extends { name: string; status: string; priority: string; _count: { tasks: number } },
>(projects: readonly T[]): T[] {
  const rank = (p: T) => ({
    name: p.name,
    status: p.status,
    priority: p.priority,
    taskCount: p._count.tasks,
  })
  return [...projects].sort((a, b) => compareProjectImportance(rank(a), rank(b)))
}

/** After a month ends its owners have this long to add numbers; managers any time (goal-metrics.service). */
export const OWNER_GRACE_DAYS = 7

/** PRIMARY when they own the part or its service; SECONDARY when they cover the service. */
export function viewerRole(
  me: string,
  part: { ownerId: string | null; service: string | null },
  owners?: { employeeId: string; secondaryEmployeeId: string | null } | null,
): ViewerRole | null {
  if (part.ownerId === me) return "PRIMARY"
  if (part.service && owners) {
    if (owners.employeeId === me) return "PRIMARY"
    if (owners.secondaryEmployeeId === me) return "SECONDARY"
  }
  return null
}

export interface EntryRuleInput {
  /** May open the project at all: the result route's own guard (canAccessProject). */
  canAccess: boolean
  /** project:write or one of its Account Managers (canManageProject). */
  manager: boolean
  role: ViewerRole | null
  isActive: boolean
  metricLabel: string | null
  targetValue: number | null
  actualSource: string
  /** Sub-goals with a number, deactivated ones included: the route counts them all. */
  numberedChildren: number
  /** yyyy-MM-dd */
  periodEnd: string | null
  /** The server's UTC day, yyyy-MM-dd: the clock the grace rule runs on. */
  today: string
}

/**
 * Would POST /api/projects/[id]/goals/[goalId]/results take a number from them? Mirrors
 * mayEnterResults and addGoalResult, except the day itself, which the picker keeps in range.
 */
export function canEnterResults(x: EntryRuleInput): boolean {
  if (!x.canAccess) return false
  if (!x.manager && x.role === null) return false
  if (!x.isActive || !x.targetValue || !x.metricLabel) return false
  if (x.actualSource !== "MANUAL") return false
  if (x.numberedChildren > 0) return false
  if (!x.manager && x.periodEnd && daysFromTo(x.periodEnd, x.today) > OWNER_GRACE_DAYS) return false
  return true
}

interface GoalShape {
  isActive: boolean
  status: string
  metricLabel: string | null
  targetValue: number | null
  service: string | null
}

/** A main goal that belongs on the board: live, not discarded, with a number to reach. */
export function isLiveTarget(g: Omit<GoalShape, "service">): boolean {
  return (
    g.isActive &&
    g.status !== "DISCARDED" &&
    Boolean(g.metricLabel) &&
    g.targetValue !== null &&
    g.targetValue > 0
  )
}

/** A sub-goal that adds into its goal's number: live, not discarded, and counting something. */
export function isNumberedPart(c: Omit<GoalShape, "targetValue" | "service">): boolean {
  return c.isActive && c.status !== "DISCARDED" && Boolean(c.metricLabel)
}

const SERVICE_RANK = new Map<string, number>(SERVICE_CATALOGUE.map((s, i) => [s.code, i]))

/** Service parts in PROJECT_SERVICES order; parts without a known service after them, as stored. */
export function orderParts<T extends { service: string | null }>(parts: readonly T[]): T[] {
  const rank = (p: T) => (p.service ? (SERVICE_RANK.get(p.service) ?? Infinity) : Infinity)
  return parts
    .map((part, i) => ({ part, i }))
    .sort((a, b) => rank(a.part) - rank(b.part) || a.i - b.i)
    .map((x) => x.part)
}

/** A goal's rows: its numbered parts in service order, or the goal itself when it isn't split. */
export function partsOf<T extends GoalShape>(
  goal: T,
  children: readonly T[],
): { rows: T[]; split: boolean } {
  const parts = orderParts(children.filter(isNumberedPart))
  return parts.length > 0 ? { rows: parts, split: true } : { rows: [goal], split: false }
}

export interface WindowShape {
  /** yyyy-MM-dd */
  periodStart: string | null
  periodEnd: string | null
  targetDate: string | null
  /** ISO */
  createdAt: string
}

/**
 * The days a goal takes numbers for (goal-metrics.service resultWindow): its month, else from the day
 * it was made to its target date. No end without a target date.
 */
export function entryWindow(g: WindowShape): { from: string; to: string | null } {
  return { from: g.periodStart ?? g.createdAt.slice(0, 10), to: g.periodEnd ?? g.targetDate }
}

/** Filled in by hand, and the day is inside its window: a number is expected for that day. */
export function expectsEntryOn(g: WindowShape & { actualSource: string }, day: string): boolean {
  if (g.actualSource !== "MANUAL") return false
  const w = entryWindow(g)
  return w.from <= day && (w.to === null || day <= w.to)
}

export function hasEntryOn(results: readonly { recordedFor: string }[], day: string): boolean {
  return results.some((r) => r.recordedFor === day)
}

/** Everything entered for one day (two entries for the same day add up). */
export function sumOn(results: readonly { recordedFor: string; value: number }[], day: string) {
  return results.reduce((s, r) => (r.recordedFor === day ? s + r.value : s), 0)
}

/**
 * The days a Meta-read goal counts (loadMetaActuals): its window, never past today (UTC), and its
 * open end is today. Null when nothing is in it yet.
 */
export function metaRange(g: WindowShape, todayUtc: string): { from: string; to: string } | null {
  const w = entryWindow(g)
  const end = w.to ?? todayUtc
  const to = end < todayUtc ? end : todayUtc
  return to < w.from ? null : { from: w.from, to }
}

/** Purchases over a range of days, from a day -> purchases map. */
export function sumRange(
  daily: ReadonlyMap<string, number>,
  range: { from: string; to: string } | null,
): number {
  if (!range) return 0
  let total = 0
  for (const [day, n] of daily) if (day >= range.from && day <= range.to) total += n
  return total
}

/** The button's badge: rows on projects they account-manage that they may fill in, with nothing today. */
export function badgeCount(
  rows: readonly { managed: boolean; canEnter: boolean; missingToday: boolean }[],
): number {
  return rows.filter((r) => r.managed && r.canEnter && r.missingToday).length
}

/**
 * One tab's view. All: everything. My projects: the projects they account-manage. Mine: only their
 * own parts, under the goals and projects that hold them.
 */
export function projectsForScope(
  projects: readonly TargetProject[],
  scope: TargetScope,
): TargetProject[] {
  if (scope === "all") return [...projects]
  if (scope === "managed") return projects.filter((p) => p.managed)
  return projects.flatMap((p) => {
    const goals = p.goals.flatMap((g) => {
      const parts = g.parts.filter((x) => x.mine)
      return parts.length > 0 ? [{ ...g, parts }] : []
    })
    return goals.length > 0 ? [{ ...p, goals }] : []
  })
}

/** Under the number expected by today, and not yet reached. */
export function isBehind(
  p: Pick<TargetPart, "status" | "targetValue" | "actualValue" | "paceValue">,
): boolean {
  return (
    p.targetValue !== null &&
    p.status !== "DONE" &&
    p.paceValue !== null &&
    p.actualValue < p.paceValue
  )
}

/** The header chips: rows at or ahead of pace, rows behind it, rows with nothing for today. */
export function tallyParts(projects: readonly TargetProject[]): {
  onTrack: number
  behind: number
  missingToday: number
} {
  let onTrack = 0
  let behind = 0
  let missingToday = 0
  for (const p of projects) {
    for (const g of p.goals) {
      for (const part of g.parts) {
        if (part.targetValue !== null) {
          if (isBehind(part)) behind++
          else onTrack++
        }
        if (part.missingToday) missingToday++
      }
    }
  }
  return { onTrack, behind, missingToday }
}

/** A project's bar on the rail: the mean progress of its goals, or of their own parts on Mine. */
export function projectProgress(project: TargetProject, scope: TargetScope): number {
  const values =
    scope === "mine"
      ? project.goals.flatMap((g) => g.parts.map((p) => p.progress))
      : project.goals.map((g) => g.progress)
  if (values.length === 0) return 0
  return Math.round(values.reduce((s, v) => s + v, 0) / values.length)
}

/** The days "Update day" offers in a month: from its 1st up to today, never past its last day. */
export function entryDaysFor(month: string, today: string): { from: string; to: string } | null {
  const from = `${month}-01`
  if (today < from) return null
  const last = lastDayOf(month)
  return { from, to: today < last ? today : last }
}

/** Where the day picker starts: today when it is in range, else the last day offered. */
export function defaultEntryDay(
  days: { from: string; to: string } | null,
  today: string,
): string | null {
  if (!days) return null
  return today >= days.from && today <= days.to ? today : days.to
}

/** The longest range the popup will add up (about three years). */
export const MAX_RANGE_DAYS = 1100

/** A whole month as a range, cut at today while it is running: what the month arrows show. */
export function wholeMonthRange(month: string, today: string): DayRange {
  const from = `${month}-01`
  const last = lastDayOf(month)
  return { from, to: today >= from && today < last ? today : last }
}

/** Everything entered for the days in a range. */
export function sumBetween(
  results: readonly { recordedFor: string; value: number }[],
  range: DayRange,
): number {
  return results.reduce(
    (s, r) => (r.recordedFor >= range.from && r.recordedFor <= range.to ? s + r.value : s),
    0,
  )
}

/**
 * Matches a part with the same part in another month's edition of a repeating target, so a range
 * that crosses a month end adds both months' numbers. A goal that isn't split takes everything in its
 * series; a service part, that service; any other part, its title.
 */
export function seriesPartKey(
  seriesId: string,
  part: { self: boolean; service: string | null; title: string },
): string {
  if (part.self) return `${seriesId}|*`
  return part.service ? `${seriesId}|s:${part.service}` : `${seriesId}|t:${part.title}`
}

/** A typed number the result route will take: 0 or more, finite, under its cap. */
export function parseEntry(raw: string): number | null {
  const s = raw.trim()
  if (!s) return null
  const n = Number(s)
  return Number.isFinite(n) && n >= 0 && n <= 1_000_000_000 ? n : null
}

/** One "Update day" row as typed: nothing to send, what it sends, or why it can't. */
export type EntryCheck =
  | { kind: "empty" }
  | { kind: "ok"; value: number; orders: number | null }
  | { kind: "invalid"; error: string }

/** Units are what the row sends; orders are optional beside them, and never more than the units. */
export function checkEntry(units: string, orders: string): EntryCheck {
  const count = ordersFromInput(orders)
  if (units.trim() === "") {
    return count === null ? { kind: "empty" } : { kind: "invalid", error: "Enter the units too." }
  }
  const value = parseEntry(units)
  if (value === null) return { kind: "invalid", error: "Enter a number, 0 or more." }
  const problem = ordersError(count, value)
  return problem ? { kind: "invalid", error: problem } : { kind: "ok", value, orders: count }
}
