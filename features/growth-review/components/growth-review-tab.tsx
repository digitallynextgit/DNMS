"use client"

import * as React from "react"
import { Check, Columns3, ListFilter, RotateCcw, TriangleAlert } from "lucide-react"

import { cn, formatDate } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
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
import { TableSearch } from "@/components/shared/table-search"
import {
  DateRangeField,
  type DatePreset,
  type DateRangeValue,
} from "@/components/shared/date-range-field"
import {
  GROWTH_CHANNELS,
  GROWTH_METRICS,
  changePercent,
  joinValue,
  sanitizeNumber,
  splitValue,
  type GrowthPart,
} from "../lib/catalogue"
import {
  useGrowthReview,
  useSaveGrowthValue,
  useUpdateGrowthReview,
} from "../hooks/use-growth-review"
import type { GrowthPeriod, GrowthRow } from "../types"

type Field = "previous" | "current"
type ColKey = "srNo" | "channel" | "metric" | "previous" | "current" | "change" | "how" | "healthy"

const COLUMNS: { key: ColKey; label: string; className?: string; fixed?: boolean }[] = [
  { key: "srNo", label: "Sr. no", className: "w-14" },
  { key: "channel", label: "Channel", className: "w-32" },
  { key: "metric", label: "Metric", className: "min-w-48", fixed: true },
  { key: "previous", label: "Previous week", className: "min-w-60" },
  { key: "current", label: "Current week", className: "min-w-60" },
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

/** Typing settles this long before it saves, like the stand-alone sheet. */
const SAVE_DELAY_MS = 600

// ---- dates ----

const pad = (n: number) => String(n).padStart(2, "0")
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

/** Monday to Sunday, `back` weeks before this one. */
function weekBack(back: number): { from: string; to: string } {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7) - back * 7)
  const end = new Date(d)
  end.setDate(end.getDate() + 6)
  return { from: iso(d), to: iso(end) }
}

const WEEK_PRESETS: DatePreset[] = [
  { key: "this-week", label: "This week", range: () => weekBack(0) },
  { key: "last-week", label: "Last week", range: () => weekBack(1) },
  { key: "two-weeks", label: "2 weeks ago", range: () => weekBack(2) },
  { key: "clear", label: "No date", range: () => null },
]

const toPick = (p: GrowthPeriod | null): DateRangeValue =>
  p ? { preset: "custom", ...p } : { preset: "clear", from: null, to: null }

function periodLabel(v: DateRangeValue): string {
  if (!v.from) return "Pick the week"
  const to = v.to ?? v.from
  return v.from === to ? formatDate(v.from) : `${formatDate(v.from)} - ${formatDate(to)}`
}

// ---- cells ----

function NumberBox({
  value,
  part,
  label,
  onChange,
}: {
  value: string
  part: GrowthPart
  label: string
  onChange: (v: string) => void
}) {
  const left = part.unit === "₹"
  const right = part.unit !== "" && !left
  return (
    <div className="relative w-28 shrink-0">
      {left && (
        <span className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-xs">
          {part.unit}
        </span>
      )}
      <Input
        inputMode="decimal"
        autoComplete="off"
        placeholder={part.label || "0"}
        value={value}
        onChange={(e) => onChange(sanitizeNumber(e.target.value))}
        aria-label={label}
        className={cn("h-8 text-right tabular-nums", left && "pl-6", right && "pr-6")}
      />
      {right && (
        <span className="text-muted-foreground pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-xs">
          {part.unit}
        </span>
      )}
    </div>
  )
}

function ValueCell({
  row,
  field,
  value,
  onChange,
}: {
  row: GrowthRow
  field: Field
  value: string
  onChange: (value: string) => void
}) {
  const pieces = splitValue(value, row.parts.length)
  const when = field === "previous" ? "previous week" : "current week"
  return (
    <div className="flex items-center gap-1.5">
      {row.parts.map((part, i) => (
        <NumberBox
          key={i}
          value={pieces[i] ?? ""}
          part={part}
          label={`${row.name}${part.label ? `, ${part.label}` : ""}, ${when}`}
          onChange={(v) => {
            const next = [...pieces]
            next[i] = v
            onChange(joinValue(next))
          }}
        />
      ))}
    </div>
  )
}

