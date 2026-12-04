import { describe, expect, it } from "vitest"

import {
  COMBINED_PROJECTS,
  DEFAULT_FIXED_COSTS,
  FIXED_COST_HOURS_PER_DAY,
  combinedWith,
  countActiveProjects,
  expandCombined,
  fixedCostForDays,
  fixedRate,
  fixedTotal,
  lastDayOfMonth,
  monthLabel,
  monthOfDay,
  monthWorkingDays,
  monthsIn,
  shiftMonth,
  workingDaysBetween,
} from "./fixed-cost"

const NONE = new Set<string>()

describe("the office's starting figures", () => {
  it("are the six rows Karan gave, adding up to 2,68,000", () => {
    expect(DEFAULT_FIXED_COSTS).toHaveLength(6)
    expect(fixedTotal(DEFAULT_FIXED_COSTS)).toBe(268000)
  })
})

describe("fixedRate", () => {
  it("is total / projects / working days / 8 (Karan's worked example)", () => {
    const r = fixedRate(268000, 10, 22)!
    expect(r.perProject).toBe(26800)
    expect(r.perProjectDay).toBeCloseTo(1218.18, 2)
    expect(r.perHour).toBeCloseTo(152.27, 2)
    expect(r.hoursPerDay).toBe(FIXED_COST_HOURS_PER_DAY)
    // The same as one division by projects x days x 8.
    expect(r.perHour).toBeCloseTo(268000 / (10 * 22 * 8), 10)
  })

  it("can't be worked out with no projects or no working days", () => {
    expect(fixedRate(268000, 0, 22)).toBeNull()
    expect(fixedRate(268000, 10, 0)).toBeNull()
    expect(fixedRate(Number.NaN, 10, 22)).toBeNull()
  })

  it("is 0 an hour when the month costs nothing", () => {
    expect(fixedRate(0, 5, 20)?.perHour).toBe(0)
  })

  it("rises as fewer projects share the cost", () => {
    expect(fixedRate(268000, 5, 22)!.perHour).toBeCloseTo(
      2 * fixedRate(268000, 10, 22)!.perHour,
      10,
    )
  })
})

describe("working days", () => {
  it("counts Monday to Friday", () => {
    // November 2026: starts on a Sunday, 21 weekdays.
    expect(monthWorkingDays("2026-11", NONE)).toEqual({
      weekdays: 21,
      holidays: [],
      workingDays: 21,
    })
    // December 2026: 23 weekdays.
    expect(monthWorkingDays("2026-12", NONE).weekdays).toBe(23)
  })

  it("takes company holidays off, but only those on weekdays", () => {
    const off = new Set(["2026-12-25", "2026-12-26"]) // Friday, Saturday
    expect(monthWorkingDays("2026-12", off)).toEqual({
      weekdays: 23,
      holidays: ["2026-12-25"],
      workingDays: 22,
    })
  })

  it("ignores holidays in other months", () => {
    expect(monthWorkingDays("2026-11", new Set(["2026-12-25"])).workingDays).toBe(21)
  })

  it("counts working days inside a span", () => {
    expect(workingDaysBetween("2026-11-23", "2026-11-29", NONE)).toBe(5)
    expect(workingDaysBetween("2026-11-28", "2026-11-29", NONE)).toBe(0)
    expect(workingDaysBetween("2026-12-21", "2026-12-27", new Set(["2026-12-25"]))).toBe(4)
  })
})

describe("months", () => {
  it("knows each month's last day, leap years included", () => {
    expect(lastDayOfMonth("2026-11")).toBe("2026-11-30")
    expect(lastDayOfMonth("2026-12")).toBe("2026-12-31")
    expect(lastDayOfMonth("2028-02")).toBe("2028-02-29")
    expect(lastDayOfMonth("2027-02")).toBe("2027-02-28")
  })

  it("lists the months a span touches", () => {
    expect(monthsIn("2026-11-30", "2026-12-06")).toEqual(["2026-11", "2026-12"])
    expect(monthsIn("2026-12-01", "2026-12-31")).toEqual(["2026-12"])
    expect(monthsIn("2026-11-15", "2027-02-01")).toEqual([
      "2026-11",
      "2026-12",
      "2027-01",
      "2027-02",
    ])
  })

  it("steps across year ends", () => {
    expect(shiftMonth("2026-12", 1)).toBe("2027-01")
    expect(shiftMonth("2027-01", -1)).toBe("2026-12")
    expect(shiftMonth("2026-12", -12)).toBe("2025-12")
  })

  it("names a month and finds a day's month", () => {
    expect(monthLabel("2026-12")).toBe("December 2026")
    expect(monthOfDay("2026-12-04")).toBe("2026-12")
  })
})

describe("projects counted as one", () => {
  const RD = "e07302f7-9155-4875-9ff6-f7a7ae27d479"
  const LCM = "3ef78fad-9a04-42a5-aa09-01aff32c39f6"

  it("pairs RUDIONE with LEOCYM", () => {
    expect(COMBINED_PROJECTS).toEqual([[RD, LCM]])
    expect(combinedWith(RD)).toEqual([RD, LCM])
    expect(combinedWith(LCM)).toEqual([RD, LCM])
    expect(combinedWith("other")).toBeNull()
  })

  it("counts RUDIONE and LEOCYM once, everything else one each", () => {
    expect(countActiveProjects([])).toBe(0)
    expect(countActiveProjects(["a", "b"])).toBe(2)
    expect(countActiveProjects([RD, LCM])).toBe(1)
    expect(countActiveProjects(["a", RD, "b", LCM])).toBe(3)
    // Either one alone is still one project.
    expect(countActiveProjects([LCM, "a"])).toBe(2)
  })

  it("ticks both when either is ticked, keeping order and no repeats", () => {
    expect(expandCombined(["a", RD, "b"])).toEqual(["a", RD, LCM, "b"])
    expect(expandCombined([LCM])).toEqual([RD, LCM])
    expect(expandCombined([RD, LCM, "a"])).toEqual([RD, LCM, "a"])
    expect(expandCombined(["a", "b"])).toEqual(["a", "b"])
  })

  it("makes the per hour rate total / (groups x days x 8)", () => {
    const n = countActiveProjects(["a", "b", RD, LCM])
    expect(fixedRate(268000, n, 22)!.perHour).toBeCloseTo(268000 / (3 * 22 * 8), 10)
  })
})

describe("fixedCostForDays", () => {
  it("is the month's total over its working days, times the days asked about", () => {
    expect(fixedCostForDays(168000, 21, 5)).toBe(40000)
    expect(fixedCostForDays(268000, 22, 22)).toBe(268000)
  })

  it("never passes the month's total, and is 0 with no days", () => {
    expect(fixedCostForDays(268000, 22, 30)).toBe(268000)
    expect(fixedCostForDays(268000, 22, 0)).toBe(0)
    expect(fixedCostForDays(268000, 0, 5)).toBe(0)
  })
})
