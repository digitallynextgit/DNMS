// The rules behind the Targets popup, PURE so the query, the popup and the tests read them alike:
// which tabs someone gets, which rows a goal shows, who may add numbers (mirroring the result route),
// what "not updated today" means, the badge, and each tab's view.

import { daysFromTo } from "@/lib/dates"
import { compareProjectImportance } from "@/features/projects/lib/project-order"
import { SERVICE_CATALOGUE } from "@/features/projects/lib/project-services"
import type { TargetPart, TargetProject, TargetScope, ViewerRole } from "../types"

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

/** "2026-12" + 1 -> "2027-01". */
export function shiftMonthKey(month: string, by: number): string {
  const [y, m] = month.split("-").map(Number)
  const total = (y ?? 0) * 12 + ((m ?? 1) - 1) + by
  const year = Math.floor(total / 12)
  const month0 = ((total % 12) + 12) % 12
  return `${String(year).padStart(4, "0")}-${String(month0 + 1).padStart(2, "0")}`
}

export const monthOf = (day: string): string => day.slice(0, 7)

/** "2026-02" -> "2026-02-28". */
export function lastDayOf(month: string): string {
  const [y, m] = month.split("-").map(Number)
  return new Date(Date.UTC(y ?? 1970, m ?? 1, 0)).toISOString().slice(0, 10)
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

/** A span of days, yyyy-MM-dd, both ends included. */
export interface DayRange {
  from: string
  to: string
}

/** The longest range the popup will add up (about three years). */
export const MAX_RANGE_DAYS = 1100

/** "2026-12-01" + -1 -> "2026-11-30". */
export function shiftDay(day: string, by: number): string {
  const d = new Date(`${day}T00:00:00.000Z`)
  d.setUTCDate(d.getUTCDate() + by)
  return d.toISOString().slice(0, 10)
}

export type RangePresetKey = "today" | "yesterday" | "last7" | "last30" | "month" | "lastMonth"

/** The quick picks beside the range calendar, in the order they read. */
export const RANGE_PRESETS: readonly { key: RangePresetKey; label: string }[] = [
  { key: "today", label: "Today" },
  { key: "yesterday", label: "Yesterday" },
  { key: "last7", label: "Last 7 days" },
  { key: "last30", label: "Last 30 days" },
  { key: "month", label: "This month" },
  { key: "lastMonth", label: "Last month" },
]

/** A quick pick's days, counted back from today (India). Never past today. */
export function presetRange(key: RangePresetKey, today: string): DayRange {
  switch (key) {
    case "today":
      return { from: today, to: today }
    case "yesterday": {
      const y = shiftDay(today, -1)
      return { from: y, to: y }
    }
    case "last7":
      return { from: shiftDay(today, -6), to: today }
    case "last30":
      return { from: shiftDay(today, -29), to: today }
    case "month":
      return { from: `${monthOf(today)}-01`, to: today }
    case "lastMonth": {
      const m = shiftMonthKey(monthOf(today), -1)
      return { from: `${m}-01`, to: lastDayOf(m) }
    }
  }
}

/** A whole month as a range, cut at today while it is running: what the month arrows show. */
export function wholeMonthRange(month: string, today: string): DayRange {
  const from = `${month}-01`
  const last = lastDayOf(month)
  return { from, to: today >= from && today < last ? today : last }
}

const MONTH_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
]

/** "2026-11-26" -> "26 Nov"; the year is added when it isn't `year`. */
function shortDay(day: string, year: string): string {
  const [y, m, d] = day.split("-")
  const label = `${Number(d)} ${MONTH_SHORT[Number(m) - 1] ?? ""}`
  return y === year ? label : `${label} ${y}`
}

/** What the range column is headed: "Today", "Yesterday", "26 Nov" or "26 Nov - 2 Dec". */
export function rangeLabel(range: DayRange, today: string): string {
  if (range.from === range.to) {
    if (range.from === today) return "Today"
    if (range.from === shiftDay(today, -1)) return "Yesterday"
  }
  const year = today.slice(0, 4)
  const from = shortDay(range.from, year)
  return range.from === range.to ? from : `${from} - ${shortDay(range.to, year)}`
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
