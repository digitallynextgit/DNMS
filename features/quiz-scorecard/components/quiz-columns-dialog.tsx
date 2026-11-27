"use client"

import * as React from "react"
import { useState } from "react"
import { ArrowDown, ArrowUp, Eye, EyeOff, Plus, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { FormDialog } from "@/components/shared/form-dialog"
import { cn } from "@/lib/utils"
import { MAX_COLUMNS, MAX_LABEL, type QuizColumn } from "../lib/quiz"
import { useSetQuizColumns, useSetRoundColumns } from "../hooks/use-quiz"

// HR edits the quiz columns: rename, reorder, hide (never delete - old scores keep their meaning)
// and add. Either one round on this person's card, or the company default new rounds start from.

interface Draft {
  tmpId: string
  key: string | null
  label: string
  isActive: boolean
}

let seq = 0
const draftsOf = (columns: readonly QuizColumn[]): Draft[] =>
  columns.map((c) => ({ tmpId: `c${seq++}`, key: c.key, label: c.label, isActive: c.isActive }))

export function QuizColumnsDialog({
  open,
  onOpenChange,
  employeeId,
  columns,
  /** Set to edit one round's own columns; left out, the company default is edited. */
  round,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  employeeId: string
  columns: QuizColumn[]
  round?: { id: string; label: string }
}) {
  const [rows, setRows] = useState<Draft[]>(() => draftsOf(columns))
  const saveDefault = useSetQuizColumns(employeeId)
  const saveRound = useSetRoundColumns(employeeId)
  const saving = saveDefault.isPending || saveRound.isPending

  const set = (tmpId: string, patch: Partial<Draft>) =>
    setRows((r) => r.map((x) => (x.tmpId === tmpId ? { ...x, ...patch } : x)))

  const move = (i: number, by: number) =>
    setRows((r) => {
      const j = i + by
      if (j < 0 || j >= r.length) return r
      const next = [...r]
      ;[next[i], next[j]] = [next[j]!, next[i]!]
      return next
    })

  const add = () =>
    setRows((r) => [...r, { tmpId: `c${seq++}`, key: null, label: "", isActive: true }])

  const named = rows.filter((r) => r.label.trim())
  const problem =
    rows.some((r) => !r.label.trim())
      ? "Every column needs a name."
      : named.length === 0
        ? "Keep at least one column."
        : named.some((r) => r.label.trim().length > MAX_LABEL)
          ? `Keep a column name under ${MAX_LABEL} characters.`
          : null

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (problem) return
    const items = rows.map((r) => ({ key: r.key, label: r.label.trim(), isActive: r.isActive }))
    if (round) await saveRound.mutateAsync({ roundId: round.id, items })
    else await saveDefault.mutateAsync(items)
    onOpenChange(false)
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={round ? `Columns for ${round.label}` : "Default quiz columns"}
      description={
        round
          ? "Changes this round only. Every other round keeps the columns it already has."
          : "What a new round starts with. Rounds already added keep their own columns."
      }
      submitLabel="Save columns"
      onSubmit={onSubmit}
      isPending={saving}
      submitDisabled={!!problem}
    >
      <div className="flex flex-col gap-2">
        {rows.map((r, i) => (
          <div key={r.tmpId} className="flex items-center gap-1.5">
            <Input
              value={r.label}
              maxLength={MAX_LABEL}
              placeholder="Column name"
              aria-label={`Column ${i + 1}`}
              onChange={(e) => set(r.tmpId, { label: e.target.value })}
              className={cn("h-9", !r.isActive && "text-muted-foreground line-through")}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8 shrink-0"
              aria-label={r.isActive ? "Hide this column" : "Show this column"}
              title={
                r.isActive
                  ? "Hide it. Scores already given stay, and stop counting towards the average."
                  : "Show it again"
              }
              onClick={() => set(r.tmpId, { isActive: !r.isActive })}
            >
              {r.isActive ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8 shrink-0"
              aria-label="Move up"
              onClick={() => move(i, -1)}
            >
              <ArrowUp className="h-4 w-4" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8 shrink-0"
              aria-label="Move down"
              onClick={() => move(i, 1)}
            >
              <ArrowDown className="h-4 w-4" />
            </Button>
            {/* A column that was never saved can go; a saved one is hidden, never dropped. */}
            {r.key === null && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8 shrink-0"
                aria-label="Remove this column"
                onClick={() => setRows((rs) => rs.filter((x) => x.tmpId !== r.tmpId))}
              >
                <X className="h-4 w-4" />
              </Button>
            )}
          </div>
        ))}

        {rows.length < MAX_COLUMNS && (
          <Button type="button" variant="outline" className="h-9 gap-1.5" onClick={add}>
            <Plus className="h-4 w-4" /> Add column
          </Button>
        )}

        <p className="text-muted-foreground text-xs">
          {problem ??
            "Hiding a column keeps the scores already given; it just stops counting towards the average."}
        </p>
      </div>
    </FormDialog>
  )
}
