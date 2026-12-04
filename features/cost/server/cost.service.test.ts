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
// P earns 20,000 (set on its Overview); Q has no earnings set.
const PROJECTS: Record<
  string,
  { id: string; name: string; shortName: string; earnings: number | null }
> = {
  p: { id: "p", name: "Project P", shortName: "P", earnings: 20000 },
  q: { id: "q", name: "Project Q", shortName: "Q", earnings: null },
}

let tasks: Task[] = []
let payroll: Record<string, Pay> = {}
let managerOf: Record<string, string> = {}
// Project cost > Fixed cost: saved months, and company holidays.
type Fixed = { month: string; items: { name: string; amount: number }[]; projectIds: string[] }
let fixedMonths: Fixed[] = []
let holidays: { day: string; name: string }[] = []
// Earnings history: each change applies from its day.
type Change = { projectId: string; earnings: number | null; from: string; at?: string }
let earningsChanges: Change[] = []
// Units: results entered on goal parts, credited to the part's owner.
type Units = { ownerId: string | null; projectId: string; day: string; units: number }
let unitResults: Units[] = []

const day = (d: Date) => d.toISOString().slice(0, 10)
const date = (iso: string) => new Date(`${iso}T00:00:00.000Z`)
const person = (id: string) => ({ ...PEOPLE[id]!, employeeNo: null, designation: null })

