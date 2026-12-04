import "server-only"

import type { Session } from "next-auth"
import { db } from "@/server/db"
import { indiaToday } from "@/lib/dates"
import { shiftDay, type DayRange } from "@/lib/day-range"
import { isManagerOf } from "@/lib/reporting-line"
import { ok, runAction, type ActionResult } from "@/server/action-result"
import { VISIBLE_EMPLOYEE_FILTER } from "@/server/selects"
import {
  costPerHour,
  hoursByProject,
  idleWeek,
  mergeSplits,
  mondayOf,
  monthlyCost,
  profitOf,
  partOfWeek,
  splitWeek,
  weekSlices,
  weeklyCostAfterLop,
  workdays,
  type HourEntry,
  type OpenSpan,
  type WeekSplit,
} from "../lib/cost"
import { costPresetRange } from "../lib/cost-range"
import { hasFigureBetween, sortChanges, unitEarnings, type EarningsChange } from "../lib/earnings"
import {
  countActiveProjects,
  fixedCostForDays,
  lastDayOfMonth,
  monthOfDay,
  monthsIn,
  workingDaysBetween,
} from "../lib/fixed-cost"
import { boardQuerySchema, type BoardQuery } from "../schemas/cost.schema"
import type {
  CostBoard,
  CostPerson,
  CostProject,
  CostRow,
  FixedMonthSummary,
  MyCost,
  PersonCost,
} from "../types"
import { canSeeMoney } from "./cost-access"
import { loadFixedMonths, type ResolvedFixedMonth } from "./fixed-cost.queries"

const DAY_MS = 86_400_000
const dateOf = (iso: string) => new Date(`${iso}T00:00:00.000Z`)
const isoOf = (d: Date) => d.toISOString().slice(0, 10)

async function managesEmployee(userId: string, employeeId: string): Promise<boolean> {
  const [employee, team] = await Promise.all([
    db.employee.findUnique({
      where: { id: employeeId },
      select: { managerId: true, dottedManagerId: true },
    }),
    db.projectTeam.findFirst({
      where: { managerId: userId, members: { some: { employeeId } } },
      select: { id: true },
    }),
  ])
  return isManagerOf(employee, userId) || !!team
}

async function canSeePerson(session: Session, employeeId: string): Promise<boolean> {
  if (employeeId === session.user.id) return true
  if (canSeeMoney(session)) return true
  return managesEmployee(session.user.id, employeeId)
}

const PERSON_SELECT = {
  id: true,
  firstName: true,
  lastName: true,
  employeeNo: true,
  designation: { select: { title: true } },
} as const

const PROJECT_SELECT = { id: true, name: true, shortName: true, earnings: true } as const

type ProjectRow = { id: string; name: string; shortName: string | null; earnings: number | null }
type PersonRow = {
  id: string
  firstName: string
  lastName: string | null
  employeeNo: string | null
  designation: { title: string } | null
}

function projectOf(p: ProjectRow | null | undefined) {
  return p
    ? { id: p.id, name: p.name, shortName: p.shortName }
    : { id: null, name: "No project (overhead)", shortName: null }
}

function personOf(who: PersonRow): CostPerson {
  return {
    id: who.id,
    name: `${who.firstName} ${who.lastName ?? ""}`.trim(),
    employeeNo: who.employeeNo,
    designation: who.designation?.title ?? null,
  }
}

/** The days a query asks for: from-to, the whole week around `week`, or this week so far. */
function rangeOf(q: BoardQuery, today: string): DayRange {
  if (q.from && q.to) return { from: q.from, to: q.to }
  if (q.week) {
    const monday = mondayOf(q.week)
    return { from: monday, to: shiftDay(monday, 6) }
  }
  return costPresetRange("week", today)
}

