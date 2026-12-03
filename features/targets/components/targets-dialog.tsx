"use client"

import * as React from "react"
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ClipboardPen,
  RotateCcw,
  Target,
} from "lucide-react"
import { toast } from "sonner"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Skeleton } from "@/components/ui/skeleton"
import { DateField, parseDateString, toDateString } from "@/components/shared/date-field"
import {
  DateRangeField,
  type DatePreset,
  type DateRangeValue,
} from "@/components/shared/date-range-field"
import { EmptyState } from "@/components/shared/empty-state"
import { SegmentedControl } from "@/components/shared/segmented-control"
import { currentPlanMonth, formatMonth } from "@/features/projects/lib/calendar-months"
import { fmtDate } from "@/features/projects/components/goal-status"
import { VerdictDialog } from "@/features/projects/components/goal-verdict"
import type { GoalVerdict } from "@/features/projects/lib/goal-accountability"
import { indiaToday } from "@/lib/dates"
import { useSaveDayEntries, useTargets, type TargetsParams } from "../hooks/use-targets"
import {
  RANGE_PRESETS,
  SCOPE_LABEL,
  checkEntry,
  defaultEntryDay,
  monthOf,
  presetRange,
  projectsForScope,
  rangeLabel,
  shiftMonthKey,
  sumOn,
  tallyParts,
  wholeMonthRange,
  type DayRange,
  type RangePresetKey,
} from "../lib/targets"
import type { TargetScope } from "../types"
import { TargetsBoard } from "./targets-board"
import type { EntryState, RangeView } from "./target-goal-card"

/** The range picker's value: a quick pick's key, or "custom" for days picked on the calendar. */
type RangePick = DayRange & { preset: RangePresetKey | "custom" }

const pickPreset = (key: RangePresetKey, today: string): RangePick => ({
  preset: key,
  ...presetRange(key, today),
})

/** What the range button and the column say: the quick pick's name, else the days. */
function pickLabel(pick: Pick<DateRangeValue, "preset" | "from" | "to">, today: string): string {
  const preset = RANGE_PRESETS.find((p) => p.key === pick.preset)
  if (preset) return preset.label
  if (!pick.from) return "Pick days"
  return rangeLabel({ from: pick.from, to: pick.to ?? pick.from }, today)
}

function SummaryChips({
  onTrack,
  behind,
  missingToday,
  showToday,
}: {
  onTrack: number
  behind: number
  missingToday: number
  showToday: boolean
}) {
  const chip = "rounded-sm border px-2 py-1 text-xs font-medium tabular-nums whitespace-nowrap"
  return (
    <ul className="flex flex-wrap items-center gap-1.5" aria-label="Summary">
      <li
        className={cn(
          chip,
          "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
        )}
      >
        {onTrack} on track
      </li>
      <li
        className={cn(
          chip,
          behind > 0
            ? "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300"
            : "text-muted-foreground",
        )}
      >
        {behind} behind
      </li>
      {showToday && (
        <li
          className={cn(
            chip,
            missingToday > 0
              ? "border-destructive/30 bg-destructive/10 text-destructive"
              : "text-muted-foreground",
          )}
        >
          {missingToday} not updated today
        </li>
      )}
    </ul>
  )
}

function BoardSkeleton() {
  return (
    <div
      className="grid h-full min-h-0 grid-rows-[minmax(0,1fr)] gap-4 md:grid-cols-[11rem_minmax(0,1fr)] lg:grid-cols-[14rem_minmax(0,1fr)]"
      aria-busy="true"
      aria-label="Loading targets"
    >
      <div className="hidden space-y-2 md:block">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-12" />
        ))}
      </div>
      <div className="space-y-4">
        {[0, 1].map((i) => (
          <div key={i} className="space-y-3 rounded-sm border p-4">
            <Skeleton className="h-5 w-1/3" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-28 w-full" />
          </div>
        ))}
      </div>
    </div>
  )
}

