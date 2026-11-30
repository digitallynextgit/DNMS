"use client"

import * as React from "react"
import { Plus, Settings2, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { FormDialog } from "@/components/shared/form-dialog"
import { DateField } from "@/components/shared/date-field"
import { ConfirmDialog } from "@/components/shared/confirm-dialog"
import { ListSkeleton } from "@/components/shared/loading-skeleton"
import { EmptyState } from "@/components/shared/empty-state"
import { cn } from "@/lib/utils"
import {
  QUIZ_SCORING_GUIDE,
  isScore,
  quizSummary,
  roundAverage,
  roundAverageByDay,
  roundDatesProblem,
  roundDays,
  roundLabel,
  type QuizColumn,
} from "../lib/quiz"
import {
  useAddQuizRound,
  useQuizScorecard,
  useRemoveQuizRound,
  useScoreQuizRound,
} from "../hooks/use-quiz"
import type { QuizRound } from "../types"
import { QuizColumnsDialog } from "./quiz-columns-dialog"

/** Monday of this week, and the Friday that closes it - what a new round usually covers. */
function thisWorkingWeek(): { start: string; end: string } {
  const now = new Date()
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7))
  const end = new Date(d)
  end.setUTCDate(end.getUTCDate() + 4)
  return { start: d.toISOString().slice(0, 10), end: end.toISOString().slice(0, 10) }
}

const toneOf = (score: number | null): string => {
  if (score === null) return "text-muted-foreground"
  if (score >= 4) return "text-emerald-600 dark:text-emerald-400"
  if (score >= 3) return "text-amber-600 dark:text-amber-400"
  return "text-red-600 dark:text-red-400"
}

export function QuizScorecard({ employeeId }: { employeeId: string }) {
  const card = useQuizScorecard(employeeId)
  const score = useScoreQuizRound(employeeId)
  const remove = useRemoveQuizRound(employeeId)

  const [addOpen, setAddOpen] = React.useState(false)
  const [columnsFor, setColumnsFor] = React.useState<QuizRound | "default" | null>(null)
  const [removing, setRemoving] = React.useState<QuizRound | null>(null)

  const data = card.data
  const rounds = data?.scorecard?.rounds ?? []

  if (card.isLoading) return <ListSkeleton />
  if (!data) return <EmptyState title="Not available" description="This card could not be read." />

  const summary = quizSummary(
    rounds.map((r) =>
      roundAverageByDay(r.scoresByDay, r.columns, roundDays(r.startDate, r.endDate)),
    ),
  )

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-base font-semibold">Quiz Scorecard</h3>
          <p className="text-muted-foreground text-sm">
            {summary.scored > 0
              ? `${summary.scored} round${summary.scored === 1 ? "" : "s"} scored · average ${summary.average}/5`
              : "Each round is scored 1 to 5 per column. The average is worked out for you."}
          </p>
        </div>
        {data.canManage && (
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              className="h-8 gap-1.5"
              onClick={() => setColumnsFor("default")}
            >
              <Settings2 className="h-3.5 w-3.5" /> Default columns
            </Button>
            <Button className="h-8 gap-1.5" onClick={() => setAddOpen(true)}>
              <Plus className="h-3.5 w-3.5" /> Add round
            </Button>
          </div>
        )}
      </div>

      {rounds.length === 0 ? (
        <EmptyState
          title="No quiz rounds yet"
          description={
            data.canManage
              ? "Add a round for the week you want to score."
              : "HR adds a round for each quiz period."
          }
        />
      ) : (
        rounds.map((round) => (
          <RoundTable
            key={round.id}
            round={round}
            canEdit={data.canEdit}
            canManage={data.canManage}
            busy={score.isPending}
            onScore={(day, key, value) =>
              score.mutate({ roundId: round.id, day, scores: { [key]: value } })
            }
            onNote={(note) => score.mutate({ roundId: round.id, note })}
            onColumns={() => setColumnsFor(round)}
            onRemove={() => setRemoving(round)}
          />
        ))
      )}

      {addOpen && <AddRoundDialog open onOpenChange={setAddOpen} employeeId={employeeId} />}

      {columnsFor && (
        <QuizColumnsDialog
          open
          onOpenChange={(o) => !o && setColumnsFor(null)}
          employeeId={employeeId}
          columns={columnsFor === "default" ? data.defaultColumns : columnsFor.columns}
          round={
            columnsFor === "default"
              ? undefined
              : { id: columnsFor.id, label: roundLabel(columnsFor.startDate, columnsFor.endDate) }
          }
        />
      )}

      <ConfirmDialog
        open={!!removing}
        onOpenChange={(o) => !o && setRemoving(null)}
        title="Remove this round?"
        description={
          removing
            ? `${roundLabel(removing.startDate, removing.endDate)} and the scores on it are deleted. This cannot be undone.`
            : ""
        }
        confirmLabel="Remove round"
        variant="destructive"
        isLoading={remove.isPending}
        onConfirm={() => {
          if (removing) remove.mutate(removing.id, { onSuccess: () => setRemoving(null) })
        }}
      />
    </div>
  )
}

