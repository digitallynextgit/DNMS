"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { apiFetch } from "@/lib/api-fetch"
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

export function useCostBoard(week: string | null) {
  return useQuery({
    queryKey: ["cost-board", week] as const,
    queryFn: async () =>
      (await apiFetch<{ data: CostBoard }>(`/api/cost/board${qs({ week: week ?? undefined })}`)).data,
    staleTime: 30_000,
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
