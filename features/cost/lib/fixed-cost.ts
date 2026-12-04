// Fixed cost: what it costs to run the office for a month (rent, Wi-Fi, office help...), shared
// equally by the projects ticked as active that month, then by working day and by hour:
//
//   per project hour = month's total / (active projects x working days x 8 hours)
//
// e.g. 2,68,000 / (10 x 22 x 8) = 152.27. A person's hours on an active project cost that much
// each, on top of their pay; a project's fixed cost is everyone's hours on it at that rate. Hours on
// no project, or on a project not ticked as active, carry no fixed cost.

/** Office hours in a working day. */
export const FIXED_COST_HOURS_PER_DAY = 8

/** Rows and amounts a month starts with before anyone has saved one (Karan, 4 Dec 2026). */
export const DEFAULT_FIXED_COSTS: readonly { name: string; amount: number }[] = [
  { name: "Rent + electricity", amount: 200000 },
  { name: "Wi-Fi", amount: 1600 },
  { name: "Office help", amount: 20300 },
  { name: "Subscriptions (ChatGPT, Claude, OpenArt)", amount: 37000 },
  { name: "Miscellaneous", amount: 8000 },
  { name: "Water bill", amount: 1100 },
]

/**
 * Projects that count as ONE active project when the fixed cost is shared (Karan, 4 Dec 2026):
 * RUDIONE and LEOCYM are run as one. Ticked together, counted once; each still carries the per hour
 * rate on its own hours. Project ids, which are unique across companies.
 */
export const COMBINED_PROJECTS: readonly (readonly string[])[] = [
  [
    "e07302f7-9155-4875-9ff6-f7a7ae27d479", // RUDIONE (RD)
    "3ef78fad-9a04-42a5-aa09-01aff32c39f6", // LEOCYM (LCM)
  ],
]

/** The projects counted as one with this one (itself included), or null when it stands alone. */
export function combinedWith(projectId: string): readonly string[] | null {
  return COMBINED_PROJECTS.find((g) => g.includes(projectId)) ?? null
}

/**
 * The ticked projects with each combined group made whole: ticking RUDIONE ticks LEOCYM too, since
 * they are one project. Order kept, no repeats.
 */
export function expandCombined(projectIds: readonly string[]): string[] {
  const out: string[] = []
  for (const id of projectIds) {
    for (const member of combinedWith(id) ?? [id]) if (!out.includes(member)) out.push(member)
  }
  return out
}

/** How many active projects these ticked ones make: a combined group counts once. */
export function countActiveProjects(projectIds: Iterable<string>): number {
  const keys = new Set<string>()
  for (const id of projectIds) keys.add(combinedWith(id)?.[0] ?? id)
  return keys.size
}

export const MAX_FIXED_COST_ITEMS = 30
export const MAX_FIXED_COST_AMOUNT = 100_000_000

const DAY_MS = 86_400_000
const dayMs = (iso: string) => Date.parse(`${iso}T00:00:00.000Z`)
const isoAt = (ms: number) => new Date(ms).toISOString().slice(0, 10)

/** "2026-12" for "2026-12-25". */
export function monthOfDay(day: string): string {
  return day.slice(0, 7)
}

/** The last day of a month, "2026-12-31". */
export function lastDayOfMonth(month: string): string {
  const [y, m] = month.split("-").map(Number) as [number, number]
  return isoAt(Date.UTC(y, m, 0))
}

/** The months a span of days touches, oldest first. */
export function monthsIn(from: string, to: string): string[] {
  const out: string[] = []
  let [y, m] = monthOfDay(from).split("-").map(Number) as [number, number]
  const end = monthOfDay(to)
  for (;;) {
    const key = `${y}-${String(m).padStart(2, "0")}`
    if (key > end) break
    out.push(key)
    m += 1
    if (m > 12) {
      m = 1
      y += 1
    }
  }
  return out
}

/** "December 2026". */
export function monthLabel(month: string): string {
  const [y, m] = month.split("-").map(Number) as [number, number]
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-IN", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  })
}

/** A month next to this one ("2026-12", +1 -> "2027-01"). */
export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split("-").map(Number) as [number, number]
  const d = new Date(Date.UTC(y, m - 1 + by, 1))
  return d.toISOString().slice(0, 7)
}

const isWeekday = (iso: string) => {
  const d = new Date(dayMs(iso)).getUTCDay()
  return d !== 0 && d !== 6
}

/** Monday-to-Friday days from `from` to `to` (both included) that are not company holidays. */
export function workingDaysBetween(
  from: string,
  to: string,
  holidays: ReadonlySet<string>,
): number {
  let n = 0
  for (let ms = dayMs(from); ms <= dayMs(to); ms += DAY_MS) {
    const iso = isoAt(ms)
    if (isWeekday(iso) && !holidays.has(iso)) n += 1
  }
  return n
}

export interface MonthWorkingDays {
  /** Monday-to-Friday days in the month. */
  weekdays: number
  /** Company holidays that fall on those weekdays, yyyy-MM-dd. */
  holidays: string[]
  /** weekdays - holidays. */
  workingDays: number
}

/** A month's working days: its weekdays less the company holidays on them. */
export function monthWorkingDays(month: string, holidays: ReadonlySet<string>): MonthWorkingDays {
  const from = `${month}-01`
  const to = lastDayOfMonth(month)
  const off: string[] = []
  let weekdays = 0
  for (let ms = dayMs(from); ms <= dayMs(to); ms += DAY_MS) {
    const iso = isoAt(ms)
    if (!isWeekday(iso)) continue
    weekdays += 1
    if (holidays.has(iso)) off.push(iso)
  }
  return { weekdays, holidays: off, workingDays: weekdays - off.length }
}

export interface FixedRate {
  total: number
  projects: number
  workingDays: number
  hoursPerDay: number
  /** total / projects. */
  perProject: number
  /** perProject / workingDays. */
  perProjectDay: number
  /** perProjectDay / hoursPerDay: what one hour on an active project carries. */
  perHour: number
}

/** The month's rate, or null when it can't be worked out (no projects ticked, or no working days). */
export function fixedRate(total: number, projects: number, workingDays: number): FixedRate | null {
  if (!(projects > 0) || !(workingDays > 0) || !(total >= 0)) return null
  const perProject = total / projects
  const perProjectDay = perProject / workingDays
  return {
    total,
    projects,
    workingDays,
    hoursPerDay: FIXED_COST_HOURS_PER_DAY,
    perProject,
    perProjectDay,
    perHour: perProjectDay / FIXED_COST_HOURS_PER_DAY,
  }
}

/** The rows added up. */
export function fixedTotal(items: readonly { amount: number }[]): number {
  return round2(items.reduce((s, i) => s + i.amount, 0))
}

/**
 * The part of a month's fixed cost that belongs to some of its days: the total over the month's
 * working days, times the working days among them. What the board compares the charged amount with.
 */
export function fixedCostForDays(total: number, monthDays: number, daysInRange: number): number {
  if (!(monthDays > 0) || !(daysInRange > 0)) return 0
  return round2((total * Math.min(daysInRange, monthDays)) / monthDays)
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100
}
