import { beforeEach, describe, expect, it, vi } from "vitest"
import type { Session } from "next-auth"

vi.mock("server-only", () => ({}))
vi.mock("@/lib/dates", async (orig) => ({
  ...(await orig<typeof import("@/lib/dates")>()),
  indiaToday: () => "2026-12-04",
}))
vi.mock("@/lib/permissions", () => ({ hasPermission: () => false }))
vi.mock("@/server/action-guard", () => ({ getAuditMeta: async () => ({}) }))
const audit = vi.hoisted(() => ({ calls: [] as unknown[] }))
vi.mock("@/lib/audit", () => ({
  createAuditLog: vi.fn(async (_s: unknown, input: unknown) => {
    audit.calls.push(input)
  }),
  // The hidden admin account is never stamped on a record.
  actorStampId: (s: { user: { id: string; roles: string[] } }) =>
    s.user.roles.includes("admin_") ? null : s.user.id,
}))

// An in-memory Fixed cost store, projects and company holidays.
type Month = {
  id: string
  month: string
  updatedAt: Date
  updatedById: string | null
  items: { name: string; amount: number; sortOrder: number }[]
  projectIds: string[]
}
const store = vi.hoisted(() => ({
  months: [] as Month[],
  projects: [] as { id: string; name: string; status: string }[],
  holidays: [] as { day: string; name: string; optional?: boolean }[],
  seq: 0,
}))
const day = (d: Date) => d.toISOString().slice(0, 10)

vi.mock("@/server/db", () => {
  const db = {
    fixedCostMonth: {
      findMany: vi.fn(async ({ where }: { where: { month: { lte: string } } }) =>
        store.months
          .filter((m) => m.month <= where.month.lte)
          .sort((a, b) => b.month.localeCompare(a.month))
          .map((m) => ({
            month: m.month,
            updatedAt: m.updatedAt,
            updatedById: m.updatedById,
            items: [...m.items]
              .sort((a, b) => a.sortOrder - b.sortOrder)
              .map(({ name, amount }) => ({ name, amount })),
            projects: m.projectIds.map((projectId) => ({ projectId })),
          })),
      ),
      findFirst: vi.fn(async ({ where }: { where: { month: string } }) => {
        const m = store.months.find((x) => x.month === where.month)
        return m ? { id: m.id } : null
      }),
      create: vi.fn(async ({ data }: { data: { month: string; updatedById: string | null } }) => {
        const m: Month = {
          id: `m${++store.seq}`,
          month: data.month,
          updatedAt: new Date(),
          updatedById: data.updatedById,
          items: [],
          projectIds: [],
        }
        store.months.push(m)
        return { id: m.id }
      }),
      update: vi.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string }
          data: { updatedById: string | null }
        }) => {
          const m = store.months.find((x) => x.id === where.id)!
          m.updatedById = data.updatedById
          m.updatedAt = new Date()
          return { id: m.id }
        },
      ),
    },
    fixedCostItem: {
      deleteMany: vi.fn(async ({ where }: { where: { monthId: string } }) => {
        store.months.find((x) => x.id === where.monthId)!.items = []
      }),
      createMany: vi.fn(
        async ({
          data,
        }: {
          data: { monthId: string; name: string; amount: number; sortOrder: number }[]
        }) => {
          for (const { monthId, ...item } of data)
            store.months.find((x) => x.id === monthId)!.items.push(item)
        },
      ),
    },
    fixedCostProject: {
      deleteMany: vi.fn(async ({ where }: { where: { monthId: string } }) => {
        store.months.find((x) => x.id === where.monthId)!.projectIds = []
      }),
      createMany: vi.fn(async ({ data }: { data: { monthId: string; projectId: string }[] }) => {
        for (const r of data)
          store.months.find((x) => x.id === r.monthId)!.projectIds.push(r.projectId)
      }),
    },
    holiday: {
      findMany: vi.fn(
        async ({ where }: { where: { isOptional: boolean; date: { gte: Date; lte: Date } } }) =>
          store.holidays
            .filter((h) => !!h.optional === where.isOptional)
            .filter((h) => h.day >= day(where.date.gte) && h.day <= day(where.date.lte))
            .map((h) => ({ date: new Date(`${h.day}T00:00:00Z`), name: h.name })),
      ),
    },
    project: {
      findMany: vi.fn(async (args: { where?: { id: { in: string[] } } }) => {
        if (args.where) return store.projects.filter((p) => args.where!.id.in.includes(p.id))
        return store.projects.map((p) => ({
          ...p,
          shortName: p.name.toUpperCase(),
          code: `C-${p.id}`,
          priority: "MEDIUM",
          _count: { tasks: 0 },
        }))
      }),
    },
    employee: {
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) =>
        where.id === "admin1" ? { firstName: "Karan", lastName: "Joshi" } : null,
      ),
    },
    $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(db)),
  }
  return { db }
})

