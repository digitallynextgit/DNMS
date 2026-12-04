// What a person costs each project, from the hours they logged against it.
//
// The rule everywhere below: a week's pay is split across projects by each project's SHARE of that
// week's logged hours. Hours on no project are overhead and are never charged to a project, so the
// shares are taken over project hours only.

/** Hours typed for one person, one day, one project (null = no project). */
export interface HourEntry {
  projectId: string | null
  hours: number
}

/** The pay components a cost is built from - the fields of a SalaryStructure that cost money. */
export interface SalaryParts {
  basicSalary: number
  hra: number
  conveyance: number
  medicalAllowance: number
  telephoneAllowance: number
  otherAllowances: number
  /** The employer's own contributions: real cost to the company, not a deduction from the person. */
  pfEmployer: number
  esi: number
}

/** What the company pays out for this person in a month, employer contributions included. */
export function monthlyCost(s: SalaryParts): number {
  return round2(
    s.basicSalary +
      s.hra +
      s.conveyance +
      s.medicalAllowance +
      s.telephoneAllowance +
      s.otherAllowances +
      s.pfEmployer +
      s.esi,
  )
}

/**
 * A week's share of the monthly cost. Twelve months over 52 weeks, not "divide by four": four would
 * overstate every week by about 8% and the error compounds over a quarter.
 */
export function weeklyCost(monthly: number): number {
  return round2((monthly * 12) / 52)
}

/** Unpaid days do not cost anything, so they come off the week before it is split. */
export function weeklyCostAfterLop(monthly: number, lopDaysInWeek = 0): number {
  const full = weeklyCost(monthly)
  if (lopDaysInWeek <= 0) return full
  // Against a 5-day working week; more than five unpaid days in a week costs nothing, never less.
  const paidShare = Math.max(0, (5 - lopDaysInWeek) / 5)
  return round2(full * paidShare)
}

export interface ProjectShare {
  projectId: string | null
  hours: number
  /** Share of the week's PROJECT hours, 0-1. The overhead row is always 0. */
  share: number
  cost: number
}

export interface WeekSplit {
  projectHours: number
  /** Hours on no project. Overhead: counted and shown, never charged to a project. */
  overheadHours: number
  totalHours: number
  weeklyCost: number
  /** The money that reached projects. */
  allocated: number
  /** The rest: overhead hours, and a week with hours on nothing at all. */
  unallocated: number
  rows: ProjectShare[]
}

/**
 * Split one person's week across the projects they worked on.
 *
 * A week with no project hours allocates nothing - the whole cost stays unallocated rather than
 * being spread over projects that got none of their time.
 */
export function splitWeek(entries: readonly HourEntry[], cost: number): WeekSplit {
  const byProject = new Map<string, number>()
  let overheadHours = 0

  for (const e of entries) {
    if (!(e.hours > 0)) continue
    if (e.projectId === null) overheadHours += e.hours
    else byProject.set(e.projectId, (byProject.get(e.projectId) ?? 0) + e.hours)
  }

  const projectHours = [...byProject.values()].reduce((a, b) => a + b, 0)
  const rows: ProjectShare[] = []

  // Largest first, so the rounding remainder lands on the biggest row where it is least visible.
  const ordered = [...byProject.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))

  let allocated = 0
  ordered.forEach(([projectId, hours], i) => {
    const share = projectHours > 0 ? hours / projectHours : 0
    // The last row takes what is left, so the rows always sum to the money exactly.
    const money = i === ordered.length - 1 ? round2(cost - allocated) : round2(cost * share)
    allocated = round2(allocated + money)
    rows.push({ projectId, hours: round2(hours), share, cost: money })
  })

  if (overheadHours > 0) {
    rows.push({ projectId: null, hours: round2(overheadHours), share: 0, cost: 0 })
  }

  return {
    projectHours: round2(projectHours),
    overheadHours: round2(overheadHours),
    totalHours: round2(projectHours + overheadHours),
    weeklyCost: round2(cost),
    allocated: round2(allocated),
    unallocated: round2(cost - allocated),
    rows,
  }
}

// ── Any span of days ────────────────────────────────────────────────────────────────────────────
// A week's pay is split across its projects by that week's hours, exactly as above. A range then
// takes, from each week it touches, the hours logged on its own days at that week's rate. A week
// with no hours at all is taken by working days instead (idleWeek). Either way the days of a week
// add up to the week, and the weeks of a month to the month: every view agrees.