/**
 * The cost board for any span of days: everyone on the payroll who was employed on them, their pay
 * split across the projects their hours went to, and the same figures rolled up per project.
 *
 * Hours come from the HRS column of the My Work sheet - the hours a person allocated to a client on
 * a given day, held as a task's `estimatedHours` on the day the sheet shows it in, its `dueDate`.
 * The task clock (`loggedHours`) is NOT used: several tasks can run at once and each banks the
 * whole stretch, so it measures how long a task was open rather than time worked. Nothing is cached:
 * each load reads the sheet as it is now, so hours typed in a minute ago are already counted.
 *
 * Someone with hours but no salary structure is left out of every figure and named in
 * `withoutSalary` instead, so the money is never estimated and the hours never look free.
 */
export async function getBoard(input: unknown, session: Session): Promise<ActionResult<CostBoard>> {
  return runAction(async () => {
    const range = rangeOf(boardQuerySchema.parse(input), indiaToday())
    const money = canSeeMoney(session)
    // Fixed cost is money too: priced only for viewers who may see it.
    const fixed = money ? await loadFixedMonths(monthsIn(range.from, range.to)) : new Map()
    const { people, withoutSalary, fixedSkipped, projectEarnings } = await rangeCost(
      range,
      session,
      money,
      fixed,
    )
    const fixedMonths = [...fixed.values()].map((m) => fixedSummary(m, range))

    // Anything the viewer may not see is dropped before the roll-up, so a manager's totals match
    // their rows instead of hinting at the rest of the company.
    return ok({
      from: range.from,
      to: range.to,
      people,
      byProject: rollUp(people, projectEarnings),
      totals: {
        projectHours: round2(people.reduce((s, p) => s + p.projectHours, 0)),
        overheadHours: round2(people.reduce((s, p) => s + p.overheadHours, 0)),
        allocated: round2(people.reduce((s, p) => s + p.allocated, 0)),
        unallocated: round2(people.reduce((s, p) => s + p.unallocated, 0)),
        fixed: round2(people.reduce((s, p) => s + p.fixed, 0)),
        fixedForDays: round2(fixedMonths.reduce((s, m) => s + m.forDays, 0)),
      },
      fixedMonths,
      fixedSkipped,
      withoutSalary,
      canSeeMoney: money,
    })
  })
}

/**
 * Whether the signed-in person has a salary structure: what decides if their My Project Cost link
 * shows. One cheap read, nothing priced.
 */
export async function getMySalaryCheck(
  session: Session,
): Promise<ActionResult<{ hasSalary: boolean }>> {
  return runAction(async () => {
    const structure = await db.salaryStructure.findFirst({
      where: { employeeId: session.user.id, employee: VISIBLE_EMPLOYEE_FILTER },
      select: { id: true },
    })
    return ok({ hasSalary: structure !== null })
  })
}

/**
 * My Project Cost: the By person card for the signed-in person only - their pay and the
 * fixed cost their hours carry, split across their projects. Only for someone with a salary
 * structure; anyone else gets `hasSalary: false` and nothing more.
 */
export async function getMyCost(input: unknown, session: Session): Promise<ActionResult<MyCost>> {
  return runAction<MyCost>(async () => {
    const range = rangeOf(boardQuerySchema.parse(input), indiaToday())
    const me = session.user.id
    const structure = await db.salaryStructure.findFirst({
      where: { employeeId: me, employee: VISIBLE_EMPLOYEE_FILTER },
      select: { id: true },
    })
    if (!structure) {
      return ok({ from: range.from, to: range.to, hasSalary: false, person: null, fixedMonths: [] })
    }
    const fixed = await loadFixedMonths(monthsIn(range.from, range.to))
    const { people } = await rangeCost(range, session, true, fixed, me)
    return ok({
      from: range.from,
      to: range.to,
      hasSalary: true,
      person: people.find((p) => p.person.id === me) ?? null,
      fixedMonths: [...fixed.values()].map((m) => fixedSummary(m, range)),
    })
  })
}

const EMPLOYEE_SELECT = {
  ...PERSON_SELECT,
  status: true,
  dateOfJoining: true,
  lastWorkingDate: true,
} as const

/** Who is listed, and the days they were employed (null ends: open). */
type Payee = {
  who: PersonRow
  monthly: number | null
  employed: OpenSpan
  /** Left without a last working day on file: only the weeks they logged hours in count. */
  gone: boolean
}

