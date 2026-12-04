import "server-only"

import { db } from "@/server/db"
import { compareProjectImportance } from "@/features/projects/lib/project-order"
import {
  countActiveProjects,
  expandCombined,
  fixedRate,
  fixedTotal,
  lastDayOfMonth,
  monthWorkingDays,
  type FixedRate,
  type MonthWorkingDays,
} from "../lib/fixed-cost"
import type { FixedCostProjectOption } from "../types"

const dateOf = (iso: string) => new Date(`${iso}T00:00:00.000Z`)
const isoOf = (d: Date) => d.toISOString().slice(0, 10)

/** A month's fixed cost as it applies: its own saved figures, an earlier month's, or none. */
export interface ResolvedFixedMonth {
  month: string
  source: "saved" | "carried" | "none"
  sourceMonth: string | null
  items: { name: string; amount: number }[]
  projectIds: string[]
  total: number
  working: MonthWorkingDays
  /** Company holidays on the month's weekdays, yyyy-MM-dd -> name. */
  holidayNames: Map<string, string>
  /** Null when the month can't be priced: nothing saved yet, no projects ticked, no working days. */
  rate: FixedRate | null
  updatedAt: Date | null
  updatedById: string | null
}

/**
 * The fixed cost for each of these months. A month with nothing saved uses the latest earlier month
 * that has, so the figures carry on until someone changes them. Working days are the month's
 * Monday-to-Friday days less company holidays (not the optional, floating ones).
 */
export async function loadFixedMonths(
  months: readonly string[],
): Promise<Map<string, ResolvedFixedMonth>> {
  const out = new Map<string, ResolvedFixedMonth>()
  if (months.length === 0) return out
  const sorted = [...months].sort()
  const first = sorted[0]!
  const last = sorted[sorted.length - 1]!

  const [saved, holidays] = await Promise.all([
    db.fixedCostMonth.findMany({
      where: { month: { lte: last } },
      orderBy: { month: "desc" },
      select: {
        month: true,
        updatedAt: true,
        updatedById: true,
        items: { select: { name: true, amount: true }, orderBy: { sortOrder: "asc" } },
        projects: { select: { projectId: true } },
      },
    }),
    db.holiday.findMany({
      where: {
        isOptional: false,
        date: { gte: dateOf(`${first}-01`), lte: dateOf(lastDayOfMonth(last)) },
      },
      select: { date: true, name: true },
    }),
  ])

  const holidayNames = new Map(holidays.map((h) => [isoOf(h.date), h.name]))
  const holidayDays = new Set(holidayNames.keys())

  for (const month of sorted) {
    // Newest first, so the first one on or before the month is its own or the nearest earlier.
    const row = saved.find((s) => s.month <= month) ?? null
    const working = monthWorkingDays(month, holidayDays)
    const items = row ? row.items.map((i) => ({ name: i.name, amount: i.amount })) : []
    // A month saved with only one of RUDIONE / LEOCYM still has both active: they are one project.
    const projectIds = row ? expandCombined(row.projects.map((p) => p.projectId)) : []
    const total = fixedTotal(items)
    out.set(month, {
      month,
      source: !row ? "none" : row.month === month ? "saved" : "carried",
      sourceMonth: row?.month ?? null,
      items,
      projectIds,
      total,
      working,
      holidayNames: new Map([...holidayNames].filter(([d]) => working.holidays.includes(d))),
      // RUDIONE and LEOCYM ticked together count as one project (COMBINED_PROJECTS).
      rate: row ? fixedRate(total, countActiveProjects(projectIds), working.workingDays) : null,
      updatedAt: row?.updatedAt ?? null,
      updatedById: row?.updatedById ?? null,
    })
  }
  return out
}

/** Every project in the Projects section, in its order (status, priority, workload, name). */
export async function projectOptions(): Promise<FixedCostProjectOption[]> {
  const rows = await db.project.findMany({
    select: {
      id: true,
      name: true,
      shortName: true,
      code: true,
      status: true,
      priority: true,
      _count: { select: { tasks: true } },
    },
  })
  return rows
    .sort((a, b) =>
      compareProjectImportance(
        { name: a.name, status: a.status, priority: a.priority, taskCount: a._count.tasks },
        { name: b.name, status: b.status, priority: b.priority, taskCount: b._count.tasks },
      ),
    )
    .map((p) => ({
      id: p.id,
      name: p.name,
      shortName: p.shortName,
      code: p.code,
      status: p.status,
    }))
}
