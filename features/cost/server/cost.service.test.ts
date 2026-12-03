import { beforeEach, describe, expect, it, vi } from "vitest"
import type { Session } from "next-auth"

vi.mock("server-only", () => ({}))
vi.mock("@/lib/dates", async (orig) => ({
  ...(await orig<typeof import("@/lib/dates")>()),
  indiaToday: () => "2026-12-03",
}))

// An in-memory sheet. Weeks: 23-29 Nov, then 30 Nov - 6 Dec.
type Task = { assigneeId: string; projectId: string | null; day: string; hours: number }
type Snap = {
  employeeId: string
  weekStart: Date
  projectId: string | null
  hours: number
  weeklyCost: number
  cost: number
}

const PEOPLE: Record<string, { id: string; firstName: string; lastName: string }> = {
  a: { id: "a", firstName: "Asha", lastName: "R" },
  b: { id: "b", firstName: "Bala", lastName: "S" },
  c: { id: "c", firstName: "Chirag", lastName: "T" },
}
const PROJECTS: Record<string, { id: string; name: string; shortName: string }> = {
  p: { id: "p", name: "Project P", shortName: "P" },
  q: { id: "q", name: "Project Q", shortName: "Q" },
}
const salary = (monthly: number) => ({
  basicSalary: monthly,
  hra: 0,
  conveyance: 0,
  medicalAllowance: 0,
  telephoneAllowance: 0,
  otherAllowances: 0,
  pfEmployer: 0,
  esi: 0,
})

let tasks: Task[] = []
let snapshot: Snap[] = []
let salaries: Record<string, number> = {}
let managerOf: Record<string, string> = {}

const day = (d: Date) => d.toISOString().slice(0, 10)
const person = (id: string) => ({ ...PEOPLE[id]!, employeeNo: null, designation: null })

vi.mock("@/server/db", () => {
  const employeeWeekCost = {
    findMany: vi.fn(async ({ where }: { where: { weekStart: { in: Date[] } } }) => {
      const weeks = where.weekStart.in.map(day)
      return snapshot
        .filter((r) => weeks.includes(day(r.weekStart)))
        .map((r) => ({
          ...r,
          project: r.projectId ? PROJECTS[r.projectId] : null,
          employee: person(r.employeeId),
        }))
    }),
    deleteMany: vi.fn(async ({ where }: { where: { weekStart: Date } }) => {
      const before = snapshot.length
      snapshot = snapshot.filter((r) => day(r.weekStart) !== day(where.weekStart))
      return { count: before - snapshot.length }
    }),
    create: vi.fn(async ({ data }: { data: Snap }) => {
      snapshot.push({ ...data })
      return data
    }),
  }
  return {
    db: {
      employeeWeekCost,
      $transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn({ employeeWeekCost }),
      projectTask: {
        findMany: vi.fn(async ({ where }: { where: { startDate: { gte: Date; lte: Date } } }) =>
          tasks
            .filter((t) => t.day >= day(where.startDate.gte) && t.day <= day(where.startDate.lte))
            .map((t) => ({
              assigneeId: t.assigneeId,
              projectId: t.projectId,
              startDate: new Date(`${t.day}T00:00:00.000Z`),
              estimatedHours: t.hours,
              project: t.projectId ? PROJECTS[t.projectId] : null,
              assignee: person(t.assigneeId),
            })),
        ),
      },
      salaryStructure: {
        findMany: vi.fn(async ({ where }: { where: { employeeId: { in: string[] } } }) =>
          where.employeeId.in
            .filter((id) => salaries[id] !== undefined)
            .map((id) => ({ employeeId: id, ...salary(salaries[id]!) })),
        ),
      },
      leaveRequest: {
        // Chirag took Tuesday 24 Nov unpaid.
        findMany: vi.fn(async ({ where }: { where: { employeeId: { in: string[] } } }) =>
          where.employeeId.in.includes("c")
            ? [
                {
                  employeeId: "c",
                  startDate: new Date("2026-11-24T00:00:00.000Z"),
                  endDate: new Date("2026-11-24T00:00:00.000Z"),
                  totalDays: 1,
                },
              ]
            : [],
        ),
      },
      employee: {
        findUnique: vi.fn(async ({ where }: { where: { id: string } }) => ({
          managerId: managerOf[where.id] ?? null,
          dottedManagerId: null,
        })),
      },
      projectTeam: { findFirst: vi.fn(async () => null) },
    },
  }
})