function RoundTable({
  round,
  canEdit,
  canManage,
  busy,
  onScore,
  onNote,
  onColumns,
  onRemove,
}: {
  round: QuizRound
  canEdit: boolean
  canManage: boolean
  busy: boolean
  onScore: (day: string, key: string, value: number | null) => void
  onNote: (note: string | null) => void
  onColumns: () => void
  onRemove: () => void
}) {
  const shown = round.columns.filter((c) => c.isActive)
  const days = roundDays(round.startDate, round.endDate)
  const average = roundAverageByDay(round.scoresByDay, round.columns, days)
  // The server is the authority: the draft is kept beside the value it was taken from, so a save
  // made elsewhere replaces a stale box without an effect that re-renders twice.
  const serverNote = round.note ?? ""
  const [draft, setDraft] = React.useState({ base: serverNote, value: serverNote })
  const note = draft.base === serverNote ? draft.value : serverNote
  const setNote = (value: string) => setDraft({ base: serverNote, value })

  return (
    <Card>
      <CardContent className="p-0">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b px-3 py-2">
          <div className="min-w-0">
            <span className="text-sm font-medium">
              {roundLabel(round.startDate, round.endDate)}
            </span>
            <span className="text-muted-foreground ml-2 text-xs">Round {round.roundNumber}</span>
          </div>
          <div className="flex items-center gap-2">
            {round.scoredBy && (
              <span className="text-muted-foreground text-xs">
                Scored by {round.scoredBy.firstName}
              </span>
            )}
            {canManage && (
              <>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7"
                  aria-label="Columns for this round"
                  title="Columns for this round"
                  onClick={onColumns}
                >
                  <Settings2 className="h-3.5 w-3.5" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="text-muted-foreground hover:text-destructive h-7 w-7"
                  aria-label="Remove this round"
                  title="Remove this round"
                  onClick={onRemove}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[34rem] text-sm">
            <thead className="text-muted-foreground border-b text-xs">
              <tr>
                <th className="w-28 px-3 py-2 text-left font-medium">Day</th>
                {shown.map((c) => (
                  <th key={c.key} className="px-3 py-2 text-left font-medium">
                    {c.label}
                  </th>
                ))}
                <th className="w-20 px-3 py-2 text-right font-medium">Average</th>
              </tr>
            </thead>
            <tbody>
              {days.map((day) => {
                const scores = round.scoresByDay[day] ?? {}
                const dayAverage = roundAverage(scores, round.columns)
                return (
                  <tr key={day} className="border-b last:border-b-0">
                    <th scope="row" className="px-3 py-2 text-left text-xs font-medium">
                      {dayLabel(day)}
                    </th>
                    {shown.map((c) => (
                      <td key={c.key} className="px-3 py-2">
                        <ScoreBox
                          value={scores[c.key] ?? null}
                          label={`${dayLabel(day)}, ${c.label}`}
                          disabled={!canEdit || busy}
                          onChange={(v) => onScore(day, c.key, v)}
                        />
                      </td>
                    ))}
                    <td
                      className={cn(
                        "px-3 py-2 text-right font-semibold tabular-nums",
                        toneOf(dayAverage),
                      )}
                    >
                      {dayAverage === null ? "-" : Math.round(dayAverage * 10) / 10}
                    </td>
                  </tr>
                )
              })}
            </tbody>
            {days.length > 1 && (
              <tfoot className="bg-muted/40 border-t">
                <tr>
                  <th
                    scope="row"
                    colSpan={shown.length + 1}
                    className="text-muted-foreground px-3 py-2 text-right text-xs font-medium"
                  >
                    Round average
                  </th>
                  <td
                    className={cn(
                      "px-3 py-2 text-right text-base font-semibold tabular-nums",
                      toneOf(average),
                    )}
                  >
                    {average === null ? "-" : Math.round(average * 10) / 10}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>

        <div className="border-t px-3 py-2">
          <Label htmlFor={`note-${round.id}`} className="text-muted-foreground text-xs">
            Note
          </Label>
          <Input
            id={`note-${round.id}`}
            value={note}
            disabled={!canEdit || busy}
            placeholder="Optional"
            onChange={(e) => setNote(e.target.value)}
            onBlur={() => {
              const next = note.trim()
              if (next !== (round.note ?? "")) onNote(next || null)
            }}
            className="mt-1 h-8"
          />
        </div>
      </CardContent>
    </Card>
  )
}

/** "Thu 3 Dec" for a round's row. */
function dayLabel(day: string): string {
  return new Date(`${day}T00:00:00.000Z`).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  })
}

/** 1-5, or blank. A box typed empty clears the score rather than storing a zero. */
function ScoreBox({
  value,
  label,
  disabled,
  onChange,
}: {
  value: number | null
  label: string
  disabled: boolean
  onChange: (value: number | null) => void
}) {
  // Draft kept beside the score it came from, so a save elsewhere wins without an effect.
  const text = value === null ? "" : String(value)
  const [draft, setDraft] = React.useState({ base: text, value: text })
  const raw = draft.base === text ? draft.value : text
  const setRaw = (next: string) => setDraft({ base: text, value: next })

  const bad = raw.trim() !== "" && !isScore(Number(raw))

  return (
    <Input
      value={raw}
      disabled={disabled}
      inputMode="numeric"
      pattern="[1-5]"
      aria-label={`${label} score, 1 to 5`}
      title={QUIZ_SCORING_GUIDE.map((g) => `${g.score} ${g.label}`).join(" · ")}
      placeholder="-"
      // Numbers only: a key other than 1-5 (letters, 0, 6-9, signs) is simply not taken; the last
      // digit typed wins, so changing a 3 to a 4 needs no delete first.
      onChange={(e) => setRaw(e.target.value.replace(/[^1-5]/g, "").slice(-1))}
      onBlur={() => {
        const next = raw.trim()
        if (next === "") {
          if (value !== null) onChange(null)
          return
        }
        const n = Number(next)
        if (isScore(n)) {
          if (n !== value) onChange(n)
        } else {
          setRaw(value === null ? "" : String(value))
        }
      }}
      className={cn(
        "h-9 w-14 text-center tabular-nums",
        bad && "border-destructive",
        !bad && value !== null && toneOf(value),
      )}
    />
  )
}

function AddRoundDialog({
  open,
  onOpenChange,
  employeeId,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  employeeId: string
}) {
  const add = useAddQuizRound(employeeId)
  // Only rendered while open, so each opening starts from this week again.
  const [range, setRange] = React.useState(thisWorkingWeek)

  const problem = roundDatesProblem(range.start, range.end)

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Add a quiz round"
      description="The round takes a copy of today's default columns, so later changes to the default leave it alone."
      submitLabel="Add round"
      isPending={add.isPending}
      submitDisabled={!!problem}
      onSubmit={(e) => {
        e.preventDefault()
        if (problem) return
        add.mutate(
          { startDate: range.start, endDate: range.end },
          { onSuccess: () => onOpenChange(false) },
        )
      }}
    >
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label>From</Label>
          <DateField
            value={range.start}
            onChange={(start) => setRange((r) => ({ ...r, start }))}
            placeholder="First day"
            modal
          />
        </div>
        <div className="space-y-1">
          <Label>To</Label>
          <DateField
            value={range.end}
            onChange={(end) => setRange((r) => ({ ...r, end }))}
            placeholder="Last day"
            // No end before the start.
            disabled={(d) => !!range.start && d < new Date(`${range.start}T00:00:00`)}
            modal
          />
        </div>
      </div>
      {problem && <p className="text-destructive text-xs">{problem}</p>}
    </FormDialog>
  )
}

export type { QuizColumn }