vi.mock("@/server/db", () => ({
  db: {
    projectTask: {
      findMany: vi.fn(
        async ({
          where,
        }: {
          where: { dueDate: { gte: Date; lte: Date }; assigneeId: string | { not: null } }
        }) =>
          tasks
            .filter((t) => t.day >= day(where.dueDate.gte) && t.day <= day(where.dueDate.lte))
            .filter(
              (t) => typeof where.assigneeId !== "string" || t.assigneeId === where.assigneeId,
            )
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
      findFirst: vi.fn(async ({ where }: { where: { employeeId: string } }) =>
        payroll[where.employeeId] ? { id: `s-${where.employeeId}` } : null,
      ),
      findMany: vi.fn(async ({ where }: { where: { employeeId?: string } }) =>
        Object.entries(payroll)
          .filter(([id]) => !where.employeeId || id === where.employeeId)
          .map(([id, p]) => ({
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
    fixedCostMonth: {
      // Newest first, up to the month asked about, as loadFixedMonths reads them.
      findMany: vi.fn(async ({ where }: { where: { month: { lte: string } } }) =>
        fixedMonths
          .filter((m) => m.month <= where.month.lte)
          .sort((a, b) => b.month.localeCompare(a.month))
          .map((m) => ({
            month: m.month,
            updatedAt: date(`${m.month}-01`),
            updatedById: null,
            items: m.items,
            projects: m.projectIds.map((projectId) => ({ projectId })),
          })),
      ),
    },
    projectGoalResult: {
      findMany: vi.fn(
        async ({
          where,
        }: {
          where: { recordedFor: { gte: Date; lte: Date }; goal: { ownerId?: { in: string[] } } }
        }) =>
          unitResults
            .filter((u) => !where.goal.ownerId || where.goal.ownerId.in.includes(u.ownerId ?? ""))
            .filter(
              (u) => u.day >= day(where.recordedFor.gte) && u.day <= day(where.recordedFor.lte),
            )
            .map((u) => ({
              value: u.units,
              recordedFor: date(u.day),
              goal: { ownerId: u.ownerId, project: PROJECTS[u.projectId] },
            })),
      ),
    },
    projectEarningsChange: {
      findMany: vi.fn(async ({ where }: { where: { projectId: { in: string[] } } }) =>
        earningsChanges
          .filter((c) => where.projectId.in.includes(c.projectId))
          .map((c) => ({
            projectId: c.projectId,
            earnings: c.earnings,
            effectiveFrom: date(c.from),
            changedAt: new Date(c.at ?? `${c.from}T06:00:00.000Z`),
          })),
      ),
    },
    holiday: {
      findMany: vi.fn(async ({ where }: { where: { date: { gte: Date; lte: Date } } }) =>
        holidays
          .filter((h) => h.day >= day(where.date.gte) && h.day <= day(where.date.lte))
          .map((h) => ({ date: date(h.day), name: h.name })),
      ),
    },
  },
}))

vi.mock("@/lib/permissions", () => ({ hasPermission: () => false }))

import { getBoard, getMyCost, getMySalaryCheck } from "./cost.service"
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
  fixedMonths = []
  holidays = []
  // P earns 500 a unit since 1 Nov; Q has no earnings. No units sold unless a test says so.
  earningsChanges = [{ projectId: "p", earnings: 500, from: "2026-11-01" }]
  unitResults = []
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

// November 2026 has 21 working days. 1,68,000 shared by one project (P):
// 1,68,000 / (1 x 21 x 8) = 1,000 per project hour.
const NOV: Fixed = {
  month: "2026-11",
  items: [{ name: "Rent", amount: 168000 }],
  projectIds: ["p"],
}
const fixedOf = (b: CostBoard, id: string, project: string | null) =>
  personIn(b, id)?.rows.find((r) => r.project.id === project)?.fixed ?? 0

describe("fixed cost", () => {
  it("charges each hour on an active project the month's rate, on top of pay", async () => {
    fixedMonths = [NOV]
    const b = await board({ week: WEEK })
    // Asha: 4h on P at 1,000; Q isn't ticked; no-project hours carry nothing.
    expect(fixedOf(b, "a", "p")).toBe(4000)
    expect(fixedOf(b, "a", "q")).toBe(0)
    expect(fixedOf(b, "a", null)).toBe(0)
    expect(personIn(b, "a")?.fixed).toBe(4000)
    // Chirag: 8h on P.
    expect(personIn(b, "c")?.fixed).toBe(8000)
    // Pay is untouched; total and per hour include the fixed cost.
    const row = personIn(b, "a")!.rows.find((r) => r.project.id === "p")!
    expect(row).toMatchObject({ cost: 6000, fixed: 4000, total: 10000, costPerHour: 2500 })
    expect(b.totals).toMatchObject({
      fixed: 12000,
      allocated: WEEKLY_A + weeklyCostAfterLop(26000, 1),
    })
  })

  it("adds up a project's fixed cost from everyone's hours on it", async () => {
    fixedMonths = [NOV]
    const b = await board({ week: WEEK })
    const p = b.byProject.find((r) => r.project.id === "p")!
    expect(p.fixed).toBe(fixedOf(b, "a", "p") + fixedOf(b, "c", "p"))
    expect(p.total).toBe(p.cost + p.fixed)
    expect(p.costPerHour).toBe(Math.round((p.total / p.hours) * 100) / 100)
    // Bala has no salary structure: his 5h stay out, fixed cost included.
    expect(p.hours).toBe(12)
  })

  it("names the hours on projects not ticked as active", async () => {
    fixedMonths = [NOV]
    const b = await board({ week: WEEK })
    expect(b.fixedSkipped).toEqual([
      { project: { id: "q", name: "Project Q", shortName: "Q" }, hours: 4 },
    ])
  })

  it("measures the charged amount against the days' share of the month", async () => {
    fixedMonths = [NOV]
    const b = await board({ week: WEEK })
    // Five of November's 21 working days.
    expect(b.totals.fixedForDays).toBe(40000)
    expect(b.fixedMonths).toEqual([
      {
        month: "2026-11",
        source: "saved",
        sourceMonth: "2026-11",
        total: 168000,
        projects: 1,
        workingDays: 21,
        perHour: 1000,
        forDays: 40000,
      },
    ])
  })

  it("carries the latest earlier month into one with nothing saved, at its own working days", async () => {
    fixedMonths = [NOV]
    holidays = [{ day: "2026-12-25", name: "Christmas" }]
    const b = await board({ week: NEXT })
    const dec = b.fixedMonths.find((m) => m.month === "2026-12")!
    // December: 23 weekdays less Christmas = 22, so 1,68,000 / (22 x 8).
    expect(dec).toMatchObject({ source: "carried", sourceMonth: "2026-11", workingDays: 22 })
    expect(dec.perHour).toBeCloseTo(954.55, 2)
    // Asha's 8h on P on 1 Dec take December's rate.
    expect(fixedOf(b, "a", "p")).toBeCloseTo((8 * 168000) / (22 * 8), 2)
    // Monday 30 Nov is November's: one working day of it.
    expect(b.fixedMonths.find((m) => m.month === "2026-11")?.forDays).toBe(8000)
  })

  it("charges nothing, and says so, for a month not set up or with nothing ticked", async () => {
    let b = await board({ week: WEEK })
    expect(b.totals).toMatchObject({ fixed: 0, fixedForDays: 0 })
    expect(b.fixedMonths[0]).toMatchObject({ source: "none", perHour: null })
    expect(b.fixedSkipped).toEqual([])

    fixedMonths = [{ ...NOV, projectIds: [] }]
    b = await board({ week: WEEK })
    expect(b.totals.fixed).toBe(0)
    expect(b.fixedMonths[0]).toMatchObject({ source: "saved", projects: 0, perHour: null })
    // Nothing ticked: all of the days' fixed cost shows as not charged.
    expect(b.totals.fixedForDays).toBe(40000)
  })

  it("adds the days of a week up to the week", async () => {
    fixedMonths = [NOV]
    const fixedSum = (bs: CostBoard[]) => {
      const out: Record<string, number> = {}
      for (const b of bs)
        for (const p of b.people)
          for (const r of p.rows) {
            const k = `${p.person.id}|${r.project.id}`
            out[k] = Math.round(((out[k] ?? 0) + r.fixed) * 100) / 100
          }
      return out
    }
    const days = await Promise.all(daysOf(WEEK, 7).map((d) => board({ from: d, to: d })))
    expect(fixedSum(days)).toEqual(fixedSum([await board({ week: WEEK })]))
    const forDays = days.reduce((s, b) => s + b.totals.fixedForDays, 0)
    expect(Math.round(forDays)).toBe(40000)
  })

  it("shows a manager no fixed cost at all", async () => {
    fixedMonths = [NOV]
    managerOf = { a: "boss" }
    const b = await board({ week: WEEK }, MANAGER)
    expect(b.fixedMonths).toEqual([])
    expect(b.totals.fixed).toBe(0)
    expect(personIn(b, "a")?.rows.every((r) => r.fixed === 0 && r.total === 0)).toBe(true)
  })
})

describe("their own Project cost tab", () => {
  const as = (id: string) => ({ user: { id, roles: ["employee"] } }) as unknown as Session

  it("gives someone with a salary structure their own card, and only theirs", async () => {
    fixedMonths = [NOV]
    const r = await getMyCost({ from: WEEK, to: "2026-11-29" }, as("a"))
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.data.hasSalary).toBe(true)
    expect(r.data.person?.person.id).toBe("a")
    // The same figures HR sees for them.
    expect(r.data.person).toEqual(personIn(await board({ week: WEEK }), "a"))
    expect(r.data.fixedMonths[0]?.perHour).toBe(1000)
  })

  it("shows the pay of a week with no hours as not charged", async () => {
    const r = await getMyCost({ from: WEEK, to: "2026-11-29" }, as("d"))
    expect(r.ok && r.data.person).toMatchObject({ cost: 3600, totalHours: 0, rows: [] })
  })

  it("gives someone with no salary structure nothing", async () => {
    const r = await getMyCost({ from: WEEK, to: "2026-11-29" }, as("b"))
    expect(r).toEqual({
      ok: true,
      data: { from: WEEK, to: "2026-11-29", hasSalary: false, person: null, fixedMonths: [] },
    })
  })

  it("says, cheaply, whether the link and tabs show", async () => {
    expect(await getMySalaryCheck(as("a"))).toEqual({ ok: true, data: { hasSalary: true } })
    expect(await getMySalaryCheck(as("b"))).toEqual({ ok: true, data: { hasSalary: false } })
  })

  it("defaults to this week so far", async () => {
    const r = await getMyCost({}, as("a"))
    expect(r.ok && r.data).toMatchObject({ from: NEXT, to: "2026-12-03" })
  })
})

describe("earnings: units x earnings per unit (By person)", () => {
  const rowOf = (b: CostBoard, id: string, project: string | null) =>
    personIn(b, id)!.rows.find((r) => r.project.id === project)

  it("multiplies the units their goal parts recorded by the project's earnings per unit", async () => {
    fixedMonths = [NOV]
    // Karan's example: Asha sold 5 units of P (500 a unit) that week.
    unitResults = [{ ownerId: "a", projectId: "p", day: "2026-11-24", units: 5 }]
    const b = await board({ week: WEEK })
    // Asha on P: pay 6,000 + fixed 4,000 = 10,000; earned 5 x 500 = 2,500.
    expect(rowOf(b, "a", "p")).toMatchObject({
      units: 5,
      total: 10000,
      earnings: 2500,
      profit: -7500,
    })
  })

  it("earns nothing for someone who sold no units, so the cost shows as a loss", async () => {
    fixedMonths = [NOV]
    const b = await board({ week: WEEK })
    const c = rowOf(b, "c", "p")!
    expect(c).toMatchObject({ units: 0, earnings: 0 })
    expect(c.profit).toBe(-c.total)
  })

  it("leaves earnings empty where the project has none, and on no-project hours", async () => {
    unitResults = [{ ownerId: "a", projectId: "q", day: "2026-11-24", units: 3 }]
    const b = await board({ week: WEEK })
    expect(rowOf(b, "a", "q")).toMatchObject({ units: 3, earnings: null, profit: null })
    expect(rowOf(b, "a", null)).toMatchObject({ units: null, earnings: null, profit: null })
  })

  it("counts only the days shown", async () => {
    unitResults = [
      { ownerId: "a", projectId: "p", day: "2026-11-24", units: 5 },
      { ownerId: "a", projectId: "p", day: "2026-12-01", units: 4 },
    ]
    expect(rowOf(await board({ week: WEEK }), "a", "p")).toMatchObject({ units: 5, earnings: 2500 })
    expect(rowOf(await board({ week: NEXT }), "a", "p")).toMatchObject({ units: 4, earnings: 2000 })
  })

  it("prices each unit at the figure on its day, so a later change never rewrites earlier days", async () => {
    earningsChanges.push({ projectId: "p", earnings: 1000, from: "2026-12-01" })
    unitResults = [
      { ownerId: "a", projectId: "p", day: "2026-11-24", units: 5 },
      { ownerId: "a", projectId: "p", day: "2026-12-01", units: 3 },
    ]
    // Before the change: 5 x 500, as it was.
    expect(rowOf(await board({ week: WEEK }), "a", "p")!.earnings).toBe(2500)
    // Across it: 5 x 500 + 3 x 1,000.
    const across = await board({ from: "2026-11-23", to: "2026-12-01" })
    expect(rowOf(across, "a", "p")).toMatchObject({ units: 8, earnings: 5500 })
  })

  it("lets a project's first figure cover units sold before it was set", async () => {
    earningsChanges = [{ projectId: "p", earnings: 500, from: "2026-12-04" }]
    unitResults = [{ ownerId: "a", projectId: "p", day: "2026-11-24", units: 2 }]
    expect(rowOf(await board({ week: WEEK }), "a", "p")!.earnings).toBe(1000)
  })

  it("shows nothing once the figure is cleared", async () => {
    earningsChanges.push({ projectId: "p", earnings: null, from: "2026-11-30" })
    expect(rowOf(await board({ week: NEXT }), "a", "p")).toMatchObject({
      earnings: null,
      profit: null,
    })
    expect(rowOf(await board({ week: WEEK }), "a", "p")!.earnings).toBe(0)
  })

  it("gives units on a project they logged no hours on a row of their own", async () => {
    // Dev logged nothing, but owns a part on P that recorded 2 units on 26 Nov.
    unitResults = [{ ownerId: "d", projectId: "p", day: "2026-11-26", units: 2 }]
    const b = await board({ week: WEEK })
    expect(rowOf(b, "d", "p")).toMatchObject({
      hours: 0,
      cost: 0,
      fixed: 0,
      total: 0,
      units: 2,
      earnings: 1000,
      profit: 1000,
    })
    // By project is hours and cost only: Dev's units-only row doesn't touch it.
    expect(b.byProject.find((r) => r.project.id === "p")).toMatchObject({ hours: 12 })
  })

  it("gives By project every unit on the project, whoever owns the part, x earnings per unit", async () => {
    fixedMonths = [NOV]
    unitResults = [
      { ownerId: "a", projectId: "p", day: "2026-11-24", units: 5 },
      // Bala has no salary structure; this part has no owner. Both still sold P units.
      { ownerId: "b", projectId: "p", day: "2026-11-25", units: 2 },
      { ownerId: null, projectId: "p", day: "2026-11-26", units: 1 },
    ]
    const b = await board({ week: WEEK })
    const p = b.byProject.find((r) => r.project.id === "p")!
    expect(p).toMatchObject({ units: 8, earnings: 4000 })
    expect(p.profit).toBe(Math.round((4000 - p.total) * 100) / 100)
    // By person credits only the owner's own units.
    expect(rowOf(b, "a", "p")).toMatchObject({ units: 5, earnings: 2500 })
    expect(rowOf(b, "c", "p")).toMatchObject({ units: 0, earnings: 0 })
  })

  it("leaves By project earnings empty where the project has no figure, and on no-project hours", async () => {
    unitResults = [{ ownerId: "a", projectId: "q", day: "2026-11-24", units: 3 }]
    const b = await board({ week: WEEK })
    expect(b.byProject.find((r) => r.project.id === "q")).toMatchObject({
      units: 3,
      earnings: null,
      profit: null,
    })
    expect(b.byProject.find((r) => r.project.id === null)).toMatchObject({
      units: null,
      earnings: null,
      profit: null,
    })
    // A figure but no units: earned 0, so the cost shows as a loss.
    const p = b.byProject.find((r) => r.project.id === "p")!
    expect(p).toMatchObject({ units: 0, earnings: 0 })
    expect(p.profit).toBe(-p.total)
  })

  it("gives a project that sold units but logged no hours a By project row", async () => {
    earningsChanges.push({ projectId: "q", earnings: 100, from: "2026-11-01" })
    // Nobody logged Q hours in the week of 30 Nov; an unowned part recorded 4 units.
    unitResults = [{ ownerId: null, projectId: "q", day: "2026-12-02", units: 4 }]
    const b = await board({ week: NEXT })
    expect(b.byProject.find((r) => r.project.id === "q")).toMatchObject({
      hours: 0,
      total: 0,
      units: 4,
      earnings: 400,
      profit: 400,
    })
  })

  it("prices By project units at the figure on their day too", async () => {
    earningsChanges.push({ projectId: "p", earnings: 1000, from: "2026-12-01" })
    unitResults = [
      { ownerId: null, projectId: "p", day: "2026-11-24", units: 2 },
      { ownerId: null, projectId: "p", day: "2026-12-01", units: 3 },
    ]
    const b = await board({ from: "2026-11-23", to: "2026-12-01" })
    expect(b.byProject.find((r) => r.project.id === "p")).toMatchObject({
      units: 5,
      earnings: 4000,
    })
  })

  it("shows a manager no units, earnings or profitability", async () => {
    managerOf = { a: "boss" }
    unitResults = [{ ownerId: "a", projectId: "p", day: "2026-11-24", units: 5 }]
    const b = await board({ week: WEEK }, MANAGER)
    for (const r of personIn(b, "a")!.rows)
      expect(r).toMatchObject({ units: null, earnings: null, profit: null })
    for (const r of b.byProject)
      expect(r).toMatchObject({ units: null, earnings: null, profit: null })
  })

  it("shows the same on their own My Project Cost", async () => {
    fixedMonths = [NOV]
    unitResults = [{ ownerId: "a", projectId: "p", day: "2026-11-24", units: 5 }]
    const r = await getMyCost({ from: WEEK, to: "2026-11-29" }, {
      user: { id: "a", roles: ["employee"] },
    } as unknown as Session)
    expect(r.ok && r.data.person).toEqual(personIn(await board({ week: WEEK }), "a"))
    expect(r.ok && r.data.person?.rows.find((x) => x.project.id === "p")).toMatchObject({
      units: 5,
      earnings: 2500,
      profit: -7500,
    })
  })
})