vi.mock("@/lib/permissions", () => ({ hasPermission: () => false }))

import { getBoard, lockWeek } from "./cost.service"
import { weeklyCostAfterLop } from "../lib/cost"
import type { CostBoard } from "../types"

const HR = { user: { id: "hr", roles: ["hr_manager"] } } as unknown as Session
const MANAGER = { user: { id: "boss", roles: ["employee"] } } as unknown as Session

async function board(q: Record<string, string>, session = HR): Promise<CostBoard> {
  const r = await getBoard(q, session)
  if (!r.ok) throw new Error(r.error)
  return r.data
}
const personIn = (b: CostBoard, id: string) => b.people.find((p) => p.person.id === id)
const rowCost = (b: CostBoard, id: string, project: string | null) =>
  personIn(b, id)?.rows.find((r) => r.project.id === project)?.cost ?? 0

/** Adds up per person and project over several boards. */
function sum(boards: CostBoard[]) {
  const out: Record<string, number> = {}
  for (const b of boards)
    for (const p of b.people)
      for (const r of p.rows) {
        const k = `${p.person.id}|${r.project.id}`
        out[k] = Math.round(((out[k] ?? 0) + r.cost) * 100) / 100
      }
  return out
}
const daysOf = (from: string, n: number) =>
  Array.from({ length: n }, (_, i) => {
    const d = new Date(`${from}T00:00:00.000Z`)
    d.setUTCDate(d.getUTCDate() + i)
    return day(d)
  })

const WEEK = "2026-11-23"
const WEEKLY_A = 12000 // 52000 a month * 12 / 52

beforeEach(() => {
  tasks = [
    { assigneeId: "a", projectId: "p", day: "2026-11-23", hours: 4 },
    { assigneeId: "a", projectId: "q", day: "2026-11-25", hours: 4 },
    { assigneeId: "a", projectId: null, day: "2026-11-27", hours: 2 },
    { assigneeId: "a", projectId: "p", day: "2026-12-01", hours: 8 },
    { assigneeId: "b", projectId: "p", day: "2026-11-26", hours: 5 },
    { assigneeId: "c", projectId: "p", day: "2026-11-23", hours: 8 },
  ]
  snapshot = []
  salaries = { a: 52000, c: 26000 }
  managerOf = {}
})

describe("a live week", () => {
  it("splits each person's week by their hours, unpaid days off first", async () => {
    const b = await board({ week: WEEK })
    expect(b).toMatchObject({ from: WEEK, to: "2026-11-29", week: WEEK, locked: false })
    expect(personIn(b, "a")?.cost).toBe(WEEKLY_A)
    expect(rowCost(b, "a", "p")).toBe(6000)
    expect(rowCost(b, "a", "q")).toBe(6000)
    expect(personIn(b, "b")).toMatchObject({ cost: null, totalHours: 5 })
    expect(personIn(b, "c")?.cost).toBe(weeklyCostAfterLop(26000, 1))
    expect(b.totals.peopleWithoutSalary).toBe(1)
  })

  it("defaults to this week so far", async () => {
    const b = await board({})
    expect(b).toMatchObject({ from: "2026-11-30", to: "2026-12-03", week: null })
  })

  it("adds the days of a week up to the week", async () => {
    const days = await Promise.all(daysOf(WEEK, 7).map((d) => board({ from: d, to: d })))
    expect(sum(days)).toEqual(sum([await board({ week: WEEK })]))
  })
})

