import "server-only"

import type { Session } from "next-auth"
import { db } from "@/server/db"
import { PERMISSIONS, SYSTEM_ROLES } from "@/lib/constants"
import { hasPermission } from "@/lib/permissions"
import { isManagerOf } from "@/lib/reporting-line"
import { ActionError, ok, runAction, type ActionResult } from "@/server/action-result"
import { weekStartOf } from "@/features/metrics"
import {
  costPerHour,
  hoursProblem,
  monthlyCost,
  splitWeek,
  weeklyCostAfterLop,
  type HourEntry,
} from "../lib/cost"
import { lockWeekSchema, saveHoursSchema, weekQuerySchema } from "../schemas/cost.schema"
import type { CostBoard, CostRow, HoursWeek, PersonWeek } from "../types"

const HR_ROLES: string[] = [SYSTEM_ROLES.HR_MANAGER, SYSTEM_ROLES.ADMIN, SYSTEM_ROLES.ADMIN_]

const dateOf = (iso: string) => new Date(`${iso}T00:00:00.000Z`)
const isoOf = (d: Date) => d.toISOString().slice(0, 10)

/** Monday plus six days: the Sunday that closes the week. */
function weekEnd(weekStart: string): Date {
  const d = dateOf(weekStart)
  d.setUTCDate(d.getUTCDate() + 6)
  return d
}

function isHr(session: Session): boolean {
  return (session.user.roles ?? []).some((r) => HR_ROLES.includes(r))
}

/**
 * Money is the sensitive half. Salary figures reach HR and payroll only; a manager sees the hours
 * their people booked and nothing in rupees.
 */
function canSeeMoney(session: Session): boolean {
  return isHr(session) || hasPermission(session, PERMISSIONS.PAYROLL_WRITE)
}

/** Only HR and payroll may type other people's hours or freeze a week. */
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

/** Themselves always; HR and payroll for anyone else. A manager reads but does not type. */
async function canEditHours(session: Session, employeeId: string): Promise<boolean> {
  if (employeeId === session.user.id) return true
  return canManage(session)
}

// ---------------------------------------------------------------------------
// Reading a week
// ---------------------------------------------------------------------------

const PERSON_SELECT = {
  id: true,
  firstName: true,
  lastName: true,
  employeeNo: true,
  designation: { select: { title: true } },
} as const

const PROJECT_SELECT = { id: true, name: true, shortName: true } as const

type ProjectRow = { id: string; name: string; shortName: string | null }

function projectOf(p: ProjectRow | null | undefined) {
  return p
    ? { id: p.id, name: p.name, shortName: p.shortName }
    : { id: null, name: "No project (overhead)", shortName: null }
}

/**
 * The cost board for one week: every person with hours that week, their pay split across the
 * projects they worked on, and the same figures rolled up per project.
 *
 * A locked week is read back from its snapshot, so a later pay rise never rewrites history.
 */
export async function getBoard(input: unknown, session: Session): Promise<ActionResult<CostBoard>> {
  return runAction(async () => {
    const q = weekQuerySchema.parse(input)
    const week = q.week ? weekStartOf(q.week) : weekStartOf(new Date())
    const money = canSeeMoney(session)

    const locked = await db.employeeWeekCost.findFirst({
      where: { weekStart: dateOf(week) },
      select: { id: true },
    })

    const people = locked
      ? await lockedWeek(week, money)
      : await liveWeek(week, session, money)

    // Everything the viewer may not see is dropped before the roll-up, so a manager's totals
    // match their rows instead of hinting at the rest of the company.
    const byProject = rollUp(people)
    return ok({
      weekStart: week,
      people,
      byProject,
      totals: {
        projectHours: round2(people.reduce((s, p) => s + p.projectHours, 0)),
        overheadHours: round2(people.reduce((s, p) => s + p.overheadHours, 0)),
        allocated: round2(people.reduce((s, p) => s + p.allocated, 0)),
        unallocated: round2(people.reduce((s, p) => s + p.unallocated, 0)),
        peopleWithoutSalary: people.filter((p) => p.monthlyCost === null).length,
      },
      locked: !!locked,
      canManage: canManage(session),
      canSeeMoney: money,
    })
  })
}

