"use client"

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { apiFetch } from "@/lib/api-fetch"
import type { DayRange } from "@/lib/day-range"
import { mutationWithToast } from "@/lib/query/mutation-with-toast"
import type { LockWeekInput } from "../schemas/cost.schema"
import type { CostBoard } from "../types"

const json = (method: string, body?: unknown): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json" },
  ...(body === undefined ? {} : { body: JSON.stringify(body) }),
})

const qs = (params: Record<string, string | undefined>) => {
  const s = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) if (v) s.set(k, v)
  const out = s.toString()
  return out ? `?${out}` : ""
}

/** How often an open board re-reads the hours people have typed into My Work. */
export const COST_REFRESH_MS = 15 * 60_000

export function useCostBoard(range: DayRange) {
  return useQuery({
    queryKey: ["cost-board", range.from, range.to] as const,
    queryFn: async () =>
      (await apiFetch<{ data: CostBoard }>(`/api/cost/board${qs({ ...range })}`)).data,
    staleTime: 30_000,
    // Every 15 minutes while the tab is open (paused in a background tab), and again on return.
    refetchInterval: COST_REFRESH_MS,
    refetchOnWindowFocus: true,
    // Changing the days keeps the last numbers up, dimmed, until the new ones arrive.
    placeholderData: keepPreviousData,
  })
}

function invalidate(qc: ReturnType<typeof useQueryClient>) {
  return qc.invalidateQueries({ queryKey: ["cost-board"] })
}

export function useLockWeek() {
  const qc = useQueryClient()
  return useMutation(
    mutationWithToast(qc, {
      mutationFn: (input: LockWeekInput) => apiFetch("/api/cost/lock", json("POST", input)),
      success: "Week updated",
      onSuccess: () => invalidate(qc),
    }),
  )
}
