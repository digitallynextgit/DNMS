"use client"

import * as React from "react"
import { Info, RefreshCw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { ListSkeleton } from "@/components/shared/loading-skeleton"
import { EmptyState } from "@/components/shared/empty-state"
import { indiaToday } from "@/lib/dates"
import { cn } from "@/lib/utils"
import { formatHours, formatMoney } from "../lib/cost"
import { monthLabel } from "../lib/fixed-cost"
import { useCostBoard } from "../hooks/use-cost"
import type { CostBoard as CostBoardData, CostRow, FixedMonthSummary, PersonCost } from "../types"
import { CostRangePicker, thisWeekPick, type CostRangePick } from "./cost-range-picker"

type View = "project" | "person"

const timeOf = (ms: number) =>
  new Date(ms).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })

/** What each project cost in people and office over some days, and where each person's time went. */
export function CostBoard() {
  const [today] = React.useState(() => indiaToday())
  const [range, setRange] = React.useState<CostRangePick>(() => thisWeekPick(today))
  const [view, setView] = React.useState<View>("project")
  const board = useCostBoard({ from: range.from, to: range.to })
  const data = board.data

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <CostRangePicker range={range} onChange={setRange} today={today} />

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
        </div>
      </div>

      {board.isLoading ? (
        <ListSkeleton />
      ) : !data || data.people.length === 0 ? (
        <>
          <EmptyState
            title="Nothing on these days"
            description={
              data?.canSeeMoney
                ? "Nobody with a salary structure was employed on these days."
                : "Hours appear here once your people log them on My Work."
            }
          />
          {data && <WithoutSalary data={data} />}
        </>
      ) : (
        <div
          className={cn(
            "flex flex-col gap-4 transition-opacity",
            board.isPlaceholderData && "opacity-60",
          )}
        >
          {data.canSeeMoney && <FixedMonthNotes months={data.fixedMonths} />}
          <Totals data={data} />
          {view === "project" ? (
            <ProjectTable rows={data.byProject} money={data.canSeeMoney} />
          ) : (
            <div className="flex flex-col gap-2">
              {data.people.map((p) => (
                <PersonCard key={p.person.id} person={p} money={data.canSeeMoney} />
              ))}
            </div>
          )}
          {data.canSeeMoney && <FixedSkipped data={data} />}
          <WithoutSalary data={data} />
        </div>
      )}
    </div>
  )
}

/** Months whose fixed cost isn't priced (not set up, nothing ticked) or uses an earlier month's. */
export function FixedMonthNotes({ months }: { months: readonly FixedMonthSummary[] }) {
  const notes = months.flatMap((m) => {
    const name = monthLabel(m.month)
    if (m.source === "none") {
      return [
        `Fixed cost isn't set up for ${name} yet, so these days carry none. An admin sets it in the Fixed cost tab.`,
      ]
    }
    if (m.perHour === null) {
      return m.projects === 0
        ? [
            `No projects are ticked as active for ${name}, so its fixed cost isn't charged to any. An admin ticks them in the Fixed cost tab.`,
          ]
        : [`${name} has no working days, so its fixed cost isn't charged.`]
    }
    if (m.source === "carried" && m.sourceMonth) {
      return [
        `${name} uses ${monthLabel(m.sourceMonth)}'s fixed cost (nothing saved for ${name} yet): ${formatMoney(m.total)} over ${m.projects} active projects, ${formatMoney(m.perHour)} per project hour.`,
      ]
    }
    return []
  })
  if (notes.length === 0) return null
  return (
    <div className="flex flex-col gap-1">
      {notes.map((n) => (
        <p key={n} className="text-muted-foreground flex items-start gap-1.5 text-xs">
          <Info className="mt-0.5 h-3 w-3 shrink-0" />
          <span>{n}</span>
        </p>
      ))}
    </div>
  )
}

/** Hours on projects not ticked as active that month: they carry no fixed cost. */
function FixedSkipped({ data }: { data: CostBoardData }) {
  if (data.fixedSkipped.length === 0) return null
  return (
    <p className="text-muted-foreground flex items-start gap-1.5 text-xs">
      <Info className="mt-0.5 h-3 w-3 shrink-0" />
      <span>
        No fixed cost on these hours, the project isn&rsquo;t ticked as active for that month:{" "}
        {data.fixedSkipped
          .map((s) => `${s.project.shortName ?? s.project.name} (${formatHours(s.hours)})`)
          .join(", ")}
        .
      </span>
    </p>
  )
}

/** Who logged hours with no salary structure behind them: left out of every figure, by name. */
function WithoutSalary({ data }: { data: CostBoardData }) {
  if (data.withoutSalary.length === 0) return null
  return (
    <p className="text-muted-foreground flex items-start gap-1.5 text-xs">
      <Info className="mt-0.5 h-3 w-3 shrink-0" />
      <span>
        Left out, no salary structure:{" "}
        {data.withoutSalary.map((u) => `${u.person.name} (${formatHours(u.hours)})`).join(", ")}.
        Their hours (and the fixed cost on them) count here once a salary structure is added under
        Payroll.
      </span>
    </p>
  )
}

