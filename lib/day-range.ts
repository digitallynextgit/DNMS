// Spans of days (yyyy-MM-dd, both ends included) and the quick picks beside a range calendar.
// Shared by the Targets popup and Project cost. Pure: client and server read them alike.

/** A span of days, yyyy-MM-dd, both ends included. */
export interface DayRange {
  from: string
  to: string
}

/** "2026-12-01" + -1 -> "2026-11-30". */
export function shiftDay(day: string, by: number): string {
  const d = new Date(`${day}T00:00:00.000Z`)
  d.setUTCDate(d.getUTCDate() + by)
  return d.toISOString().slice(0, 10)
}

/** "2026-12" + 1 -> "2027-01". */
export function shiftMonthKey(month: string, by: number): string {
  const [y, m] = month.split("-").map(Number)
  const total = (y ?? 0) * 12 + ((m ?? 1) - 1) + by
  const year = Math.floor(total / 12)
  const month0 = ((total % 12) + 12) % 12
  return `${String(year).padStart(4, "0")}-${String(month0 + 1).padStart(2, "0")}`
}

export const monthOf = (day: string): string => day.slice(0, 7)

/** "2026-02" -> "2026-02-28". */
export function lastDayOf(month: string): string {
  const [y, m] = month.split("-").map(Number)
  return new Date(Date.UTC(y ?? 1970, m ?? 1, 0)).toISOString().slice(0, 10)
}

export type RangePresetKey = "today" | "yesterday" | "last7" | "last30" | "month" | "lastMonth"

/** The quick picks beside the range calendar, in the order they read. */
export const RANGE_PRESETS: readonly { key: RangePresetKey; label: string }[] = [
  { key: "today", label: "Today" },
  { key: "yesterday", label: "Yesterday" },
  { key: "last7", label: "Last 7 days" },
  { key: "last30", label: "Last 30 days" },
  { key: "month", label: "This month" },
  { key: "lastMonth", label: "Last month" },
]

/** A quick pick's days, counted back from today (India). Never past today. */
export function presetRange(key: RangePresetKey, today: string): DayRange {
  switch (key) {
    case "today":
      return { from: today, to: today }
    case "yesterday": {
      const y = shiftDay(today, -1)
      return { from: y, to: y }
    }
    case "last7":
      return { from: shiftDay(today, -6), to: today }
    case "last30":
      return { from: shiftDay(today, -29), to: today }
    case "month":
      return { from: `${monthOf(today)}-01`, to: today }
    case "lastMonth": {
      const m = shiftMonthKey(monthOf(today), -1)
      return { from: `${m}-01`, to: lastDayOf(m) }
    }
  }
}

const MONTH_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
]

/** "2026-11-26" -> "26 Nov"; the year is added when it isn't `year`. */
function shortDay(day: string, year: string): string {
  const [y, m, d] = day.split("-")
  const label = `${Number(d)} ${MONTH_SHORT[Number(m) - 1] ?? ""}`
  return y === year ? label : `${label} ${y}`
}

/** What a range is called: "Today", "Yesterday", "26 Nov" or "26 Nov - 2 Dec". */
export function rangeLabel(range: DayRange, today: string): string {
  if (range.from === range.to) {
    if (range.from === today) return "Today"
    if (range.from === shiftDay(today, -1)) return "Yesterday"
  }
  const year = today.slice(0, 4)
  const from = shortDay(range.from, year)
  return range.from === range.to ? from : `${from} - ${shortDay(range.to, year)}`
}
