"use client"

import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { apiFetch } from "@/lib/api-fetch"
import type { DayRange } from "@/lib/day-range"
import type { CostBoard } from "../types"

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
