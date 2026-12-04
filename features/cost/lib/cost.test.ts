import { describe, expect, it } from "vitest"

import {
  costPerHour,
  formatMoney,
  formatSignedMoney,
  hoursByProject,
  profitOf,
  rowTotals,
  type RowFigures,
  idleWeek,
  mergeSplits,
  mondayOf,
  monthlyCost,
  partOfWeek,
  splitWeek,
  weekSlices,
  weeklyCost,
  weeklyCostAfterLop,
  workdays,
  type HourEntry,
} from "./cost"
import { costPresetRange, stepWeek } from "./cost-range"

const SALARY = {
  basicSalary: 60000,
  hra: 24000,
  conveyance: 1600,
  medicalAllowance: 1250,
  telephoneAllowance: 0,
  otherAllowances: 32150,
  pfEmployer: 1800,
  esi: 200,
}

describe("what a month costs", () => {
  it("adds every component plus the employer's own contributions", () => {
    expect(monthlyCost(SALARY)).toBe(121000)
  })

  it("spreads a month over 52 weeks, not four", () => {
    // 121000 * 12 / 52. Dividing by 4 would say 30250 and overstate every week.
    expect(weeklyCost(121000)).toBe(27923.08)
    expect(weeklyCost(121000)).toBeLessThan(121000 / 4)
  })

  it("takes unpaid days off the week before anything is split", () => {
    expect(weeklyCostAfterLop(121000, 0)).toBe(27923.08)
    // One unpaid day of a five-day week leaves four fifths.
    expect(weeklyCostAfterLop(121000, 1)).toBe(22338.46)
    expect(weeklyCostAfterLop(121000, 5)).toBe(0)
    // A week off entirely never costs less than nothing.
    expect(weeklyCostAfterLop(121000, 9)).toBe(0)
  })
})

describe("splitting a week across projects", () => {
  it("divides the pay by each project's share of the hours", () => {
    // The example: 1000 a month, 6h on A and 2h on B, so A carries three quarters.
    const week = splitWeek(
      [
        { projectId: "a", hours: 6 },
        { projectId: "b", hours: 2 },
      ],
      800,
    )
    expect(week.projectHours).toBe(8)
    expect(week.rows.find((r) => r.projectId === "a")?.cost).toBe(600)
    expect(week.rows.find((r) => r.projectId === "b")?.cost).toBe(200)
    expect(week.allocated).toBe(800)
    expect(week.unallocated).toBe(0)
  })

  it("adds up a project's days before splitting", () => {
    const week = splitWeek(
      [
        { projectId: "a", hours: 5 },
        { projectId: "b", hours: 3 },
        { projectId: "c", hours: 4 },
        { projectId: "b", hours: 3 },
        { projectId: "a", hours: 1 },
      ],
      1600,
    )
    expect(week.totalHours).toBe(16)
    expect(week.rows.find((r) => r.projectId === "a")?.hours).toBe(6)
    expect(week.rows.find((r) => r.projectId === "b")?.hours).toBe(6)
    expect(week.rows.find((r) => r.projectId === "c")?.hours).toBe(4)
    expect(week.allocated).toBe(1600)
  })

  it("keeps hours on no project as overhead and charges them to nobody", () => {
    const week = splitWeek(
      [
        { projectId: "a", hours: 6 },
        { projectId: null, hours: 4 },
      ],
      1000,
    )
    expect(week.overheadHours).toBe(4)
    expect(week.projectHours).toBe(6)
    // Project A carries the whole week's pay: it got all the project time.
    expect(week.rows.find((r) => r.projectId === "a")?.cost).toBe(1000)
    expect(week.rows.find((r) => r.projectId === null)?.cost).toBe(0)
  })

  it("allocates nothing from a week spent entirely off projects", () => {
    const week = splitWeek([{ projectId: null, hours: 40 }], 1000)
    expect(week.allocated).toBe(0)
    expect(week.unallocated).toBe(1000)
  })

  it("allocates nothing from an empty week rather than inventing a project", () => {
    const week = splitWeek([], 1000)
    expect(week.rows).toEqual([])
    expect(week.unallocated).toBe(1000)
  })

  it("always sums the rows back to the exact money, however it divides", () => {
    // Thirds: 333.33 three times loses a paisa unless the last row takes the remainder.
    const week = splitWeek(
      [
        { projectId: "a", hours: 1 },
        { projectId: "b", hours: 1 },
        { projectId: "c", hours: 1 },
      ],
      1000,
    )
    const summed = week.rows.reduce((s, r) => s + r.cost, 0)
    expect(Math.round(summed * 100) / 100).toBe(1000)
    expect(week.unallocated).toBe(0)
  })

  it("ignores rows with no hours", () => {
    const week = splitWeek(
      [
        { projectId: "a", hours: 8 },
        { projectId: "b", hours: 0 },
      ],
      800,
    )
    expect(week.rows).toHaveLength(1)
  })
})

