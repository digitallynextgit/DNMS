import { describe, expect, it } from "vitest"

import {
  costPerHour,
  dayWarning,
  formatMoney,
  hoursProblem,
  monthlyCost,
  parseHours,
  splitWeek,
  weeklyCost,
  weeklyCostAfterLop,
} from "./cost"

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

describe("what may be typed", () => {
  it("refuses nonsense but allows a long day", () => {
    expect(hoursProblem(7.5)).toBeNull()
    expect(hoursProblem(0)).toMatch(/more than 0/)
    expect(hoursProblem(-2)).toMatch(/more than 0/)
    expect(hoursProblem(25)).toMatch(/24 hours/)
    expect(hoursProblem(Number.NaN)).toMatch(/number/)
  })

  it("warns on a long day without blocking it", () => {
    expect(dayWarning(8)).toBeNull()
    expect(dayWarning(13)).toMatch(/13h/)
    expect(dayWarning(26)).toMatch(/more than 24/)
  })

  it("reads the durations people type", () => {
    expect(parseHours("2h")).toBe(2)
    expect(parseHours("90m")).toBe(1.5)
    expect(parseHours("1h30m")).toBe(1.5)
    expect(parseHours("1h30")).toBe(1.5)
    expect(parseHours("1.5")).toBe(1.5)
    expect(parseHours(" 3 ")).toBe(3)
    expect(parseHours("")).toBeNull()
    expect(parseHours("soon")).toBeNull()
  })
})

describe("money", () => {
  it("groups the Indian way and drops the paisa", () => {
    expect(formatMoney(121000)).toBe("₹1,21,000")
    expect(formatMoney(27923.08)).toBe("₹27,923")
  })
})
