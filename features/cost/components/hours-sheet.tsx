"use client"

import * as React from "react"
import { ChevronLeft, ChevronRight, Lock, TriangleAlert } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { ListSkeleton } from "@/components/shared/loading-skeleton"
import { EmptyState } from "@/components/shared/empty-state"
import { cn } from "@/lib/utils"
import { shiftWeek, weekLabel, weekStartOf } from "@/features/metrics"
import { dayWarning, formatHours, parseHours } from "../lib/cost"
import { useHoursWeek, useSaveHours } from "../hooks/use-cost"

const DAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]

function daysOf(weekStart: string): string[] {
  const out: string[] = []
  for (let i = 0; i < 7; i++) {
    const d = new Date(`${weekStart}T00:00:00.000Z`)
    d.setUTCDate(d.getUTCDate() + i)
    out.push(d.toISOString().slice(0, 10))
  }
  return out
}

const keyOf = (projectId: string | null, day: string) => `${projectId ?? "none"}|${day}`

/** A week of hours: one row per project, one box per day. Blank means no time on it. */
export function HoursSheet({ employeeId }: { employeeId?: string }) {
  const [week, setWeek] = React.useState(() => weekStartOf(new Date()))
  const sheet = useHoursWeek(week, employeeId)
  const save = useSaveHours()

  // What is typed but not yet saved, keyed by project+day. The draft carries the week and person it
  // belongs to, so moving to another week drops it without an effect that re-renders twice.
  const draftKey = `${week}|${employeeId ?? "me"}`
  const [draft, setDraft] = React.useState<{ key: string; cells: Record<string, string> }>({
    key: draftKey,
    cells: {},
  })
  const cells = draft.key === draftKey ? draft.cells : {}
  const setCell = (k: string, v: string) =>
    setDraft((p) => ({ key: draftKey, cells: { ...(p.key === draftKey ? p.cells : {}), [k]: v } }))
  const clearDraft = () => setDraft({ key: draftKey, cells: {} })

  const data = sheet.data
  const days = React.useMemo(() => daysOf(week), [week])

  const saved = React.useMemo(() => {
    const m = new Map<string, number>()
    for (const e of data?.entries ?? []) m.set(keyOf(e.projectId, e.workedOn), e.hours)
    return m
  }, [data])

  // Every project the person may book to, plus the overhead row, which is always offered.
  const rows = React.useMemo(() => {
    const list = (data?.projects ?? []).map((p) => ({
      id: p.id,
      label: p.shortName ?? p.name,
    }))
    return [...list, { id: null, label: "No project (overhead)" }]
  }, [data])

  const valueAt = (projectId: string | null, day: string): string => {
    const k = keyOf(projectId, day)
    if (k in cells) return cells[k]!
    const v = saved.get(k)
    return v === undefined ? "" : String(v)
  }

  const dayTotal = (day: string): number =>
    rows.reduce((sum, r) => {
      const raw = valueAt(r.id, day)
      const n = raw === "" ? 0 : (parseHours(raw) ?? 0)
      return sum + n
    }, 0)

  const dirty = Object.keys(cells).length > 0

  function onSave() {
    if (!data) return
    const entries: { projectId: string | null; workedOn: string; hours: number }[] = []
    for (const [k, raw] of Object.entries(cells)) {
      const [projectPart, day] = k.split("|") as [string, string]
      const projectId = projectPart === "none" ? null : projectPart
      const trimmed = raw.trim()
      // A cleared box is a deletion, which the server reads as 0 hours.
      const hours = trimmed === "" ? 0 : parseHours(trimmed)
      if (hours === null) continue
      entries.push({ projectId, workedOn: day, hours })
    }
    if (entries.length === 0) return
    save.mutate({ employeeId: data.employeeId, entries }, { onSuccess: clearDraft })
  }

  if (sheet.isLoading) return <ListSkeleton />
  if (!data) return <EmptyState title="Nothing to show" description="This week could not be read." />

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <Button
            variant="outline"
            size="icon"
            className="h-8 w-8"
            aria-label="Previous week"
            onClick={() => setWeek((w) => shiftWeek(w, -1))}
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <span className="min-w-40 text-center text-sm font-medium">{weekLabel(week)}</span>
          <Button
            variant="outline"
            size="icon"
            className="h-8 w-8"
            aria-label="Next week"
            onClick={() => setWeek((w) => shiftWeek(w, 1))}
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>

        {data.canEdit && (
          <Button className="h-8" disabled={!dirty || save.isPending} onClick={onSave}>
            {save.isPending ? "Saving…" : "Save week"}
          </Button>
        )}
      </div>

      {data.locked && (
        <p className="text-muted-foreground flex items-center gap-1.5 text-xs">
          <Lock className="h-3 w-3" />
          This week is locked by payroll, so its hours can no longer be changed.
        </p>
      )}

      <Card>
        <CardContent className="overflow-x-auto p-0">
          <table className="w-full min-w-[42rem] text-sm">
            <thead className="text-muted-foreground border-b text-xs">
              <tr>
                <th className="px-3 py-2 text-left font-medium">Project</th>
                {days.map((d, i) => (
                  <th key={d} className="w-20 px-1 py-2 text-center font-medium">
                    {DAY_LABELS[i]}
                    <span className="block font-normal opacity-70">{d.slice(8)}</span>
                  </th>
                ))}
                <th className="w-16 px-2 py-2 text-right font-medium">Total</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const total = days.reduce((s, d) => {
                  const raw = valueAt(r.id, d)
                  return s + (raw === "" ? 0 : (parseHours(raw) ?? 0))
                }, 0)
                return (
                  <tr key={r.id ?? "overhead"} className="border-b last:border-0">
                    <td className={cn("px-3 py-1.5", !r.id && "text-muted-foreground italic")}>
                      {r.label}
                    </td>
                    {days.map((d) => {
                      const raw = valueAt(r.id, d)
                      const bad = raw.trim() !== "" && parseHours(raw) === null
                      return (
                        <td key={d} className="px-1 py-1">
                          <Input
                            value={raw}
                            disabled={!data.canEdit}
                            onChange={(e) => setCell(keyOf(r.id, d), e.target.value)}
                            placeholder="-"
                            aria-label={`${r.label}, ${d}`}
                            className={cn(
                              "h-8 text-center tabular-nums",
                              bad && "border-destructive",
                            )}
                          />
                        </td>
                      )
                    })}
                    <td className="px-2 py-1 text-right tabular-nums">
                      {total > 0 ? formatHours(total) : "-"}
                    </td>
                  </tr>
                )
              })}
              <tr className="bg-muted/40 text-xs font-medium">
                <td className="px-3 py-1.5">Day total</td>
                {days.map((d) => {
                  const t = dayTotal(d)
                  const warn = dayWarning(t)
                  return (
                    <td
                      key={d}
                      title={warn ?? undefined}
                      className={cn(
                        "px-1 py-1.5 text-center tabular-nums",
                        warn && "text-amber-600 dark:text-amber-400",
                      )}
                    >
                      {t > 0 ? formatHours(t) : "-"}
                    </td>
                  )
                })}
                <td className="px-2 py-1.5 text-right tabular-nums">
                  {formatHours(days.reduce((s, d) => s + dayTotal(d), 0))}
                </td>
              </tr>
            </tbody>
          </table>
        </CardContent>
      </Card>

      {days.some((d) => dayTotal(d) > 24) && (
        <p className="flex items-center gap-1.5 text-xs text-amber-600 dark:text-amber-400">
          <TriangleAlert className="h-3 w-3 shrink-0" />A day totals more than 24 hours. That will be
          refused on save.
        </p>
      )}

      <p className="text-muted-foreground text-xs">
        Type hours as <code>2</code>, <code>2h</code>, <code>90m</code> or <code>1h30m</code>. Clear
        a box to remove that day&apos;s entry.
      </p>
    </div>
  )
}