import { getFixedCost, saveFixedCost } from "./fixed-cost.service"
import type { FixedCostView } from "../types"

const session = (id: string, roles: string[]) => ({ user: { id, roles } }) as unknown as Session
const ADMIN = session("admin1", ["admin"])
const HIDDEN = session("root", ["admin_"])
const HR = session("hr1", ["hr_manager"])
const STAFF = session("e1", ["employee"])

const TEN = Array.from({ length: 10 }, (_, i) => `p${i + 1}`)
const KARAN_ROWS = [
  { name: "Rent + electricity", amount: 200000 },
  { name: "Wi-Fi", amount: 1600 },
  { name: "Office help", amount: 20300 },
  { name: "Subscriptions (ChatGPT, Claude, OpenArt)", amount: 37000 },
  { name: "Miscellaneous", amount: 8000 },
  { name: "Water bill", amount: 1100 },
]

async function view(month?: string, who = HR): Promise<FixedCostView> {
  const r = await getFixedCost({ month }, who)
  if (!r.ok) throw new Error(r.error)
  return r.data
}
async function save(input: unknown, who = ADMIN) {
  return saveFixedCost(input, who)
}

beforeEach(() => {
  store.months = []
  store.seq = 0
  store.projects = [
    ...TEN.map((id) => ({ id, name: `Project ${id}`, status: "ACTIVE" })),
    { id: "old", name: "Old one", status: "COMPLETED" },
  ]
  store.holidays = [
    { day: "2026-12-25", name: "Christmas" },
    { day: "2026-12-31", name: "New Year's Eve", optional: true },
  ]
  audit.calls = []
})

describe("who can see and change it", () => {
  it("lets HR look but not change", async () => {
    expect((await view()).canEdit).toBe(false)
    const r = await save({ month: "2026-12", items: KARAN_ROWS, projectIds: TEN }, HR)
    expect(r).toMatchObject({ ok: false, status: 403 })
    expect(store.months).toEqual([])
  })

  it("keeps everyone else out entirely", async () => {
    expect(await getFixedCost({}, STAFF)).toMatchObject({ ok: false, status: 403 })
    expect(
      await save({ month: "2026-12", items: KARAN_ROWS, projectIds: [] }, STAFF),
    ).toMatchObject({ ok: false, status: 403 })
  })

  it("lets admins change it", async () => {
    expect((await view(undefined, ADMIN)).canEdit).toBe(true)
    expect((await view(undefined, HIDDEN)).canEdit).toBe(true)
  })
})

describe("a month before anything is saved", () => {
  it("starts from the office's six rows with nothing ticked, so nothing is priced", async () => {
    const v = await view()
    expect(v).toMatchObject({
      month: "2026-12",
      source: "none",
      items: KARAN_ROWS,
      total: 268000,
      projectIds: [],
      perHour: null,
    })
    // Every project in the Projects section is offered, finished ones too.
    expect(v.projects.map((p) => p.id)).toEqual(expect.arrayContaining([...TEN, "old"]))
  })

  it("counts working days from the calendar: weekdays less company holidays only", async () => {
    const v = await view("2026-12")
    // 23 weekdays, Christmas off; the optional New Year's Eve doesn't count.
    expect(v).toMatchObject({ weekdays: 23, workingDays: 22, hoursPerDay: 8 })
    expect(v.holidays).toEqual([{ date: "2026-12-25", name: "Christmas" }])
  })
})

