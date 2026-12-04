// A project's earnings per unit over time. Each change applies from the day it was made (India);
// earlier days keep the figure they had, so past Project cost never moves when the figure changes. A
// project's first figure also covers the days before it, since there was none. Same-day changes: the
// newest wins for that day. On Project cost (By person), a person earns their units x this figure.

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

/** Whether any day from `from` to `to` (yyyy-MM-dd) has a figure in force. */
export function hasFigureBetween(
  sorted: readonly EarningsChange[],
  from: string,
  to: string,
): boolean {
  if (earningsOn(sorted, from) !== null) return true
  return sorted.some((c) => c.effectiveFrom > from && c.effectiveFrom <= to && c.earnings !== null)
}

/**
 * What someone's units earned: each unit at the per-unit figure in force on the day it was recorded,
 * so a later change never rewrites earlier days. Units recorded on a day with no figure (cleared)
 * earn nothing. Null when the project has no figure at all (never set); 0 when it has one but they
 * recorded no units.
 */
export function unitEarnings(
  sorted: readonly EarningsChange[],
  entries: readonly { day: string; units: number }[],
): number | null {
  if (sorted.length === 0) return null
  let sum = 0
  for (const e of entries) {
    const perUnit = earningsOn(sorted, e.day)
    if (perUnit !== null) sum += e.units * perUnit
  }
  return Math.round(sum * 100) / 100
}
