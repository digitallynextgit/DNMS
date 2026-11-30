import "server-only"

import type { Prisma } from "@prisma/client"
import { db } from "@/server/db"
import { PERMISSIONS } from "@/lib/constants"
import { hasAnyPermission, hasPermission } from "@/lib/permissions"
import { toDateOnly } from "@/lib/dates"
import { isManagerOf } from "@/lib/reporting-line"
import { requirePermission, requireSession } from "@/server/action-guard"
import { ok, ActionError, runAction, type ActionResult } from "@/server/action-result"
import {
  DEFAULT_QUIZ_COLUMNS,
  MAX_COLUMNS,
  MAX_LABEL,
  MAX_NOTE,
  applyColumnEdit,
  dayScoresValue,
  isScore,
  parseColumns,
  parseDayScores,
  roundDatesProblem,
  roundDays,
  type QuizColumn,
} from "../lib/quiz"
import type { QuizColumnsResponse, QuizRound, QuizScorecardResponse } from "../types"

// The quiz scorecard: a recurring quiz, one round per period, each column scored 1-5. HR or the
// reporting manager scores; HR and admins own the rounds and the columns.

const PERSON = { select: { id: true, firstName: true, lastName: true } } as const
const NOT_FOUND = "Quiz scorecard not found"

type Session = Awaited<ReturnType<typeof requireSession>>

const dateOf = (iso: string) => new Date(`${toDateOnly(iso)}T00:00:00.000Z`)

/** HR edits anyone's; either manager edits their reports'; the employee reads their own. */
async function rightsFor(session: Session, employeeId: string) {
  const employee = await db.employee.findUnique({
    where: { id: employeeId },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      employeeNo: true,
      managerId: true,
      dottedManagerId: true,
      designation: { select: { title: true } },
      manager: PERSON,
    },
  })
  if (!employee) return null
  const hr = hasPermission(session, PERMISSIONS.ONBOARDING_WRITE)
  const hrRead = hr || hasAnyPermission(session, [PERMISSIONS.ONBOARDING_READ])
  const isManager = isManagerOf(employee, session.user.id)
  return {
    employee,
    canRead: hrRead || isManager || session.user.id === employeeId,
    canEdit: hr || isManager,
    canManage: hr,
  }
}

/** The company default, hidden ones included; the built-in four until HR first edits it. */
async function defaultColumns(): Promise<QuizColumn[]> {
  const rows = await db.quizScorecardColumn.findMany({ orderBy: { displayOrder: "asc" } })
  if (rows.length === 0) return DEFAULT_QUIZ_COLUMNS.map((c) => ({ ...c }))
  return rows.map((r) => ({ key: r.key, label: r.label, isActive: r.isActive }))
}

type RoundRow = {
  id: string
  roundNumber: number
  startDate: Date
  endDate: Date
  columns: Prisma.JsonValue
  scores: Prisma.JsonValue | null
  note: string | null
  scoredAt: Date | null
  scoredBy: { id: string; firstName: string; lastName: string | null } | null
}

/** Stored day scores, keeping only the days the round covers. */
function scoresByDayOf(r: Pick<RoundRow, "scores" | "startDate" | "endDate">) {
  const days = roundDays(r.startDate, r.endDate)
  const all = parseDayScores(r.scores, days[0] ?? "")
  return Object.fromEntries(days.filter((d) => all[d]).map((d) => [d, all[d]!]))
}

function toRound(r: RoundRow, fallback: QuizColumn[]): QuizRound {
  return {
    id: r.id,
    roundNumber: r.roundNumber,
    startDate: toDateOnly(r.startDate),
    endDate: toDateOnly(r.endDate),
    // A round written before a column list existed falls back to today's default rather than none.
    columns: parseColumns(r.columns) ?? fallback,
    scoresByDay: scoresByDayOf(r),
    note: r.note,
    scoredBy: r.scoredBy
      ? { id: r.scoredBy.id, firstName: r.scoredBy.firstName, lastName: r.scoredBy.lastName ?? "" }
      : null,
    scoredAt: r.scoredAt?.toISOString() ?? null,
  }
}

const ROUND_SELECT = {
  id: true,
  roundNumber: true,
  startDate: true,
  endDate: true,
  columns: true,
  scores: true,
  note: true,
  scoredAt: true,
  scoredBy: PERSON,
} as const

