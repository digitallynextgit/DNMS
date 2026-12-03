"use client"

import * as React from "react"
import { CalendarDays, Check, ChevronDown, Repeat } from "lucide-react"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { AvatarDisplay } from "@/components/shared/avatar-display"
import { GoalNumber, fmtNumber } from "@/features/projects/components/goal-number"
import {
  ProgressBar,
  SlippingChip,
  StatusBadge,
  fmtDate,
  fmtWhen,
} from "@/features/projects/components/goal-status"
import { VerdictChip } from "@/features/projects/components/goal-verdict"
import { ServiceChip } from "@/features/projects/components/service-chips"
import { serviceInfo } from "@/features/projects/lib/project-services"
import type { GoalVerdict } from "@/features/projects/lib/goal-accountability"
import { ORDERS_HINT, ordersText } from "@/features/projects/lib/goal-results"
import { checkEntry, hasEntryOn, isBehind, sumOn } from "../lib/targets"
import type { TargetGoal, TargetPart, TargetPerson } from "../types"

/** "Update day": the day being filled in and what has been typed, per part. */
export interface EntryState {
  day: string
  /** The footer form the inputs submit with (Enter saves). */
  formId: string
  /** Units typed per part. */
  drafts: Readonly<Record<string, string>>
  /** Orders typed per part (optional). */
  orderDrafts: Readonly<Record<string, string>>
  outcomes: Readonly<Record<string, { ok: boolean; error?: string }>>
  onDraft: (goalId: string, field: "units" | "orders", value: string) => void
}

/** The days the range column adds up, as the popup's picker has them. */
export interface RangeView {
  /** The column's heading: "Today", "Last 7 days", "26 Nov - 2 Dec". */
  label: string
  /** The days themselves, for a tooltip when the label is a quick pick's name. */
  title: string
  /** Just today: the column keeps its "Not yet" prompts. */
  isToday: boolean
  /** A new range is loading; the numbers on screen are the last range's. */
  stale: boolean
}

/** A part's name: its service, or its own title; the goal itself when it isn't split. */
function partName(part: TargetPart): string {
  if (part.self) return "Whole goal"
  return (part.service && serviceInfo(part.service)?.name) || part.title
}

function PartLabel({ part }: { part: TargetPart }) {
  if (part.self) return <span className="text-sm font-medium">Whole goal</span>
  const info = part.service ? serviceInfo(part.service) : undefined
  if (!info) return <span className="text-sm font-medium break-words">{part.title}</span>
  return (
    <>
      <ServiceChip code={info.code} />
      {/* A part renamed from its service's name keeps its own title beside the chip. */}
      {part.title !== info.name && (
        <span className="text-muted-foreground min-w-0 truncate text-xs">{part.title}</span>
      )}
    </>
  )
}

function OwnerName({ owner, amName }: { owner: TargetPerson | null; amName: string | null }) {
  if (!owner) {
    return (
      <span
        className="text-muted-foreground text-xs"
        title="No owner set - the account manager answers for it"
      >
        {amName ? `AM: ${amName}` : "Account manager"}
      </span>
    )
  }
  return (
    <span className="flex min-w-0 items-center gap-2">
      <AvatarDisplay
        src={owner.photo}
        firstName={owner.firstName}
        lastName={owner.lastName}
        size="chip"
      />
      <span className="truncate text-xs">{`${owner.firstName} ${owner.lastName}`.trim()}</span>
    </span>
  )
}

/** The bar with a tick where it should be by today, like the goal's own number. */
function PartBar({ part }: { part: TargetPart }) {
  if (part.targetValue === null) return <span className="text-muted-foreground text-xs">-</span>
  const behind = isBehind(part)
  const pacePct =
    part.paceValue !== null && part.status !== "DONE"
      ? Math.min(100, (part.paceValue / part.targetValue) * 100)
      : null
  return (
    <div className="flex min-w-28 items-center gap-2">
      <div className="relative flex-1">
        <ProgressBar value={part.progress} />
        {pacePct !== null && (
          <span
            aria-hidden
            title={`Should be about ${fmtNumber(part.paceValue)} by today`}
            className="bg-foreground/70 absolute -top-0.5 h-2.5 w-0.5 rounded-full"
            style={{ left: `calc(${pacePct}% - 1px)` }}
          />
        )}
      </div>
      <span
        className={cn(
          "w-9 shrink-0 text-right text-xs tabular-nums",
          behind ? "text-amber-600 dark:text-amber-400" : "text-muted-foreground",
        )}
      >
        {part.progress}%
      </span>
      {behind && <span className="sr-only">, behind pace</span>}
    </div>
  )
}

