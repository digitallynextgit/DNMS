import { beforeEach, describe, expect, it, vi } from "vitest"
import type { Session } from "next-auth"

vi.mock("server-only", () => ({}))
vi.mock("@/lib/dates", async (orig) => ({
  ...(await orig<typeof import("@/lib/dates")>()),
  indiaToday: () => "2026-12-03",
}))

// An in-memory sheet and payroll. Weeks: 23-29 Nov, then 30 Nov - 6 Dec. A task's `day` is the
// day the My Work sheet shows it in (its dueDate).
type Task = { assigneeId: string; projectId: string | null; day: string; hours: number }
type Pay = { monthly: number; joined?: string; left?: string; status?: string }

const PEOPLE: Record<string, { id: string; firstName: string; lastName: string }> = {
  a: { id: "a", firstName: "Asha", lastName: "R" },
  b: { id: "b", firstName: "Bala", lastName: "S" },
  c: { id: "c", firstName: "Chirag", lastName: "T" },
  d: { id: "d", firstName: "Dev", lastName: "U" },
  e: { id: "e", firstName: "Esha", lastName: "V" },
  f: { id: "f", firstName: "Farah", lastName: "W" },
  g: { id: "g", firstName: "Gopal", lastName: "X" },
}
const PROJECTS: Record<string, { id: string; name: string; shortName: string }> = {
  p: { id: "p", name: "Project P", shortName: "P" },
  q: { id: "q", name: "Project Q", shortName: "Q" },
}

let tasks: Task[] = []
let payroll: Record<string, Pay> = {}
let managerOf: Record<string, string> = {}

const day = (d: Date) => d.toISOString().slice(0, 10)
const date = (iso: string) => new Date(`${iso}T00:00:00.000Z`)
const person = (id: string) => ({ ...PEOPLE[id]!, employeeNo: null, designation: null })