/** One person's quiz card: every round, newest first, with what the caller may do. */
export async function getQuizScorecard(
  employeeId: string,
): Promise<ActionResult<QuizScorecardResponse>> {
  return runAction(async () => {
    const session = await requireSession()
    const rights = await rightsFor(session, employeeId)
    if (!rights) throw new ActionError("Employee not found", 404)
    if (!rights.canRead) throw new ActionError("You can't see this quiz scorecard", 403)

    const [card, columns] = await Promise.all([
      db.quizScorecard.findUnique({
        where: { employeeId },
        select: {
          id: true,
          employeeId: true,
          // By date, not round number: rounds are numbered as they are added, which need not be
          // chronological if HR backfills an earlier week.
          rounds: { select: ROUND_SELECT, orderBy: { startDate: "desc" } },
        },
      }),
      defaultColumns(),
    ])

    const e = rights.employee
    return ok({
      scorecard: card
        ? {
            id: card.id,
            employeeId: card.employeeId,
            rounds: card.rounds.map((r) => toRound(r, columns)),
          }
        : null,
      employee: {
        id: e.id,
        firstName: e.firstName,
        lastName: e.lastName ?? "",
        employeeNo: e.employeeNo,
        designation: e.designation,
        manager: e.manager
          ? { id: e.manager.id, firstName: e.manager.firstName, lastName: e.manager.lastName ?? "" }
          : null,
      },
      defaultColumns: columns,
      canEdit: rights.canEdit,
      canManage: rights.canManage,
    })
  })
}

/** Add a round. It takes its own copy of the columns in force today. */
export async function addQuizRound(
  employeeId: string,
  input: { startDate: string; endDate: string },
): Promise<ActionResult<QuizRound>> {
  return runAction(async () => {
    const session = await requireSession()
    const rights = await rightsFor(session, employeeId)
    if (!rights) throw new ActionError("Employee not found", 404)
    if (!rights.canManage) throw new ActionError("Only HR can add a quiz round", 403)

    const problem = roundDatesProblem(input.startDate, input.endDate)
    if (problem) throw new ActionError(problem, 422)

    const columns = await defaultColumns()
    const card = await db.quizScorecard.upsert({
      where: { employeeId },
      create: { employeeId, createdById: session.user.id },
      update: {},
      select: { id: true },
    })

    const start = dateOf(input.startDate)
    const clash = await db.quizScorecardRound.findFirst({
      where: { scorecardId: card.id, startDate: start },
      select: { id: true },
    })
    if (clash) throw new ActionError("That round already exists on this card", 409)

    const last = await db.quizScorecardRound.findFirst({
      where: { scorecardId: card.id },
      orderBy: { roundNumber: "desc" },
      select: { roundNumber: true },
    })

    const round = await db.quizScorecardRound.create({
      data: {
        scorecardId: card.id,
        roundNumber: (last?.roundNumber ?? 0) + 1,
        startDate: start,
        endDate: dateOf(input.endDate),
        columns: columns as unknown as Prisma.InputJsonValue,
      },
      select: ROUND_SELECT,
    })
    return ok(toRound(round, columns))
  })
}

/** Score one day of a round, or change its note. Only the day and keys sent are touched. */
export async function scoreQuizRound(
  roundId: string,
  input: { day?: string; scores?: Record<string, unknown>; note?: string | null },
): Promise<ActionResult<QuizRound>> {
  return runAction(async () => {
    const session = await requireSession()
    const existing = await db.quizScorecardRound.findUnique({
      where: { id: roundId },
      select: { ...ROUND_SELECT, scorecard: { select: { employeeId: true } } },
    })
    if (!existing) throw new ActionError(NOT_FOUND, 404)

    const rights = await rightsFor(session, existing.scorecard.employeeId)
    if (!rights?.canEdit) throw new ActionError("You can't score this quiz round", 403)

    const columns = parseColumns(existing.columns) ?? (await defaultColumns())
    const keys = new Set(columns.map((c) => c.key))
    const byDay = scoresByDayOf(existing)
    const sent = Object.entries(input.scores ?? {})

    if (sent.length > 0) {
      const day = typeof input.day === "string" ? input.day.slice(0, 10) : ""
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) {
        throw new ActionError("Say which day the scores are for", 422)
      }
      if (!roundDays(existing.startDate, existing.endDate).includes(day)) {
        throw new ActionError("That day is not part of this round", 422)
      }
      const scores = { ...(byDay[day] ?? {}) }
      for (const [key, value] of sent) {
        if (!keys.has(key)) throw new ActionError(`Unknown column: ${key}`, 422)
        // null clears a score; anything else must be a real 1-5.
        if (value === null) delete scores[key]
        else if (isScore(value)) scores[key] = value
        else throw new ActionError("A score must be a whole number from 1 to 5", 422)
      }
      if (Object.keys(scores).length > 0) byDay[day] = scores
      else delete byDay[day]
    }

    if (input.note !== undefined && (input.note?.length ?? 0) > MAX_NOTE) {
      throw new ActionError(`Keep the note under ${MAX_NOTE} characters`, 422)
    }

    const firstScore = existing.scoredAt === null && Object.keys(byDay).length > 0
    const round = await db.quizScorecardRound.update({
      where: { id: roundId },
      data: {
        scores: dayScoresValue(byDay) as unknown as Prisma.InputJsonValue,
        ...(input.note !== undefined && { note: input.note?.trim() || null }),
        ...(firstScore && { scoredById: session.user.id, scoredAt: new Date() }),
      },
      select: ROUND_SELECT,
    })
    return ok(toRound(round, columns))
  })
}