const DAY_MS = 86_400_000

const dayOf = (iso: string) => Date.parse(`${iso}T00:00:00.000Z`)
const isoAt = (ms: number) => new Date(ms).toISOString().slice(0, 10)

/** The Monday of the week a day falls in. */
export function mondayOf(day: string): string {
  const ms = dayOf(day)
  const back = (new Date(ms).getUTCDay() + 6) % 7 // Sunday steps back six days
  return isoAt(ms - back * DAY_MS)
}

/** One week's part of a range. `whole` when the range covers all seven days of it. */
export interface WeekSlice {
  weekStart: string
  from: string
  to: string
  whole: boolean
}

/** The weeks a range touches, each cut to the range's own days. */
export function weekSlices(from: string, to: string): WeekSlice[] {
  const out: WeekSlice[] = []
  for (let monday = mondayOf(from); monday <= to; monday = isoAt(dayOf(monday) + 7 * DAY_MS)) {
    const sunday = isoAt(dayOf(monday) + 6 * DAY_MS)
    const a = from > monday ? from : monday
    const b = to < sunday ? to : sunday
    out.push({ weekStart: monday, from: a, to: b, whole: a === monday && b === sunday })
  }
  return out
}

/** A span of days, both ends included. A null end is open: employed since always, or still here. */
export interface OpenSpan {
  from: string | null
  to: string | null
}

const OPEN: OpenSpan = { from: null, to: null }

/** Monday-to-Friday days from `from` to `to` that also fall inside `within`. */
export function workdays(from: string, to: string, within: OpenSpan = OPEN): number {
  const a = within.from && within.from > from ? within.from : from
  const b = within.to && within.to < to ? within.to : to
  let n = 0
  for (let ms = dayOf(a); ms <= dayOf(b); ms += DAY_MS) {
    const weekday = new Date(ms).getUTCDay()
    if (weekday !== 0 && weekday !== 6) n += 1
  }
  return n
}

/**
 * A paid week with nothing on the sheet: no hours to split by, so all of `part` (0-1) of its pay is
 * left unallocated. A range takes `part` by working days, which still adds up to the week.
 */
export function idleWeek(pay: number, part: number): WeekSplit {
  const money = round2(pay * Math.min(1, Math.max(0, part)))
  return {
    projectHours: 0,
    overheadHours: 0,
    totalHours: 0,
    weeklyCost: money,
    allocated: 0,
    unallocated: money,
    rows: [],
  }
}

/** Hours per project (null = no project) in a list of entries. */
export function hoursByProject(entries: readonly HourEntry[]): Map<string | null, number> {
  const out = new Map<string | null, number>()
  for (const e of entries) {
    if (e.hours > 0) out.set(e.projectId, (out.get(e.projectId) ?? 0) + e.hours)
  }
  return out
}

/**
 * The part of a split week that falls in a range. Each project's week hours and cost are taken in
 * the proportion of that project's week hours logged on the range's days (`weekHours` and
 * `rangeHours`, both from the sheet). Pay a week left unallocated (no project hours at all) is
 * taken in the proportion of all its hours.
 */
export function partOfWeek(
  week: WeekSplit,
  weekHours: ReadonlyMap<string | null, number>,
  rangeHours: ReadonlyMap<string | null, number>,
): WeekSplit {
  const part = (projectId: string | null) => {
    const all = weekHours.get(projectId) ?? 0
    return all > 0 ? Math.min(1, (rangeHours.get(projectId) ?? 0) / all) : 0
  }
  const rows: ProjectShare[] = []
  for (const r of week.rows) {
    const p = part(r.projectId)
    if (p <= 0) continue
    rows.push({
      projectId: r.projectId,
      hours: round2(r.hours * p),
      share: r.share,
      cost: round2(r.cost * p),
    })
  }
  const sum = (m: ReadonlyMap<string | null, number>) => [...m.values()].reduce((a, b) => a + b, 0)
  const allHours = sum(weekHours)
  const unallocated =
    allHours > 0 ? round2(week.unallocated * Math.min(1, sum(rangeHours) / allHours)) : 0
  const projectRows = rows.filter((r) => r.projectId !== null)
  const projectHours = round2(projectRows.reduce((s, r) => s + r.hours, 0))
  const overheadHours = round2(
    rows.filter((r) => r.projectId === null).reduce((s, r) => s + r.hours, 0),
  )
  const allocated = round2(projectRows.reduce((s, r) => s + r.cost, 0))
  return {
    projectHours,
    overheadHours,
    totalHours: round2(projectHours + overheadHours),
    weeklyCost: round2(allocated + unallocated),
    allocated,
    unallocated,
    rows,
  }
}