/**
 * Everyone's cost for a range, week by week (see lib/cost.ts): each week touched is split whole, by
 * that week's hours, and the range takes the part logged on its own days. A paid week with no hours
 * at all stays unallocated and is taken by working days.
 *
 * With money, the list is the payroll: everyone with a salary structure who was employed on these
 * days or logged hours on them. Without it (a manager), just the people they may see who logged
 * hours, with no money anywhere.
 */
async function rangeCost(
  range: DayRange,
  session: Session,
  money: boolean,
  fixed: ReadonlyMap<string, ResolvedFixedMonth>,
  /** Just this person (My Project Cost). */
  only?: string,
): Promise<{
  people: PersonCost[]
  withoutSalary: CostBoard["withoutSalary"]
  fixedSkipped: CostBoard["fixedSkipped"]
  projectEarnings: ProjectEarningsMap
}> {
  const slices = weekSlices(range.from, range.to)
  // Whole weeks, Monday of the first to Sunday of the last: a week is always split as a whole.
  const weeks: DayRange = {
    from: slices[0]!.weekStart,
    to: shiftDay(slices[slices.length - 1]!.weekStart, 6),
  }

  const tasks = (
    await db.projectTask.findMany({
      where: {
        dueDate: { gte: dateOf(weeks.from), lte: dateOf(weeks.to) },
        estimatedHours: { gt: 0 },
        assigneeId: only ?? { not: null },
        assignee: VISIBLE_EMPLOYEE_FILTER,
      },
      select: {
        assigneeId: true,
        projectId: true,
        dueDate: true,
        estimatedHours: true,
        project: { select: PROJECT_SELECT },
        assignee: { select: PERSON_SELECT },
      },
    })
  ).map((t) => ({ ...t, day: isoOf(t.dueDate!) }))
  const inRange = (day: string) => day >= range.from && day <= range.to
  const logged = tasks.filter((t) => inRange(t.day))

  const payees = new Map<string, Payee>()
  const withoutSalary: CostBoard["withoutSalary"] = []
  if (money) {
    const structures = await db.salaryStructure.findMany({
      where: { employee: VISIBLE_EMPLOYEE_FILTER, ...(only ? { employeeId: only } : {}) },
      select: {
        employeeId: true,
        basicSalary: true,
        hra: true,
        conveyance: true,
        medicalAllowance: true,
        telephoneAllowance: true,
        otherAllowances: true,
        pfEmployer: true,
        esi: true,
        employee: { select: EMPLOYEE_SELECT },
      },
    })
    const loggedIds = new Set(logged.map((t) => t.assigneeId!))
    for (const s of structures) {
      const e = s.employee
      const employed: OpenSpan = {
        from: e.dateOfJoining ? isoOf(e.dateOfJoining) : null,
        to: e.lastWorkingDate ? isoOf(e.lastWorkingDate) : null,
      }
      const gone = (e.status === "RESIGNED" || e.status === "TERMINATED") && !employed.to
      const onPayroll =
        !gone &&
        (!employed.from || employed.from <= range.to) &&
        (!employed.to || employed.to >= range.from)
      if (!onPayroll && !loggedIds.has(s.employeeId)) continue
      payees.set(s.employeeId, { who: e, monthly: monthlyCost(s), employed, gone })
    }
    // Hours with no salary behind them: named, never priced, never counted.
    const unpriced = new Map<string, { who: PersonRow; hours: number }>()
    for (const t of logged) {
      if (payees.has(t.assigneeId!)) continue
      const at = unpriced.get(t.assigneeId!) ?? { who: t.assignee!, hours: 0 }
      unpriced.set(t.assigneeId!, { who: at.who, hours: at.hours + t.estimatedHours! })
    }
    for (const u of unpriced.values())
      withoutSalary.push({ person: personOf(u.who), hours: round2(u.hours) })
    withoutSalary.sort((a, b) => b.hours - a.hours)
  } else {
    for (const id of await filterVisible(session, [...new Set(logged.map((t) => t.assigneeId!))])) {
      const who = logged.find((t) => t.assigneeId === id)!.assignee!
      payees.set(id, { who, monthly: null, employed: { from: null, to: null }, gone: false })
    }
  }
  if (payees.size === 0) {
    return { people: [], withoutSalary, fixedSkipped: [], projectEarnings: new Map() }
  }

  // Unpaid days come off the week before it is split; paid leave does not, because the company
  // still paid for it.
  const leaves = money ? await unpaidLeaves([...payees.keys()], weeks) : []

  // Fixed cost per project hour, by month, for the projects ticked as active in it.
  const active = new Map([...fixed].map(([month, m]) => [month, new Set(m.projectIds)]))
  const skipped = new Map<string, { project: CostProject; hours: number }>()
  // Units sold on these days (goal results), and each project's earnings per unit over time (a
  // change applies from its day on). Money only.
  const units = money ? await loadUnits(range) : NO_UNITS
  const earningsHistory = money
    ? await loadEarningsHistory([
        ...new Set([
          ...logged.flatMap((t) => (t.projectId ? [t.projectId] : [])),
          ...units.byProject.keys(),
        ]),
      ])
    : new Map<string, EarningsChange[]>()

  // Each project's earnings over everything recorded on it (By project), for the projects with
  // hours or units on these days.
  const projectEarnings: ProjectEarningsMap = new Map()
  if (money) {
    const known = new Map<string, ProjectRow>()
    for (const t of logged) if (t.project) known.set(t.project.id, t.project)
    for (const [id, u] of units.byProject) known.set(id, u.project)
    for (const [id, project] of known) {
      const entries = units.byProject.get(id)?.entries ?? []
      projectEarnings.set(id, {
        project,
        units: round2(entries.reduce((s, e) => s + e.units, 0)),
        earnings: earnedBy(earningsHistory.get(id) ?? [], project.earnings, entries, range),
      })
    }
  }

  const people: PersonCost[] = []
  for (const [employeeId, payee] of payees) {
    const mine = tasks.filter((t) => t.assigneeId === employeeId)
    const projects = new Map<string, ProjectRow>()
    for (const t of mine) if (t.project) projects.set(t.project.id, t.project)
    const myUnits: UnitsByProject = units.byOwner.get(employeeId) ?? new Map()
    for (const [projectId, u] of myUnits)
      if (!projects.has(projectId)) projects.set(projectId, u.project)

    // Each hour on an active project, on the range's own days, carries that month's rate.
    const fixedBy = new Map<string, { hours: number; fixed: number }>()
    for (const t of mine) {
      if (!t.projectId || !inRange(t.day)) continue
      const month = monthOfDay(t.day)
      const rate = fixed.get(month)?.rate
      if (!rate) continue
      if (!active.get(month)?.has(t.projectId)) {
        const at = skipped.get(t.projectId) ?? { project: projectOf(t.project), hours: 0 }
        skipped.set(t.projectId, { project: at.project, hours: at.hours + t.estimatedHours! })
        continue
      }
      const at = fixedBy.get(t.projectId) ?? { hours: 0, fixed: 0 }
      fixedBy.set(t.projectId, {
        hours: at.hours + t.estimatedHours!,
        fixed: at.fixed + t.estimatedHours! * rate.perHour,
      })
    }
    const toEntry = (t: (typeof mine)[number]): HourEntry => ({
      projectId: t.projectId,
      hours: t.estimatedHours!,
    })

    const splits: WeekSplit[] = []
    for (const s of slices) {
      const sunday = shiftDay(s.weekStart, 6)
      const weekEntries = mine.filter((t) => t.day >= s.weekStart && t.day <= sunday).map(toEntry)
      const rangeEntries = mine.filter((t) => t.day >= s.from && t.day <= s.to).map(toEntry)
      const worked = weekEntries.length > 0

      // Days before joining or after leaving are not paid, like unpaid leave.
      const employedDays = workdays(s.weekStart, sunday, payee.employed)
      const pay =
        payee.monthly === null
          ? null
          : weeklyCostAfterLop(
              payee.monthly,
              unpaidDaysIn(leaves, employeeId, { from: s.weekStart, to: sunday }) +
                (5 - employedDays),
            )

      if (worked) {
        if (rangeEntries.length === 0) continue
        const week = splitWeek(weekEntries, pay ?? 0)
        splits.push(
          s.whole
            ? week
            : partOfWeek(week, hoursByProject(weekEntries), hoursByProject(rangeEntries)),
        )
      } else if (pay !== null && pay > 0 && !payee.gone) {
        // Paid, but nothing on the sheet: not charged to any project.
        const part = workdays(s.from, s.to, payee.employed) / employedDays
        if (part > 0) splits.push(idleWeek(pay, part))
      }
    }
    if (splits.length === 0) continue

    const total = mergeSplits(splits)
    const priced = payee.monthly !== null
    // What they earned the project: the units their goal parts recorded on these days x the
    // project's earnings per unit in force on each unit's day. Money only.
    const earningsOf = (
      projectId: string | null,
    ): { units: number | null; earnings: number | null } => {
      if (!priced || !projectId) return { units: null, earnings: null }
      const entries = myUnits.get(projectId)?.entries ?? []
      return {
        units: round2(entries.reduce((s, e) => s + e.units, 0)),
        earnings: earnedBy(
          earningsHistory.get(projectId) ?? [],
          projects.get(projectId)?.earnings ?? null,
          entries,
          range,
        ),
      }
    }
    const moneyOf = (projectId: string | null, rowTotal: number) => {
      const e = earningsOf(projectId)
      return { units: e.units, earnings: e.earnings, profit: profitOf(e.earnings, rowTotal) }
    }
    const rows = total.rows.map((r): CostRow => {
      const pay = priced ? r.cost : 0
      const fixedCost = r.projectId ? round2(fixedBy.get(r.projectId)?.fixed ?? 0) : 0
      const rowTotal = round2(pay + fixedCost)
      return {
        project: projectOf(r.projectId ? projects.get(r.projectId) : null),
        hours: r.hours,
        cost: pay,
        fixed: fixedCost,
        total: rowTotal,
        costPerHour: priced ? costPerHour(pay + fixedCost, r.hours) : null,
        ...moneyOf(r.projectId, rowTotal),
      }
    })
    // Every project with fixed cost has a pay row already; this only guards against a gap.
    for (const [projectId, f] of fixedBy) {
      if (rows.some((r) => r.project.id === projectId)) continue
      const fixedCost = round2(f.fixed)
      rows.push({
        project: projectOf(projects.get(projectId)),
        hours: round2(f.hours),
        cost: 0,
        fixed: fixedCost,
        total: fixedCost,
        costPerHour: priced ? costPerHour(fixedCost, f.hours) : null,
        ...moneyOf(projectId, fixedCost),
      })
    }
    // Units sold on a project they logged no hours on: their own row, earnings and nothing else.
    if (priced) {
      const overhead = rows.findIndex((r) => r.project.id === null)
      for (const projectId of myUnits.keys()) {
        if (rows.some((r) => r.project.id === projectId)) continue
        const row: CostRow = {
          project: projectOf(projects.get(projectId)),
          hours: 0,
          cost: 0,
          fixed: 0,
          total: 0,
          costPerHour: null,
          ...moneyOf(projectId, 0),
        }
        // Before the no-project row, which stays last.
        if (overhead === -1) rows.push(row)
        else rows.splice(overhead, 0, row)
      }
    }
    people.push({
      person: personOf(payee.who),
      monthlyCost: payee.monthly,
      cost: priced ? total.cost : null,
      fixed: round2(rows.reduce((s, r) => s + r.fixed, 0)),
      projectHours: total.projectHours,
      overheadHours: total.overheadHours,
      totalHours: total.totalHours,
      allocated: priced ? total.allocated : 0,
      unallocated: priced ? total.unallocated : 0,
      rows,
    })
  }
  return {
    people: people.sort((a, b) => b.totalHours - a.totalHours || (b.cost ?? 0) - (a.cost ?? 0)),
    withoutSalary,
    fixedSkipped: [...skipped.values()]
      .map((s) => ({ project: s.project, hours: round2(s.hours) }))
      .sort((a, b) => b.hours - a.hours),
    projectEarnings,
  }
}

