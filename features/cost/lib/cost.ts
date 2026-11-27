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

export const MAX_HOURS_PER_DAY = 24
/** Over this in one day and the UI warns; it is still allowed, because crunch weeks happen. */
export const LONG_DAY_HOURS = 12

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

/** Cost per hour on a project - the number that makes two projects comparable. */
export function costPerHour(cost: number, hours: number): number | null {
  if (!(hours > 0)) return null
  return round2(cost / hours)
}

/** Why a typed figure cannot be saved, or null when it is fine. */
export function hoursProblem(hours: number): string | null {
  if (!Number.isFinite(hours)) return "Enter hours as a number."
  if (hours <= 0) return "Hours must be more than 0. Remove the row instead of entering 0."
  if (hours > MAX_HOURS_PER_DAY) return `A day cannot hold more than ${MAX_HOURS_PER_DAY} hours.`
  return null
}

/** Why a day's total is worth a second look, or null. Advice, not a refusal. */
export function dayWarning(totalHours: number): string | null {
  if (totalHours > MAX_HOURS_PER_DAY) return `That day now totals more than ${MAX_HOURS_PER_DAY}h.`
  if (totalHours > LONG_DAY_HOURS) return `That day totals ${round2(totalHours)}h.`
  return null
}

/** "2h", "90m", "1h30m", "1.5" -> decimal hours. Null when it is not a duration. */
export function parseHours(raw: string): number | null {
  const s = raw.trim().toLowerCase()
  if (!s) return null
  const hm = /^(\d+(?:\.\d+)?)h(?:\s*(\d+(?:\.\d+)?)m?)?$/.exec(s)
  if (hm) return round2(Number(hm[1]) + (hm[2] ? Number(hm[2]) / 60 : 0))
  const m = /^(\d+(?:\.\d+)?)m$/.exec(s)
  if (m) return round2(Number(m[1]) / 60)
  const plain = /^(\d+(?:\.\d+)?)$/.exec(s)
  if (plain) return round2(Number(plain[1]))
  return null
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
