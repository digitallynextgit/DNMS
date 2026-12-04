import { describe, expect, it } from "vitest"

import { earningsOn, sortChanges, weightedEarnings, type EarningsChange } from "./earnings"

const change = (earnings: number | null, effectiveFrom: string, at = "10:00"): EarningsChange => ({
  earnings,
  effectiveFrom,
  changedAt: `${effectiveFrom}T${at}:00.000Z`,
})

// 500 from 4 Dec 2026, raised to 1,000 on 1 Apr 2027.
const H2S = sortChanges([change(1000, "2027-04-01"), change(500, "2026-12-04")])

describe("earningsOn", () => {
  it("keeps the old figure for days before a change, the new one from its day on", () => {
    expect(earningsOn(H2S, "2027-03-31")).toBe(500)
    expect(earningsOn(H2S, "2027-04-01")).toBe(1000)
    expect(earningsOn(H2S, "2027-06-15")).toBe(1000)
    expect(earningsOn(H2S, "2026-12-04")).toBe(500)
  })

  it("lets the first figure cover the days before it, when there was none", () => {
    expect(earningsOn(H2S, "2026-11-23")).toBe(500)
  })

  it("takes the newest of several changes on one day", () => {
    const sameDay = sortChanges([
      change(700, "2026-12-04", "11:00"),
      change(500, "2026-12-04", "09:00"),
    ])
    expect(earningsOn(sameDay, "2026-12-04")).toBe(700)
    expect(earningsOn(sameDay, "2026-12-10")).toBe(700)
    // Before that day: the first figure ever made.
    expect(earningsOn(sameDay, "2026-12-01")).toBe(500)
  })

  it("is nothing once cleared, and nothing with no changes at all", () => {
    const cleared = sortChanges([change(500, "2026-12-04"), change(null, "2027-01-10")])
    expect(earningsOn(cleared, "2027-01-09")).toBe(500)
    expect(earningsOn(cleared, "2027-01-10")).toBeNull()
    expect(earningsOn([], "2026-12-04")).toBeNull()
  })
})

describe("weightedEarnings", () => {
  it("is exactly the figure when all the hours fall on it", () => {
    expect(
      weightedEarnings(H2S, [
        { day: "2027-03-02", hours: 4 },
        { day: "2027-03-03", hours: 3 },
      ]),
    ).toBe(500)
    expect(weightedEarnings(H2S, [{ day: "2027-05-02", hours: 8 }])).toBe(1000)
  })

  it("blends by hours across a change, so neither side is rewritten", () => {
    // 4h at 500 (31 Mar) and 8h at 1,000 (1 Apr): (4 x 500 + 8 x 1,000) / 12.
    expect(
      weightedEarnings(H2S, [
        { day: "2027-03-31", hours: 4 },
        { day: "2027-04-01", hours: 8 },
      ]),
    ).toBe(833.33)
  })

  it("leaves out hours with no figure, and is nothing when no hour has one", () => {
    const cleared = sortChanges([change(500, "2026-12-04"), change(null, "2027-01-10")])
    expect(
      weightedEarnings(cleared, [
        { day: "2027-01-09", hours: 2 },
        { day: "2027-01-11", hours: 6 },
      ]),
    ).toBe(500)
    expect(weightedEarnings(cleared, [{ day: "2027-02-01", hours: 6 }])).toBeNull()
    expect(weightedEarnings([], [{ day: "2027-02-01", hours: 6 }])).toBeNull()
    expect(weightedEarnings(H2S, [])).toBeNull()
  })
})
