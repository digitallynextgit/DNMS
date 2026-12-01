"use client"

// Small pieces shared by the Voice Agent sections.

import type * as React from "react"

import { Label } from "@/components/ui/label"
import { StatusBadge } from "@/components/shared/status-badge"
import { cn } from "@/lib/utils"

import { outcomeLabel } from "../lib/voice-options"
import type { VoiceCallMode, VoiceCallStatus } from "../types"

const STATUS_COLORS: Record<VoiceCallStatus, string> = {
  DIALING: "bg-blue-500/10 text-blue-600 dark:text-blue-400",
  IN_PROGRESS: "bg-violet-500/10 text-violet-600 dark:text-violet-400",
  COMPLETED: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  NO_ANSWER: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
  BUSY: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
  FAILED: "bg-destructive/10 text-destructive",
}

export const STATUS_LABELS: Record<VoiceCallStatus, string> = {
  DIALING: "Ringing",
  IN_PROGRESS: "On the call",
  COMPLETED: "Completed",
  NO_ANSWER: "No answer",
  BUSY: "Busy",
  FAILED: "Failed",
}

export function CallStatusBadge({ status }: { status: VoiceCallStatus }) {
  return <StatusBadge status={status} colorMap={STATUS_COLORS} labelMap={STATUS_LABELS} size="xs" />
}

export function ModeBadge({ mode }: { mode: VoiceCallMode }) {
  return (
    <span
      className={cn(
        "rounded-sm px-1.5 py-0.5 text-[10px] font-semibold tracking-wide",
        mode === "REAL"
          ? "bg-primary text-primary-foreground"
          : "bg-muted text-muted-foreground border",
      )}
    >
      {mode === "REAL" ? "REAL" : "TEST"}
    </span>
  )
}

const GOOD = new Set(["interested", "agreed", "positive", "confirmed", "done", "forgiven"])
const BAD = new Set(["not_interested", "negative", "cancelled", "do_not_call", "not_done"])

export function OutcomeChip({ outcome }: { outcome: string | null }) {
  if (!outcome) return <span className="text-muted-foreground text-xs">-</span>
  return (
    <span
      className={cn(
        "rounded-sm px-1.5 py-0.5 text-xs font-medium",
        GOOD.has(outcome)
          ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
          : BAD.has(outcome)
            ? "bg-destructive/10 text-destructive"
            : "bg-muted text-foreground",
      )}
    >
      {outcomeLabel(outcome)}
    </span>
  )
}

export function formatDuration(sec: number | null | undefined): string {
  if (!sec) return "-"
  const m = Math.floor(sec / 60)
  const s = sec % 60
  return m ? `${m}m ${String(s).padStart(2, "0")}s` : `${s}s`
}

export function formatWhen(iso: string): string {
  return new Date(iso).toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  })
}

/** Label, control, then an optional hint or error under it. */
export function Field({
  label,
  htmlFor,
  hint,
  error,
  children,
  className,
}: {
  label: React.ReactNode
  htmlFor?: string
  hint?: React.ReactNode
  error?: string | null
  children: React.ReactNode
  className?: string
}) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {error ? (
        <p className="text-destructive text-xs">{error}</p>
      ) : hint ? (
        <p className="text-muted-foreground text-xs">{hint}</p>
      ) : null}
    </div>
  )
}

/** A switch row: title and explanation on the left, the control on the right. */
export function ToggleRow({
  title,
  description,
  control,
  className,
}: {
  title: React.ReactNode
  description?: React.ReactNode
  control: React.ReactNode
  className?: string
}) {
  return (
    <div className={cn("flex items-start justify-between gap-4 rounded-sm border p-3", className)}>
      <div className="min-w-0 space-y-0.5">
        <p className="text-sm font-medium">{title}</p>
        {description ? <p className="text-muted-foreground text-xs">{description}</p> : null}
      </div>
      <div className="shrink-0 pt-0.5">{control}</div>
    </div>
  )
}