function ChangeCell({
  row,
  previous,
  current,
}: {
  row: GrowthRow
  previous: string
  current: string
}) {
  const a = splitValue(previous, row.parts.length)
  const b = splitValue(current, row.parts.length)
  return (
    <div className="space-y-0.5 text-right text-xs tabular-nums">
      {row.parts.map((part, i) => {
        const pct = changePercent(a[i] ?? "", b[i] ?? "")
        const good = pct === null || pct === 0 ? null : part.lowerIsBetter ? pct < 0 : pct > 0
        return (
          <div
            key={i}
            className={cn(
              good === true && "text-emerald-600 dark:text-emerald-400",
              good === false && "text-rose-600 dark:text-rose-400",
              good === null && "text-muted-foreground",
            )}
            title={part.label || undefined}
          >
            {pct === null ? "-" : `${pct > 0 ? "+" : ""}${pct.toFixed(1)}%`}
          </div>
        )
      })}
    </div>
  )
}

// ---- metric picker ----

function ChooseMetricsDialog({
  open,
  onOpenChange,
  selected,
  saving,
  onSave,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Empty = all. */
  selected: string[]
  saving: boolean
  onSave: (keys: string[]) => void
}) {
  const [chosen, setChosen] = React.useState<Set<string>>(new Set())
  const [wasOpen, setWasOpen] = React.useState(false)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) setChosen(new Set(selected.length > 0 ? selected : GROWTH_METRICS.map((m) => m.key)))
  }
  const toggle = (keys: string[], on: boolean) =>
    setChosen((cur) => {
      const next = new Set(cur)
      for (const k of keys) {
        if (on) next.add(k)
        else next.delete(k)
      }
      return next
    })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Metrics for this project</DialogTitle>
          <DialogDescription>
            {chosen.size} of {GROWTH_METRICS.length} selected. Numbers already entered for a metric
            you untick are kept and come back if you tick it again.
          </DialogDescription>
        </DialogHeader>
        <div className="flex gap-3 text-xs">
          <button
            type="button"
            className="text-primary underline-offset-4 hover:underline"
            onClick={() =>
              toggle(
                GROWTH_METRICS.map((m) => m.key),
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
          {GROWTH_CHANNELS.map((channel) => {
            const keys = GROWTH_METRICS.filter((m) => m.channel === channel).map((m) => m.key)
            const all = keys.every((k) => chosen.has(k))
            const some = !all && keys.some((k) => chosen.has(k))
            return (
              <div key={channel} className="space-y-1.5">
                <label className="flex items-center gap-2 text-sm font-semibold">
                  <Checkbox
                    checked={all ? true : some ? "indeterminate" : false}
                    onCheckedChange={(v) => toggle(keys, v === true)}
                  />
                  {channel}
                </label>
                <div className="space-y-1 pl-6">
                  {GROWTH_METRICS.filter((m) => m.channel === channel).map((m) => (
                    <label key={m.key} className="flex items-center gap-2 text-sm">
                      <Checkbox
                        checked={chosen.has(m.key)}
                        onCheckedChange={(v) => toggle([m.key], v === true)}
                      />
                      {m.name}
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
            loading={saving}
            onClick={() =>
              // Every metric ticked is stored as "all" (empty), so metrics added later show up too.
              onSave(chosen.size === GROWTH_METRICS.length ? [] : [...chosen])
            }
          >
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ---- the tab ----

type SaveState =
  | { kind: "idle" }
  | { kind: "saving" }
  | { kind: "saved" }
  | { kind: "error"; message: string }

/**
 * Analytics > Growth review: the H2S weekly review sheet. Two periods side by side for each metric
 * the project uses, saved as you type, with how each is worked out and its healthy range.
 */
export function GrowthReviewTab({ projectId }: { projectId: string }) {
  const { data, isLoading, isError, error, refetch } = useGrowthReview(projectId)
  const update = useUpdateGrowthReview(projectId)
  const saveValue = useSaveGrowthValue(projectId)

  // What has been typed, by "key:field"; the saved value shows until a box is touched.
  const [typed, setTyped] = React.useState<Record<string, string>>({})
  const [saveState, setSaveState] = React.useState<SaveState>({ kind: "idle" })
  const timers = React.useRef<Record<string, ReturnType<typeof setTimeout>>>({})
  const pending = React.useRef(0)
  React.useEffect(() => {
    const t = timers.current
    return () => Object.values(t).forEach(clearTimeout)
  }, [])

  const [channel, setChannel] = React.useState("all")
  const [search, setSearch] = React.useState("")
  const [choosing, setChoosing] = React.useState(false)

  // Shown columns: a per-viewer convenience, remembered per project in this browser.
  const colKey = `growth-review-columns:${projectId}`
  // Read once on mount: the table only renders after the data loads, so the server's first paint
  // (a skeleton) never depends on it.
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
          <p className="font-medium">Couldn&apos;t load the growth review</p>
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

  const valueOf = (row: GrowthRow, field: Field) => typed[`${row.key}:${field}`] ?? row[field]

  const onValue = (row: GrowthRow, field: Field, value: string) => {
    const id = `${row.key}:${field}`
    setTyped((t) => ({ ...t, [id]: value }))
    clearTimeout(timers.current[id])
    setSaveState({ kind: "saving" })
    timers.current[id] = setTimeout(() => {
      pending.current++
      saveValue.mutate(
        { key: row.key, [field]: value },
        {
          onSuccess: () => {
            pending.current--
            if (pending.current === 0) setSaveState({ kind: "saved" })
          },
          onError: (e) => {
            pending.current--
            setSaveState({
              kind: "error",
              message: `${row.name}: ${e instanceof Error ? e.message : "couldn't save"}`,
            })
          },
        },
      )
    }, SAVE_DELAY_MS)
  }

  const onPeriod = (which: Field, v: DateRangeValue) => {
    const period = v.from ? { from: v.from, to: v.to ?? v.from } : null
    update.mutate(which === "previous" ? { previous: period } : { current: period })
  }

  const channels = [...new Set(data.rows.map((r) => r.channel))]
  const q = search.trim().toLowerCase()
  const rows = data.rows.filter(
    (r) =>
      (channel === "all" || r.channel === channel) &&
      (!q || [r.name, r.channel, r.howTo].some((s) => s.toLowerCase().includes(q))),
  )
  const filtered = channel !== "all" || q !== ""
  const cols = COLUMNS.filter((c) => visible.includes(c.key))
  const weekHeading = (field: Field) => {
    const p = data[field]
    return p ? periodLabel(toPick(p)) : null
  }

  const cell = (key: ColKey, r: GrowthRow) => {
    switch (key) {
      case "srNo":
        return <span className="text-muted-foreground tabular-nums">{r.srNo}</span>
      case "channel":
        return (
          <span className="bg-muted text-muted-foreground inline-block max-w-full truncate rounded-sm px-1.5 py-0.5 text-[11px] font-medium">
            {r.channel}
          </span>
        )
      case "metric":
        return <span className="font-medium">{r.name}</span>
      case "previous":
      case "current":
        return (
          <ValueCell
            row={r}
            field={key}
            value={valueOf(r, key)}
            onChange={(v) => onValue(r, key, v)}
          />
        )
      case "change":
        return (
          <ChangeCell row={r} previous={valueOf(r, "previous")} current={valueOf(r, "current")} />
        )
      case "how":
        return <span className="text-muted-foreground line-clamp-2 text-xs">{r.howTo}</span>
      case "healthy":
        return <span className="text-muted-foreground text-xs">{r.healthy}</span>
    }
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        {(["previous", "current"] as const).map((which) => (
          <div key={which} className="space-y-1">
            <p className="text-muted-foreground text-xs font-medium">
              {which === "previous" ? "Previous week" : "Current week"}
            </p>
            <DateRangeField
              value={toPick(data[which])}
              onChange={(v) => onPeriod(which, v)}
              presets={WEEK_PRESETS}
              format={periodLabel}
              align="start"
              className="w-full sm:w-auto sm:min-w-64"
            />
          </div>
        ))}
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
            <div className="ml-auto flex items-center gap-2">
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
              {data.canChoose && (
                <Button variant="outline" onClick={() => setChoosing(true)}>
                  <ListFilter aria-hidden /> Metrics
                  <span className="text-muted-foreground tabular-nums">
                    {data.rows.length}/{GROWTH_METRICS.length}
                  </span>
                </Button>
              )}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[64rem] text-left text-sm">
              <thead>
                <tr className="text-muted-foreground bg-muted/40 border-b text-[11px] tracking-wide uppercase">
                  {cols.map((c) => (
                    <th
                      key={c.key}
                      scope="col"
                      className={cn("px-3 py-2 font-medium", c.className)}
                    >
                      {c.label}
                      {(c.key === "previous" || c.key === "current") && weekHeading(c.key) && (
                        <span className="block text-[10px] font-normal tracking-normal normal-case">
                          {weekHeading(c.key)}
                        </span>
                      )}
                    </th>
                  ))}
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
                  rows.map((r) => (
                    <tr key={r.key} className="hover:bg-muted/30 border-t align-middle">
                      {cols.map((c) => (
                        <td
                          key={c.key}
                          className={cn("px-3 py-2", c.key === "change" && "text-right")}
                        >
                          {cell(c.key, r)}
                        </td>
                      ))}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <ChooseMetricsDialog
        open={choosing}
        onOpenChange={setChoosing}
        selected={data.metricKeys}
        saving={update.isPending}
        onSave={(keys) =>
          update.mutate({ metricKeys: keys }, { onSuccess: () => setChoosing(false) })
        }
      />
    </div>
  )
}
