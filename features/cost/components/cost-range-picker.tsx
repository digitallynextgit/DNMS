"use client"

import * as React from "react"
import { ChevronLeft, ChevronRight } from "lucide-react"
import { Button } from "@/components/ui/button"
import { parseDateString } from "@/components/shared/date-field"
import {
  DateRangeField,
  type DatePreset,
  type DateRangeValue,
} from "@/components/shared/date-range-field"
import { shiftDay, type DayRange } from "@/lib/day-range"
import { mondayOf } from "../lib/cost"
import {
  COST_PRESETS,
  costPresetRange,
  costRangeLabel,
  stepWeek,
  type CostPresetKey,
} from "../lib/cost-range"

export type CostRangePick = DayRange & { preset: CostPresetKey | "custom" }

/** A range under the quick pick it equals, if any, so the button names it. */
function pickOf(range: DayRange, today: string): CostRangePick {
  const preset = COST_PRESETS.find((p) => {
    const r = costPresetRange(p.key, today)
    return r.from === range.from && r.to === range.to
  })
  return { preset: preset?.key ?? "custom", ...range }
}

export function thisWeekPick(today: string): CostRangePick {
  return { preset: "week", ...costPresetRange("week", today) }
}

/** The week arrows and the range picker the cost views share. */
export function CostRangePicker({
  range,
  onChange,
  today,
}: {
  range: CostRangePick
  onChange: (next: CostRangePick) => void
  today: string
}) {
  const presets: DatePreset[] = COST_PRESETS.map((p) => ({
    key: p.key,
    label: p.label,
    range: () => costPresetRange(p.key, today),
  }))
  const onRange = (v: DateRangeValue) => {
    if (!v.from) return
    const preset = COST_PRESETS.find((p) => p.key === v.preset)?.key ?? "custom"
    onChange({ preset, from: v.from, to: v.to ?? v.from })
  }
  const step = (by: number) => onChange(pickOf(stepWeek(range, by, today), today))
  const atThisWeek = shiftDay(mondayOf(range.to), 7) > today

  return (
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
  )
}
