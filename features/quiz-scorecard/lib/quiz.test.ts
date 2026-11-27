import { describe, expect, it } from "vitest"

import {
  DEFAULT_QUIZ_COLUMNS,
  applyColumnEdit,
  columnKeyFor,
  isScore,
  parseColumns,
  parseScores,
  quizSummary,
  roundAverage,
  roundDatesProblem,
  roundLabel,
  type QuizColumn,
} from "./quiz"

const cols = (...labels: string[]): QuizColumn[] =>
  labels.map((label) => ({ key: columnKeyFor(label), label, isActive: true }))

describe("the columns the quiz starts with", () => {
  it("is the four from the quiz sheet, in its order", () => {
    expect(DEFAULT_QUIZ_COLUMNS.map((c) => c.label)).toEqual([
      "What we have to do",
      "For whom we have to do",
      "How we have to do",
      "How to measure and grow",
    ])
    expect(DEFAULT_QUIZ_COLUMNS.every((c) => c.isActive)).toBe(true)
  })
})

describe("scores", () => {
  it("accepts 1 to 5 and nothing else", () => {
    for (const n of [1, 2, 3, 4, 5]) expect(isScore(n)).toBe(true)
    for (const n of [0, 6, -1, 2.5, "3", null, undefined, NaN]) expect(isScore(n)).toBe(false)
  })

  it("keeps only the scorable entries when reading a stored round", () => {
    expect(parseScores({ a: 4, b: 9, c: "5", d: 1 })).toEqual({ a: 4, d: 1 })
    expect(parseScores(null)).toEqual({})
    expect(parseScores([1, 2])).toEqual({})
  })
})

describe("the average of a round", () => {
  const four = cols("What", "For whom", "How", "Measure")

  it("is the mean of the columns that were scored", () => {
    const scores = { [four[0]!.key]: 5, [four[1]!.key]: 4, [four[2]!.key]: 3 }
    expect(roundAverage(scores, four)).toBe(4)
  })

  it("ignores a hidden column, so hiding one cannot change an old round's average", () => {
    const scores = { [four[0]!.key]: 5, [four[1]!.key]: 1 }
    expect(roundAverage(scores, four)).toBe(3)
    const hidden = four.map((c, i) => (i === 1 ? { ...c, isActive: false } : c))
    expect(roundAverage(scores, hidden)).toBe(5)
  })

  it("is null when nothing has been scored yet", () => {
    expect(roundAverage({}, four)).toBeNull()
  })
})

describe("the summary across rounds", () => {
  it("averages the rounds that were scored and counts them", () => {
    expect(quizSummary([4, 5, null, 3])).toEqual({ scored: 3, average: 4 })
  })

  it("rounds to one decimal", () => {
    expect(quizSummary([4, 5])?.average).toBe(4.5)
    expect(quizSummary([1, 2, 2])?.average).toBe(1.7)
  })

  it("says nothing was scored rather than reporting zero", () => {
    expect(quizSummary([null, null])).toEqual({ scored: 0, average: null })
    expect(quizSummary([])).toEqual({ scored: 0, average: null })
  })
})

describe("editing the columns", () => {
  it("renames in place, so the scores already given stay put", () => {
    const current = cols("What", "How")
    const next = applyColumnEdit(current, [
      { key: current[0]!.key, label: "What we have to do", isActive: true },
      { key: current[1]!.key, label: "How", isActive: true },
    ])
    expect(next[0]!.key).toBe(current[0]!.key)
    expect(next[0]!.label).toBe("What we have to do")
  })

  it("adds a new column with a key of its own", () => {
    const current = cols("What")
    const next = applyColumnEdit(current, [
      { key: current[0]!.key, label: "What", isActive: true },
      { key: null, label: "Client handling", isActive: true },
    ])
    expect(next).toHaveLength(2)
    expect(next[1]!.key).toBe("q.client-handling")
  })

  it("keeps two columns apart when they are given the same name", () => {
    const next = applyColumnEdit([], [
      { key: null, label: "Quality", isActive: true },
      { key: null, label: "Quality", isActive: true },
    ])
    expect(next.map((c) => c.key)).toEqual(["q.quality", "q.quality-2"])
  })

  it("hides a dropped column instead of deleting it, so its old scores still mean something", () => {
    const current = cols("What", "How")
    const next = applyColumnEdit(current, [{ key: current[0]!.key, label: "What", isActive: true }])
    expect(next).toHaveLength(2)
    expect(next[1]!.key).toBe(current[1]!.key)
    expect(next[1]!.isActive).toBe(false)
  })

  it("reorders without inventing keys", () => {
    const current = cols("A", "B")
    const next = applyColumnEdit(current, [
      { key: current[1]!.key, label: "B", isActive: true },
      { key: current[0]!.key, label: "A", isActive: true },
    ])
    expect(next.map((c) => c.key)).toEqual([current[1]!.key, current[0]!.key])
  })
})

describe("reading a stored column list", () => {
  it("refuses anything that is not a list of columns", () => {
    expect(parseColumns(null)).toBeNull()
    expect(parseColumns([{ key: "a" }])).toBeNull()
    expect(parseColumns([{ key: "a", label: "A" }])).toEqual([
      { key: "a", label: "A", isActive: true },
    ])
  })
})

describe("how a round is labelled", () => {
  it("names a week inside one month once", () => {
    expect(roundLabel("2026-11-23", "2026-11-27")).toBe("23 - 27 Nov 2026")
  })

  it("names both months when the round crosses one", () => {
    expect(roundLabel("2026-11-30", "2026-12-04")).toBe("30 Nov - 4 Dec 2026")
  })

  it("names a single day once", () => {
    expect(roundLabel("2026-11-23", "2026-11-23")).toBe("23 Nov 2026")
  })
})

describe("the dates a round may have", () => {
  it("accepts an ordinary week", () => {
    expect(roundDatesProblem("2026-11-23", "2026-11-27")).toBeNull()
  })

  it("refuses an end before the start, and anything over a month", () => {
    expect(roundDatesProblem("2026-11-27", "2026-11-23")).toMatch(/before the start/)
    expect(roundDatesProblem("2026-01-01", "2026-03-01")).toMatch(/31 days/)
  })
})