/** Compute from today's salary structures - what an unlocked week shows. */
async function liveWeek(week: string, session: Session, money: boolean): Promise<PersonWeek[]> {
  const entries = await db.employeeHourEntry.findMany({
    where: { workedOn: { gte: dateOf(week), lte: weekEnd(week) } },
    select: {
      employeeId: true,
      hours: true,
      project: { select: PROJECT_SELECT },
      projectId: true,
      employee: { select: PERSON_SELECT },
    },
  })
  if (entries.length === 0) return []

  const employeeIds = [...new Set(entries.map((e) => e.employeeId))]
  const visible = await filterVisible(session, employeeIds)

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
  const salaryBy = new Map(salaries.map((s) => [s.employeeId, s]))

  // Unpaid days knock the week down before it is split; paid leave does not, because the company
  // still paid for it.
  const lop = await lopDaysInWeek(visible, week)

  const out: PersonWeek[] = []
  for (const employeeId of visible) {
    const mine = entries.filter((e) => e.employeeId === employeeId)
    if (mine.length === 0) continue
    const who = mine[0]!.employee

    const salary = salaryBy.get(employeeId)
    const monthly = salary ? monthlyCost(salary) : null
    const weekly =
      monthly === null ? null : weeklyCostAfterLop(monthly, lop.get(employeeId) ?? 0)

    const split = splitWeek(
      mine.map((e): HourEntry => ({ projectId: e.projectId, hours: e.hours })),
      weekly ?? 0,
    )
    const projectById = new Map(mine.filter((e) => e.project).map((e) => [e.projectId, e.project!]))

    out.push({
      person: {
        id: who.id,
        name: `${who.firstName} ${who.lastName ?? ""}`.trim(),
        employeeNo: who.employeeNo,
        designation: who.designation?.title ?? null,
      },
      monthlyCost: monthly,
      weeklyCost: weekly,
      projectHours: split.projectHours,
      overheadHours: split.overheadHours,
      totalHours: split.totalHours,
      allocated: weekly === null ? 0 : split.allocated,
      unallocated: weekly === null ? 0 : split.unallocated,
      rows: split.rows.map(
        (r): CostRow => ({
          project: projectOf(r.projectId ? projectById.get(r.projectId) : null),
          hours: r.hours,
          cost: weekly === null ? 0 : r.cost,
          costPerHour: weekly === null ? null : costPerHour(r.cost, r.hours),
        }),
      ),
      lockedAt: null,
    })
  }
  return out.sort((a, b) => b.totalHours - a.totalHours)
}

/** Read a frozen week back exactly as it was locked. */
async function lockedWeek(week: string, money: boolean): Promise<PersonWeek[]> {
  const rows = await db.employeeWeekCost.findMany({
    where: { weekStart: dateOf(week) },
    select: {
      employeeId: true,
      projectId: true,
      hours: true,
      weeklyCost: true,
      cost: true,
      lockedAt: true,
      project: { select: PROJECT_SELECT },
      employee: { select: PERSON_SELECT },
    },
  })

  const byPerson = new Map<string, typeof rows>()
  for (const r of rows) byPerson.set(r.employeeId, [...(byPerson.get(r.employeeId) ?? []), r])

  const out: PersonWeek[] = []
  for (const [, mine] of byPerson) {
    const who = mine[0]!.employee
    const weekly = money ? mine[0]!.weeklyCost : null
    const projectRows = mine.filter((r) => r.projectId !== null)
    const overhead = mine.filter((r) => r.projectId === null)

    out.push({
      person: {
        id: who.id,
        name: `${who.firstName} ${who.lastName ?? ""}`.trim(),
        employeeNo: who.employeeNo,
        designation: who.designation?.title ?? null,
      },
      monthlyCost: weekly === null ? null : round2((weekly * 52) / 12),
      weeklyCost: weekly,
      projectHours: round2(projectRows.reduce((s, r) => s + r.hours, 0)),
      overheadHours: round2(overhead.reduce((s, r) => s + r.hours, 0)),
      totalHours: round2(mine.reduce((s, r) => s + r.hours, 0)),
      allocated: money ? round2(projectRows.reduce((s, r) => s + r.cost, 0)) : 0,
      unallocated: money
        ? round2(mine[0]!.weeklyCost - projectRows.reduce((s, r) => s + r.cost, 0))
        : 0,
      rows: mine.map(
        (r): CostRow => ({
          project: projectOf(r.project),
          hours: round2(r.hours),
          cost: money ? round2(r.cost) : 0,
          costPerHour: money ? costPerHour(r.cost, r.hours) : null,
        }),
      ),
      lockedAt: mine[0]!.lockedAt.toISOString(),
    })
  }
  return out.sort((a, b) => b.totalHours - a.totalHours)
}