function TodayCell({ part, today }: { part: TargetPart; today: string }) {
  if (part.actualSource === "META_PURCHASES") {
    return (
      <span className="tabular-nums">
        {fmtNumber(part.todayValue)}
        <span className="text-muted-foreground block text-[10px]">Meta</span>
      </span>
    )
  }
  if (hasEntryOn(part.results, today)) {
    return <span className="font-semibold tabular-nums">{fmtNumber(part.todayValue)}</span>
  }
  if (part.missingToday) {
    return (
      <span className="text-xs font-medium whitespace-nowrap text-amber-600 dark:text-amber-400">
        Not yet
      </span>
    )
  }
  return <span className="text-muted-foreground">-</span>
}

/** What was entered over the picked days; Meta-read parts count the project's purchases. */
function RangeCell({ part }: { part: TargetPart }) {
  return (
    <span className="tabular-nums">
      <span className={part.rangeValue > 0 ? "font-semibold" : "text-muted-foreground"}>
        {fmtNumber(part.rangeValue)}
      </span>
      {part.actualSource === "META_PURCHASES" && (
        <span className="text-muted-foreground block text-[10px]">Meta</span>
      )}
    </span>
  )
}

/** The orders the achieved units came in; "-" when none were entered, or on a Meta-read part. */
function OrdersCell({ part }: { part: TargetPart }) {
  if (part.ordersValue === null) {
    return (
      <span
        className="text-muted-foreground"
        title={
          part.actualSource === "META_PURCHASES"
            ? "Meta Ads reports purchases, not orders"
            : "No orders entered yet"
        }
      >
        -
      </span>
    )
  }
  return <span className="font-semibold tabular-nums">{fmtNumber(part.ordersValue)}</span>
}

function lastUpdate(part: TargetPart): string {
  if (part.actualSource === "META_PURCHASES") {
    return part.lastResultOn ? `Meta, ${fmtDate(part.lastResultOn)}` : "Meta Ads"
  }
  return part.lastResultAt ? fmtWhen(part.lastResultAt) : "Never"
}

/** The number to add for the chosen day, with what is already in and what the server said. */
function EntryCell({
  part,
  entry,
  closedForOwners,
}: {
  part: TargetPart
  entry: EntryState
  closedForOwners: boolean
}) {
  if (part.actualSource === "META_PURCHASES") {
    return <span className="text-muted-foreground text-xs">From Meta Ads</span>
  }
  if (!part.canEnter) {
    return (
      <span
        className="text-muted-foreground text-xs"
        title={
          part.mine && closedForOwners
            ? "This month closed more than a week ago - ask the account manager to add it."
            : "Only its owner, its service's owners or an account manager can add numbers."
        }
      >
        -
      </span>
    )
  }
  const value = entry.drafts[part.id] ?? ""
  const orders = entry.orderDrafts[part.id] ?? ""
  const outcome = entry.outcomes[part.id]
  const check = checkEntry(value, orders)
  const already = sumOn(part.results, entry.day)
  const alreadyOrders = part.results.reduce(
    (s, r) => (r.recordedFor === entry.day && r.orders !== null ? s + r.orders : s),
    0,
  )
  const messageId = `target-entry-${part.id}`
  const message =
    check.kind === "invalid"
      ? check.error
      : outcome && !outcome.ok
        ? (outcome.error ?? "Couldn't save this number.")
        : null
  const day = fmtDate(entry.day)
  return (
    <div className="max-w-56 min-w-0 space-y-1">
      <div className="flex gap-1.5">
        <Input
          form={entry.formId}
          type="number"
          inputMode="decimal"
          min={0}
          step="any"
          value={value}
          onChange={(e) => entry.onDraft(part.id, "units", e.target.value)}
          placeholder="Units"
          aria-label={`${partName(part)}: units for ${day}`}
          aria-invalid={message !== null}
          aria-describedby={message ? messageId : undefined}
          className="w-20 text-right tabular-nums"
        />
        <Input
          form={entry.formId}
          type="number"
          inputMode="numeric"
          min={0}
          step={1}
          value={orders}
          onChange={(e) => entry.onDraft(part.id, "orders", e.target.value)}
          placeholder="Orders"
          title={ORDERS_HINT}
          aria-label={`${partName(part)}: orders for ${day} (optional)`}
          aria-invalid={message !== null}
          aria-describedby={message ? messageId : undefined}
          className="w-20 text-right tabular-nums"
        />
      </div>
      {already > 0 && (
        <p className="text-muted-foreground text-[10px]">
          {fmtNumber(already)} units
          {alreadyOrders > 0 ? `, ${ordersText(alreadyOrders)}` : ""} in already
        </p>
      )}
      {message && (
        <p id={messageId} role="alert" className="text-destructive text-[11px] leading-snug">
          {message}
        </p>
      )}
      {outcome?.ok && value === "" && (
        <p className="flex items-center gap-1 text-[11px] text-emerald-600 dark:text-emerald-400">
          <Check className="size-3" aria-hidden /> Saved
        </p>
      )}
    </div>
  )
}