/** A project's units and earnings over everything recorded on it on these days. */
type ProjectEarningsMap = Map<
  string,
  { project: ProjectRow; units: number; earnings: number | null }
>

/**
 * How a month's fixed cost was priced, and what its working days inside the range cost: the
 * month's total over its working days, times those of them the range covers.
 */
function fixedSummary(m: ResolvedFixedMonth, range: DayRange): FixedMonthSummary {
  const start = `${m.month}-01`
  const end = lastDayOfMonth(m.month)
  const from = range.from > start ? range.from : start
  const to = range.to < end ? range.to : end
  const days = workingDaysBetween(from, to, new Set(m.working.holidays))
  return {
    month: m.month,
    source: m.source,
    sourceMonth: m.sourceMonth,
    total: m.total,
    projects: countActiveProjects(m.projectIds),
    workingDays: m.working.workingDays,
    perHour: m.rate ? round2(m.rate.perHour) : null,
    forDays: m.source === "none" ? 0 : fixedCostForDays(m.total, m.working.workingDays, days),
  }
}

/**
 * Everyone's rows per project. A project's earnings are every unit recorded on its goals on these
 * days (whoever owns the part, or nobody) x its earnings per unit; profitability is that less the
 * project's total cost. A project that sold units but logged no hours still gets a row.
 */
