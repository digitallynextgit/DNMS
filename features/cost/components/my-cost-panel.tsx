"use client"

import * as React from "react"
import { ListSkeleton } from "@/components/shared/loading-skeleton"
import { EmptyState } from "@/components/shared/empty-state"
import { indiaToday } from "@/lib/dates"
import { cn } from "@/lib/utils"
import { formatHours, formatMoney } from "../lib/cost"
import { useMyCost } from "../hooks/use-cost"
import { FixedMonthNotes, PersonCard, Tiles, type Tile } from "./cost-board"
import { CostRangePicker, thisWeekPick, type CostRangePick } from "./cost-range-picker"

/**
 * Their own Project cost tab (profile): the By person card from HR's Project cost, for themselves
 * only - where their hours went, their pay split across those projects, and the fixed cost their
 * project hours carry.
 */
export function MyCostPanel() {
  const [today] = React.useState(() => indiaToday())
  const [range, setRange] = React.useState<CostRangePick>(() => thisWeekPick(today))
  // This week matches the profile's own check (no range), so it isn't fetched twice.
  const isThisWeek = range.preset === "week"
  const query = useMyCost(isThisWeek ? undefined : { from: range.from, to: range.to })
  const data = query.data
  const p = data?.person ?? null

  const tiles: Tile[] = p
    ? [
        { label: "Hours", value: formatHours(p.totalHours) },
        {
          label: "Pay for these days",
          value: formatMoney(p.cost ?? 0),
          hint: "Your monthly cost to company (salary plus employer PF and ESI) for these days.",
        },
        {
          label: "Fixed cost on your hours",
          value: formatMoney(p.fixed),
          hint: "Your hours on active projects x that month's fixed cost per project hour.",
        },
        { label: "Total", value: formatMoney((p.cost ?? 0) + p.fixed) },
      ]
    : []

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <CostRangePicker range={range} onChange={setRange} today={today} />
        <span className="text-muted-foreground text-xs">
          From your hours on My Work. Only you, HR, payroll and admins see this.
        </span>
      </div>
      {query.isLoading ? (
        <ListSkeleton />
      ) : !data?.hasSalary ? (
        <EmptyState
          title="No salary structure yet"
          description="This appears once HR adds your salary structure under Payroll."
        />
      ) : !p ? (
        <EmptyState
          title="Nothing on these days"
          description="You weren't on the payroll on these days."
        />
      ) : (
        <div
          className={cn(
            "flex flex-col gap-4 transition-opacity",
            query.isPlaceholderData && "opacity-60",
          )}
        >
          <FixedMonthNotes months={data.fixedMonths} />
          <Tiles tiles={tiles} />
          <PersonCard person={p} money />
        </div>
      )}
    </div>
  )
}