function Fact({
  label,
  children,
  className,
}: {
  label: string
  children: React.ReactNode
  className?: string
}) {
  return (
    <div className={cn("min-w-0", className)}>
      <dt className="text-muted-foreground text-[10px] tracking-wide uppercase">{label}</dt>
      <dd className="mt-0.5 truncate text-xs">{children}</dd>
    </div>
  )
}

/** What the row's hidden columns would say on a narrow screen, then the day-by-day log. */
function PartDetails({
  part,
  showOwner,
  amName,
  onWhy,
}: {
  part: TargetPart
  showOwner: boolean
  amName: string | null
  onWhy: () => void
}) {
  const meta = part.actualSource === "META_PURCHASES"
  return (
    <div className="space-y-3 pt-1">
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 @xl:grid-cols-4">
        {showOwner && (
          <Fact label="Owner" className="@min-[42rem]:hidden">
            <OwnerName owner={part.owner} amName={amName} />
          </Fact>
        )}
        <Fact label="Target units" className="@lg:hidden">
          {fmtNumber(part.targetValue)} {part.metricLabel}
        </Fact>
        <Fact label="Orders" className="@md:hidden">
          <OrdersCell part={part} />
        </Fact>
        <Fact label="Expected by today">
          {part.paceValue === null ? "-" : fmtNumber(part.paceValue)}
        </Fact>
        <Fact label="Status" className="@3xl:hidden">
          {part.verdict ? (
            <VerdictChip verdict={part.verdict} onClick={onWhy} />
          ) : (
            <StatusBadge status={part.status} />
          )}
        </Fact>
        <Fact label="Last update" className="@4xl:hidden">
          {lastUpdate(part)}
        </Fact>
      </dl>

      <div className="space-y-1">
        <p className="text-muted-foreground text-[11px] tracking-widest uppercase">
          Day by day{meta ? " (Meta Ads purchases)" : ""}
        </p>
        {part.results.length === 0 ? (
          <p className="text-muted-foreground text-xs">
            {meta ? "No purchases from Meta in this period yet." : "No numbers entered yet."}
          </p>
        ) : (
          <ul className="bg-background max-h-64 divide-y overflow-y-auto rounded-sm border text-xs">
            {part.results.map((r) => (
              <li
                key={r.id}
                className="grid grid-cols-[5.5rem_4.5rem_4.5rem_minmax(0,1fr)] items-baseline gap-x-3 gap-y-0.5 px-2.5 py-1.5 @xl:grid-cols-[6rem_5.5rem_5.5rem_10rem_minmax(0,1fr)]"
              >
                <span className="text-muted-foreground tabular-nums">{fmtDate(r.recordedFor)}</span>
                <span className="text-right tabular-nums">
                  <span className="font-semibold">{fmtNumber(r.value)}</span>
                  <span className="text-muted-foreground"> units</span>
                </span>
                <span className="text-muted-foreground text-right tabular-nums">
                  {r.orders === null ? "-" : ordersText(r.orders)}
                </span>
                <span className="truncate">{r.enteredByName ?? "Someone no longer here"}</span>
                {r.note && (
                  <span
                    className="text-muted-foreground col-span-4 truncate @xl:col-span-1"
                    title={r.note}
                  >
                    {r.note}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}

/** One target: its overall number and verdict, then a row per service part. */
export function TargetGoalCard({
  goal,
  amName,
  showOwner,
  range,
  today,
  entry,
  onWhy,
}: {
  goal: TargetGoal
  /** The primary Account Manager, who answers for parts with no owner. */
  amName: string | null
  showOwner: boolean
  /** The days the range column adds up. */
  range: RangeView
  today: string
  /** Set while updating a day. */
  entry: EntryState | null
  onWhy: (title: string, verdict: GoalVerdict) => void
}) {
  const [expanded, setExpanded] = React.useState<ReadonlySet<string>>(new Set())
  const toggle = (id: string) =>
    setExpanded((cur) => {
      const next = new Set(cur)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  const columns = 9 + (showOwner ? 1 : 0)
  const rangeTitle = range.label === range.title ? undefined : range.title
  const th = "px-3 py-2 font-medium"

  return (
    <article className="bg-card overflow-hidden rounded-sm border">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3 px-4 py-3">
        <div className="min-w-0 flex-1 space-y-1.5">
          <h4 className="text-sm font-semibold break-words">{goal.title}</h4>
          <div className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
            <span className="inline-flex items-center gap-1">
              {goal.recurring ? (
                <>
                  <Repeat className="size-3.5" aria-hidden /> Monthly target
                </>
              ) : (
                <>
                  <CalendarDays className="size-3.5" aria-hidden /> Due {fmtDate(goal.targetDate)}
                </>
              )}
            </span>
            <span title={rangeTitle} className={cn(range.stale && "opacity-50")}>
              {range.label}{" "}
              <span className="text-foreground font-semibold tabular-nums">
                {fmtNumber(goal.rangeValue)}
              </span>
            </span>
            {goal.verdict && (
              <VerdictChip
                verdict={goal.verdict}
                onClick={() => onWhy(goal.title, goal.verdict!)}
              />
            )}
            {goal.slipping && <SlippingChip />}
          </div>
        </div>
        <GoalNumber goal={goal} />
      </div>

      {/* Scrolls sideways rather than clip the last column when a row can't fit a phone. */}
      <div className="overflow-x-auto border-t">
        <table className="w-full text-sm">
          <caption className="sr-only">
            {goal.split ? `${goal.title}, by service` : goal.title}
          </caption>
          <thead className="text-muted-foreground bg-muted/40 text-left text-[11px] tracking-wide uppercase">
            <tr>
              <th scope="col" className={th}>
                Part
              </th>
              {showOwner && (
                <th scope="col" className={cn(th, "hidden @min-[42rem]:table-cell")}>
                  Owner
                </th>
              )}
              <th scope="col" className={cn(th, "hidden text-right @lg:table-cell")}>
                Target units
              </th>
              <th scope="col" className={cn(th, "text-right")}>
                Achieved units
              </th>
              <th
                scope="col"
                className={cn(th, "hidden text-right @md:table-cell")}
                title={ORDERS_HINT}
              >
                Orders
              </th>
              {entry ? (
                <th scope="col" className={cn(th, "px-2")}>
                  Add for {fmtDate(entry.day).replace(/ \d{4}$/, "")}
                </th>
              ) : (
                <th
                  scope="col"
                  className={cn(th, "text-right whitespace-nowrap")}
                  title={rangeTitle}
                >
                  {range.label}
                </th>
              )}
              <th scope="col" className={cn(th, "hidden @md:table-cell")}>
                Progress
              </th>
              <th scope="col" className={cn(th, "hidden @3xl:table-cell")}>
                Status
              </th>
              <th scope="col" className={cn(th, "hidden @4xl:table-cell")}>
                Last update
              </th>
              <th scope="col" className="w-11 px-2 py-2">
                <span className="sr-only">Day by day</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {goal.parts.map((part) => {
              const open = expanded.has(part.id)
              const detailsId = `target-part-details-${part.id}`
              const why = () => {
                if (part.verdict) {
                  onWhy(part.self ? goal.title : `${goal.title} › ${partName(part)}`, part.verdict)
                }
              }
              return (
                <React.Fragment key={part.id}>
                  <tr className={cn("border-t align-middle", open && "bg-muted/30")}>
                    <td className="px-3 py-2">
                      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                        <PartLabel part={part} />
                        {part.viewerRole === "SECONDARY" && (
                          <span
                            title="You cover this service as its secondary owner"
                            className="text-muted-foreground rounded-sm border px-1 py-0.5 text-[10px] font-medium"
                          >
                            Secondary
                          </span>
                        )}
                      </div>
                    </td>
                    {showOwner && (
                      <td className="hidden px-3 py-2 @min-[42rem]:table-cell">
                        <OwnerName owner={part.owner} amName={amName} />
                      </td>
                    )}
                    <td className="hidden px-3 py-2 text-right tabular-nums @lg:table-cell">
                      {fmtNumber(part.targetValue)}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      <span className="font-semibold">{fmtNumber(part.actualValue)}</span>
                      <span className="text-muted-foreground @lg:hidden">
                        {" "}
                        / {fmtNumber(part.targetValue)}
                      </span>
                      <span
                        className={cn(
                          "block text-[10px] @md:hidden",
                          isBehind(part)
                            ? "text-amber-600 dark:text-amber-400"
                            : "text-muted-foreground",
                        )}
                      >
                        {part.progress}%
                      </span>
                    </td>
                    <td className="hidden px-3 py-2 text-right @md:table-cell">
                      <OrdersCell part={part} />
                    </td>
                    {entry ? (
                      // Narrower padding, so a row with the day's input still fits a 360px phone.
                      <td className="px-2 py-2">
                        <EntryCell
                          part={part}
                          entry={entry}
                          closedForOwners={goal.closedForOwners}
                        />
                      </td>
                    ) : (
                      <td
                        className={cn("px-3 py-2 text-right", range.stale && "opacity-50")}
                        aria-busy={range.stale || undefined}
                      >
                        {range.isToday ? (
                          <TodayCell part={part} today={today} />
                        ) : (
                          <RangeCell part={part} />
                        )}
                      </td>
                    )}
                    <td className="hidden px-3 py-2 @md:table-cell">
                      <PartBar part={part} />
                    </td>
                    <td className="hidden px-3 py-2 @3xl:table-cell">
                      {part.verdict ? (
                        <VerdictChip verdict={part.verdict} onClick={why} />
                      ) : (
                        <StatusBadge status={part.status} />
                      )}
                    </td>
                    <td className="text-muted-foreground hidden px-3 py-2 text-xs whitespace-nowrap @4xl:table-cell">
                      {lastUpdate(part)}
                    </td>
                    <td className="px-2 py-1.5 text-right">
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-expanded={open}
                        aria-controls={detailsId}
                        aria-label={`${open ? "Hide" : "Show"} day by day for ${partName(part)}`}
                        onClick={() => toggle(part.id)}
                        className="text-muted-foreground hover:text-foreground"
                      >
                        <ChevronDown
                          className={cn("transition-transform", open && "rotate-180")}
                          aria-hidden
                        />
                      </Button>
                    </td>
                  </tr>
                  <tr id={detailsId} hidden={!open} className="bg-muted/30">
                    <td colSpan={columns} className="px-3 pt-0 pb-3">
                      {open && (
                        <PartDetails
                          part={part}
                          showOwner={showOwner}
                          amName={amName}
                          onWhy={why}
                        />
                      )}
                    </td>
                  </tr>
                </React.Fragment>
              )
            })}
          </tbody>
        </table>
      </div>
    </article>
  )
}
