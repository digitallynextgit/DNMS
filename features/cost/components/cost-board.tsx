"use client"

import * as React from "react"
import { ChevronLeft, ChevronRight, Info, Lock, LockOpen, RefreshCw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { ListSkeleton } from "@/components/shared/loading-skeleton"
import { EmptyState } from "@/components/shared/empty-state"
import { parseDateString } from "@/components/shared/date-field"
import {
  DateRangeField,
  type DatePreset,
  type DateRangeValue,
} from "@/components/shared/date-range-field"
import { indiaToday } from "@/lib/dates"
import { shiftDay, type DayRange } from "@/lib/day-range"
import { cn } from "@/lib/utils"
import { formatHours, formatMoney, mondayOf } from "../lib/cost"
import {
  COST_PRESETS,
  costPresetRange,
  costRangeLabel,
  stepWeek,
  type CostPresetKey,
} from "../lib/cost-range"
import { useCostBoard, useLockWeek } from "../hooks/use-cost"
import type { CostRow, PersonCost } from "../types"

type View = "project" | "person"
type RangePick = DayRange & { preset: CostPresetKey | "custom" }

/** A range under the quick pick it equals, if any, so the button names it. */
function pickOf(range: DayRange, today: string): RangePick {
  const preset = COST_PRESETS.find((p) => {
    const r = costPresetRange(p.key, today)
    return r.from === range.from && r.to === range.to
  })
  return { preset: preset?.key ?? "custom", ...range }
}

const timeOf = (ms: number) =>
  new Date(ms).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })

/** What each project cost in people over some days, and where each person's time went. */
export function CostBoard() {
  const [today] = React.useState(() => indiaToday())
  const [range, setRange] = React.useState<RangePick>(() => ({
    preset: "week",
    ...costPresetRange("week", today),
  }))
  const [view, setView] = React.useState<View>("project")
  const board = useCostBoard({ from: range.from, to: range.to })
  const lock = useLockWeek()

  const data = board.data
  const presets: DatePreset[] = COST_PRESETS.map((p) => ({
    key: p.key,
    label: p.label,
    range: () => costPresetRange(p.key, today),
  }))
  const onRange = (v: DateRangeValue) => {
    if (!v.from) return
    const preset = COST_PRESETS.find((p) => p.key === v.preset)?.key ?? "custom"
    setRange({ preset, from: v.from, to: v.to ?? v.from })
  }
  const step = (by: number) => setRange(pickOf(stepWeek(range, by, today), today))
  const atThisWeek = shiftDay(mondayOf(range.to), 7) > today

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <Button
            variant="outline"
            size="icon"
            className="h-8 w-8"
            aria-label="Previous week"
            onClick={() => step(-1)}
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <DateRangeField
            value={range}
            onChange={onRange}
            presets={presets}
            format={(v) => costRangeLabel(v, today)}
            disabled={{ after: parseDateString(today)! }}
            endMonth={parseDateString(`${today.slice(0, 7)}-01`)}
            align="start"
            className="h-8 min-w-40"
          />
          <Button
            variant="outline"
            size="icon"
            className="h-8 w-8"
            aria-label="Next week"
            disabled={atThisWeek}
            onClick={() => step(1)}
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {board.dataUpdatedAt > 0 && (
            <span className="text-muted-foreground text-xs">
              Updated {timeOf(board.dataUpdatedAt)}
            </span>
          )}
          <Button
            variant="outline"
            className="h-8 gap-1.5"
            disabled={board.isFetching}
            title="Reads the latest hours from My Work. It also refreshes by itself every 15 minutes."
            onClick={() => void board.refetch()}
          >
            <RefreshCw className={cn("h-3.5 w-3.5", board.isFetching && "animate-spin")} />
            Refresh
          </Button>
          <div className="bg-muted flex rounded-sm p-0.5">
            {(["project", "person"] as const).map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setView(v)}
                className={cn(
                  "rounded-sm px-2.5 py-1 text-xs font-medium capitalize transition-colors",
                  view === v ? "bg-background shadow-sm" : "text-muted-foreground",
                )}
              >
                By {v}
              </button>
            ))}
          </div>

          {data?.canManage && (
            // Only one whole Monday-Sunday week can be locked; a disabled button can't show a title.
            <span
              title={data.week ? undefined : "Pick one whole week (Monday to Sunday) to lock it"}
            >
              <Button
                variant="outline"
                className="h-8 gap-1.5"
                disabled={lock.isPending || !data.week || board.isPlaceholderData}
                onClick={() => data.week && lock.mutate({ week: data.week, unlock: data.locked })}
              >
                {data.locked ? (
                  <LockOpen className="h-3.5 w-3.5" />
                ) : (
                  <Lock className="h-3.5 w-3.5" />
                )}
                {data.locked ? "Unlock week" : "Lock week"}
              </Button>
            </span>
          )}
        </div>
      </div>

      {data?.locked ? (
        <p className="text-muted-foreground flex items-center gap-1.5 text-xs">
          <Lock className="h-3 w-3" />
          This week is locked. The figures are the ones frozen at the time, so a later pay rise has
          not changed them.
        </p>
      ) : data && data.lockedWeeks.length > 0 ? (
        <p className="text-muted-foreground flex items-center gap-1.5 text-xs">
          <Lock className="h-3 w-3" />
          Some of these days are in locked weeks: their pay is the one frozen when the week was
          locked.
        </p>
      ) : null}

      {board.isLoading ? (
        <ListSkeleton />
      ) : !data || data.people.length === 0 ? (
        <EmptyState
          title="No hours on these days"
          description="Cost appears once people log hours against their projects."
        />
      ) : (
        <div
          className={cn(
            "flex flex-col gap-4 transition-opacity",
            board.isPlaceholderData && "opacity-60",
          )}
        >
          <Totals data={data} />
          {view === "project" ? (
            <ProjectTable rows={data.byProject} money={data.canSeeMoney} />
          ) : (
            <PeopleTable people={data.people} money={data.canSeeMoney} />
          )}
          {data.canSeeMoney && data.totals.peopleWithoutSalary > 0 && (
            <p className="text-muted-foreground flex items-center gap-1.5 text-xs">
              <Info className="h-3 w-3 shrink-0" />
              {data.totals.peopleWithoutSalary} person(s) have no salary structure on file. Their
              hours are counted; their cost is not, and is never estimated.
            </p>
          )}
        </div>
      )}
    </div>
  )
}

