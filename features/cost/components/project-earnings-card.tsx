"use client"

import * as React from "react"
import { History, IndianRupee, Pencil } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { MAX_EARNINGS, formatMoney } from "../lib/cost"
import { useCanSeeMoney } from "../hooks/use-can-see-money"
import { useProjectEarnings, useSaveProjectEarnings } from "../hooks/use-cost"
import type { EarningsHistoryEntry } from "../types"

const money = (n: number | null) => (n === null ? "not set" : formatMoney(n))

const dayLabel = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  })

const momentLabel = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  })

/** One change as a line: "₹500 → ₹1,000". */
export function changeText(c: EarningsHistoryEntry): string {
  if (c.previous === null && c.earnings !== null) return `Set to ${formatMoney(c.earnings)}`
  if (c.earnings === null) return `Cleared (was ${money(c.previous)})`
  return `${money(c.previous)} → ${formatMoney(c.earnings)}`
}

/** The clock icon: every change to the earnings - when, who, from what, and from which day. */
export function EarningsHistory({ history }: { history: readonly EarningsHistoryEntry[] }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="text-muted-foreground hover:text-foreground rounded-sm p-0.5"
          aria-label="Earnings history"
          title="Earnings history"
        >
          <History className="h-3.5 w-3.5" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 p-0">
        <p className="border-b px-3 py-2 text-xs font-semibold">Earnings history</p>
        {history.length === 0 ? (
          <p className="text-muted-foreground px-3 py-3 text-xs">No changes yet.</p>
        ) : (
          <ul className="max-h-72 divide-y overflow-y-auto">
            {history.map((c) => (
              <li key={c.changedAt} className="space-y-0.5 px-3 py-2 text-xs">
                <p className="font-medium tabular-nums">{changeText(c)}</p>
                <p className="text-muted-foreground">
                  {momentLabel(c.changedAt)}
                  {c.changedByName ? ` · ${c.changedByName}` : ""}
                </p>
                <p className="text-muted-foreground">Applies from {dayLabel(c.effectiveFrom)}</p>
              </li>
            ))}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  )
}

/**
 * Project > Overview: what the company earns per unit sold on this project. Project cost (By person)
 * multiplies it by the units each person's goal parts record, with profitability = earnings - their
 * cost. Admins, HR and payroll only; nobody else sees the card.
 */
export function ProjectEarningsCard({ projectId }: { projectId: string }) {
  const { money } = useCanSeeMoney()
  const query = useProjectEarnings(projectId, money)
  const save = useSaveProjectEarnings(projectId)
  const [editing, setEditing] = React.useState(false)
  const [draft, setDraft] = React.useState("")

  if (!money || !query.data) return null
  const data = query.data

  const parsed = draft.trim() === "" ? null : Number(draft.trim().replace(/,/g, ""))
  const invalid =
    parsed !== null && (!Number.isFinite(parsed) || parsed < 0 || parsed > MAX_EARNINGS)
  const start = () => {
    setDraft(data.earnings === null ? "" : String(data.earnings))
    setEditing(true)
  }
  const submit = (value: number | null) =>
    save.mutate(value, { onSuccess: () => setEditing(false) })
  const when = data.updatedAt
    ? new Date(data.updatedAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" })
    : null

  return (
    <Card>
      <CardContent className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
        <div className="flex min-w-0 items-center gap-3">
          <div className="bg-muted flex h-9 w-9 shrink-0 items-center justify-center rounded-sm">
            <IndianRupee className="text-muted-foreground h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="text-muted-foreground flex items-center gap-1 text-xs">
              Earnings per unit
              <EarningsHistory history={data.history} />
            </p>
            {!editing && (
              <p className="text-base font-semibold tabular-nums">
                {data.earnings === null ? (
                  <span className="text-muted-foreground font-normal">Not set</span>
                ) : (
                  <>
                    {formatMoney(data.earnings)}
                    <span className="text-muted-foreground text-xs font-normal"> a unit</span>
                  </>
                )}
              </p>
            )}
            <p className="text-muted-foreground text-[11px]">
              On Project cost (By person), each unit a person&rsquo;s goal parts record earns this
              much; profitability = earnings − their cost. A new figure applies from the day
              it&rsquo;s saved; earlier days keep theirs. Only admins, HR and payroll see this.
              {when &&
                ` Last changed ${when}${data.updatedByName ? ` by ${data.updatedByName}` : ""}.`}
            </p>
          </div>
        </div>
        {data.canEdit && !editing && (
          <Button variant="outline" className="h-8 gap-1.5" onClick={start}>
            <Pencil className="h-3.5 w-3.5" /> {data.earnings === null ? "Add" : "Edit"}
          </Button>
        )}
        {editing && (
          <form
            className="flex flex-wrap items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              if (!invalid) submit(parsed)
            }}
          >
            <div className="relative">
              <span className="text-muted-foreground absolute top-1/2 left-2.5 -translate-y-1/2 text-sm">
                ₹
              </span>
              <Input
                autoFocus
                inputMode="decimal"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="e.g. 500"
                aria-label="Earnings per unit in rupees"
                aria-invalid={invalid}
                className="h-8 w-36 pl-6 text-right tabular-nums"
              />
            </div>
            <Button type="submit" className="h-8" disabled={invalid} loading={save.isPending}>
              Save
            </Button>
            {data.earnings !== null && (
              <Button
                type="button"
                variant="ghost"
                className="h-8"
                disabled={save.isPending}
                onClick={() => submit(null)}
              >
                Clear
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              className="h-8"
              disabled={save.isPending}
              onClick={() => setEditing(false)}
            >
              Cancel
            </Button>
            {invalid && (
              <p role="alert" className="text-destructive w-full text-xs">
                Enter an amount in rupees, 0 or more.
              </p>
            )}
          </form>
        )}
      </CardContent>
    </Card>
  )
}
