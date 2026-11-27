"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { apiFetch } from "@/lib/api-fetch"
import { mutationWithToast } from "@/lib/query/mutation-with-toast"
import type { LockWeekInput, SaveHoursInput } from "../schemas/cost.schema"
import type { CostBoard, HoursWeek } from "../types"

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

export function useCostBoard(week: string | null) {
  return useQuery({
    queryKey: ["cost-board", week] as const,
    queryFn: async () =>
      (await apiFetch<{ data: CostBoard }>(`/api/cost/board${qs({ week: week ?? undefined })}`)).data,
    staleTime: 30_000,
  })
}

export function useHoursWeek(week: string | null, employeeId?: string) {
  return useQuery({
    queryKey: ["cost-hours", week, employeeId ?? "me"] as const,
    queryFn: async () =>
      (await apiFetch<{ data: HoursWeek }>(`/api/cost/hours${qs({ week: week ?? undefined, employeeId })}`))
        .data,
    staleTime: 15_000,
  })
}

/** Hours feed the board, so saving either one refreshes both. */
function invalidate(qc: ReturnType<typeof useQueryClient>) {
  return Promise.all([
    qc.invalidateQueries({ queryKey: ["cost-hours"] }),
    qc.invalidateQueries({ queryKey: ["cost-board"] }),
  ])
}

export function useSaveHours() {
  const qc = useQueryClient()
  return useMutation(
    mutationWithToast(qc, {
      mutationFn: (input: SaveHoursInput) => apiFetch("/api/cost/hours", json("PUT", input)),
      success: "Hours saved",
      onSuccess: () => invalidate(qc),
    }),
  )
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