vi.mock("@/server/db", () => ({
  db: {
    projectTask: {
      findMany: vi.fn(async ({ where }: { where: { dueDate: { gte: Date; lte: Date } } }) =>
        tasks
          .filter((t) => t.day >= day(where.dueDate.gte) && t.day <= day(where.dueDate.lte))
          .map((t) => ({
            assigneeId: t.assigneeId,
            projectId: t.projectId,
            dueDate: date(t.day),
            estimatedHours: t.hours,
            project: t.projectId ? PROJECTS[t.projectId] : null,
            assignee: person(t.assigneeId),
          })),
      ),
    },
    salaryStructure: {
      findMany: vi.fn(async () =>
        Object.entries(payroll).map(([id, p]) => ({
          employeeId: id,
          basicSalary: p.monthly,
          hra: 0,
          conveyance: 0,
          medicalAllowance: 0,
          telephoneAllowance: 0,
          otherAllowances: 0,
          pfEmployer: 0,
          esi: 0,
          employee: {
            ...person(id),
            status: p.status ?? "ACTIVE",
            dateOfJoining: p.joined ? date(p.joined) : null,
            lastWorkingDate: p.left ? date(p.left) : null,
          },
        })),
      ),
    },
    leaveRequest: {
      // Chirag took Tuesday 24 Nov unpaid.
      findMany: vi.fn(async ({ where }: { where: { employeeId: { in: string[] } } }) =>
        where.employeeId.in.includes("c")
          ? [
              {
                employeeId: "c",
                startDate: date("2026-11-24"),
                endDate: date("2026-11-24"),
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
}))

vi.mock("@/lib/permissions", () => ({ hasPermission: () => false }))

import { getBoard } from "./cost.service"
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
const ids = (b: CostBoard) => b.people.map((p) => p.person.id).sort()
const rowCost = (b: CostBoard, id: string, project: string | null) =>
  personIn(b, id)?.rows.find((r) => r.project.id === project)?.cost ?? 0

/** Adds up per person and project (and each person's unallocated pay) over several boards. */
function sum(boards: CostBoard[]) {
  const out: Record<string, number> = {}
  const add = (k: string, v: number) => (out[k] = Math.round(((out[k] ?? 0) + v) * 100) / 100)
  for (const b of boards)
    for (const p of b.people) {
      add(`${p.person.id}|unallocated`, p.unallocated)
      for (const r of p.rows) add(`${p.person.id}|${r.project.id}`, r.cost)
    }
  return out
}
const daysOf = (from: string, n: number) =>
  Array.from({ length: n }, (_, i) => {
    const d = date(from)
    d.setUTCDate(d.getUTCDate() + i)
    return day(d)
  })

const WEEK = "2026-11-23"
const NEXT = "2026-11-30"
const WEEKLY_A = 12000 // 52000 a month * 12 / 52
const WEEKLY_26K = 6000

beforeEach(() => {
  tasks = [
    { assigneeId: "a", projectId: "p", day: "2026-11-23", hours: 4 },
    { assigneeId: "a", projectId: "q", day: "2026-11-25", hours: 4 },
    { assigneeId: "a", projectId: null, day: "2026-11-27", hours: 2 },
    { assigneeId: "a", projectId: "p", day: "2026-12-01", hours: 8 },
    { assigneeId: "b", projectId: "p", day: "2026-11-26", hours: 5 },
    { assigneeId: "c", projectId: "p", day: "2026-11-23", hours: 8 },
  ]
  payroll = {
    a: { monthly: 52000, joined: "2026-10-12" },
    c: { monthly: 26000 },
    d: { monthly: 26000, joined: "2026-11-25" }, // joins on a Wednesday, logs nothing
    e: { monthly: 26000, joined: "2026-10-01", left: "2026-11-24" }, // last day a Tuesday
    f: { monthly: 26000, joined: "2026-12-01" }, // joins the week after
    g: { monthly: 26000, status: "RESIGNED" }, // gone, no last day on file
  }
  managerOf = {}
})

describe("a week", () => {
  it("splits each person's pay by their hours, unpaid days off first", async () => {
    const b = await board({ week: WEEK })
    expect(b).toMatchObject({ from: WEEK, to: "2026-11-29" })
    expect(personIn(b, "a")?.cost).toBe(WEEKLY_A)
    expect(rowCost(b, "a", "p")).toBe(6000)
    expect(rowCost(b, "a", "q")).toBe(6000)
    expect(personIn(b, "c")?.cost).toBe(weeklyCostAfterLop(26000, 1))
  })

  it("lists everyone on the payroll, hours or not, only while employed", async () => {
    const b = await board({ week: WEEK })
    expect(ids(b)).toEqual(["a", "c", "d", "e"])
    // Dev: Wednesday to Friday paid, nothing on the sheet, so none of it reached a project.
    expect(personIn(b, "d")).toMatchObject({
      cost: 3600,
      allocated: 0,
      unallocated: 3600,
      totalHours: 0,
      rows: [],
    })
    // Esha: Monday and Tuesday.
    expect(personIn(b, "e")).toMatchObject({ cost: 2400, unallocated: 2400 })
    expect(b.totals.unallocated).toBe(6000)

    const next = await board({ week: NEXT })
    expect(ids(next)).toEqual(["a", "c", "d", "f"])
    expect(personIn(next, "f")?.cost).toBe(weeklyCostAfterLop(26000, 1)) // joins Tuesday
    expect(personIn(next, "d")?.cost).toBe(WEEKLY_26K)
  })

  it("leaves out hours with no salary behind them, and names who", async () => {
    const b = await board({ week: WEEK })
    expect(personIn(b, "b")).toBeUndefined()
    expect(b.withoutSalary).toEqual([
      { person: { id: "b", name: "Bala S", employeeNo: null, designation: null }, hours: 5 },
    ])
    // P carries Asha's 4h and Chirag's 8h only.
    expect(b.byProject.find((r) => r.project.id === "p")).toMatchObject({ hours: 12 })
    expect(b.totals.projectHours).toBe(16)
  })

  it("defaults to this week so far", async () => {
    const b = await board({})
    expect(b).toMatchObject({ from: NEXT, to: "2026-12-03" })
  })

  it("adds the days of a week up to the week", async () => {
    const days = await Promise.all(daysOf(WEEK, 7).map((d) => board({ from: d, to: d })))
    expect(sum(days)).toEqual(sum([await board({ week: WEEK })]))
  })

  it("adds the weeks up to a longer range", async () => {
    const weeks = [await board({ week: WEEK }), await board({ week: NEXT })]
    expect(sum([await board({ from: WEEK, to: "2026-12-06" })])).toEqual(sum(weeks))
  })
})

describe("who sees what", () => {
  it("shows a manager their own people's hours, and no money or payroll", async () => {
    managerOf = { a: "boss", d: "boss" }
    const b = await board({ week: WEEK }, MANAGER)
    expect(b.canSeeMoney).toBe(false)
    // Dev logged nothing, so a manager does not see him: the payroll list is HR's.
    expect(ids(b)).toEqual(["a"])
    expect(personIn(b, "a")).toMatchObject({ cost: null, totalHours: 10, allocated: 0 })
    expect(b.byProject.every((r) => r.cost === 0)).toBe(true)
    expect(b.withoutSalary).toEqual([])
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
