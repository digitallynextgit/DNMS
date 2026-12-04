import { describe, expect, it } from "vitest"

import {
  earningsOn,
  hasFigureBetween,
  sortChanges,
  unitEarnings,
  type EarningsChange,
} from "./earnings"

const change = (earnings: number | null, effectiveFrom: string, at = "10:00"): EarningsChange => ({
  earnings,
  effectiveFrom,
  changedAt: `${effectiveFrom}T${at}:00.000Z`,
})

// 500 a unit from 4 Dec 2026, raised to 1,000 on 1 Apr 2027.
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

describe("hasFigureBetween", () => {
  const cleared = sortChanges([change(500, "2026-12-04"), change(null, "2027-01-10")])

  it("is true when a figure is in force on any of the days", () => {
    expect(hasFigureBetween(cleared, "2026-12-01", "2026-12-07")).toBe(true)
    expect(hasFigureBetween(cleared, "2027-01-05", "2027-01-15")).toBe(true)
    // Before the first change: the first figure covers it.
    expect(hasFigureBetween(cleared, "2026-11-01", "2026-11-07")).toBe(true)
  })

  it("is false once cleared, or with no figure ever", () => {
    expect(hasFigureBetween(cleared, "2027-01-10", "2027-02-10")).toBe(false)
    expect(hasFigureBetween([], "2026-12-01", "2026-12-07")).toBe(false)
  })

  it("is true when a figure is set again inside the days", () => {
    const back = sortChanges([...cleared, change(800, "2027-02-01")])
    expect(hasFigureBetween(back, "2027-01-20", "2027-02-05")).toBe(true)
  })
})

describe("unitEarnings", () => {
  it("is units x the per-unit figure (Karan's example: 5 units at 500)", () => {
    expect(unitEarnings(H2S, [{ day: "2027-03-02", units: 5 }])).toBe(2500)
    expect(
      unitEarnings(H2S, [
        { day: "2027-03-02", units: 2 },
        { day: "2027-03-03", units: 3 },
      ]),
    ).toBe(2500)
  })

  it("prices each unit at the figure on its own day, so a change never rewrites earlier days", () => {
    // 2 units on 31 Mar at 500, 3 units on 1 Apr at 1,000.
    expect(
      unitEarnings(H2S, [
        { day: "2027-03-31", units: 2 },
        { day: "2027-04-01", units: 3 },
      ]),
    ).toBe(4000)
  })

  it("is 0 with a figure set but no units, and nothing when the project has no figure", () => {
    expect(unitEarnings(H2S, [])).toBe(0)
    expect(unitEarnings([], [{ day: "2027-03-02", units: 5 }])).toBeNull()
  })

  it("earns nothing for units on days after the figure was cleared", () => {
    const cleared = sortChanges([change(500, "2026-12-04"), change(null, "2027-01-10")])
    expect(
      unitEarnings(cleared, [
        { day: "2027-01-09", units: 2 },
        { day: "2027-01-11", units: 6 },
      ]),
    ).toBe(1000)
  })
})