function rollUp(people: readonly PersonWeek[]): CostRow[] {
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

/** Unpaid (LWP) days each person took inside this week. */
async function lopDaysInWeek(
  employeeIds: readonly string[],
  week: string,
): Promise<Map<string, number>> {
  const out = new Map<string, number>()
  if (employeeIds.length === 0) return out
  const start = dateOf(week)
  const end = weekEnd(week)

  const leaves = await db.leaveRequest.findMany({
    where: {
      employeeId: { in: [...employeeIds] },
      status: "APPROVED",
      leaveType: { isPaid: false },
      startDate: { lte: end },
      endDate: { gte: start },
    },
    select: { employeeId: true, startDate: true, endDate: true, totalDays: true },
  })

  for (const l of leaves) {
    // Only the part of the leave that falls inside this week counts against this week.
    let days = 0
    for (let d = new Date(l.startDate); d <= l.endDate; d.setUTCDate(d.getUTCDate() + 1)) {
      if (d >= start && d <= end) days += 1
    }
    // A half day stays a half day.
    const spanned = Math.max(
      1,
      Math.round((l.endDate.getTime() - l.startDate.getTime()) / 86_400_000) + 1,
    )
    const inWeek = days * (l.totalDays / spanned)
    out.set(l.employeeId, round2((out.get(l.employeeId) ?? 0) + inWeek))
  }
  return out
}

// ---------------------------------------------------------------------------
// Typing hours
// ---------------------------------------------------------------------------

/** One person's week of hours, for the sheet they type into. */
export async function getHoursWeek(
  input: unknown,
  session: Session,
): Promise<ActionResult<HoursWeek>> {
  return runAction(async () => {
    const q = weekQuerySchema.parse(input)
    const employeeId = q.employeeId ?? session.user.id
    const week = q.week ? weekStartOf(q.week) : weekStartOf(new Date())

    if (!(await canSeePerson(session, employeeId)))
      throw new ActionError("You can't see this person's hours", 403)

    const [entries, memberships, locked] = await Promise.all([
      db.employeeHourEntry.findMany({
        where: { employeeId, workedOn: { gte: dateOf(week), lte: weekEnd(week) } },
        select: {
          id: true,
          employeeId: true,
          projectId: true,
          workedOn: true,
          hours: true,
          note: true,
          project: { select: PROJECT_SELECT },
        },
        orderBy: { workedOn: "asc" },
      }),
      // Membership is held by the project's teams, not ProjectMember, which no project uses.
      db.project.findMany({
        where: { teams: { some: { members: { some: { employeeId } } } } },
        select: PROJECT_SELECT,
      }),
      db.employeeWeekCost.findFirst({
        where: { employeeId, weekStart: dateOf(week) },
        select: { id: true },
      }),
    ])

    // Their projects, plus anything already booked - a project they have since left must still show
    // its hours, or the week would silently lose time.
    const projects = new Map<string, { id: string; name: string; shortName: string | null }>()
    for (const p of memberships) projects.set(p.id, p)
    for (const e of entries) if (e.project) projects.set(e.project.id, e.project)

    return ok({
      weekStart: week,
      employeeId,
      entries: entries.map((e) => ({
        id: e.id,
        employeeId: e.employeeId,
        projectId: e.projectId,
        workedOn: isoOf(e.workedOn),
        hours: e.hours,
        note: e.note,
      })),
      projects: [...projects.values()]
        .map((p) => ({ id: p.id, name: p.name, shortName: p.shortName }))
        .sort((a, b) => a.name.localeCompare(b.name)),
      canEdit: !locked && (await canEditHours(session, employeeId)),
      locked: !!locked,
    })
  })
}

/**
 * Save a week of typed hours. Each cell is upserted on (employee, day, project); hours of 0 removes
 * the row, which is how a cleared box reaches here. A locked week is refused outright.
 */
export async function saveHours(
  input: unknown,
  session: Session,
): Promise<ActionResult<{ saved: number; removed: number }>> {
  return runAction(async () => {
    const v = saveHoursSchema.parse(input)
    if (!(await canEditHours(session, v.employeeId)))
      throw new ActionError("Only they, HR or payroll can enter these hours", 403)

    // The tenant guard scopes WHERE clauses, not payloads, so prove the ids belong to this tenant.
    const employee = await db.employee.findFirst({
      where: { id: v.employeeId },
      select: { id: true },
    })
    if (!employee) throw new ActionError("Employee not found", 404)

    const projectIds = [...new Set(v.entries.map((e) => e.projectId).filter(Boolean))] as string[]
    if (projectIds.length > 0) {
      const found = await db.project.findMany({
        where: { id: { in: projectIds } },
        select: { id: true },
      })
      if (found.length !== projectIds.length) throw new ActionError("Project not found", 404)
    }

    const weeks = [...new Set(v.entries.map((e) => weekStartOf(e.workedOn)))]
    const frozen = await db.employeeWeekCost.findFirst({
      where: { employeeId: v.employeeId, weekStart: { in: weeks.map(dateOf) } },
      select: { weekStart: true },
    })
    if (frozen)
      throw new ActionError(
        `The week of ${isoOf(frozen.weekStart)} is locked. Unlock it before changing hours.`,
        409,
      )

    for (const e of v.entries) {
      if (e.hours > 0) {
        const problem = hoursProblem(e.hours)
        if (problem) throw new ActionError(problem, 422)
      }
    }

    let saved = 0
    let removed = 0
    // One transaction: a half-written week would read as real hours.
    await db.$transaction(async (tx) => {
      for (const e of v.entries) {
        const where = {
          employeeId: v.employeeId,
          workedOn: dateOf(e.workedOn),
          projectId: e.projectId,
        }
        if (e.hours <= 0) {
          const gone = await tx.employeeHourEntry.deleteMany({ where })
          removed += gone.count
          continue
        }
        const existing = await tx.employeeHourEntry.findFirst({
          where,
          select: { id: true },
        })
        if (existing) {
          await tx.employeeHourEntry.update({
            where: { id: existing.id },
            data: { hours: e.hours, note: e.note ?? null },
          })
        } else {
          await tx.employeeHourEntry.create({
            data: { ...where, hours: e.hours, note: e.note ?? null, createdById: session.user.id },
          })
        }
        saved += 1
      }
    })

    return ok({ saved, removed })
  })
}

// ---------------------------------------------------------------------------
// Freezing a week
// ---------------------------------------------------------------------------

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
    const week = weekStartOf(v.week)

    if (v.unlock) {
      const gone = await db.employeeWeekCost.deleteMany({ where: { weekStart: dateOf(week) } })
      return ok({ week, locked: false, rows: gone.count })
    }

    const board = await liveWeek(week, session, true)
    if (board.length === 0) throw new ActionError("That week has no hours to lock", 422)

    const rows = await db.$transaction(async (tx) => {
      // Locking again replaces the old snapshot rather than adding to it.
      await tx.employeeWeekCost.deleteMany({ where: { weekStart: dateOf(week) } })
      let n = 0
      for (const p of board) {
        if (p.weeklyCost === null) continue // no salary on file: nothing to freeze
        for (const r of p.rows) {
          await tx.employeeWeekCost.create({
            data: {
              employeeId: p.person.id,
              weekStart: dateOf(week),
              projectId: r.project.id,
              hours: r.hours,
              weeklyCost: p.weeklyCost,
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