function rollUp(people: readonly PersonCost[], projectEarnings: ProjectEarningsMap): CostRow[] {
  const by = new Map<string, CostRow>()
  for (const p of people) {
    for (const r of p.rows) {
      // Units-only rows (no hours, no cost): the project's own earnings cover them below.
      if (r.hours === 0 && r.total === 0) continue
      const key = r.project.id ?? "__overhead__"
      const at = by.get(key)
      if (at) {
        at.hours = round2(at.hours + r.hours)
        at.cost = round2(at.cost + r.cost)
        at.fixed = round2(at.fixed + r.fixed)
        at.total = round2(at.cost + at.fixed)
        at.costPerHour = at.costPerHour === null ? null : costPerHour(at.total, at.hours)
      } else {
        by.set(key, { ...r })
      }
    }
  }
  for (const [id, pe] of projectEarnings) {
    if (by.has(id) || pe.earnings === null || pe.units <= 0) continue
    by.set(id, {
      project: projectOf(pe.project),
      hours: 0,
      cost: 0,
      fixed: 0,
      total: 0,
      costPerHour: null,
      units: null,
      earnings: null,
      profit: null,
    })
  }
  return [...by.entries()]
    .map(([key, r]) => {
      const pe = r.project.id ? projectEarnings.get(key) : undefined
      if (!pe) return { ...r, units: null, earnings: null, profit: null }
      return {
        ...r,
        units: pe.units,
        earnings: pe.earnings,
        profit: profitOf(pe.earnings, r.total),
      }
    })
    .sort((a, b) => b.total - a.total || b.hours - a.hours)
}

