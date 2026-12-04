"use client"

import * as React from "react"
import { ChevronLeft, ChevronRight, Info, Pencil, Plus, Search, Trash2 } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { ListSkeleton } from "@/components/shared/loading-skeleton"
import { EmptyState } from "@/components/shared/empty-state"
import { indiaToday } from "@/lib/dates"
import { cn } from "@/lib/utils"
import { formatMoney } from "../lib/cost"
import {
  MAX_FIXED_COST_AMOUNT,
  MAX_FIXED_COST_ITEMS,
  monthLabel,
  monthOfDay,
  shiftMonth,
} from "../lib/fixed-cost"
import { useFixedCost, useSaveFixedCost } from "../hooks/use-cost"
import type { FixedCostView } from "../types"

const STATUS_LABEL: Record<string, string> = {
  PLANNING: "Planning",
  ACTIVE: "Active",
  ON_HOLD: "On hold",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
}

const dayLabel = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  })

const money2 = (n: number) =>
  `₹${n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

/**
 * Project cost > Fixed cost: what running the office costs in a month, and the projects that share
 * it. Admins change both; HR and payroll see them.
 */
export function FixedCostPanel() {
  const [today] = React.useState(() => indiaToday())
  const thisMonth = monthOfDay(today)
  const [month, setMonth] = React.useState(thisMonth)
  const query = useFixedCost(month)
  const data = query.data
  // Any month, back or ahead: a future month can be set up in advance (Karan, 4 Dec 2026).

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <Button
            variant="outline"
            size="icon"
            className="h-8 w-8"
            aria-label="Previous month"
            onClick={() => setMonth((m) => shiftMonth(m, -1))}
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <span className="min-w-36 text-center text-sm font-medium">{monthLabel(month)}</span>
          <Button
            variant="outline"
            size="icon"
            className="h-8 w-8"
            aria-label="Next month"
            onClick={() => setMonth((m) => shiftMonth(m, 1))}
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
          {month !== thisMonth && (
            <Button variant="ghost" className="h-8 text-xs" onClick={() => setMonth(thisMonth)}>
              This month
            </Button>
          )}
        </div>
        {data && !data.canEdit && (
          <span className="text-muted-foreground text-xs">Only admins can change these.</span>
        )}
      </div>

      {query.isLoading ? (
        <ListSkeleton />
      ) : query.isError || !data ? (
        <EmptyState
          title="Couldn't load the fixed cost"
          description={query.error instanceof Error ? query.error.message : "Try again."}
        />
      ) : (
        <div
          className={cn(
            "flex flex-col gap-4 transition-opacity",
            query.isPlaceholderData && "opacity-60",
          )}
        >
          <SourceNote data={data} />
          <Formula data={data} />
          <div className="grid gap-4 lg:grid-cols-2">
            <CostsCard key={`costs-${data.month}`} data={data} />
            <div className="flex flex-col gap-4">
              <ProjectsCard data={data} />
              <WorkingDaysCard data={data} />
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function SourceNote({ data }: { data: FixedCostView }) {
  const name = monthLabel(data.month)
  let text: string | null = null
  if (data.source === "none") {
    text = `Nothing saved yet. These are the starting figures${data.canEdit ? ": tick the active projects and save" : ""}; until then no fixed cost is charged.`
  } else if (data.source === "carried" && data.sourceMonth) {
    text = `Nothing saved for ${name}, so it uses ${monthLabel(data.sourceMonth)}'s figures. Saving here keeps them for ${name} on its own.`
  } else if (data.updatedAt) {
    const when = new Date(data.updatedAt).toLocaleString("en-IN", {
      day: "numeric",
      month: "short",
      hour: "numeric",
      minute: "2-digit",
    })
    text = `Saved for ${name}${data.updatedByName ? ` by ${data.updatedByName}` : ""}, ${when}.`
  }
  if (!text) return null
  return (
    <p className="text-muted-foreground flex items-start gap-1.5 text-xs">
      <Info className="mt-0.5 h-3 w-3 shrink-0" />
      <span>{text}</span>
    </p>
  )
}