describe("a locked week", () => {
  it("keeps its frozen figures after a pay rise, whole or in part", async () => {
    const locked = await lockWeek({ week: "2026-11-25" }, HR)
    expect(locked).toMatchObject({ ok: true, data: { week: WEEK, locked: true } })
    // Bala has no salary, so nothing of his is frozen.
    expect(snapshot.some((r) => r.employeeId === "b")).toBe(false)

    salaries.a = 104000 // a pay rise after the lock
    const whole = await board({ week: WEEK })
    expect(whole).toMatchObject({ locked: true, lockedWeeks: [WEEK] })
    expect(personIn(whole, "a")?.cost).toBe(WEEKLY_A)
    expect(personIn(whole, "b")).toBeUndefined()

    // Monday alone: P's hours were all on Monday, so all of P's frozen cost.
    const monday = await board({ from: WEEK, to: WEEK })
    expect(rowCost(monday, "a", "p")).toBe(6000)
    expect(monday.week).toBeNull()
    expect(monday.lockedWeeks).toEqual([WEEK])

    // Its days still add up to it, and only the snapshot's people count in part too.
    const days = await Promise.all(daysOf(WEEK, 7).map((d) => board({ from: d, to: d })))
    expect(sum(days)).toEqual(sum([whole]))
    expect(days.some((d) => personIn(d, "b"))).toBe(false)
  })

  it("mixes a frozen week with a live one in the same range", async () => {
    await lockWeek({ week: WEEK }, HR)
    salaries.a = 104000
    const b = await board({ from: WEEK, to: "2026-12-06" })
    // Frozen week at the old pay, plus the live week at the new pay (all on P).
    expect(personIn(b, "a")?.cost).toBe(WEEKLY_A + 24000)
    expect(rowCost(b, "a", "p")).toBe(6000 + 24000)
  })

  it("goes back to live figures once unlocked", async () => {
    await lockWeek({ week: WEEK }, HR)
    salaries.a = 104000
    await lockWeek({ week: WEEK, unlock: true }, HR)
    const b = await board({ week: WEEK })
    expect(b.locked).toBe(false)
    expect(personIn(b, "a")?.cost).toBe(24000)
  })

  it("only lets HR or payroll lock", async () => {
    const r = await lockWeek({ week: WEEK }, MANAGER)
    expect(r).toMatchObject({ ok: false, status: 403 })
  })
})

describe("who sees what", () => {
  it("shows a manager their own people's hours and no money", async () => {
    managerOf = { a: "boss" }
    const b = await board({ week: WEEK }, MANAGER)
    expect(b.canSeeMoney).toBe(false)
    expect(b.people.map((p) => p.person.id)).toEqual(["a"])
    expect(personIn(b, "a")).toMatchObject({ cost: null, totalHours: 10, allocated: 0 })
    expect(b.byProject.every((r) => r.cost === 0)).toBe(true)
  })

  it("hides a locked week's other people from a manager too", async () => {
    await lockWeek({ week: WEEK }, HR)
    managerOf = { a: "boss" }
    const b = await board({ week: WEEK }, MANAGER)
    expect(b.people.map((p) => p.person.id)).toEqual(["a"])
    expect(personIn(b, "a")?.cost).toBeNull()
  })
})

describe("bad ranges", () => {
  it.each([
    [{ from: "2026-12-05", to: "2026-12-01" }, "from must be on or before to"],
    [{ from: "2026-12-01" }, "Give both from and to"],
    [{ from: "2025-01-01", to: "2026-12-01" }, "at most 366 days"],
    [{ from: "1-12-2026", to: "2026-12-01" }, "YYYY-MM-DD"],
  ])("refuses %o", async (q, message) => {
    const r = await getBoard(q, HR)
    expect(r.ok).toBe(false)
    if (!r.ok) {
      expect(r.status).toBe(422)
      expect(r.error).toContain(message)
    }
  })
})