/** The Targets popup: every target the viewer may see for a month, by project, and "Update day". */
export function TargetsDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const thisMonth = currentPlanMonth()
  // Today in India, like the server's; the quick picks count back from it.
  const today = indiaToday()
  // The days the range column adds up. The board shows the month the range ends in.
  const [range, setRange] = React.useState<RangePick>(() => pickPreset("today", today))
  const month = monthOf(range.to)
  const params: TargetsParams = { month, from: range.from, to: range.to }
  const query = useTargets(params, open)
  // Only this month's answer: a stale one from another month would show under the wrong label.
  const data = query.data?.month === month ? query.data : undefined
  // The last range's numbers stay up, dimmed, until the new range's arrive.
  const rangeStale = !!data && (data.range.from !== range.from || data.range.to !== range.to)
  const rangeView: RangeView = {
    label: pickLabel(range, today),
    title: rangeLabel(range, today),
    isToday: range.from === today && range.to === today,
    stale: rangeStale,
  }
  const presets: DatePreset[] = RANGE_PRESETS.map((p) => ({
    key: p.key,
    label: p.label,
    range: () => presetRange(p.key, today),
  }))

  const [scopePick, setScopePick] = React.useState<TargetScope | null>(null)
  const scope =
    data && scopePick && data.scopes.includes(scopePick) ? scopePick : (data?.defaultScope ?? null)
  const view = React.useMemo(
    () => (data && scope ? projectsForScope(data.projects, scope) : []),
    [data, scope],
  )
  const tally = React.useMemo(() => tallyParts(view), [view])
  const showToday = data ? monthOf(data.today) === data.month : false

  // "Update day": the day being filled in, what has been typed, and what the server said per row.
  const [updating, setUpdating] = React.useState(false)
  const [dayPick, setDayPick] = React.useState<string | null>(null)
  const [drafts, setDrafts] = React.useState<Record<string, string>>({})
  // Orders typed beside each row's units (optional).
  const [orderDrafts, setOrderDrafts] = React.useState<Record<string, string>>({})
  const [outcomes, setOutcomes] = React.useState<Record<string, { ok: boolean; error?: string }>>(
    {},
  )
  // The day's total a row's last try was based on, kept until it saves: a retry after a save that
  // landed although it seemed to fail is then caught, not added twice.
  const [seen, setSeen] = React.useState<Record<string, number>>({})
  const save = useSaveDayEntries()
  const formId = React.useId()

  const days = data?.entryDays ?? null
  const day =
    days && dayPick && dayPick >= days.from && dayPick <= days.to
      ? dayPick
      : data
        ? defaultEntryDay(days, data.today)
        : null

  const enterable = React.useMemo(
    () =>
      view.flatMap((p) =>
        p.goals.flatMap((g) =>
          g.parts.filter((x) => x.canEnter).map((part) => ({ projectId: p.id, part })),
        ),
      ),
    [view],
  )
  const checked = enterable.map((e) => ({
    ...e,
    check: checkEntry(drafts[e.part.id] ?? "", orderDrafts[e.part.id] ?? ""),
  }))
  const filled = checked.filter((e) => e.check.kind !== "empty")
  const invalid = filled.some((e) => e.check.kind === "invalid")
  const canUpdate = days !== null && enterable.length > 0
  const editing = updating && canUpdate && day !== null

  const stopUpdating = () => {
    setUpdating(false)
    setDrafts({})
    setOrderDrafts({})
    setOutcomes({})
    setSeen({})
    setDayPick(null)
  }
  // Each opening starts on today, and unsaved numbers never wait around for the next one.
  const [wasOpen, setWasOpen] = React.useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    stopUpdating()
    if (open) setRange(pickPreset("today", today))
  }
  const changeRange = (next: RangePick) => {
    if (monthOf(next.to) !== month) stopUpdating()
    setRange(next)
  }
  // The arrows show a whole month: its numbers so far, or all of them once it has ended.
  const changeMonth = (next: string) =>
    changeRange(
      next === monthOf(today)
        ? pickPreset("month", today)
        : { preset: "custom", ...wholeMonthRange(next, today) },
    )
  const onRange = (v: DateRangeValue) => {
    if (!v.from) return
    const key = RANGE_PRESETS.find((p) => p.key === v.preset)?.key
    changeRange({ preset: key ?? "custom", from: v.from, to: v.to ?? v.from })
  }
  const onDraft = (goalId: string, field: "units" | "orders", value: string) => {
    const set = field === "units" ? setDrafts : setOrderDrafts
    set((d) => ({ ...d, [goalId]: value }))
    setOutcomes((o) => {
      if (!(goalId in o)) return o
      const next = { ...o }
      delete next[goalId]
      return next
    })
  }

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!editing || !day || filled.length === 0 || invalid || save.isPending) return
    const entries = filled.flatMap((x) => {
      if (x.check.kind !== "ok") return []
      return [
        {
          projectId: x.projectId,
          goalId: x.part.id,
          value: x.check.value,
          orders: x.check.orders,
          // What "in already" shows now, or what an earlier try of this row was based on.
          expected: seen[x.part.id] ?? sumOn(x.part.results, day),
        },
      ]
    })
    save.mutate(
      { day, query: params, entries },
      {
        onSuccess: (results) => {
          const savedIds = results.filter((r) => r.ok).map((r) => r.goalId)
          setOutcomes((o) => {
            const next = { ...o }
            for (const r of results)
              next[r.goalId] = r.ok ? { ok: true } : { ok: false, error: r.error }
            return next
          })
          setSeen((s) => {
            const next = { ...s }
            for (const r of results) {
              const tried = entries.find((x) => x.goalId === r.goalId)
              if (r.ok || !tried) delete next[r.goalId]
              // Held back: the new total is on screen now, so Save again sends it. Failed: a retry
              // still compares with the total from before this try.
              else next[r.goalId] = r.total ?? tried.expected
            }
            return next
          })
          const clearSaved = (d: Record<string, string>) => {
            const next = { ...d }
            for (const id of savedIds) delete next[id]
            return next
          }
          setDrafts(clearSaved)
          setOrderDrafts(clearSaved)
          const failed = results.length - savedIds.length
          if (failed === 0) {
            toast.success(
              `${savedIds.length} ${savedIds.length === 1 ? "number" : "numbers"} saved for ${fmtDate(day)}`,
            )
          } else {
            toast.error(
              `${failed} of ${results.length} ${results.length === 1 ? "number" : "numbers"} didn't save - see the rows marked in red`,
            )
          }
        },
      },
    )
  }

  const entry: EntryState | null =
    editing && day ? { day, formId, drafts, orderDrafts, outcomes, onDraft } : null

  const [why, setWhy] = React.useState<{ title: string; verdict: GoalVerdict } | null>(null)
  const monthLabel = formatMonth(`${month}-01`)
  const pickerMonth = React.useMemo(() => parseDateString(`${month}-01`), [month])
  // Typed numbers aren't lost to a stray click or Escape; the close button and Done still work.
  const keepOpen = (e: Event) => {
    if (filled.length > 0) e.preventDefault()
  }

  let body: React.ReactNode
  if (query.isError && !data) {
    body = (
      <div
        role="alert"
        className="flex flex-col items-center justify-center gap-3 py-16 text-center"
      >
        <p className="text-sm font-medium">Couldn&rsquo;t load the targets</p>
        <p className="text-muted-foreground max-w-sm text-xs">
          {query.error instanceof Error ? query.error.message : "Please try again."}
        </p>
        <Button variant="outline" onClick={() => void query.refetch()}>
          <RotateCcw aria-hidden /> Try again
        </Button>
      </div>
    )
  } else if (!data) {
    body = <BoardSkeleton />
  } else if (view.length === 0 || !scope) {
    body = <EmptyState title={`No targets for ${monthLabel}`} />
  } else {
    body = (
      <TargetsBoard
        // A new tab or month starts at the top, with the rail on its first project.
        key={`${data.month}-${scope}`}
        projects={view}
        scope={scope}
        today={data.today}
        range={rangeView}
        entry={entry}
        onWhy={(title, verdict) => setWhy({ title, verdict })}
        onNavigate={() => onOpenChange(false)}
      />
    )
  }

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          // 20vmin less than the screen each way, so the gap is the same on every side (80% of the
          // shorter side, a little more of the longer one); nearly all of it on a phone.
          className="h-[calc(100dvh-1.5rem)] max-h-none w-[calc(100vw-1.5rem)] max-w-none md:h-[calc(100dvh-20vmin)] md:w-[calc(100vw-20vmin)] lg:max-w-none"
          onInteractOutside={keepOpen}
          onEscapeKeyDown={keepOpen}
        >
          <DialogHeader className="space-y-3 text-left">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <DialogTitle className="flex items-center gap-2">
                <Target className="size-5 text-emerald-500" aria-hidden />
                Targets
              </DialogTitle>
              <div className="flex items-center gap-2">
                <div className="bg-background flex items-center rounded-sm border">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="rounded-none"
                    aria-label="Previous month"
                    onClick={() => changeMonth(shiftMonthKey(month, -1))}
                  >
                    <ChevronLeft aria-hidden />
                  </Button>
                  <span
                    className="flex min-w-36 items-center justify-center gap-1.5 border-x px-3 text-sm font-medium"
                    aria-live="polite"
                  >
                    <CalendarDays className="text-muted-foreground size-3.5" aria-hidden />
                    {monthLabel}
                  </span>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="rounded-none"
                    aria-label="Next month"
                    onClick={() => changeMonth(shiftMonthKey(month, 1))}
                  >
                    <ChevronRight aria-hidden />
                  </Button>
                </div>
                <DateRangeField
                  value={range}
                  onChange={onRange}
                  presets={presets}
                  format={(v) => pickLabel(v, today)}
                  disabled={{ after: parseDateString(today)! }}
                  endMonth={parseDateString(`${monthOf(today)}-01`)}
                  modal
                  align="start"
                  className="min-w-36"
                />
                {month !== thisMonth && (
                  <Button variant="outline" onClick={() => changeRange(pickPreset("today", today))}>
                    Back to today
                  </Button>
                )}
              </div>
            </div>
            <DialogDescription className="sr-only">
              Each project&rsquo;s monthly targets, split by service, with the numbers entered day
              by day.
            </DialogDescription>
            {data && scope && (
              <div className="flex flex-wrap items-center gap-2">
                {data.scopes.length > 1 && (
                  <SegmentedControl
                    aria-label="Whose targets"
                    value={scope}
                    onChange={setScopePick}
                    options={data.scopes.map((s) => ({ value: s, label: SCOPE_LABEL[s] }))}
                  />
                )}
                {view.length > 0 && <SummaryChips {...tally} showToday={showToday} />}
                {canUpdate && !editing && (
                  <Button
                    variant="outline"
                    className="sm:ml-auto"
                    onClick={() => setUpdating(true)}
                  >
                    <ClipboardPen aria-hidden /> Update day
                  </Button>
                )}
              </div>
            )}
          </DialogHeader>

          {body}

          {entry && days && (
            <DialogFooter className="flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:space-x-0">
              <form
                id={formId}
                onSubmit={submit}
                className="flex flex-wrap items-center gap-x-3 gap-y-1.5"
              >
                <span className="text-sm font-medium">Numbers for</span>
                <DateField
                  value={entry.day}
                  onChange={(v) => {
                    if (!v) return
                    setDayPick(v)
                    setOutcomes({})
                    setSeen({})
                  }}
                  startMonth={pickerMonth}
                  endMonth={pickerMonth}
                  disabled={(d) => {
                    const iso = toDateString(d)
                    return iso < days.from || iso > days.to
                  }}
                  modal
                  className="w-44"
                />
                <p className="text-muted-foreground w-full text-xs sm:w-auto">
                  Each number adds to what is already in for that day.
                </p>
              </form>
              <div className="flex justify-end gap-2">
                <Button variant="ghost" onClick={stopUpdating}>
                  Done
                </Button>
                <Button
                  type="submit"
                  form={formId}
                  disabled={filled.length === 0 || invalid}
                  loading={save.isPending}
                >
                  {filled.length > 0
                    ? `Save ${filled.length} ${filled.length === 1 ? "number" : "numbers"}`
                    : "Save"}
                </Button>
              </div>
            </DialogFooter>
          )}
        </DialogContent>
      </Dialog>
      <VerdictDialog
        title={why?.title ?? ""}
        verdict={why?.verdict ?? null}
        onClose={() => setWhy(null)}
      />
    </>
  )
}
