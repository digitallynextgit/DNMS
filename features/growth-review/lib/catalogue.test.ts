import { describe, expect, it } from "vitest"

import {
  GROWTH_CHANNELS,
  GROWTH_METRICS,
  changePercent,
  growthMetric,
  isValidValue,
  joinValue,
  sanitizeNumber,
  selectedMetrics,
  splitValue,
} from "./catalogue"
import { growthReviewPatchSchema } from "../schemas/growth-review.schema"

describe("growth review catalogue", () => {
  it("keeps the sheet's 18 metrics with unique keys, channels in order", () => {
    expect(GROWTH_METRICS).toHaveLength(18)
    expect(new Set(GROWTH_METRICS.map((m) => m.key)).size).toBe(18)
    expect(GROWTH_CHANNELS[0]).toBe("Overall")
    expect(GROWTH_CHANNELS.at(-1)).toBe("GEO")
  })

  it("fixes the stand-alone sheet's units and two-number rows", () => {
    expect(growthMetric("mer")!.parts).toEqual([{ label: "", unit: "x" }])
    expect(growthMetric("revenue-orders")!.parts.map((p) => p.label)).toEqual(["Revenue", "Orders"])
    expect(growthMetric("ctr-position")!.parts[1]!.lowerIsBetter).toBe(true)
    expect(growthMetric("cod-share")!.parts[0]!.lowerIsBetter).toBe(true)
  })

  it("uses the project's choice, or every metric when none or only stale keys are stored", () => {
    expect(selectedMetrics([]).length).toBe(18)
    expect(selectedMetrics(["gone"]).length).toBe(18)
    expect(selectedMetrics(["impressions", "mer"]).map((m) => m.key)).toEqual([
      "mer",
      "impressions",
    ])
  })

  it("keeps a box to digits and one dot", () => {
    expect(sanitizeNumber("1,234.5.6abc")).toBe("1234.56")
    expect(sanitizeNumber("₹ 99")).toBe("99")
    expect(sanitizeNumber("1".repeat(20))).toHaveLength(15)
  })

  it("splits and joins two-number values", () => {
    expect(splitValue("59438/12", 2)).toEqual(["59438", "12"])
    expect(splitValue("", 2)).toEqual(["", ""])
    expect(splitValue("5", 2)).toEqual(["5", ""])
    expect(joinValue(["59438", "12"])).toBe("59438/12")
    expect(joinValue(["", "12"])).toBe("/12")
    expect(joinValue(["", ""])).toBe("")
  })

  it("accepts only numbers in the metric's shape", () => {
    expect(isValidValue("", 1)).toBe(true)
    expect(isValidValue("3.5", 1)).toBe(true)
    expect(isValidValue("3/4", 1)).toBe(false)
    expect(isValidValue("59438/12", 2)).toBe(true)
    expect(isValidValue("/12", 2)).toBe(true)
    expect(isValidValue("12", 2)).toBe(false)
    expect(isValidValue("1e5", 1)).toBe(false)
  })

  it("works out the change between the weeks", () => {
    expect(changePercent("100", "125")).toBe(25)
    expect(changePercent("100", "80")).toBe(-20)
    expect(changePercent("", "80")).toBeNull()
    expect(changePercent("0", "80")).toBeNull()
  })

  it("validates the review patch", () => {
    const ok = (v: unknown) => growthReviewPatchSchema.safeParse(v).success
    expect(ok({ previous: { from: "2026-11-23", to: "2026-11-29" } })).toBe(true)
    expect(ok({ current: null })).toBe(true)
    expect(ok({ metricKeys: [] })).toBe(true)
    expect(ok({ metricKeys: ["mer", "nope"] })).toBe(false)
    expect(ok({ previous: { from: "2026-11-29", to: "2026-11-23" } })).toBe(false)
    expect(ok({})).toBe(false)
  })
})