/** One person's slices added up: the hours and money per project across the whole range. */
export interface RangeSplit {
  projectHours: number
  overheadHours: number
  totalHours: number
  /** The pay for the range. */
  cost: number
  allocated: number
  unallocated: number
  /** Projects by cost, then hours; the no-project row (projectId null) last. */
  rows: { projectId: string | null; hours: number; cost: number }[]
}

export function mergeSplits(splits: readonly WeekSplit[]): RangeSplit {
  const by = new Map<string | null, { hours: number; cost: number }>()
  for (const s of splits) {
    for (const r of s.rows) {
      const at = by.get(r.projectId) ?? { hours: 0, cost: 0 }
      by.set(r.projectId, { hours: at.hours + r.hours, cost: at.cost + r.cost })
    }
  }
  const rows = [...by.entries()]
    .map(([projectId, v]) => ({ projectId, hours: round2(v.hours), cost: round2(v.cost) }))
    .sort(
      (a, b) =>
        Number(a.projectId === null) - Number(b.projectId === null) ||
        b.cost - a.cost ||
        b.hours - a.hours,
    )
  const sum = (pick: (s: WeekSplit) => number) => round2(splits.reduce((t, s) => t + pick(s), 0))
  return {
    projectHours: sum((s) => s.projectHours),
    overheadHours: sum((s) => s.overheadHours),
    totalHours: sum((s) => s.totalHours),
    cost: sum((s) => s.weeklyCost),
    allocated: sum((s) => s.allocated),
    unallocated: sum((s) => s.unallocated),
    rows,
  }
}

/** Cost per hour on a project - the number that makes two projects comparable. */
export function costPerHour(cost: number, hours: number): number | null {
  if (!(hours > 0)) return null
  return round2(cost / hours)
}

/** Largest earnings figure a project can be given (₹100 crore). */
export const MAX_EARNINGS = 1_000_000_000

/** Profitability: what the project earns less what it cost. Null when its earnings aren't set. */
export function profitOf(earnings: number | null, total: number): number | null {
  return earnings === null ? null : round2(earnings - total)
}

/** The figures a cost table's Total row adds up. */
export interface RowFigures {
  hours: number
  cost: number
  fixed: number
  total: number
  earnings: number | null
  profit: number | null
}

/**
 * A table's Total row: every column added up. Earnings and profitability only over the rows that
 * have earnings set; null when none do, so "not set" never reads as 0.
 */
export function rowTotals(rows: readonly RowFigures[]): RowFigures {
  const sum = (pick: (r: RowFigures) => number) => round2(rows.reduce((s, r) => s + pick(r), 0))
  const withEarnings = rows.filter((r) => r.earnings !== null)
  return {
    hours: sum((r) => r.hours),
    cost: sum((r) => r.cost),
    fixed: sum((r) => r.fixed),
    total: sum((r) => r.total),
    earnings: withEarnings.length
      ? round2(withEarnings.reduce((s, r) => s + r.earnings!, 0))
      : null,
    profit: withEarnings.length
      ? round2(withEarnings.reduce((s, r) => s + (r.profit ?? 0), 0))
      : null,
  }
}

/** "+₹1,200", "−₹3,100" (a real minus sign), "₹0". */
export function formatSignedMoney(value: number): string {
  const rounded = Math.round(value)
  if (rounded === 0) return "₹0"
  return `${rounded > 0 ? "+" : "−"}₹${Math.abs(rounded).toLocaleString("en-IN")}`
}

/** Indian grouping, no decimals: money this size is never read to the paisa. */
export function formatMoney(value: number): string {
  return `₹${Math.round(value).toLocaleString("en-IN")}`
}

export function formatHours(value: number): string {
  return `${round2(value)}h`
}

function round2(n: number): number {
  return Math.round(n * 100) / 100
}