/** The sum, one step at a time, with this month's numbers. */
function Formula({ data }: { data: FixedCostView }) {
  // RUDIONE and LEOCYM ticked together count once.
  const projects = data.activeCount
  const steps: { label: string; value: string; sub: string }[] = [
    {
      label: "Fixed cost this month",
      value: formatMoney(data.total),
      sub: `${data.items.length} rows`,
    },
    {
      label: "Per project, per month",
      value: data.perProject === null ? "-" : money2(data.perProject),
      sub: `÷ ${projects} active ${projects === 1 ? "project" : "projects"}`,
    },
    {
      label: "Per project, per day",
      value: data.perProjectDay === null ? "-" : money2(data.perProjectDay),
      sub: `÷ ${data.workingDays} working days`,
    },
    {
      label: "Per project, per hour",
      value: data.perHour === null ? "-" : money2(data.perHour),
      sub: `÷ ${data.hoursPerDay} hours a day`,
    },
  ]
  return (
    <Card>
      <CardContent className="flex flex-col gap-3 px-4 py-3">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {steps.map((s, i) => (
            <div key={s.label} className="flex flex-col gap-0.5">
              <span className="text-muted-foreground text-xs">{s.label}</span>
              <span
                className={cn(
                  "text-lg font-semibold tabular-nums",
                  i === steps.length - 1 && "text-primary",
                )}
              >
                {s.value}
              </span>
              <span className="text-muted-foreground text-xs tabular-nums">{s.sub}</span>
            </div>
          ))}
        </div>
        <p className="text-muted-foreground text-xs">
          Each hour someone logs on an active project carries the per hour figure on top of their
          pay.
          {data.perHour === null &&
            (projects === 0
              ? " Tick the active projects to work it out."
              : " This month has no working days.")}
        </p>
      </CardContent>
    </Card>
  )
}

type Draft = { key: number; name: string; amount: string }

const parseAmount = (s: string) => {
  const t = s.trim().replace(/,/g, "")
  if (t === "") return null
  const n = Number(t)
  return Number.isFinite(n) && n >= 0 && n <= MAX_FIXED_COST_AMOUNT ? n : null
}

/** Why the rows can't be saved, or null. */
function draftProblem(rows: readonly Draft[]): string | null {
  if (rows.length === 0) return "Add at least one cost."
  if (rows.some((r) => !r.name.trim())) return "Give every row a name."
  if (rows.some((r) => parseAmount(r.amount) === null))
    return "Every amount is a number, 0 or more."
  const names = rows.map((r) => r.name.trim().toLowerCase())
  if (new Set(names).size !== names.length) return "Two rows have the same name."
  return null
}

