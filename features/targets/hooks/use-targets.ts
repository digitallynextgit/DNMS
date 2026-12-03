"use client"

import {
  keepPreviousData,
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query"

import { apiFetch } from "@/lib/api-fetch"
import { sumOn, type DayRange } from "../lib/targets"
import type { TargetsResponse, TargetsSummary } from "../types"

export const targetsKeys = {
  all: ["targets"] as const,
  summary: ["targets", "summary"] as const,
  month: (q: TargetsParams) => ["targets", "month", q.month, q.from, q.to] as const,
}

/** One month's targets ("2026-12"), with the days the range column adds up. */
export interface TargetsParams extends DayRange {
  month: string
}

/** The floating button: shown or not, and its badge. Cheap, and refreshed now and then. */
export function useTargetsSummary() {
  return useQuery({
    queryKey: targetsKeys.summary,
    queryFn: async () =>
      (await apiFetch<{ data: TargetsSummary }>("/api/goals/targets?summary=1")).data,
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
    // The badge counts today's gaps, so it has to notice other people's numbers and a new day.
    refetchInterval: 15 * 60_000,
  })
}

/** One month's targets and a range's numbers, as the popup reads them. */
function targetsMonthQuery(q: TargetsParams) {
  return queryOptions({
    queryKey: targetsKeys.month(q),
    queryFn: async () =>
      (
        await apiFetch<{ data: TargetsResponse }>(
          `/api/goals/targets?${new URLSearchParams({ month: q.month, from: q.from, to: q.to })}`,
        )
      ).data,
    staleTime: 60_000,
  })
}

/**
 * One month's targets, fetched only while the popup is open. A new range keeps the last answer on
 * screen until its own arrives, so the board doesn't blank out.
 */
export function useTargets(q: TargetsParams, enabled: boolean) {
  return useQuery({ ...targetsMonthQuery(q), enabled, placeholderData: keepPreviousData })
}

export interface DayEntry {
  projectId: string
  goalId: string
  /** Units. */
  value: number
  /** The orders the units came in; null = not given. */
  orders: number | null
  /** What the person saw already in for the day when they saved. */
  expected: number
}

export type DayEntryOutcome =
  | { goalId: string; ok: true }
  /** `total` is set when the row was held back: the day's total had moved to it. */
  | { goalId: string; ok: false; error: string; total?: number }

const MOVED_ERROR =
  "This day's total changed while you were typing. Check what's in already, then save again."

/** goalId -> the day's total now, for rows whose total isn't what the person saw. */
function movedTotals(fresh: TargetsResponse, day: string, entries: DayEntry[]) {
  const totals = new Map<string, number>()
  for (const p of fresh.projects) {
    for (const g of p.goals)
      for (const part of g.parts) totals.set(part.id, sumOn(part.results, day))
  }
  const moved = new Map<string, number>()
  for (const e of entries) {
    const total = totals.get(e.goalId)
    // A part no longer listed goes ahead: the route has the last word on it.
    if (total !== undefined && Math.abs(total - e.expected) > 1e-9) moved.set(e.goalId, total)
  }
  return moved
}

/**
 * "Update day": each number goes to the Goals tab's own result route, so every rule there applies
 * and each row gets its own answer. Numbers add up, so the month is read again first: a row whose
 * day total moved since the person looked (a colleague's entry, or their own earlier save that
 * landed although it seemed to fail) is held back for them to check. Whatever happened, the goal
 * views refetch.
 */
export function useSaveDayEntries() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({
      day,
      query,
      entries,
    }: {
      day: string
      /** What the popup is showing: re-read before saving. */
      query: TargetsParams
      entries: DayEntry[]
    }): Promise<DayEntryOutcome[]> => {
      // A failed read leaves the check out rather than blocking the save.
      const fresh = await qc
        .fetchQuery({ ...targetsMonthQuery(query), staleTime: 0 })
        .catch(() => null)
      const moved = fresh ? movedTotals(fresh, day, entries) : new Map<string, number>()

      const send = entries.filter((e) => !moved.has(e.goalId))
      const settled = await Promise.allSettled(
        send.map((e) =>
          apiFetch(`/api/projects/${e.projectId}/goals/${e.goalId}/results`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ value: e.value, orders: e.orders, recordedFor: day }),
          }),
        ),
      )
      const sent = new Map(send.map((e, i) => [e.goalId, settled[i]]))
      return entries.map((e): DayEntryOutcome => {
        const goalId = e.goalId
        const total = moved.get(goalId)
        if (total !== undefined) return { goalId, ok: false, error: MOVED_ERROR, total }
        const s = sent.get(goalId)
        if (s?.status === "fulfilled") return { goalId, ok: true }
        const error =
          s?.status === "rejected" && s.reason instanceof Error
            ? s.reason.message
            : "Couldn't save this number"
        return { goalId, ok: false, error }
      })
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: targetsKeys.all })
      // The Goals tab, the Progress page and the growth chart read the same numbers.
      void qc.invalidateQueries({ queryKey: ["project-goals"] })
      void qc.invalidateQueries({ queryKey: ["goals-portfolio"] })
      void qc.invalidateQueries({ queryKey: ["goal-series"] })
    },
  })
}
