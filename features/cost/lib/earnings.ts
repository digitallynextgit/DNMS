// A project's earnings over time. Each change applies from the day it was made (India); earlier days
// keep the figure they had, so past Project cost never moves when the figure changes. A project's
// first figure also covers the days before it, since there was none. Same-day changes: the newest
// wins for that day.

export interface EarningsChange {
  /** The new figure; null = cleared. */
  earnings: number | null
  /** yyyy-MM-dd: the first day it applies to. */
  effectiveFrom: string
  /** ISO: when it was saved, to order changes on the same day. */
  changedAt: string
}

/** Oldest first: by the day it applies from, then the moment it was saved. */
export function sortChanges<T extends EarningsChange>(changes: readonly T[]): T[] {
  return [...changes].sort(
    (a, b) =>
      a.effectiveFrom.localeCompare(b.effectiveFrom) || a.changedAt.localeCompare(b.changedAt),
  )
}

/** The figure on one day: the latest change on or before it, else the first one ever made. */
export function earningsOn(sorted: readonly EarningsChange[], day: string): number | null {
  if (sorted.length === 0) return null
  let value = sorted[0]!.earnings
  for (const c of sorted) {
    if (c.effectiveFrom > day) break
    value = c.earnings
  }
  return value
}

/**
 * The figure for a row of work spread over several days: each day's figure weighted by the hours on
 * it. A row whose days all fall on one figure gets exactly that figure; one across a change gets the
 * blend, so neither side of the change is rewritten. Null when none of its hours has a figure.
 */
export function weightedEarnings(
  sorted: readonly EarningsChange[],
  entries: readonly { day: string; hours: number }[],
): number | null {
  let hours = 0
  let sum = 0
  for (const e of entries) {
    if (!(e.hours > 0)) continue
    const value = earningsOn(sorted, e.day)
    if (value === null) continue
    hours += e.hours
    sum += value * e.hours
  }
  return hours > 0 ? Math.round((sum / hours) * 100) / 100 : null
}
