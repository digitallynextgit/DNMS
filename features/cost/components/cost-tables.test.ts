import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import { PersonCard, ProjectTable } from "./cost-board"
import { changeText } from "./project-earnings-card"
import type { CostRow, PersonCost } from "../types"

// The By person table (also each person's own My Project Cost page), rendered to HTML.

const row = (over: Partial<CostRow> & { name: string | null }): CostRow => {
  const { name, ...rest } = over
  return {
    project: name
      ? { id: name.toLowerCase(), name, shortName: name }
      : { id: null, name: "No project (overhead)", shortName: null },
    hours: 0,
    cost: 0,
    fixed: 0,
    total: 0,
    costPerHour: null,
    units: null,
    earnings: null,
    profit: null,
    ...rest,
  }
}

const PRASHANT: PersonCost = {
  person: { id: "pr", name: "Prashant", employeeNo: null, designation: "Executive" },
  monthlyCost: 30000,
  cost: 9000,
  fixed: 1065.89,
  projectHours: 7,
  overheadHours: 1,
  totalHours: 8,
  allocated: 8000,
  unallocated: 1000,
  rows: [
    row({
      name: "H2S",
      hours: 4,
      cost: 3000,
      fixed: 609.08,
      total: 3609.08,
      units: 1,
      earnings: 500,
      profit: -3109.08,
    }),
    row({
      name: "HG",
      hours: 3,
      cost: 5000,
      fixed: 456.81,
      total: 5456.81,
      units: 16,
      earnings: 8000,
      profit: 2543.19,
    }),
    row({ name: null, hours: 1 }),
  ],
}

const html = (person: PersonCost, money = true) =>
  renderToStaticMarkup(createElement(PersonCard, { person, money }))
const text = (s: string) => s.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ")

describe("the By person table", () => {
  it("has the columns in order: Project, Hours, Pay, Fixed, Total, Earnings, Profitability", () => {
    const heads = [...html(PRASHANT).matchAll(/<th[^>]*>([^<]+)</g)].map((m) => m[1]!.trim())
    expect(heads).toEqual([
      "Project",
      "Hours",
      "Pay",
      "Fixed",
      "Total",
      "Earnings",
      "Profitability",
    ])
  })

  it("shows each project's earnings and profitability, green for profit and red for loss", () => {
    const out = html(PRASHANT)
    expect(out).toMatch(/text-red-600[^"]*"[^>]*>−₹3,109</)
    expect(out).toMatch(/text-emerald-600[^"]*"[^>]*>\+₹2,543</)
    expect(text(out)).toContain("H2S 4h ₹3,000 ₹609 ₹3,609 ₹500 1 unit −₹3,109")
    expect(text(out)).toContain("HG 3h ₹5,000 ₹457 ₹5,457 ₹8,000 16 units +₹2,543")
  })

  it("ends with a Total row adding every column up", () => {
    const t = text(html(PRASHANT))
    // 8h; pay 8,000; fixed 1,065.89; total 9,065.89; earnings 8,500; profit -565.89.
    expect(t).toContain("Total 8h ₹8,000 ₹1,066 ₹9,066 ₹8,500 −₹566")
  })

  it("no longer sums things up beside the name", () => {
    const t = text(html(PRASHANT))
    expect(t).not.toMatch(/pay \+/)
    expect(t).not.toContain("for these days")
    // Pay that reached no project still says so.
    expect(t).toContain("₹1,000 of pay reached no project")
  })

  it("leaves the no-project row's money empty", () => {
    expect(text(html(PRASHANT))).toContain("No project (overhead) 1h - - - - -")
  })

  it("shows earnings and profitability as - where a project has none set", () => {
    const p = { ...PRASHANT, rows: [row({ name: "TX", hours: 2, cost: 1000, total: 1000 })] }
    const t = text(html(p))
    expect(t).toContain("TX 2h ₹1,000 ₹0 ₹1,000 - -")
    expect(t).toContain("Total 2h ₹1,000 ₹0 ₹1,000 - -")
  })

  it("shows a manager hours only", () => {
    const p = { ...PRASHANT, cost: null, rows: PRASHANT.rows.map((r) => ({ ...r, cost: 0 })) }
    const out = html(p, false)
    const heads = [...out.matchAll(/<th[^>]*>([^<]+)</g)].map((m) => m[1]!.trim())
    expect(heads).toEqual(["Project", "Hours"])
    expect(out).not.toContain("₹")
    expect(text(out)).toContain("Total 8h")
  })

  it("says so when the person logged no hours", () => {
    const p = { ...PRASHANT, rows: [], cost: 6000, allocated: 0, unallocated: 6000 }
    expect(text(html(p))).toContain(
      "No hours on My Work these days, so none of this pay (₹6,000) reached a project.",
    )
  })
})

describe("the earnings history line", () => {
  const entry = (earnings: number | null, previous: number | null) => ({
    earnings,
    previous,
    effectiveFrom: "2027-04-01",
    changedAt: "2027-04-01T06:00:00.000Z",
    changedByName: "Karan Joshi",
  })

  it("says what it changed from and to", () => {
    expect(changeText(entry(500, null))).toBe("Set to ₹500")
    expect(changeText(entry(1000, 500))).toBe("₹500 → ₹1,000")
    expect(changeText(entry(null, 1000))).toBe("Cleared (was ₹1,000)")
  })
})

describe("the By project table", () => {
  const rows = PRASHANT.rows.map((r) => ({ ...r, units: null, earnings: null, profit: null }))
  const out = renderToStaticMarkup(createElement(ProjectTable, { rows, money: true }))

  it("has no Earnings or Profitability columns", () => {
    const heads = [...out.matchAll(/<th[^>]*>([^<]+)</g)].map((m) => m[1]!.trim())
    expect(heads).toEqual(["Project", "Hours", "Pay", "Fixed", "Total", "Per hour"])
  })

  it("still adds hours, pay, fixed and total in its Total row", () => {
    expect(text(out)).toContain("Total 8h ₹8,000 ₹1,066 ₹9,066")
    expect(text(out)).not.toMatch(/[+−]₹/)
  })
})