/** Units recorded on a project, by day. */
type UnitsByProject = Map<
  string,
  { project: ProjectRow; entries: { day: string; units: number }[] }
>

interface RangeUnits {
  /** Each person's own: the results on goal parts they own (the Owner on the Targets popup). */
  byOwner: Map<string, UnitsByProject>
  /** Everything recorded on each project's goals, whoever owns the part (or nobody). */
  byProject: UnitsByProject
}

const NO_UNITS: RangeUnits = { byOwner: new Map(), byProject: new Map() }

/**
 * Units sold on these days: the results entered on goals, by part owner and by project. Deleted
 * goals don't count. Results are units (orders are kept beside them, never multiplied).
 */
async function loadUnits(range: DayRange): Promise<RangeUnits> {
  const rows = await db.projectGoalResult.findMany({
    where: {
      recordedFor: { gte: dateOf(range.from), lte: dateOf(range.to) },
      goal: { isActive: true },
    },
    select: {
      value: true,
      recordedFor: true,
      goal: { select: { ownerId: true, project: { select: PROJECT_SELECT } } },
    },
  })
  const out: RangeUnits = { byOwner: new Map(), byProject: new Map() }
  const add = (map: UnitsByProject, project: ProjectRow, day: string, units: number) => {
    const at = map.get(project.id) ?? { project, entries: [] }
    at.entries.push({ day, units })
    map.set(project.id, at)
  }
  for (const r of rows) {
    const day = isoOf(r.recordedFor)
    add(out.byProject, r.goal.project, day, r.value)
    const owner = r.goal.ownerId
    if (!owner) continue
    const mine = out.byOwner.get(owner) ?? new Map()
    add(mine, r.goal.project, day, r.value)
    out.byOwner.set(owner, mine)
  }
  return out
}