describe("saving", () => {
  it("works the rate out as total / projects / working days / 8", async () => {
    const r = await save({ month: "2026-12", items: KARAN_ROWS, projectIds: TEN })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.data).toMatchObject({
      source: "saved",
      total: 268000,
      projectIds: TEN,
      workingDays: 22,
      perProject: 26800,
      perProjectDay: 1218.18,
      perHour: 152.27,
      updatedByName: "Karan Joshi",
    })
    expect(audit.calls).toHaveLength(1)
    expect(audit.calls[0]).toMatchObject({
      action: "fixed_cost.save",
      changes: { month: "2026-12", before: null, after: { total: 268000, projects: 10 } },
    })
  })

  it("replaces the month's rows and projects, and logs what changed", async () => {
    await save({ month: "2026-12", items: KARAN_ROWS, projectIds: TEN })
    const r = await save({
      month: "2026-12",
      items: [{ name: "Rent + electricity", amount: 250000 }],
      projectIds: ["p1", "p2"],
    })
    expect(r.ok && r.data).toMatchObject({ total: 250000, projectIds: ["p1", "p2"] })
    expect(store.months).toHaveLength(1)
    expect(store.months[0]!.items).toHaveLength(1)
    expect(audit.calls[1]).toMatchObject({
      changes: { before: { total: 268000, projects: 10 }, after: { total: 250000, projects: 2 } },
    })
  })

  it("carries into later months until they get their own, at their own working days", async () => {
    await save({ month: "2026-12", items: KARAN_ROWS, projectIds: TEN })
    const jan = await view("2027-01")
    // January 2027: 21 weekdays, no company holidays here.
    expect(jan).toMatchObject({
      source: "carried",
      sourceMonth: "2026-12",
      total: 268000,
      projectIds: TEN,
      workingDays: 21,
    })
    expect(jan.perHour).toBeCloseTo(268000 / (10 * 21 * 8), 2)
    // Earlier months are untouched.
    expect((await view("2026-11")).source).toBe("none")

    await save({ month: "2027-01", items: [{ name: "Rent", amount: 100000 }], projectIds: ["p1"] })
    expect((await view("2026-12")).total).toBe(268000)
    expect((await view("2027-02")).sourceMonth).toBe("2027-01")
  })

  it("counts RUDIONE and LEOCYM as one active project", async () => {
    const RD = "e07302f7-9155-4875-9ff6-f7a7ae27d479"
    const LCM = "3ef78fad-9a04-42a5-aa09-01aff32c39f6"
    store.projects.push(
      { id: RD, name: "RUDIONE", status: "ACTIVE" },
      { id: LCM, name: "LEOCYM", status: "ACTIVE" },
    )
    const r = await save({ month: "2026-12", items: KARAN_ROWS, projectIds: ["p1", RD, LCM] })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.data).toMatchObject({ projectIds: ["p1", RD, LCM], activeCount: 2 })
    expect(r.data.combined).toEqual([[RD, LCM]])
    // 2,68,000 / (2 x 22 x 8), not / 3.
    expect(r.data.perHour).toBeCloseTo(268000 / (2 * 22 * 8), 2)
    expect(audit.calls[0]).toMatchObject({ changes: { after: { projects: 2 } } })

    // Ticking only one of them ticks both.
    const one = await save({ month: "2027-01", items: KARAN_ROWS, projectIds: ["p1", RD] })
    expect(one.ok && one.data).toMatchObject({ projectIds: ["p1", RD, LCM], activeCount: 2 })
    // A month saved before with only one of them still reads as both.
    store.months.push({
      id: "old",
      month: "2027-02",
      updatedAt: new Date(),
      updatedById: null,
      items: [{ name: "Rent", amount: 100, sortOrder: 0 }],
      projectIds: [LCM],
    })
    expect(await view("2027-02")).toMatchObject({ projectIds: [RD, LCM], activeCount: 1 })
  })

  it("never names the hidden admin account", async () => {
    const r = await save({ month: "2026-12", items: KARAN_ROWS, projectIds: TEN }, HIDDEN)
    expect(r.ok && r.data.updatedByName).toBeNull()
    expect(store.months[0]!.updatedById).toBeNull()
  })

  it("tidies names and rounds amounts to the paisa", async () => {
    const r = await save({
      month: "2026-12",
      items: [{ name: "  Office   help ", amount: 20300.456 }],
      projectIds: ["p1"],
    })
    expect(r.ok && r.data.items).toEqual([{ name: "Office help", amount: 20300.46 }])
  })
})

describe("refused saves change nothing", () => {
  it.each([
    [{ month: "2026-13", items: KARAN_ROWS, projectIds: TEN }, "month"],
    [{ month: "2026-12", items: [], projectIds: TEN }, "at least one cost"],
    [{ month: "2026-12", items: [{ name: "Rent", amount: -1 }], projectIds: TEN }, "below 0"],
    [{ month: "2026-12", items: [{ name: "  ", amount: 5 }], projectIds: TEN }, "name"],
    [{ month: "2026-12", items: [{ name: "Rent", amount: "5" }], projectIds: TEN }, "rupees"],
    [
      {
        month: "2026-12",
        items: [
          { name: "Rent", amount: 1 },
          { name: "rent", amount: 2 },
        ],
        projectIds: TEN,
      },
      "same name",
    ],
    [{ month: "2026-12", items: KARAN_ROWS, projectIds: ["p1", "p1"] }, "ticked twice"],
    [{ month: "2026-12", items: KARAN_ROWS, projectIds: ["p1", "gone"] }, "no longer exist"],
    [null, ""],
  ])("refuses %o", async (input, message) => {
    const r = await save(input)
    expect(r).toMatchObject({ ok: false, status: 422 })
    if (!r.ok) expect(r.error).toContain(message)
    expect(store.months).toEqual([])
    expect(audit.calls).toEqual([])
  })
})
