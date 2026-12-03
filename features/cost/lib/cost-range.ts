// Which days the cost board shows: the quick picks, the week arrows and what may be locked. Pure and
// client-safe, so the board and the API read the range alike.

import { presetRange, rangeLabel, shiftDay, type DayRange } from "@/lib/day-range"
import { mondayOf } from "./cost"

/** The longest range the board adds up: a year. */
export const MAX_COST_RANGE_DAYS = 366

export type CostPresetKey =
  | "today"
  | "yesterday"
  | "week"
  | "lastWeek"
  | "last7"
  | "last30"
  | "month"
  | "lastMonth"

/** The goal popup's quick picks, plus whole weeks: the board was weekly, and weeks are locked. */
export const COST_PRESETS: readonly { key: CostPresetKey; label: string }[] = [
  { key: "today", label: "Today" },
  { key: "yesterday", label: "Yesterday" },
  { key: "week", label: "This week" },
  { key: "lastWeek", label: "Last week" },
  { key: "last7", label: "Last 7 days" },
  { key: "last30", label: "Last 30 days" },
  { key: "month", label: "This month" },
  { key: "lastMonth", label: "Last month" },
]

/** A quick pick's days, counted back from today (India). Never past today. */
export function costPresetRange(key: CostPresetKey, today: string): DayRange {
  if (key === "week") return { from: mondayOf(today), to: today }
  if (key === "lastWeek") {
    const monday = shiftDay(mondayOf(today), -7)
    return { from: monday, to: shiftDay(monday, 6) }
  }
  return presetRange(key, today)
}

/** The Monday when a range is exactly one whole Monday-Sunday week, else null. */
export function wholeWeekOf(range: DayRange): string | null {
  const monday = mondayOf(range.from)
  return monday === range.from && range.to === shiftDay(monday, 6) ? monday : null
}

/**
 * What the arrows do: the whole week before the range's first week, or after its last one, cut at
 * today. On a single week that is simply the week before or after.
 */
export function stepWeek(range: DayRange, by: number, today: string): DayRange {
  const monday = shiftDay(mondayOf(by < 0 ? range.from : range.to), 7 * by)
  const sunday = shiftDay(monday, 6)
  return { from: monday, to: sunday < today ? sunday : today }
}

/** What the range button says: the quick pick's name, else the days. */
export function costRangeLabel(
  pick: { preset: string; from: string | null; to: string | null },
  today: string,
): string {
  const preset = COST_PRESETS.find((p) => p.key === pick.preset)
  if (preset) return preset.label
  if (!pick.from) return "Pick days"
  return rangeLabel({ from: pick.from, to: pick.to ?? pick.from }, today)
}