/** Remove a round and its scores. HR only. */
export async function removeQuizRound(roundId: string): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const session = await requireSession()
    const existing = await db.quizScorecardRound.findUnique({
      where: { id: roundId },
      select: { id: true, scorecard: { select: { employeeId: true } } },
    })
    if (!existing) throw new ActionError(NOT_FOUND, 404)
    const rights = await rightsFor(session, existing.scorecard.employeeId)
    if (!rights?.canManage) throw new ActionError("Only HR can remove a quiz round", 403)

    await db.quizScorecardRound.delete({ where: { id: roundId } })
    return ok({ id: roundId })
  })
}

function checkColumnEdit(items: readonly { label: string }[]): void {
  if (items.length > MAX_COLUMNS) throw new ActionError(`Keep it to ${MAX_COLUMNS} columns`, 422)
  for (const i of items) {
    const label = i.label.trim()
    if (!label) throw new ActionError("Every column needs a name", 422)
    if (label.length > MAX_LABEL)
      throw new ActionError(`Keep a column name under ${MAX_LABEL} characters`, 422)
  }
}

/** Change one round's own columns, leaving every other round alone. */
export async function setRoundColumns(
  roundId: string,
  items: { key: string | null; label: string; isActive: boolean }[],
): Promise<ActionResult<QuizRound>> {
  return runAction(async () => {
    const session = await requireSession()
    const existing = await db.quizScorecardRound.findUnique({
      where: { id: roundId },
      select: { ...ROUND_SELECT, scorecard: { select: { employeeId: true } } },
    })
    if (!existing) throw new ActionError(NOT_FOUND, 404)
    const rights = await rightsFor(session, existing.scorecard.employeeId)
    if (!rights?.canManage) throw new ActionError("Only HR can change the columns", 403)

    checkColumnEdit(items)
    const current = parseColumns(existing.columns) ?? (await defaultColumns())
    const next = applyColumnEdit(
      current,
      items.map((i) => ({ ...i, label: i.label.trim() })),
    )

    const round = await db.quizScorecardRound.update({
      where: { id: roundId },
      data: { columns: next as unknown as Prisma.InputJsonValue },
      select: ROUND_SELECT,
    })
    return ok(toRound(round, next))
  })
}

/** The company default new rounds start from. */
export async function getQuizColumns(): Promise<ActionResult<QuizColumnsResponse>> {
  return runAction(async () => {
    await requirePermission(PERMISSIONS.ONBOARDING_READ)
    return ok({ columns: await defaultColumns() })
  })
}

/** Set the company default. Rounds already created keep their own copy. */
export async function setQuizColumns(
  items: { key: string | null; label: string; isActive: boolean }[],
): Promise<ActionResult<QuizColumnsResponse>> {
  return runAction(async () => {
    await requirePermission(PERMISSIONS.ONBOARDING_WRITE)
    checkColumnEdit(items)

    const current = await defaultColumns()
    const next = applyColumnEdit(
      current,
      items.map((i) => ({ ...i, label: i.label.trim() })),
    )

    await db.$transaction(async (tx) => {
      await tx.quizScorecardColumn.deleteMany({})
      for (const [i, c] of next.entries()) {
        await tx.quizScorecardColumn.create({
          data: { key: c.key, label: c.label, displayOrder: i, isActive: c.isActive },
        })
      }
    })
    return ok({ columns: next })
  })
}