describe("cost per hour", () => {
  it("compares two projects on the same footing", () => {
    expect(costPerHour(600, 6)).toBe(100)
    expect(costPerHour(600, 0)).toBeNull()
  })
})

describe("any span of days", () => {
  // 2026-12-07 is a Monday.
  it("finds the Monday of any day, Sunday included", () => {
    expect(mondayOf("2026-12-07")).toBe("2026-12-07")
    expect(mondayOf("2026-12-10")).toBe("2026-12-07")
    expect(mondayOf("2026-12-13")).toBe("2026-12-07")
  })

  it("cuts a range at week boundaries", () => {
    expect(weekSlices("2026-12-10", "2026-12-22")).toEqual([
      { weekStart: "2026-12-07", from: "2026-12-10", to: "2026-12-13", whole: false },
      { weekStart: "2026-12-14", from: "2026-12-14", to: "2026-12-20", whole: true },
      { weekStart: "2026-12-21", from: "2026-12-21", to: "2026-12-22", whole: false },
    ])
  })

  // One person's week, by day: 1h on X on Monday, 39h on Y on Friday, 2h of overhead on Wednesday.
  const DAYS: Record<string, HourEntry[]> = {
    mon: [{ projectId: "x", hours: 1 }],
    wed: [{ projectId: null, hours: 2 }],
    fri: [{ projectId: "y", hours: 39 }],
  }
  const weekEntries = Object.values(DAYS).flat()
  const PAY = 27923.08
  const week = splitWeek(weekEntries, PAY)
  const part = (entries: HourEntry[]) =>
    partOfWeek(week, hoursByProject(weekEntries), hoursByProject(entries))

  it("takes a whole week exactly as the weekly split", () => {
    expect(part(weekEntries)).toEqual(week)
  })

  it("charges a day's hours at its week's rate, so the days add up to the week", () => {
    // Monday's one hour is a fortieth of the project hours, so a fortieth of the pay.
    expect(part(DAYS.mon!).rows).toEqual([
      { projectId: "x", hours: 1, share: 1 / 40, cost: 698.08 },
    ])
    expect(part(DAYS.wed!).weeklyCost).toBe(0) // overhead: the projects carry it
    const days = mergeSplits(Object.values(DAYS).map(part))
    expect(days.cost).toBe(PAY)
    expect(days.allocated).toBe(week.allocated)
    expect(days.rows).toEqual(mergeSplits([week]).rows)
  })

  it("splits a project's hours across days in the proportion they were logged", () => {
    const entries: HourEntry[] = [
      { projectId: "a", hours: 3 },
      { projectId: "a", hours: 1 },
    ]
    const w = splitWeek(entries, 1000)
    const first = partOfWeek(w, hoursByProject(entries), hoursByProject([entries[0]!]))
    expect(first.rows[0]).toMatchObject({ hours: 3, cost: 750 })
  })

  it("leaves a week with only overhead unallocated, in the proportion of its hours", () => {
    const entries: HourEntry[] = [
      { projectId: null, hours: 6 },
      { projectId: null, hours: 2 },
    ]
    const w = splitWeek(entries, 800)
    const p = partOfWeek(w, hoursByProject(entries), hoursByProject([entries[0]!]))
    expect(p.unallocated).toBe(600)
    expect(p.allocated).toBe(0)
    expect(p.weeklyCost).toBe(600)
  })

  it("cuts a locked week's frozen figures by the days the sheet puts them on", () => {
    // Frozen: 10h on A for 5000. The sheet now says 4 of A's 10 hours fell in the range.
    const frozen = {
      projectHours: 10,
      overheadHours: 0,
      totalHours: 10,
      weeklyCost: 5000,
      allocated: 5000,
      unallocated: 0,
      rows: [{ projectId: "a", hours: 10, share: 1, cost: 5000 }],
    }
    const p = partOfWeek(frozen, new Map([["a", 10]]), new Map([["a", 4]]))
    expect(p.rows[0]).toMatchObject({ hours: 4, cost: 2000 })
  })

  it("adds each week's own split, so a week's pay stays with that week's work", () => {
    const total = mergeSplits([
      splitWeek([{ projectId: "a", hours: 10 }], 1000),
      splitWeek(
        [
          { projectId: "b", hours: 2 },
          { projectId: null, hours: 1 },
        ],
        1000,
      ),
    ])
    expect(total.cost).toBe(2000)
    // Split over the whole range B would get 2/12 of the money; week by week it gets its week.
    expect(total.rows).toEqual([
      { projectId: "a", hours: 10, cost: 1000 },
      { projectId: "b", hours: 2, cost: 1000 },
      { projectId: null, hours: 1, cost: 0 },
    ])
    expect(total.allocated).toBe(2000)
    expect(total.overheadHours).toBe(1)
  })
})