function Totals({ data }: { data: NonNullable<ReturnType<typeof useCostBoard>["data"]> }) {
  const tiles: { label: string; value: string; hint?: string }[] = [
    { label: "Project hours", value: formatHours(data.totals.projectHours) },
    {
      label: "Overhead hours",
      value: formatHours(data.totals.overheadHours),
      hint:
        "Hours on no project. They get no cost line of their own: the person's whole week loads " +
        "onto the projects they did work on, so those projects carry this time too.",
    },
  ]
  if (data.canSeeMoney) {
    tiles.push(
      { label: "Charged to projects", value: formatMoney(data.totals.allocated) },
      {
        label: "Not charged",
        value: formatMoney(data.totals.unallocated),
        hint:
          "Pay that reached no project at all - someone whose whole week went on no-project work. " +
          "Overhead hours inside a normal week are not counted here; the projects absorb them.",
      },
    )
  }

  return (
    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
      {tiles.map((t) => (
        <Card key={t.label}>
          <CardContent className="flex flex-col gap-0.5 px-3 py-2.5">
            {/* A plain title, not a Tooltip: there is no TooltipProvider on this route. */}
            <span className="text-muted-foreground flex items-center gap-1 text-xs">
              {t.label}
              {t.hint && (
                <span title={t.hint} className="flex">
                  <Info className="h-3 w-3 shrink-0" aria-label={t.hint} />
                </span>
              )}
            </span>
            <span className="text-lg font-semibold tabular-nums">{t.value}</span>
          </CardContent>
        </Card>
      ))}
    </div>
  )
}

function ProjectTable({ rows, money }: { rows: readonly CostRow[]; money: boolean }) {
  return (
    <Card>
      <CardContent className="p-0">
        <table className="w-full text-sm">
          <thead className="text-muted-foreground border-b text-xs">
            <tr>
              <th className="px-3 py-2 text-left font-medium">Project</th>
              <th className="px-3 py-2 text-right font-medium">Hours</th>
              {money && <th className="px-3 py-2 text-right font-medium">Cost</th>}
              {money && <th className="px-3 py-2 text-right font-medium">Per hour</th>}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.project.id ?? "overhead"} className="border-b last:border-0">
                <td className={cn("px-3 py-2", !r.project.id && "text-muted-foreground italic")}>
                  {r.project.shortName ?? r.project.name}
                </td>
                <td className="px-3 py-2 text-right tabular-nums">{formatHours(r.hours)}</td>
                {money && (
                  <td className="px-3 py-2 text-right tabular-nums">
                    {r.project.id ? formatMoney(r.cost) : "-"}
                  </td>
                )}
                {money && (
                  <td className="text-muted-foreground px-3 py-2 text-right tabular-nums">
                    {r.costPerHour === null || !r.project.id ? "-" : formatMoney(r.costPerHour)}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </CardContent>
    </Card>
  )
}

function PeopleTable({ people, money }: { people: readonly PersonCost[]; money: boolean }) {
  return (
    <div className="flex flex-col gap-2">
      {people.map((p) => (
        <Card key={p.person.id}>
          <CardContent className="px-3 py-2.5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="text-sm font-medium">
                {p.person.name}
                {p.person.designation && (
                  <span className="text-muted-foreground ml-1.5 text-xs font-normal">
                    {p.person.designation}
                  </span>
                )}
              </span>
              <span className="text-muted-foreground text-xs tabular-nums">
                {formatHours(p.totalHours)}
                {money &&
                  (p.cost === null
                    ? " · no salary on file"
                    : ` · ${formatMoney(p.cost)} for these days`)}
              </span>
            </div>

            <table className="mt-1.5 w-full text-sm">
              <tbody>
                {p.rows.map((r) => (
                  <tr key={r.project.id ?? "overhead"}>
                    <td className={cn("py-1", !r.project.id && "text-muted-foreground italic")}>
                      {r.project.shortName ?? r.project.name}
                    </td>
                    <td className="w-20 py-1 text-right tabular-nums">{formatHours(r.hours)}</td>
                    {money && (
                      <td className="w-28 py-1 text-right tabular-nums">
                        {p.cost === null || !r.project.id ? "-" : formatMoney(r.cost)}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      ))}
    </div>
  )
}
