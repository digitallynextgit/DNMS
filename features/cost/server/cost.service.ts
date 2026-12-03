import "server-only"

import type { Session } from "next-auth"
import { db } from "@/server/db"
import { PERMISSIONS, SYSTEM_ROLES } from "@/lib/constants"
import { indiaToday } from "@/lib/dates"
import { shiftDay, type DayRange } from "@/lib/day-range"
import { hasPermission } from "@/lib/permissions"
import { isManagerOf } from "@/lib/reporting-line"
import { ActionError, ok, runAction, type ActionResult } from "@/server/action-result"
import {
  costPerHour,
  hoursByProject,
  mergeSplits,
  mondayOf,
  monthlyCost,
  partOfWeek,
  splitWeek,
  weekSlices,
  weeklyCostAfterLop,
  type HourEntry,
  type WeekSplit,
} from "../lib/cost"
import { costPresetRange, wholeWeekOf } from "../lib/cost-range"
import { boardQuerySchema, lockWeekSchema, type BoardQuery } from "../schemas/cost.schema"
import type { CostBoard, CostPerson, CostRow, PersonCost } from "../types"

const HR_ROLES: string[] = [SYSTEM_ROLES.HR_MANAGER, SYSTEM_ROLES.ADMIN, SYSTEM_ROLES.ADMIN_]

const DAY_MS = 86_400_000
const dateOf = (iso: string) => new Date(`${iso}T00:00:00.000Z`)
const isoOf = (d: Date) => d.toISOString().slice(0, 10)

function isHr(session: Session): boolean {
  return (session.user.roles ?? []).some((r) => HR_ROLES.includes(r))
}

/**
 * Money is the sensitive half. Salary figures reach HR and payroll only; a manager sees the hours
 * their people allocated and nothing in rupees.
 */
function canSeeMoney(session: Session): boolean {
  return isHr(session) || hasPermission(session, PERMISSIONS.PAYROLL_WRITE)
}

/** Only HR and payroll may freeze a week. */
function canManage(session: Session): boolean {
  return canSeeMoney(session)
}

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

const PROJECT_SELECT = { id: true, name: true, shortName: true } as const

type ProjectRow = { id: string; name: string; shortName: string | null }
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
 * The cost board for any span of days: every person who allocated hours in it, their pay split
 * across the projects those hours went to, and the same figures rolled up per project.
 *
 * Hours come from the HRS column of the My Work sheet - the hours a person allocated to a client on
 * a given day, held as a dated task's `estimatedHours`. The task clock (`loggedHours`) is NOT used:
 * several tasks can run at once and each banks the whole stretch, so it measures how long a task was
 * open rather than time worked. Nothing is cached: each load reads the sheet as it is now, so hours
 * typed in a minute ago are already counted.
 *
 * A locked week is read back from its snapshot, so a later pay rise never rewrites history.
 */
export async function getBoard(input: unknown, session: Session): Promise<ActionResult<CostBoard>> {
  return runAction(async () => {
    const range = rangeOf(boardQuerySchema.parse(input), indiaToday())
    const money = canSeeMoney(session)
    const { people, lockedWeeks } = await rangeCost(range, session, money, true)

    // Anything the viewer may not see is dropped before the roll-up, so a manager's totals match
    // their rows instead of hinting at the rest of the company.
    const byProject = rollUp(people)
    const week = wholeWeekOf(range)
    return ok({
      from: range.from,
      to: range.to,
      people,
      byProject,
      totals: {
        projectHours: round2(people.reduce((s, p) => s + p.projectHours, 0)),
        overheadHours: round2(people.reduce((s, p) => s + p.overheadHours, 0)),
        allocated: round2(people.reduce((s, p) => s + p.allocated, 0)),
        unallocated: round2(people.reduce((s, p) => s + p.unallocated, 0)),
        peopleWithoutSalary: people.filter((p) => p.cost === null).length,
      },
      week,
      locked: week !== null && lockedWeeks.includes(week),
      lockedWeeks,
      canManage: canManage(session),
      canSeeMoney: money,
    })
  })
}

/**
 * Everyone's cost for a range, week by week (see lib/cost.ts): each week touched is split whole,
 * by that week's hours, and the range takes the part logged on its own days. With `useLocks`, a
 * locked week is split as it was frozen: read back as is when the range covers it whole, and in
 * part otherwise. Without it (locking itself) everything comes from today's salaries.
 */