function CostsCard({ data }: { data: FixedCostView }) {
  const save = useSaveFixedCost()
  const [editing, setEditing] = React.useState(false)
  const [rows, setRows] = React.useState<Draft[]>([])
  const nextKey = React.useRef(0)

  const start = () => {
    setRows(
      data.items.map((i) => ({ key: nextKey.current++, name: i.name, amount: String(i.amount) })),
    )
    setEditing(true)
  }
  const problem = editing ? draftProblem(rows) : null
  const draftTotal = rows.reduce((s, r) => s + (parseAmount(r.amount) ?? 0), 0)

  const submit = () => {
    if (problem) return
    save.mutate(
      {
        month: data.month,
        items: rows.map((r) => ({ name: r.name.trim(), amount: parseAmount(r.amount)! })),
        projectIds: data.projectIds,
      },
      { onSuccess: () => setEditing(false) },
    )
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-2">
        <CardTitle className="text-sm">Costs this month</CardTitle>
        {data.canEdit && !editing && (
          <Button variant="outline" className="h-7 gap-1.5" onClick={start}>
            <Pencil className="h-3.5 w-3.5" /> Edit
          </Button>
        )}
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        {!editing ? (
          <table className="w-full text-sm">
            <tbody>
              {data.items.map((i) => (
                <tr key={i.name} className="border-b last:border-0">
                  <td className="py-1.5">{i.name}</td>
                  <td className="py-1.5 text-right tabular-nums">{formatMoney(i.amount)}</td>
                </tr>
              ))}
              <tr>
                <td className="pt-2 font-semibold">Total</td>
                <td className="pt-2 text-right font-semibold tabular-nums">
                  {formatMoney(data.total)}
                </td>
              </tr>
            </tbody>
          </table>
        ) : (
          <form
            className="flex flex-col gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              submit()
            }}
          >
            {rows.map((r, i) => (
              <div key={r.key} className="flex items-center gap-2">
                <Input
                  value={r.name}
                  maxLength={80}
                  aria-label={`Row ${i + 1} name`}
                  placeholder="e.g. Rent + electricity"
                  onChange={(e) =>
                    setRows((all) =>
                      all.map((x) => (x.key === r.key ? { ...x, name: e.target.value } : x)),
                    )
                  }
                  className="h-8 flex-1"
                />
                <Input
                  value={r.amount}
                  inputMode="decimal"
                  aria-label={`Row ${i + 1} amount in rupees`}
                  placeholder="0"
                  onChange={(e) =>
                    setRows((all) =>
                      all.map((x) => (x.key === r.key ? { ...x, amount: e.target.value } : x)),
                    )
                  }
                  aria-invalid={r.amount.trim() !== "" && parseAmount(r.amount) === null}
                  className="h-8 w-32 text-right tabular-nums"
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="text-muted-foreground hover:text-destructive h-8 w-8 shrink-0"
                  aria-label={`Remove ${r.name || `row ${i + 1}`}`}
                  onClick={() => setRows((all) => all.filter((x) => x.key !== r.key))}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            ))}
            <div className="flex items-center justify-between gap-2">
              <Button
                type="button"
                variant="ghost"
                className="h-7 gap-1.5"
                disabled={rows.length >= MAX_FIXED_COST_ITEMS}
                onClick={() =>
                  setRows((all) => [...all, { key: nextKey.current++, name: "", amount: "" }])
                }
              >
                <Plus className="h-3.5 w-3.5" /> Add a row
              </Button>
              <span className="text-sm font-semibold tabular-nums">
                Total {formatMoney(draftTotal)}
              </span>
            </div>
            {problem && (
              <p role="alert" className="text-destructive text-xs">
                {problem}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={save.isPending}
                onClick={() => setEditing(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={problem !== null} loading={save.isPending}>
                Save for {monthLabel(data.month)}
              </Button>
            </div>
          </form>
        )}
      </CardContent>
    </Card>
  )
}

/** One line of the active projects list: a project, or projects that count as one. */
interface ProjectLine {
  ids: string[]
  /** "RD" or "RD/LCM". */
  short: string
  /** "RUDIONE" or "RUDIONE / LEOCYM". */
  name: string
  status: string
  search: string
}

/** The projects as the list shows them: RUDIONE and LEOCYM as one line, ticked together. */
function projectLines(data: FixedCostView): ProjectLine[] {
  const byId = new Map(data.projects.map((p) => [p.id, p]))
  const seen = new Set<string>()
  const lines: ProjectLine[] = []
  for (const p of data.projects) {
    if (seen.has(p.id)) continue
    const group = data.combined.find((g) => g.includes(p.id))
    const members = group
      ? group.flatMap((id) => {
          const m = byId.get(id)
          return m ? [m] : []
        })
      : [p]
    for (const m of members) seen.add(m.id)
    lines.push({
      ids: members.map((m) => m.id),
      short: members.map((m) => m.shortName ?? m.name).join("/"),
      name: members.map((m) => m.name).join(" / "),
      status: p.status,
      search: members
        .flatMap((m) => [m.name, m.shortName ?? "", m.code])
        .join(" ")
        .toLowerCase(),
    })
  }
  return lines
}

function ProjectsCard({ data }: { data: FixedCostView }) {
  const [open, setOpen] = React.useState(false)
  const ticked = projectLines(data).filter((l) => l.ids.some((id) => data.projectIds.includes(id)))
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-2">
        <CardTitle className="text-sm">
          Active projects{" "}
          <span className="text-muted-foreground font-normal">({data.activeCount})</span>
        </CardTitle>
        {data.canEdit && (
          <Button variant="outline" className="h-7 gap-1.5" onClick={() => setOpen(true)}>
            <Pencil className="h-3.5 w-3.5" /> Choose projects
          </Button>
        )}
      </CardHeader>
      <CardContent>
        {ticked.length === 0 ? (
          <p className="text-muted-foreground text-xs">
            None ticked yet, so no project carries the fixed cost.
          </p>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {ticked.map((l) => (
              <Badge
                key={l.ids.join("+")}
                variant="secondary"
                title={l.ids.length > 1 ? `${l.name} (counted as one project)` : l.name}
              >
                {l.short}
              </Badge>
            ))}
          </div>
        )}
      </CardContent>
      {open && <ChooseProjectsDialog data={data} onClose={() => setOpen(false)} />}
    </Card>
  )
}

/** Tick the month's active projects from the Projects section, rather than typing a count. */
function ChooseProjectsDialog({ data, onClose }: { data: FixedCostView; onClose: () => void }) {
  const save = useSaveFixedCost()
  const [picked, setPicked] = React.useState<ReadonlySet<string>>(() => new Set(data.projectIds))
  const [search, setSearch] = React.useState("")
  const lines = React.useMemo(() => projectLines(data), [data])
  const q = search.trim().toLowerCase()
  const shown = q ? lines.filter((l) => l.search.includes(q)) : lines
  // A combined line ticks and unticks all of its projects together.
  const toggle = (ids: readonly string[], on: boolean) =>
    setPicked((s) => {
      const next = new Set(s)
      for (const id of ids) {
        if (on) next.add(id)
        else next.delete(id)
      }
      return next
    })
  const changed =
    picked.size !== data.projectIds.length || data.projectIds.some((id) => !picked.has(id))
  const count = lines.filter((l) => l.ids.some((id) => picked.has(id))).length
  const perHour =
    count > 0 && data.workingDays > 0
      ? data.total / count / data.workingDays / data.hoursPerDay
      : null

  const submit = () =>
    save.mutate(
      {
        month: data.month,
        items: data.items,
        // In the Projects section's order.
        projectIds: data.projects.filter((p) => picked.has(p.id)).map((p) => p.id),
      },
      { onSuccess: onClose },
    )

  return (
    <Dialog open onOpenChange={(o) => !o && !save.isPending && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Active projects, {monthLabel(data.month)}</DialogTitle>
          <DialogDescription>
            The fixed cost is shared equally by the projects ticked here.
          </DialogDescription>
        </DialogHeader>
        <div className="relative">
          <Search className="text-muted-foreground absolute top-2.5 left-2.5 h-4 w-4" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search projects"
            aria-label="Search projects"
            className="pl-8"
          />
        </div>
        <ul className="max-h-[50vh] divide-y overflow-y-auto rounded-sm border">
          {shown.map((l) => {
            const id = `fixed-cost-project-${l.ids.join("-")}`
            return (
              <li key={l.ids.join("+")}>
                <label
                  htmlFor={id}
                  className="hover:bg-muted/40 flex cursor-pointer items-center gap-3 px-3 py-2"
                >
                  <Checkbox
                    id={id}
                    checked={l.ids.every((x) => picked.has(x))}
                    onCheckedChange={(v) => toggle(l.ids, v === true)}
                  />
                  <span className="min-w-0 flex-1 truncate text-sm">
                    {l.short !== l.name ? `${l.short} · ` : ""}
                    <span className={cn(l.short !== l.name && "text-muted-foreground")}>
                      {l.name}
                    </span>
                    {l.ids.length > 1 && (
                      <span className="text-muted-foreground text-xs"> (counted as one)</span>
                    )}
                  </span>
                  <span
                    className={cn(
                      "shrink-0 text-xs",
                      l.status === "ACTIVE"
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-muted-foreground",
                    )}
                  >
                    {STATUS_LABEL[l.status] ?? l.status}
                  </span>
                </label>
              </li>
            )
          })}
          {shown.length === 0 && (
            <li className="text-muted-foreground px-3 py-6 text-center text-sm">
              No project matches.
            </li>
          )}
        </ul>
        <p className="text-muted-foreground text-xs tabular-nums">
          {count} {count === 1 ? "project" : "projects"} ticked
          {perHour !== null && ` · ${money2(perHour)} per project hour`}
        </p>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={save.isPending}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={!changed} loading={save.isPending}>
            Save for {monthLabel(data.month)}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function WorkingDaysCard({ data }: { data: FixedCostView }) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm">Working days</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-1.5 text-sm">
        <p className="tabular-nums">
          {data.weekdays} weekdays − {data.holidays.length} company{" "}
          {data.holidays.length === 1 ? "holiday" : "holidays"} ={" "}
          <span className="font-semibold">{data.workingDays} working days</span>, {data.hoursPerDay}{" "}
          hours each
        </p>
        {data.holidays.length > 0 && (
          <ul className="text-muted-foreground text-xs">
            {data.holidays.map((h) => (
              <li key={h.date}>
                {dayLabel(h.date)}: {h.name}
              </li>
            ))}
          </ul>
        )}
        <p className="text-muted-foreground text-xs">
          Worked out from the calendar: Monday to Friday, less the company holidays (not the
          optional ones).
        </p>
      </CardContent>
    </Card>
  )
}
