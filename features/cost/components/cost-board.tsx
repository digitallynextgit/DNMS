"use client"

import * as React from "react"
import { Info, RefreshCw, Users } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { ListSkeleton } from "@/components/shared/loading-skeleton"
import { EmptyState } from "@/components/shared/empty-state"
import { indiaToday } from "@/lib/dates"
import { cn } from "@/lib/utils"
import { formatHours, formatMoney, formatSignedMoney, rowTotals } from "../lib/cost"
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
  // By person: everyone (the default), or one person picked from the list.
  const [personId, setPersonId] = React.useState<string>(EVERYONE)
  const board = useCostBoard({ from: range.from, to: range.to })
  const data = board.data

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <CostRangePicker range={range} onChange={setRange} today={today} />

        <div className="flex flex-wrap items-center gap-2">
          {view === "person" && data && data.people.length > 0 && (
            <PersonFilter people={data.people} value={personId} onChange={setPersonId} />
          )}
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
            <PeopleList
              people={data.people}
              money={data.canSeeMoney}
              personId={personId}
              onShowEveryone={() => setPersonId(EVERYONE)}
            />
          )}
          {data.canSeeMoney && <FixedSkipped data={data} />}
          <WithoutSalary data={data} />
        </div>
      )}
    </div>
  )
}

/** The person filter's "no filter" value (a Select item can't have an empty value). */
export const EVERYONE = "everyone"

