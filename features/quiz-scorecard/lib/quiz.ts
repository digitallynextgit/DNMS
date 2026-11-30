// Quiz scorecard rules. One round per quiz period (usually a working week); HR or the reporting
// manager scores each column 1-5. Only raw scores are stored; every average is computed here.

import { toDateOnly } from "@/lib/dates"

/** A scored column. Hidden ones stay in the list so old scores keep their meaning. */
export interface QuizColumn {
  key: string
  label: string
  isActive: boolean
}

/** Until HR edits the company default - the four from the quiz sheet. */
export const DEFAULT_QUIZ_COLUMNS: readonly QuizColumn[] = [
  { key: "q.what", label: "What we have to do", isActive: true },
  { key: "q.for-whom", label: "For whom we have to do", isActive: true },
  { key: "q.how", label: "How we have to do", isActive: true },
  { key: "q.measure", label: "How to measure and grow", isActive: true },
]

export const MAX_COLUMNS = 30
export const MAX_LABEL = 60
export const MAX_NOTE = 2000

export const QUIZ_SCORING_GUIDE = [
  { score: 5, label: "Excellent" },
  { score: 4, label: "Good" },
  { score: 3, label: "Average" },
  { score: 2, label: "Needs improvement" },
  { score: 1, label: "Unsatisfactory" },
] as const

/** 1-5 whole numbers only; anything else is "not scored". */
export function isScore(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 5
}

/** A stored column list, or null when it can't be read. */
export function parseColumns(value: unknown): QuizColumn[] | null {
  if (!Array.isArray(value)) return null
  const out: QuizColumn[] = []
  for (const v of value) {
    const o = (v ?? {}) as Record<string, unknown>
    if (typeof o.key !== "string" || typeof o.label !== "string") return null
    out.push({ key: o.key, label: o.label, isActive: o.isActive !== false })
  }
  return out
}

/** "q.client-handling" from "Client handling"; the caller makes it unique. */
export function columnKeyFor(label: string): string {
  const slug =
    label
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "column"
  return `q.${slug}`
}

/**
 * The list after an edit: the edited columns in their new order (new ones keyed apart from every
 * row here), then any row left out, hidden - never dropped, so its scores keep their meaning.
 */
export function applyColumnEdit(
  current: readonly QuizColumn[],
  items: readonly { key: string | null; label: string; isActive: boolean }[],
): QuizColumn[] {
  const known = new Set(current.map((c) => c.key))
  const used = new Set<string>()
  const out: QuizColumn[] = []
  for (const item of items) {
    if (item.key && known.has(item.key) && !used.has(item.key)) {
      used.add(item.key)
      out.push({ key: item.key, label: item.label, isActive: item.isActive })
      continue
    }
    const base = columnKeyFor(item.label)
    let key = base
    for (let n = 2; known.has(key) || used.has(key); n++) key = `${base}-${n}`
    used.add(key)
    out.push({ key, label: item.label, isActive: item.isActive })
  }
  for (const c of current) if (!used.has(c.key)) out.push({ ...c, isActive: false })
  return out
}

/** Scores kept only for keys that are 1-5. */
export function parseScores(value: unknown): Record<string, number> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {}
  const out: Record<string, number> = {}
  for (const [k, v] of Object.entries(value)) if (isScore(v)) out[k] = v
  return out
}

/** Every date a round covers, first to last ("2026-12-03", ...). Empty when the dates are bad. */
export function roundDays(start: Date | string, end: Date | string): string[] {
  const valid = (v: Date | string) => !Number.isNaN(new Date(v).getTime())
  if (!valid(start) || !valid(end)) return []
  const a = toDateOnly(start)
  const b = toDateOnly(end)
  if (b < a) return []
  const out: string[] = []
  const d = new Date(`${a}T00:00:00.000Z`)
  // 32 = the longest round roundDatesProblem allows, plus its first day.
  while (out.length < 32) {
    const day = d.toISOString().slice(0, 10)
    if (day > b) break
    out.push(day)
    d.setUTCDate(d.getUTCDate() + 1)
  }
  return out
}

const DAY = /^\d{4}-\d{2}-\d{2}$/

/**
 * A round's scores by day, as stored: { days: { "2026-12-03": { [key]: 1-5 } } }. A round scored
 * before days existed ({ [key]: 1-5 }) reads as its first day. Empty days are left out.
 */
export function parseDayScores(
  value: unknown,
  firstDay: string,
): Record<string, Record<string, number>> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {}
  const out: Record<string, Record<string, number>> = {}
  const days = (value as Record<string, unknown>).days
  if (days && typeof days === "object" && !Array.isArray(days)) {
    for (const [day, scores] of Object.entries(days)) {
      if (!DAY.test(day)) continue
      const parsed = parseScores(scores)
      if (Object.keys(parsed).length > 0) out[day] = parsed
    }
    return out
  }
  const legacy = parseScores(value)
  if (Object.keys(legacy).length > 0 && DAY.test(firstDay)) out[firstDay] = legacy
  return out
}

/** The stored form of a round's day scores. */
export function dayScoresValue(byDay: Readonly<Record<string, Record<string, number>>>) {
  return { days: byDay }
}

/** Mean of the round's visible columns that have a score; null when none do. */
export function roundAverage(
  scores: Readonly<Record<string, number>>,
  columns: readonly QuizColumn[],
): number | null {
  const nums = columns
    .filter((c) => c.isActive)
    .map((c) => scores[c.key])
    .filter((v): v is number => typeof v === "number")
  return nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : null
}

/** Mean of the day averages over the round's days; a day nobody scored does not drag it down. */
export function roundAverageByDay(
  byDay: Readonly<Record<string, Record<string, number>>>,
  columns: readonly QuizColumn[],
  days: readonly string[],
): number | null {
  const avgs = days
    .map((d) => (byDay[d] ? roundAverage(byDay[d], columns) : null))
    .filter((v): v is number => v !== null)
  return avgs.length ? avgs.reduce((a, b) => a + b, 0) / avgs.length : null
}

/** Average of the round averages; a round nobody scored does not drag it down. */
export function quizSummary(averages: readonly (number | null)[]) {
  const nums = averages.filter((v): v is number => v !== null)
  return {
    scored: nums.length,
    average: nums.length
      ? Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 10) / 10
      : null,
  }
}

/** "23 - 27 Nov 2026", or "28 Nov - 2 Dec 2026" when the round crosses a month. */
export function roundLabel(start: Date | string, end: Date | string): string {
  const a = new Date(`${toDateOnly(start)}T00:00:00.000Z`)
  const b = new Date(`${toDateOnly(end)}T00:00:00.000Z`)
  const mon = (d: Date) => d.toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" })
  const day = (d: Date) => d.getUTCDate()
  if (toDateOnly(a) === toDateOnly(b)) return `${day(a)} ${mon(a)} ${a.getUTCFullYear()}`
  const sameMonth = a.getUTCMonth() === b.getUTCMonth() && a.getUTCFullYear() === b.getUTCFullYear()
  return sameMonth
    ? `${day(a)} - ${day(b)} ${mon(b)} ${b.getUTCFullYear()}`
    : `${day(a)} ${mon(a)} - ${day(b)} ${mon(b)} ${b.getUTCFullYear()}`
}

/** Why a round's dates can't be used, or null when they are fine. */
export function roundDatesProblem(start: string, end: string): string | null {
  const a = toDateOnly(start)
  const b = toDateOnly(end)
  if (!a || !b) return "Give the round a start and an end date."
  if (b < a) return "The end date cannot be before the start date."
  const days = (Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000
  if (days > 31) return "A quiz round cannot be longer than 31 days."
  return null
}
