import { describe, expect, it } from "vitest"

import {
  bandText,
  changePercent,
  formatMetricValue,
  healthOf,
  movedWell,
  parseMetricInput,
  sanitizeNumber,
  shiftWeek,
  STANDARD_METRICS,
  unitAffix,
  weekLabel,
  weekStartOf,
} from "./metrics"
import {
  compareWeeksSchema,
  metricSelectionSchema,
  updateMetricSchema,
} from "../schemas/metrics.schema"

describe("weekStartOf", () => {
  it("returns the Monday of that week", () => {
    expect(weekStartOf("2026-11-13")).toBe("2026-11-09") // Friday
    expect(weekStartOf("2026-11-09")).toBe("2026-11-09") // Monday itself
  })

  it("treats Sunday as the end of its week, not the start of the next", () => {
    expect(weekStartOf("2026-11-15")).toBe("2026-11-09")
  })
})

describe("shiftWeek / weekLabel", () => {
  it("steps whole weeks and across a month boundary", () => {
    expect(shiftWeek("2026-11-09", -1)).toBe("2026-11-02")
    expect(shiftWeek("2026-11-30", 1)).toBe("2026-12-07")
  })

  it("names the week, repeating the month only when it changes", () => {
    expect(weekLabel("2026-11-09")).toBe("9 - 15 Nov 2026")
    expect(weekLabel("2026-11-30")).toBe("30 Nov - 6 Dec 2026")
  })
})

describe("formatMetricValue", () => {
  it("writes each unit its own way", () => {
    expect(formatMetricValue(19396, "CURRENCY")).toBe("₹19,396")
    expect(formatMetricValue(0.65, "PERCENT")).toBe("0.65%")
    expect(formatMetricValue(3.5, "RATIO")).toBe("3.5x")
    expect(formatMetricValue(6, "COUNT")).toBe("6")
    expect(formatMetricValue(null, "COUNT")).toBe("-")
  })
})

describe("changePercent", () => {
  it("measures against the earlier week", () => {
    expect(changePercent(19396, 59438)).toBeCloseTo(-67.37, 1)
    expect(changePercent(12, 6)).toBe(100)
  })

  it("gives nothing when it cannot be read", () => {
    expect(changePercent(5, 0)).toBeNull()
    expect(changePercent(null, 10)).toBeNull()
  })
})

describe("healthOf", () => {
  it("passes a value inside its band", () => {
    expect(healthOf(2, { healthyMin: 1.5, healthyMax: 3 })).toBe("good")
  })

  it("warns inside a two-ended band and fails an open one", () => {
    expect(healthOf(1, { healthyMin: 1.5, healthyMax: 3 })).toBe("warn")
    expect(healthOf(2, { healthyMin: 3 })).toBe("bad")
  })

  it("says nothing without a band or a value", () => {
    expect(healthOf(5, {})).toBe("unknown")
    expect(healthOf(null, { healthyMin: 1 })).toBe("unknown")
  })
})

describe("movedWell", () => {
  it("knows which way is up for this metric", () => {
    expect(movedWell(10, 8, "UP")).toBe(true)
    expect(movedWell(7.2, 7.5, "DOWN")).toBe(true) // average position: lower is better
    expect(movedWell(7.9, 7.5, "DOWN")).toBe(false)
  })

  it("has no opinion when nothing moved", () => {
    expect(movedWell(5, 5, "UP")).toBeNull()
    expect(movedWell(null, 5, "UP")).toBeNull()
  })
})

describe("STANDARD_METRICS", () => {
  it("splits the paired rows so every metric holds one number", () => {
    const names = STANDARD_METRICS.map((m) => m.name)
    for (const n of ["Revenue", "Orders", "CTR", "Average position", "Reach", "Engagement rate"]) {
      expect(names).toContain(n)
    }
    expect(names.some((n) => n.includes("/"))).toBe(false)
  })

  it("is unique on channel + name, which the table keys on", () => {
    const keys = STANDARD_METRICS.map((m) => `${m.channel}|${m.name}`)
    expect(new Set(keys).size).toBe(keys.length)
  })
})

describe("STANDARD_METRICS, merged with the Growth review sheet", () => {
  it("carries every row of the sheet, the paired ones split", () => {
    const names = STANDARD_METRICS.map((m) => m.name)
    for (const n of [
      "Social sessions",
      "Email sessions",
      "Branded search clicks",
      "Branded search impressions",
      "Question-query clicks",
      "Question-query impressions",
    ]) {
      expect(names).toContain(n)
    }
    expect(STANDARD_METRICS).toHaveLength(25)
  })

  it("has a fixed, unique sheet position that follows the list order", () => {
    const orders = STANDARD_METRICS.map((m) => m.order)
    expect(new Set(orders).size).toBe(orders.length)
    expect([...orders].sort((a, b) => a - b)).toEqual(orders)
  })

  it("keeps the old name of a renamed row, so it is not seeded twice", () => {
    const branded = STANDARD_METRICS.find((m) => m.name === "Branded search clicks")
    expect(branded?.formerNames).toEqual(["Branded search lift"])
  })

  it("marks MER as a multiple and COD share as better when lower", () => {
    const mer = STANDARD_METRICS.find((m) => m.name.startsWith("MER"))
    const cod = STANDARD_METRICS.find((m) => m.name === "COD share")
    expect(mer?.unit).toBe("RATIO")
    expect(cod?.goodWhen).toBe("DOWN")
  })
})

describe("the sheet's boxes", () => {
  it("keeps a box to digits and one dot", () => {
    expect(sanitizeNumber("1,234.5.6abc")).toBe("1234.56")
    expect(sanitizeNumber("₹ 99")).toBe("99")
    expect(sanitizeNumber("1".repeat(20))).toHaveLength(15)
  })

  it("reads a box as a number, or nothing", () => {
    expect(parseMetricInput("3.5")).toBe(3.5)
    expect(parseMetricInput("")).toBeNull()
    expect(parseMetricInput(".")).toBeNull()
    expect(parseMetricInput("0")).toBe(0)
  })

  it("puts the unit on the right side", () => {
    expect(unitAffix("CURRENCY")).toEqual({ prefix: "₹" })
    expect(unitAffix("PERCENT")).toEqual({ suffix: "%" })
    expect(unitAffix("RATIO")).toEqual({ suffix: "x" })
    expect(unitAffix("COUNT")).toEqual({})
  })

  it("writes the healthy range in words", () => {
    expect(bandText({ healthyNote: "Trend up" })).toBe("Trend up")
    expect(bandText({ healthyMin: 1.5, healthyMax: 3 })).toBe("1.5-3")
    expect(bandText({ healthyMin: 3 })).toBe("3 or more")
    expect(bandText({})).toBe("-")
  })
})

describe("metrics schemas", () => {
  it("does not reset unit or direction on a partial update", () => {
    expect(updateMetricSchema.parse({ name: "Clicks" })).toEqual({ name: "Clicks" })
  })

  it("reads the compare weeks, falling back to the week before", () => {
    expect(compareWeeksSchema.parse("4")).toBe(4)
    expect(compareWeeksSchema.parse(undefined)).toBe(1)
    expect(compareWeeksSchema.parse("0")).toBe(1)
    expect(compareWeeksSchema.parse("nope")).toBe(1)
  })

  it("keeps at least one metric on the sheet", () => {
    expect(metricSelectionSchema.safeParse({ activeIds: [] }).success).toBe(false)
    expect(
      metricSelectionSchema.safeParse({ activeIds: ["0197d1ab-0000-7000-8000-000000000001"] })
        .success,
    ).toBe(true)
  })
})