/** By person: everyone, or one person from the list (everyone on the board, A-Z). */
function PersonFilter({
  people,
  value,
  onChange,
}: {
  people: readonly PersonCost[]
  value: string
  onChange: (id: string) => void
}) {
  const options = [...people].sort((a, b) => a.person.name.localeCompare(b.person.name))
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className="h-8 w-56" aria-label="Show one person">
        <Users className="text-muted-foreground mr-1.5 h-3.5 w-3.5 shrink-0" />
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={EVERYONE}>Everyone ({people.length})</SelectItem>
        {options.map((p) => (
          <SelectItem key={p.person.id} value={p.person.id}>
            {p.person.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

/** By person: every person's table, or just the one picked. */
export function PeopleList({
  people,
  money,
  personId,
  onShowEveryone,
}: {
  people: readonly PersonCost[]
  money: boolean
  /** EVERYONE, or one person's id. */
  personId: string
  onShowEveryone?: () => void
}) {
  const shown = personId === EVERYONE ? people : people.filter((p) => p.person.id === personId)
  if (shown.length === 0) {
    return (
      <EmptyState
        title="Not on these days"
        description="The person picked has no figures on these days."
        action={onShowEveryone ? { label: "Show everyone", onClick: onShowEveryone } : undefined}
      />
    )
  }
  return (
    <div className="flex flex-col gap-3">
      {shown.map((p) => (
        <PersonCard key={p.person.id} person={p} money={money} />
      ))}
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

const th = "px-3 py-2 text-right font-medium whitespace-nowrap"
/** Grid lines between every column (rows draw their own), so wide tables read across. */
const TABLE = "w-full text-sm [&_td+td]:border-l [&_th+th]:border-l"
const HEAD = "text-muted-foreground bg-muted/50 border-b text-xs"
const ROW = "hover:bg-muted/30 border-b transition-colors last:border-0"
const td = "px-3 py-2 text-right tabular-nums"

/** "+₹1,400" in green, "−₹3,100" in red; "-" when the project's earnings aren't set. */
function ProfitCell({ value, className }: { value: number | null; className?: string }) {
  if (value === null) {
    return (
      <td className={cn(td, "text-muted-foreground", className)} title="No earnings set">
        -
      </td>
    )
  }
  const sign = Math.round(value)
  return (
    <td
      className={cn(
        td,
        sign > 0 && "text-emerald-600 dark:text-emerald-400",
        sign < 0 && "text-red-600 dark:text-red-400",
        className,
      )}
    >
      {formatSignedMoney(value)}
    </td>
  )
}

const unitsText = (n: number) =>
  `${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })} ${n === 1 ? "unit" : "units"}`

/**
 * Pay, fixed and total for a row, then (By person) earnings and profitability; "-" on the
 * no-project row.
 */
function MoneyCells({ row, earnings }: { row: CostRow; earnings: boolean }) {
  if (!row.project.id) {
    return (
      <>
        {Array.from({ length: earnings ? 5 : 3 }, (_, i) => (
          <td key={i} className={cn(td, "text-muted-foreground")}>
            -
          </td>
        ))}
      </>
    )
  }
  return (
    <>
      <td className={td}>{formatMoney(row.cost)}</td>
      <td className={cn(td, "text-muted-foreground")}>{formatMoney(row.fixed)}</td>
      <td className={cn(td, "font-medium")}>{formatMoney(row.total)}</td>
      {earnings && (
        <>
          <td
            className={cn(td, row.earnings === null && "text-muted-foreground")}
            title={row.earnings === null ? "No earnings per unit set on this project" : undefined}
          >
            {row.earnings === null ? "-" : formatMoney(row.earnings)}
            {row.earnings !== null && row.units !== null && (
              <span className="text-muted-foreground block text-[10px] font-normal">
                {unitsText(row.units)}
              </span>
            )}
          </td>
          <ProfitCell value={row.profit} />
        </>
      )}
    </>
  )
}

/** The money column headings, after Hours. */
function MoneyHeads({ earnings }: { earnings: false | "person" | "project" }) {
  return (
    <>
      <th className={th}>Pay</th>
      <th className={th}>Fixed</th>
      <th className={th}>Total</th>
      {earnings && (
        <>
          <th
            className={th}
            title={
              earnings === "person"
                ? "Units this person's goal parts recorded on the project in these days (the Owner on the Targets popup) x the project's earnings per unit (its Overview), each unit at the figure on its day."
                : "Every unit recorded on the project's goals in these days, whoever owns the part, x its earnings per unit (its Overview), each unit at the figure on its day."
            }
          >
            Earnings
          </th>
          <th className={th} title="Earnings − total">
            Profitability
          </th>
        </>
      )}
    </>
  )
}

/** A table's Total row: hours always; with money, every money column added up. */
function TotalRow({
  rows,
  money,
  earnings,
  extraCells = 0,
}: {
  rows: readonly CostRow[]
  money: boolean
  /** By person: earnings and profitability columns too. */
  earnings: boolean
  /** Trailing columns the total leaves empty (Per hour). */
  extraCells?: number
}) {
  const t = rowTotals(rows)
  return (
    <tr className="bg-muted/40 border-t font-semibold">
      <td className="px-3 py-2">Total</td>
      <td className={td}>{formatHours(t.hours)}</td>
      {money && (
        <>
          <td className={td}>{formatMoney(t.cost)}</td>
          <td className={td}>{formatMoney(t.fixed)}</td>
          <td className={td}>{formatMoney(t.total)}</td>
          {earnings && (
            <>
              <td className={cn(td, t.earnings === null && "text-muted-foreground font-normal")}>
                {t.earnings === null ? "-" : formatMoney(t.earnings)}
              </td>
              <ProfitCell value={t.profit} />
            </>
          )}
        </>
      )}
      {Array.from({ length: extraCells }, (_, i) => (
        <td key={i} />
      ))}
    </tr>
  )
}

export function ProjectTable({ rows, money }: { rows: readonly CostRow[]; money: boolean }) {
  return (
    <Card>
      <CardContent className="overflow-x-auto p-0">
        <table className={TABLE}>
          <thead className={HEAD}>
            <tr>
              <th className="px-3 py-2 text-left font-medium">Project</th>
              <th className={th}>Hours</th>
              {money && <MoneyHeads earnings="project" />}
              {money && <th className={th}>Per hour</th>}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.project.id ?? "overhead"} className={ROW}>
                <td className={cn("px-3 py-2", !r.project.id && "text-muted-foreground italic")}>
                  {r.project.shortName ?? r.project.name}
                </td>
                <td className={td}>{formatHours(r.hours)}</td>
                {money && <MoneyCells row={r} earnings />}
                {money && (
                  <td className={cn(td, "text-muted-foreground")}>
                    {r.costPerHour === null || !r.project.id ? "-" : formatMoney(r.costPerHour)}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
          {rows.length > 0 && (
            <tfoot>
              <TotalRow rows={rows} money={money} earnings extraCells={money ? 1 : 0} />
            </tfoot>
          )}
        </table>
      </CardContent>
    </Card>
  )
}

/**
 * One person's days as a table: hours per project and, with money, their pay, the fixed cost, the
 * total, what the project earns and the profitability, then a Total row. Also their own My Project
 * Cost page, so it reads the same there.
 */
export function PersonCard({ person: p, money }: { person: PersonCost; money: boolean }) {
  const priced = money && p.cost !== null
  return (
    <Card>
      <CardContent className="p-0">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 border-b px-3 py-2">
          <span className="text-sm font-semibold">
            {p.person.name}
            {p.person.designation && (
              <span className="text-muted-foreground ml-1.5 text-xs font-normal">
                {p.person.designation}
              </span>
            )}
          </span>
          {priced && p.unallocated > 0 && p.rows.length > 0 && (
            <span
              className="text-muted-foreground text-xs tabular-nums"
              title="Pay for days with no project hours on My Work: it isn't in any row below."
            >
              {formatMoney(p.unallocated)} of pay reached no project
            </span>
          )}
        </div>

        {p.rows.length === 0 ? (
          <p className="text-muted-foreground px-3 py-3 text-xs">
            No hours on My Work these days, so none of this pay
            {priced && p.cost !== null ? ` (${formatMoney(p.cost)})` : ""} reached a project.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className={TABLE}>
              <thead className={HEAD}>
                <tr>
                  <th className="px-3 py-2 text-left font-medium">Project</th>
                  <th className={th}>Hours</th>
                  {priced && <MoneyHeads earnings="person" />}
                </tr>
              </thead>
              <tbody>
                {p.rows.map((r) => (
                  <tr key={r.project.id ?? "overhead"} className={ROW}>
                    <td
                      className={cn("px-3 py-2", !r.project.id && "text-muted-foreground italic")}
                    >
                      {r.project.shortName ?? r.project.name}
                    </td>
                    <td className={td}>{formatHours(r.hours)}</td>
                    {priced && <MoneyCells row={r} earnings />}
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <TotalRow rows={p.rows} money={priced} earnings />
              </tfoot>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