async function rangeCost(
  range: DayRange,
  session: Session,
  money: boolean,
  useLocks: boolean,
): Promise<{ people: PersonCost[]; lockedWeeks: string[] }> {
  const slices = weekSlices(range.from, range.to)
  // Whole weeks, Monday of the first to Sunday of the last: a week is always split as a whole.
  const weeks: DayRange = {
    from: slices[0]!.weekStart,
    to: shiftDay(slices[slices.length - 1]!.weekStart, 6),
  }

  const snapshot = useLocks
    ? await db.employeeWeekCost.findMany({
        where: { weekStart: { in: slices.map((s) => dateOf(s.weekStart)) } },
        select: {
          employeeId: true,
          weekStart: true,
          projectId: true,
          hours: true,
          weeklyCost: true,
          cost: true,
          project: { select: PROJECT_SELECT },
          employee: { select: PERSON_SELECT },
        },
      })
    : []
  const lockedWeeks = [...new Set(snapshot.map((r) => isoOf(r.weekStart)))].sort()
  const readBack = new Set(
    slices.filter((s) => s.whole && lockedWeeks.includes(s.weekStart)).map((s) => s.weekStart),
  )

  const tasks =
    readBack.size === slices.length
      ? []
      : await db.projectTask.findMany({
          where: {
            startDate: { gte: dateOf(weeks.from), lte: dateOf(weeks.to) },
            estimatedHours: { not: null },
            assigneeId: { not: null },
          },
          select: {
            assigneeId: true,
            projectId: true,
            startDate: true,
            estimatedHours: true,
            project: { select: PROJECT_SELECT },
            assignee: { select: PERSON_SELECT },
          },
        })
  // A week read back from its snapshot is not counted again from the sheet.
  const liveTasks = tasks
    .filter((t) => !readBack.has(mondayOf(isoOf(t.startDate!))))
    .map((t) => ({ ...t, day: isoOf(t.startDate!) }))
  const inRange = (day: string) => day >= range.from && day <= range.to

  const ids = [
    ...new Set([
      ...liveTasks.filter((t) => inRange(t.day)).map((t) => t.assigneeId!),
      ...snapshot.filter((r) => readBack.has(isoOf(r.weekStart))).map((r) => r.employeeId),
    ]),
  ]
  const visible = await filterVisible(session, ids)
  if (visible.length === 0) return { people: [], lockedWeeks }

  const salaries = money
    ? await db.salaryStructure.findMany({
        where: { employeeId: { in: visible } },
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
        },
      })
    : []
  const monthlyBy = new Map(salaries.map((s) => [s.employeeId, monthlyCost(s)]))
  // Unpaid days come off the week before it is split; paid leave does not, because the company
  // still paid for it.
  const leaves = money ? await unpaidLeaves(visible, weeks) : []

  const people: PersonCost[] = []
  for (const employeeId of visible) {
    const mine = liveTasks.filter((t) => t.assigneeId === employeeId)
    const snap = snapshot.filter((r) => r.employeeId === employeeId)
    const who =
      mine.find((t) => inRange(t.day))?.assignee ??
      snap.find((r) => readBack.has(isoOf(r.weekStart)))?.employee
    if (!who) continue

    const projects = new Map<string, ProjectRow>()
    for (const t of mine) if (t.project) projects.set(t.project.id, t.project)
    for (const r of snap) if (r.project) projects.set(r.project.id, r.project)

    const splits: WeekSplit[] = []
    let priced = false
    for (const s of slices) {
      const frozen = snap.filter((r) => isoOf(r.weekStart) === s.weekStart)
      if (readBack.has(s.weekStart)) {
        if (frozen.length === 0) continue
        // A snapshot only ever holds people who had a salary when the week was locked.
        if (money) priced = true
        splits.push(snapshotSplit(frozen))
        continue
      }

      const sunday = shiftDay(s.weekStart, 6)
      const toEntry = (t: (typeof mine)[number]): HourEntry => ({
        projectId: t.projectId,
        hours: t.estimatedHours!,
      })
      const weekEntries = mine.filter((t) => t.day >= s.weekStart && t.day <= sunday).map(toEntry)
      const rangeEntries = mine.filter((t) => t.day >= s.from && t.day <= s.to).map(toEntry)
      if (rangeEntries.length === 0) continue

      let week: WeekSplit
      if (lockedWeeks.includes(s.weekStart)) {
        // Locked, but the range covers only part of it: the frozen split, cut to the range's days.
        // Only the snapshot counts in a locked week, as when it is read back whole, so its days
        // still add up to it.
        if (frozen.length === 0) continue
        if (money) priced = true
        week = snapshotSplit(frozen)
      } else {
        const monthly = money ? monthlyBy.get(employeeId) : undefined
        const pay =
          monthly === undefined
            ? null
            : weeklyCostAfterLop(
                monthly,
                unpaidDaysIn(leaves, employeeId, { from: s.weekStart, to: sunday }),
              )
        if (pay !== null) priced = true
        week = splitWeek(weekEntries, pay ?? 0)
      }
      splits.push(
        s.whole
          ? week
          : partOfWeek(week, hoursByProject(weekEntries), hoursByProject(rangeEntries)),
      )
    }
    if (splits.length === 0) continue

    const total = mergeSplits(splits)
    const cost = priced ? total.cost : null
    const monthly = monthlyBy.get(employeeId)
    const frozen = snap[0]?.weeklyCost
    people.push({
      person: personOf(who),
      monthlyCost: !money
        ? null
        : (monthly ?? (frozen === undefined ? null : round2((frozen * 52) / 12))),
      cost,
      projectHours: total.projectHours,
      overheadHours: total.overheadHours,
      totalHours: total.totalHours,
      allocated: cost === null ? 0 : total.allocated,
      unallocated: cost === null ? 0 : total.unallocated,
      rows: total.rows.map(
        (r): CostRow => ({
          project: projectOf(r.projectId ? projects.get(r.projectId) : null),
          hours: r.hours,
          cost: cost === null ? 0 : r.cost,
          costPerHour: cost === null ? null : costPerHour(r.cost, r.hours),
        }),
      ),
    })
  }
  return { people: people.sort((a, b) => b.totalHours - a.totalHours), lockedWeeks }
}