describe("a paid week with nothing on the sheet", () => {
  it("counts Monday to Friday, inside the days someone was employed", () => {
    expect(workdays("2026-11-30", "2026-12-06")).toBe(5)
    expect(workdays("2026-12-05", "2026-12-06")).toBe(0)
    // Joined on Wednesday 2 Dec.
    expect(workdays("2026-11-30", "2026-12-06", { from: "2026-12-02", to: null })).toBe(3)
    // Last day Tuesday 1 Dec.
    expect(workdays("2026-11-30", "2026-12-06", { from: null, to: "2026-12-01" })).toBe(2)
    expect(workdays("2026-11-30", "2026-12-06", { from: "2026-12-07", to: null })).toBe(0)
  })

  it("leaves the pay unallocated, taken by working days", () => {
    expect(idleWeek(12000, 1)).toMatchObject({
      weeklyCost: 12000,
      allocated: 0,
      unallocated: 12000,
      totalHours: 0,
      rows: [],
    })
    // Its five working days add up to it.
    const days = [1, 2, 3, 4, 5].map(() => idleWeek(12000, 1 / 5).unallocated)
    expect(days.reduce((a, b) => a + b, 0)).toBe(12000)
    expect(idleWeek(12000, 0).unallocated).toBe(0)
  })
})

describe("the board's days", () => {
  const today = "2026-12-10" // a Thursday

  it("offers this week so far and the whole week before", () => {
    expect(costPresetRange("week", today)).toEqual({ from: "2026-12-07", to: today })
    expect(costPresetRange("lastWeek", today)).toEqual({ from: "2026-11-30", to: "2026-12-06" })
  })

  it("steps whole weeks and never past today", () => {
    expect(stepWeek({ from: "2026-12-03", to: "2026-12-05" }, -1, today)).toEqual({
      from: "2026-11-23",
      to: "2026-11-29",
    })
    expect(stepWeek({ from: "2026-11-30", to: "2026-12-06" }, 1, today)).toEqual({
      from: "2026-12-07",
      to: today,
    })
    // From a month: back from its first week, forward from its last.
    const november = { from: "2026-11-01", to: "2026-11-30" }
    expect(stepWeek(november, -1, today).from).toBe("2026-10-19")
    expect(stepWeek(november, 1, today).from).toBe("2026-12-07")
  })
})

describe("money", () => {
  it("groups the Indian way and drops the paisa", () => {
    expect(formatMoney(121000)).toBe("₹1,21,000")
    expect(formatMoney(27923.08)).toBe("₹27,923")
  })
})

describe("earnings and profitability", () => {
  it("is earnings less total, and nothing without earnings", () => {
    expect(profitOf(500, 3600)).toBe(-3100)
    expect(profitOf(5000, 3600)).toBe(1400)
    expect(profitOf(3600, 3600)).toBe(0)
    expect(profitOf(0, 1200.5)).toBe(-1200.5)
    expect(profitOf(null, 3600)).toBeNull()
  })

  it("shows the sign: plus for profit, a minus sign for loss", () => {
    expect(formatSignedMoney(1400)).toBe("+₹1,400")
    expect(formatSignedMoney(-3100)).toBe("−₹3,100")
    expect(formatSignedMoney(0)).toBe("₹0")
    expect(formatSignedMoney(-0.4)).toBe("₹0")
    expect(formatSignedMoney(123456.6)).toBe("+₹1,23,457")
  })

  const row = (over: Partial<RowFigures>): RowFigures => ({
    hours: 0,
    cost: 0,
    fixed: 0,
    total: 0,
    earnings: null,
    profit: null,
    ...over,
  })

  it("adds every column into the Total row", () => {
    const t = rowTotals([
      row({ hours: 4, cost: 6000, fixed: 609.08, total: 6609.08, earnings: 500, profit: -6109.08 }),
      row({ hours: 3, cost: 4500, fixed: 456.81, total: 4956.81, earnings: 8000, profit: 3043.19 }),
      // The no-project row: hours, no money.
      row({ hours: 1 }),
    ])
    expect(t).toEqual({
      hours: 8,
      cost: 10500,
      fixed: 1065.89,
      total: 11565.89,
      earnings: 8500,
      profit: -3065.89,
    })
  })

  it("adds earnings and profitability only over rows that have earnings", () => {
    const t = rowTotals([
      row({ hours: 4, cost: 1000, total: 1000, earnings: 1500, profit: 500 }),
      row({ hours: 2, cost: 800, total: 800 }),
    ])
    expect(t).toMatchObject({ total: 1800, earnings: 1500, profit: 500 })
    expect(rowTotals([row({ hours: 2, cost: 800, total: 800 })])).toMatchObject({
      earnings: null,
      profit: null,
    })
    expect(rowTotals([])).toEqual(row({}))
  })
})
