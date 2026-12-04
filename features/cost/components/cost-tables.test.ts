import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import { EVERYONE, PeopleList, PersonCard, ProjectTable } from "./cost-board"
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
  // A project's earnings: every unit on it (here H2S 3 units = 1,500; HG 16 units = 8,000).
  const rows = [
    { ...PRASHANT.rows[0]!, units: 3, earnings: 1500, profit: -2109.08 },
    PRASHANT.rows[1]!,
    PRASHANT.rows[2]!,
  ]
  const out = renderToStaticMarkup(createElement(ProjectTable, { rows, money: true }))

  it("has Earnings and Profitability again, before Per hour", () => {
    const heads = [...out.matchAll(/<th[^>]*>([^<]+)</g)].map((m) => m[1]!.trim())
    expect(heads).toEqual([
      "Project",
      "Hours",
      "Pay",
      "Fixed",
      "Total",
      "Earnings",
      "Profitability",
      "Per hour",
    ])
  })

  it("shows each project's earnings, units and profitability", () => {
    expect(text(out)).toContain("H2S 4h ₹3,000 ₹609 ₹3,609 ₹1,500 3 units −₹2,109")
    expect(text(out)).toContain("HG 3h ₹5,000 ₹457 ₹5,457 ₹8,000 16 units +₹2,543")
  })

  it("adds every column up in its Total row", () => {
    // Earnings 9,500 against a total of 9,066: +434.
    expect(text(out)).toContain("Total 8h ₹8,000 ₹1,066 ₹9,066 ₹9,500 +₹434")
  })

  it("draws lines between the columns and highlights the row under the pointer", () => {
    expect(out).toContain("[&amp;_td+td]:border-l")
    expect(out).toContain("hover:bg-muted/30")
  })
})

describe("By person: everyone, or one person", () => {
  const RIYA: PersonCost = {
    ...PRASHANT,
    person: { id: "ri", name: "Riya", employeeNo: null, designation: null },
  }
  const list = (personId: string) =>
    text(
      renderToStaticMarkup(
        createElement(PeopleList, {
          people: [PRASHANT, RIYA],
          money: true,
          personId,
          onShowEveryone: () => {},
        }),
      ),
    )

  it("shows everyone by default", () => {
    const t = list(EVERYONE)
    expect(t).toContain("Prashant")
    expect(t).toContain("Riya")
  })

  it("shows only the person picked", () => {
    const t = list("ri")
    expect(t).toContain("Riya")
    expect(t).not.toContain("Prashant")
  })

  it("says so when the person picked has nothing on these days", () => {
    const t = list("gone")
    expect(t).toContain("Not on these days")
    expect(t).toContain("Show everyone")
    expect(t).not.toContain("Prashant")
  })
})
