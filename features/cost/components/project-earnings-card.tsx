"use client"

import * as React from "react"
import { IndianRupee, Pencil } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { MAX_EARNINGS, formatMoney } from "../lib/cost"
import { useCanSeeMoney } from "../hooks/use-can-see-money"
import { useProjectEarnings, useSaveProjectEarnings } from "../hooks/use-cost"

/**
 * Project > Overview: what the company earns from this project. Project cost shows it beside the
 * project's cost, with profitability = earnings - total. Admins, HR and payroll only; nobody else
 * sees the card.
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
            <p className="text-muted-foreground text-xs">Earnings</p>
            {!editing && (
              <p className="text-base font-semibold tabular-nums">
                {data.earnings === null ? (
                  <span className="text-muted-foreground font-normal">Not set</span>
                ) : (
                  formatMoney(data.earnings)
                )}
              </p>
            )}
            <p className="text-muted-foreground text-[11px]">
              Shown on Project cost, where profitability = earnings − total cost. Only admins, HR
              and payroll see this.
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
                aria-label="Earnings in rupees"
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
