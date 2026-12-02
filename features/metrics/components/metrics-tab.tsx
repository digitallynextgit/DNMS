"use client"

import * as React from "react"
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Columns3,
  ListFilter,
  Plus,
  RotateCcw,
  TriangleAlert,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { ListSkeleton } from "@/components/shared/loading-skeleton"
import { EmptyState } from "@/components/shared/empty-state"
import { TableSearch } from "@/components/shared/table-search"
import { cn } from "@/lib/utils"
import {
  bandText,
  CHANNELS,
  changePercent,
  COMPARE_WEEKS,
  GOOD_WHEN,
  healthOf,
  movedWell,
  parseMetricInput,
  sanitizeNumber,
  shiftWeek,
  unitAffix,
  UNITS,
  weekLabel,
  weekStartOf,
  type Health,
} from "../lib/metrics"
import {
  useCreateMetric,
  useMetricsBoard,
  useSaveMetricValue,
  useSetActiveMetrics,
} from "../hooks/use-metrics"
import type { MetricChoice, MetricRow } from "../types"

const HEALTH: Record<Health, { dot: string; label: string }> = {
  good: { dot: "bg-emerald-500", label: "Inside the healthy range" },
  warn: { dot: "bg-amber-500", label: "Just outside the healthy range" },
  bad: { dot: "bg-rose-500", label: "Outside the healthy range" },
  unknown: { dot: "bg-muted-foreground/30", label: "No range to judge against" },
}

type Field = "previous" | "current"
type ColKey = "srNo" | "channel" | "metric" | Field | "change" | "how" | "healthy"

const COLUMNS: { key: ColKey; label: string; className?: string; fixed?: boolean }[] = [
  { key: "srNo", label: "Sr. no", className: "w-14" },
  { key: "channel", label: "Channel", className: "w-36" },
  { key: "metric", label: "Metric", className: "min-w-56", fixed: true },
  { key: "previous", label: "Previous week", className: "w-40" },
  { key: "current", label: "Current week", className: "w-40" },
  { key: "change", label: "Change", className: "w-24 text-right" },
  { key: "how", label: "How to calculate", className: "min-w-56" },
  { key: "healthy", label: "Healthy range", className: "w-44" },
]
const ALL_COLS = COLUMNS.map((c) => c.key)

/** The columns this browser last chose for the project; every column when none or no storage. */
function storedColumns(key: string): ColKey[] {
  if (typeof window === "undefined") return ALL_COLS
  try {
    const raw = window.localStorage.getItem(key)
    const saved: unknown = raw ? JSON.parse(raw) : null
    if (!Array.isArray(saved)) return ALL_COLS
    return ALL_COLS.filter((k) => saved.includes(k) || k === "metric")
  } catch {
    return ALL_COLS
  }
}

/** Typing settles this long before a box saves. */
const SAVE_DELAY_MS = 600

/** Standard channels in sheet order, then any a project invented. */
function channelOrder(channels: Iterable<string>): string[] {
  const have = new Set(channels)
  const known = CHANNELS.filter((c) => have.has(c))
  const extra = [...have].filter((c) => !CHANNELS.includes(c as never)).sort()
  return [...known, ...extra]
}

const compareLabel = (weeks: number) =>
  weeks === 1 ? "Previous week" : `${weeks} weeks before`

type SaveState =
  | { kind: "idle" }
  | { kind: "saving" }
  | { kind: "saved" }
  | { kind: "error"; message: string }

// ---- cells ----

function NumberBox({
  value,
  unit,
  label,
  disabled,
  onChange,
}: {
  value: string
  unit: string
  label: string
  disabled?: boolean
  onChange: (v: string) => void
}) {
  const { prefix, suffix } = unitAffix(unit)
  return (
    <div className="relative w-32">
      {prefix && (
        <span className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-xs">
          {prefix}
        </span>
      )}
      <Input
        inputMode="decimal"
        autoComplete="off"
        placeholder="-"
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(sanitizeNumber(e.target.value))}
        aria-label={label}
        className={cn("h-8 text-right tabular-nums", prefix && "pl-6", suffix && "pr-6")}
      />
      {suffix && (
        <span className="text-muted-foreground pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-xs">
          {suffix}
        </span>
      )}
    </div>
  )
}

// ---- the tab ----

/**
 * Analytics > Growth metrics: the weekly review sheet. Each metric's number for the week on screen
 * next to an earlier week, both typed straight into the sheet and saved as you go, with the
 * change, how the number is worked out and its healthy range. Every week is kept, so any two can
 * be compared later. Anyone on the project fills it in; its managers choose and add the metrics.
 */