export interface Tile {
  label: string
  value: string
  hint?: string
}

export function Tiles({ tiles }: { tiles: readonly Tile[] }) {
  return (
    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6">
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

/** Fixed cost of the days shown that no project carried; negative when projects carried more. */
export function fixedGap(charged: number, forDays: number): Tile {
  const gap = Math.round(forDays - charged)
  return gap >= 0
    ? {
        label: "Fixed cost not charged",
        value: formatMoney(gap),
        hint:
          "The office's fixed cost for these working days, less what project hours carried. " +
          "It stays when fewer hours are logged on active projects than active projects x working days x 8.",
      }
    : {
        label: "Fixed cost over-charged",
        value: formatMoney(-gap),
        hint:
          "Active projects logged more than active projects x working days x 8 hours, so their " +
          "hours carried more than the office cost for these days.",
      }
}

function Totals({ data }: { data: CostBoardData }) {
  const tiles: Tile[] = [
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
      { label: "Pay charged to projects", value: formatMoney(data.totals.allocated) },
      {
        label: "Pay not charged",
        value: formatMoney(data.totals.unallocated),
        hint:
          "Pay that reached no project: weeks with nothing on My Work, or only no-project hours. " +
          "Overhead hours inside a week with project work are not counted here; the projects " +
          "absorb them.",
      },
      {
        label: "Fixed cost charged",
        value: formatMoney(data.totals.fixed),
        hint: "Hours on active projects x that month's fixed cost per project hour (Fixed cost tab).",
      },
      fixedGap(data.totals.fixed, data.totals.fixedForDays),
    )
  }
  return <Tiles tiles={tiles} />
}

const th = "px-3 py-2 text-right font-medium"

function ProjectTable({ rows, money }: { rows: readonly CostRow[]; money: boolean }) {
  return (
    <Card>
      <CardContent className="overflow-x-auto p-0">
        <table className="w-full text-sm">
          <thead className="text-muted-foreground border-b text-xs">
            <tr>
              <th className="px-3 py-2 text-left font-medium">Project</th>
              <th className={th}>Hours</th>
              {money && <th className={th}>Pay</th>}
              {money && <th className={th}>Fixed</th>}
              {money && <th className={th}>Total</th>}
              {money && <th className={th}>Per hour</th>}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.project.id ?? "overhead"} className="border-b last:border-0">
                <td className={cn("px-3 py-2", !r.project.id && "text-muted-foreground italic")}>
                  {r.project.shortName ?? r.project.name}
                </td>
                <td className="px-3 py-2 text-right tabular-nums">{formatHours(r.hours)}</td>
                {money && <MoneyCells row={r} />}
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

/** Pay, fixed and total for a row; "-" on the no-project row, which carries neither. */
function MoneyCells({ row, compact }: { row: CostRow; compact?: boolean }) {
  const cell = cn("text-right tabular-nums", compact ? "w-24 py-1" : "px-3 py-2")
  if (!row.project.id) {
    return (
      <>
        <td className={cell}>-</td>
        <td className={cell}>-</td>
        <td className={cell}>-</td>
      </>
    )
  }
  return (
    <>
      <td className={cell}>{formatMoney(row.cost)}</td>
      <td className={cn(cell, "text-muted-foreground")}>{formatMoney(row.fixed)}</td>
      <td className={cn(cell, "font-medium")}>{formatMoney(row.total)}</td>
    </>
  )
}

/** One person's days: hours per project, and with money their pay and fixed cost on each. */
export function PersonCard({ person: p, money }: { person: PersonCost; money: boolean }) {
  const priced = money && p.cost !== null
  return (
    <Card>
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
            {priced &&
              ` · ${formatMoney(p.cost!)} pay + ${formatMoney(p.fixed)} fixed = ${formatMoney(p.cost! + p.fixed)} for these days`}
            {priced && p.unallocated > 0 && ` (${formatMoney(p.unallocated)} pay not charged)`}
          </span>
        </div>

        {p.rows.length === 0 && (
          <p className="text-muted-foreground mt-1.5 text-xs">
            No hours on My Work these days, so none of this pay reached a project.
          </p>
        )}
        {p.rows.length > 0 && (
          <div className="overflow-x-auto">
            <table className="mt-1.5 w-full text-sm">
              {priced && (
                <thead className="text-muted-foreground text-xs">
                  <tr>
                    <th className="py-1 text-left font-medium">Project</th>
                    <th className="w-20 py-1 text-right font-medium">Hours</th>
                    <th className="w-24 py-1 text-right font-medium">Pay</th>
                    <th className="w-24 py-1 text-right font-medium">Fixed</th>
                    <th className="w-24 py-1 text-right font-medium">Total</th>
                  </tr>
                </thead>
              )}
              <tbody>
                {p.rows.map((r) => (
                  <tr key={r.project.id ?? "overhead"}>
                    <td className={cn("py-1", !r.project.id && "text-muted-foreground italic")}>
                      {r.project.shortName ?? r.project.name}
                    </td>
                    <td className="w-20 py-1 text-right tabular-nums">{formatHours(r.hours)}</td>
                    {priced && <MoneyCells row={r} compact />}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