/**
 * What some units earned a project: each at the per-unit figure in force on its day. Null when no
 * figure is in force on any day of the range (never set, or cleared before it).
 */
function earnedBy(
  history: readonly EarningsChange[],
  flat: number | null,
  entries: readonly { day: string; units: number }[],
  range: DayRange,
): number | null {
  // A figure set before the history existed: it has always applied.
  const changes =
    history.length === 0 && flat !== null
      ? [{ earnings: flat, effectiveFrom: "0000-01-01", changedAt: "" }]
      : history
  if (!hasFigureBetween(changes, range.from, range.to)) return null
  return unitEarnings(changes, entries)
}

/** Each project's earnings changes, oldest first (lib/earnings.ts applies them by day). */
async function loadEarningsHistory(projectIds: string[]): Promise<Map<string, EarningsChange[]>> {
  const out = new Map<string, EarningsChange[]>()
  if (projectIds.length === 0) return out
  const rows = await db.projectEarningsChange.findMany({
    where: { projectId: { in: projectIds } },
    select: { projectId: true, earnings: true, effectiveFrom: true, changedAt: true },
  })
  for (const r of rows) {
    const list = out.get(r.projectId) ?? []
    list.push({
      earnings: r.earnings,
      effectiveFrom: isoOf(r.effectiveFrom),
      changedAt: r.changedAt.toISOString(),
    })
    out.set(r.projectId, list)
  }
  for (const [id, list] of out) out.set(id, sortChanges(list))
  return out
}

/** Which of these people the viewer may see at all. */
async function filterVisible(session: Session, employeeIds: string[]): Promise<string[]> {
  if (canSeeMoney(session)) return employeeIds
  const allowed: string[] = []
  for (const id of employeeIds) {
    if (await canSeePerson(session, id)) allowed.push(id)
  }
  return allowed
}

type UnpaidLeave = { employeeId: string; startDate: Date; endDate: Date; totalDays: number }

/** Approved unpaid (LWP) leave touching the range. */
async function unpaidLeaves(
  employeeIds: readonly string[],
  range: DayRange,
): Promise<UnpaidLeave[]> {
  return db.leaveRequest.findMany({
    where: {
      employeeId: { in: [...employeeIds] },
      status: "APPROVED",
      leaveType: { isPaid: false },
      startDate: { lte: dateOf(range.to) },
      endDate: { gte: dateOf(range.from) },
    },
    select: { employeeId: true, startDate: true, endDate: true, totalDays: true },
  })
}

/** Unpaid days one person took inside a span. Only the part of a leave inside it counts. */
function unpaidDaysIn(leaves: readonly UnpaidLeave[], employeeId: string, s: DayRange): number {
  let total = 0
  for (const l of leaves) {
    if (l.employeeId !== employeeId) continue
    let days = 0
    for (let ms = l.startDate.getTime(); ms <= l.endDate.getTime(); ms += DAY_MS) {
      const day = isoOf(new Date(ms))
      if (day >= s.from && day <= s.to) days += 1
    }
    // A half day stays a half day.
    const spanned = Math.max(
      1,
      Math.round((l.endDate.getTime() - l.startDate.getTime()) / DAY_MS) + 1,
    )
    total += days * (l.totalDays / spanned)
  }
  return round2(total)
}

function round2(n: number): number {
  return Math.round(n * 100) / 100
}