export function MetricsTab({ projectId }: { projectId: string }) {
  const [week, setWeek] = React.useState<string | null>(null)
  const [compare, setCompare] = React.useState(1)
  const { data, isLoading, isError, error, refetch, isPlaceholderData } = useMetricsBoard(
    projectId,
    week,
    compare,
  )
  const saveValue = useSaveMetricValue(projectId)

  // What has been typed, by "metricId:weekStart"; the saved number shows until a box is touched.
  const [typed, setTyped] = React.useState<Record<string, string>>({})
  const [saveState, setSaveState] = React.useState<SaveState>({ kind: "idle" })
  const timers = React.useRef<Record<string, ReturnType<typeof setTimeout>>>({})
  const queued = React.useRef<Record<string, () => void>>({})
  const inFlight = React.useRef(0)

  // Leaving the tab mid-typing still saves what was typed, rather than dropping it.
  React.useEffect(() => {
    const t = timers.current
    const q = queued.current
    return () => {
      for (const [id, run] of Object.entries(q)) {
        clearTimeout(t[id])
        run()
      }
    }
  }, [])

  const [channel, setChannel] = React.useState("all")
  const [search, setSearch] = React.useState("")
  const [choosing, setChoosing] = React.useState(false)
  const [adding, setAdding] = React.useState(false)

  // Shown columns: a per-viewer convenience, remembered per project in this browser. Read once on
  // mount: the table only renders after the data loads, so the server's first paint never uses it.
  const colKey = `growth-metrics-columns:${projectId}`
  const [visible, setVisible] = React.useState<ColKey[]>(() => storedColumns(colKey))
  const toggleCol = (k: ColKey) => {
    const next = visible.includes(k)
      ? visible.filter((x) => x !== k)
      : ALL_COLS.filter((x) => x === k || visible.includes(x))
    setVisible(next)
    try {
      localStorage.setItem(colKey, JSON.stringify(next))
    } catch {
      // Not remembered; still applied for now.
    }
  }

  if (isError) {
    return (
      <Card>
        <CardContent className="space-y-2 p-5 text-sm">
          <p className="font-medium">Couldn&apos;t load the growth metrics</p>
          <p className="text-muted-foreground text-xs">
            {error instanceof Error ? error.message : "Something went wrong."}
          </p>
          <Button variant="outline" onClick={() => void refetch()}>
            Try again
          </Button>
        </CardContent>
      </Card>
    )
  }
  if (isLoading || !data) return <ListSkeleton rows={8} />

  const thisWeek = weekStartOf(new Date())
  // The week asked for, not the one on screen: while the next week loads, the sheet still shows
  // the last one, and stepping twice quickly must move two weeks.
  const current = week ?? thisWeek
  const weekOf = (field: Field) => (field === "current" ? data.weekStart : data.compareWeek)

  const textOf = (m: MetricRow, field: Field) => {
    const saved = typed[`${m.id}:${weekOf(field)}`]
    if (saved !== undefined) return saved
    const n = m[field]
    return n == null ? "" : String(n)
  }
  const numberOf = (m: MetricRow, field: Field) => parseMetricInput(textOf(m, field))

  const onValue = (m: MetricRow, field: Field, raw: string) => {
    const weekStart = weekOf(field)
    const id = `${m.id}:${weekStart}`
    setTyped((t) => ({ ...t, [id]: raw }))
    clearTimeout(timers.current[id])
    setSaveState({ kind: "saving" })
    const run = () => {
      delete queued.current[id]
      inFlight.current++
      // mutateAsync, not mutate: mutate's own callbacks fire only for the latest call, so two
      // boxes saved together would leave the status stuck on "Saving".
      saveValue.mutateAsync({ metricId: m.id, weekStart, value: parseMetricInput(raw) }).then(
        () => {
          inFlight.current--
          if (inFlight.current === 0 && Object.keys(queued.current).length === 0) {
            setSaveState({ kind: "saved" })
          }
        },
        (e: unknown) => {
          inFlight.current--
          setSaveState({
            kind: "error",
            message: `${m.name}: ${e instanceof Error ? e.message : "couldn't save"}`,
          })
        },
      )
    }
    queued.current[id] = run
    timers.current[id] = setTimeout(run, SAVE_DELAY_MS)
  }

  const channels = channelOrder(data.metrics.map((m) => m.channel))
  const q = search.trim().toLowerCase()
  const srNo = new Map(data.metrics.map((m, i) => [m.id, i + 1]))
  const rows = data.metrics.filter(
    (m) =>
      (channel === "all" || m.channel === channel) &&
      (!q || [m.name, m.channel, m.howTo ?? ""].some((s) => s.toLowerCase().includes(q))),
  )
  const filtered = channel !== "all" || q !== ""
  const cols = COLUMNS.filter((c) => visible.includes(c.key))
  const heading = (c: (typeof COLUMNS)[number]) => {
    if (c.key === "previous") return { label: compareLabel(compare), sub: weekLabel(data.compareWeek) }
    if (c.key === "current") return { label: c.label, sub: weekLabel(data.weekStart) }
    return { label: c.label, sub: null }
  }

  const cell = (key: ColKey, m: MetricRow) => {
    switch (key) {
      case "srNo":
        return <span className="text-muted-foreground tabular-nums">{srNo.get(m.id)}</span>
      case "channel":
        return (
          <span className="bg-muted text-muted-foreground inline-block max-w-full truncate rounded-sm px-1.5 py-0.5 text-[11px] font-medium">
            {m.channel}
          </span>
        )
      case "metric": {
        const health = HEALTH[healthOf(numberOf(m, "current"), m)]
        return (
          <span className="flex items-center gap-2 font-medium">
            <span
              role="img"
              aria-label={health.label}
              title={health.label}
              className={cn("size-2 shrink-0 rounded-full", health.dot)}
            />
            {m.name}
          </span>
        )
      }
      case "previous":
      case "current":
        return (
          <NumberBox
            value={textOf(m, key)}
            unit={m.unit}
            disabled={isPlaceholderData}
            label={`${m.name}, ${key === "current" ? "current week" : compareLabel(compare).toLowerCase()}`}
            onChange={(v) => onValue(m, key, v)}
          />
        )
      case "change": {
        const now = numberOf(m, "current")
        const before = numberOf(m, "previous")
        const pct = changePercent(now, before)
        const well = movedWell(now, before, m.goodWhen)
        return (
          <span
            className={cn(
              "text-xs tabular-nums",
              well === true && "text-emerald-600 dark:text-emerald-400",
              well === false && "text-rose-600 dark:text-rose-400",
              well === null && "text-muted-foreground",
            )}
          >
            {pct == null ? "-" : `${pct > 0 ? "+" : ""}${pct.toFixed(1)}%`}
          </span>
        )
      }
      case "how":
        return <span className="text-muted-foreground line-clamp-2 text-xs">{m.howTo ?? "-"}</span>
      case "healthy":
        return <span className="text-muted-foreground text-xs">{bandText(m)}</span>
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
        <div className="space-y-1">
          <p className="text-muted-foreground text-xs font-medium">Current week</p>
          <div className="flex items-center gap-1">
            <Button
              variant="outline"
              size="icon"
              className="h-9 w-9"
              aria-label="Previous week"
              onClick={() => setWeek(shiftWeek(current, -1))}
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <span className="min-w-[11rem] px-2 text-center text-sm font-medium tabular-nums">
              {weekLabel(current)}
            </span>
            <Button
              variant="outline"
              size="icon"
              className="h-9 w-9"
              aria-label="Next week"
              disabled={current >= thisWeek}
              onClick={() => setWeek(shiftWeek(current, 1))}
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
            {current !== thisWeek ? (
              <Button variant="ghost" className="ml-1" onClick={() => setWeek(null)}>
                This week
              </Button>
            ) : null}
          </div>
        </div>
        <div className="space-y-1">
          <p className="text-muted-foreground text-xs font-medium">Compare with</p>
          <Select value={String(compare)} onValueChange={(v) => setCompare(Number(v))}>
            <SelectTrigger className="h-9 w-48" aria-label="Compare with">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {COMPARE_WEEKS.map((w) => (
                <SelectItem key={w} value={String(w)}>
                  {w === 1 ? "The week before" : `${w} weeks before`}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <Card>
        <CardContent className="p-0">
          <div className="flex flex-wrap items-center gap-2 border-b px-4 py-3">
            <Select value={channel} onValueChange={setChannel}>
              <SelectTrigger className="h-9 w-48" aria-label="Filter by channel">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All channels</SelectItem>
                {channels.map((c) => (
                  <SelectItem key={c} value={c}>
                    {c}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <TableSearch
              value={search}
              onChange={setSearch}
              placeholder="Search metric, channel or formula"
            />
            {filtered && (
              <Button
                variant="ghost"
                onClick={() => {
                  setChannel("all")
                  setSearch("")
                }}
              >
                <RotateCcw aria-hidden /> Reset
              </Button>
            )}
            <div className="ml-auto flex flex-wrap items-center gap-2">
              <span
                role="status"
                className={cn(
                  "text-xs",
                  saveState.kind === "error" ? "text-destructive" : "text-muted-foreground",
                )}
              >
                {saveState.kind === "saving" && "Saving…"}
                {saveState.kind === "saved" && (
                  <span className="inline-flex items-center gap-1">
                    <Check className="h-3 w-3" aria-hidden /> All changes saved
                  </span>
                )}
                {saveState.kind === "error" && (
                  <span className="inline-flex items-center gap-1">
                    <TriangleAlert className="h-3 w-3" aria-hidden /> {saveState.message}
                  </span>
                )}
              </span>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline">
                    <Columns3 aria-hidden /> Columns
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuLabel>Show columns</DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  {COLUMNS.filter((c) => !c.fixed).map((c) => (
                    <DropdownMenuCheckboxItem
                      key={c.key}
                      checked={visible.includes(c.key)}
                      onCheckedChange={() => toggleCol(c.key)}
                      onSelect={(e) => e.preventDefault()}
                    >
                      {c.label}
                    </DropdownMenuCheckboxItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
              {data.canManage && (
                <>
                  <Button variant="outline" onClick={() => setChoosing(true)}>
                    <ListFilter aria-hidden /> Metrics
                    <span className="text-muted-foreground tabular-nums">
                      {data.metrics.length}/{data.choices.length}
                    </span>
                  </Button>
                  <Button variant="outline" onClick={() => setAdding(true)}>
                    <Plus aria-hidden /> Add metric
                  </Button>
                </>
              )}
            </div>
          </div>

          {data.metrics.length === 0 ? (
            <EmptyState
              title="No metrics on this sheet"
              description={
                data.canManage
                  ? "Choose or add the numbers this project is judged on, and they'll be tracked week by week."
                  : "The project's managers haven't chosen any metrics yet."
              }
            />
          ) : (
            <div className={cn("overflow-x-auto", isPlaceholderData && "opacity-60")}>
              <table className="w-full min-w-[60rem] text-left text-sm">
                <thead>
                  <tr className="text-muted-foreground bg-muted/40 border-b text-[11px] tracking-wide uppercase">
                    {cols.map((c) => {
                      const h = heading(c)
                      return (
                        <th
                          key={c.key}
                          scope="col"
                          className={cn("px-3 py-2 font-medium", c.className)}
                        >
                          {h.label}
                          {h.sub && (
                            <span className="block text-[10px] font-normal tracking-normal normal-case">
                              {h.sub}
                            </span>
                          )}
                        </th>
                      )
                    })}
                  </tr>
                </thead>
                <tbody>
                  {rows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={cols.length}
                        className="text-muted-foreground px-4 py-10 text-center text-sm"
                      >
                        No metrics match your filters.
                      </td>
                    </tr>
                  ) : (
                    rows.map((m) => (
                      <tr key={m.id} className="hover:bg-muted/30 border-t align-middle">
                        {cols.map((c) => (
                          <td
                            key={c.key}
                            className={cn("px-3 py-2", c.key === "change" && "text-right")}
                          >
                            {cell(c.key, m)}
                          </td>
                        ))}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {data.canManage && (
        <>
          <ChooseMetricsDialog
            projectId={projectId}
            open={choosing}
            onOpenChange={setChoosing}
            choices={data.choices}
          />
          <AddMetricDialog projectId={projectId} open={adding} onOpenChange={setAdding} />
        </>
      )}
    </div>
  )
}

// ---- managers: which metrics ----

function ChooseMetricsDialog({
  projectId,
  open,
  onOpenChange,
  choices,
}: {
  projectId: string
  open: boolean
  onOpenChange: (open: boolean) => void
  choices: MetricChoice[]
}) {
  const setActive = useSetActiveMetrics(projectId)
  const [chosen, setChosen] = React.useState<Set<string>>(new Set())
  const [wasOpen, setWasOpen] = React.useState(false)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) setChosen(new Set(choices.filter((c) => c.isActive).map((c) => c.id)))
  }
  const toggle = (ids: string[], on: boolean) =>
    setChosen((cur) => {
      const next = new Set(cur)
      for (const id of ids) {
        if (on) next.add(id)
        else next.delete(id)
      }
      return next
    })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto lg:max-w-lg">
        <DialogHeader>
          <DialogTitle>Metrics for this project</DialogTitle>
          <DialogDescription>
            {chosen.size} of {choices.length} shown. Numbers already entered for a metric you untick
            are kept and come back if you tick it again.
          </DialogDescription>
        </DialogHeader>
        <div className="flex gap-3 text-xs">
          <button
            type="button"
            className="text-primary underline-offset-4 hover:underline"
            onClick={() =>
              toggle(
                choices.map((c) => c.id),
                true,
              )
            }
          >
            Select all
          </button>
          <button
            type="button"
            className="text-primary underline-offset-4 hover:underline"
            onClick={() => setChosen(new Set())}
          >
            Clear
          </button>
        </div>
        <div className="space-y-4">
          {channelOrder(choices.map((c) => c.channel)).map((channel) => {
            const inChannel = choices.filter((c) => c.channel === channel)
            const ids = inChannel.map((c) => c.id)
            const all = ids.every((id) => chosen.has(id))
            const some = !all && ids.some((id) => chosen.has(id))
            return (
              <div key={channel} className="space-y-1.5">
                <label className="flex items-center gap-2 text-sm font-semibold">
                  <Checkbox
                    checked={all ? true : some ? "indeterminate" : false}
                    onCheckedChange={(v) => toggle(ids, v === true)}
                  />
                  {channel}
                </label>
                <div className="space-y-1 pl-6">
                  {inChannel.map((c) => (
                    <label key={c.id} className="flex items-center gap-2 text-sm">
                      <Checkbox
                        checked={chosen.has(c.id)}
                        onCheckedChange={(v) => toggle([c.id], v === true)}
                      />
                      {c.name}
                    </label>
                  ))}
                </div>
              </div>
            )
          })}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            disabled={chosen.size === 0}
            loading={setActive.isPending}
            onClick={() =>
              setActive.mutate(
                { activeIds: [...chosen] },
                { onSuccess: () => onOpenChange(false) },
              )
            }
          >
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ---- managers: a metric of the project's own ----

function AddMetricDialog({
  projectId,
  open,
  onOpenChange,
}: {
  projectId: string
  open: boolean
  onOpenChange: (v: boolean) => void
}) {
  const createMetric = useCreateMetric(projectId)
  const [channel, setChannel] = React.useState<string>(CHANNELS[0])
  const [name, setName] = React.useState("")
  const [unit, setUnit] = React.useState<string>("NUMBER")
  const [goodWhen, setGoodWhen] = React.useState<string>("UP")
  const [howTo, setHowTo] = React.useState("")
  const [healthyMin, setHealthyMin] = React.useState("")
  const [healthyMax, setHealthyMax] = React.useState("")
  const [healthyNote, setHealthyNote] = React.useState("")

  const submit = () => {
    const num = (v: string) => (v.trim() === "" ? null : Number(v))
    createMetric.mutate(
      {
        channel: channel as never,
        name,
        unit: unit as never,
        goodWhen: goodWhen as never,
        howTo: howTo.trim() || null,
        healthyMin: num(healthyMin),
        healthyMax: num(healthyMax),
        healthyNote: healthyNote.trim() || null,
      },
      {
        onSuccess: () => {
          setName("")
          setHowTo("")
          setHealthyMin("")
          setHealthyMax("")
          setHealthyNote("")
          onOpenChange(false)
        },
      },
    )
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add a metric</DialogTitle>
          <DialogDescription>
            It joins this project&apos;s sheet only. Other projects keep their own list.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="metric-name">Name</Label>
            <Input
              id="metric-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Non-brand clicks"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label>Channel</Label>
              <Select value={channel} onValueChange={setChannel}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CHANNELS.map((c) => (
                    <SelectItem key={c} value={c}>
                      {c}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label>Unit</Label>
              <Select value={unit} onValueChange={setUnit}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {UNITS.map((u) => (
                    <SelectItem key={u} value={u}>
                      {u.toLowerCase()}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="metric-min">Healthy from</Label>
              <Input
                id="metric-min"
                inputMode="decimal"
                value={healthyMin}
                onChange={(e) => setHealthyMin(e.target.value)}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="metric-max">to</Label>
              <Input
                id="metric-max"
                inputMode="decimal"
                value={healthyMax}
                onChange={(e) => setHealthyMax(e.target.value)}
              />
            </div>
            <div className="grid gap-1.5">
              <Label>Good when</Label>
              <Select value={goodWhen} onValueChange={setGoodWhen}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {GOOD_WHEN.map((g) => (
                    <SelectItem key={g} value={g}>
                      {g === "UP" ? "Going up" : "Going down"}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="metric-note">Healthy range in words (optional)</Label>
            <Input
              id="metric-note"
              value={healthyNote}
              onChange={(e) => setHealthyNote(e.target.value)}
              placeholder="Trend up"
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="metric-howto">How to calculate</Label>
            <Input
              id="metric-howto"
              value={howTo}
              onChange={(e) => setHowTo(e.target.value)}
              placeholder="Orders / sessions"
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={!name.trim() || createMetric.isPending}>
            Add metric
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