/** A locked week's rows for one person, as the split they were frozen as. */
function snapshotSplit(
  rows: readonly { projectId: string | null; hours: number; weeklyCost: number; cost: number }[],
): WeekSplit {
  const project = rows.filter((r) => r.projectId !== null)
  const overhead = rows.filter((r) => r.projectId === null)
  const weekly = rows[0]!.weeklyCost
  const allocated = round2(project.reduce((s, r) => s + r.cost, 0))
  const projectHours = round2(project.reduce((s, r) => s + r.hours, 0))
  const overheadHours = round2(overhead.reduce((s, r) => s + r.hours, 0))
  return {
    projectHours,
    overheadHours,
    totalHours: round2(projectHours + overheadHours),
    weeklyCost: weekly,
    allocated,
    unallocated: round2(weekly - allocated),
    rows: rows.map((r) => ({ projectId: r.projectId, hours: r.hours, share: 0, cost: r.cost })),
  }
}

function rollUp(people: readonly PersonCost[]): CostRow[] {
  const by = new Map<string, CostRow>()
  for (const p of people) {
    for (const r of p.rows) {
      const key = r.project.id ?? "__overhead__"
      const at = by.get(key)
      if (at) {
        at.hours = round2(at.hours + r.hours)
        at.cost = round2(at.cost + r.cost)
        at.costPerHour = costPerHour(at.cost, at.hours)
      } else {
        by.set(key, { ...r })
      }
    }
  }
  return [...by.values()].sort((a, b) => b.cost - a.cost || b.hours - a.hours)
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

/**
 * Freeze a week's figures, or release them again. Locking writes one row per person per project
 * from today's salary structures; after that a pay rise cannot change what that week cost.
 */
export async function lockWeek(
  input: unknown,
  session: Session,
): Promise<ActionResult<{ week: string; locked: boolean; rows: number }>> {
  return runAction<{ week: string; locked: boolean; rows: number }>(async () => {
    const v = lockWeekSchema.parse(input)
    if (!canManage(session)) throw new ActionError("Only HR or payroll can lock a week", 403)
    const week = mondayOf(v.week)

    if (v.unlock) {
      const gone = await db.employeeWeekCost.deleteMany({ where: { weekStart: dateOf(week) } })
      return ok({ week, locked: false, rows: gone.count })
    }

    const { people } = await rangeCost({ from: week, to: shiftDay(week, 6) }, session, true, false)
    if (people.length === 0) throw new ActionError("That week has no hours to lock", 422)

    const rows = await db.$transaction(async (tx) => {
      // Locking again replaces the old snapshot rather than adding to it.
      await tx.employeeWeekCost.deleteMany({ where: { weekStart: dateOf(week) } })
      let n = 0
      for (const p of people) {
        if (p.cost === null) continue // no salary on file: nothing to freeze
        for (const r of p.rows) {
          await tx.employeeWeekCost.create({
            data: {
              employeeId: p.person.id,
              weekStart: dateOf(week),
              projectId: r.project.id,
              hours: r.hours,
              weeklyCost: p.cost,
              cost: r.cost,
              lockedById: session.user.id,
            },
          })
          n += 1
        }
      }
      return n
    })

    return ok({ week, locked: true, rows })
  })
}

function round2(n: number): number {
  return Math.round(n * 100) / 100
}
