"use client"

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { apiFetch } from "@/lib/api-fetch"
import { mutationWithToast } from "@/lib/query/mutation-with-toast"
import type { CreateMetricInput, MetricSelectionInput } from "../schemas/metrics.schema"
import type { MetricsBoard } from "../types"

const base = (projectId: string) => `/api/projects/${projectId}/metrics`
const boardsKey = (projectId: string) => ["project-metrics", projectId] as const
const json = (method: string, body?: unknown): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json" },
  ...(body === undefined ? {} : { body: JSON.stringify(body) }),
})

/** `week` null = this week; `compare` = how many weeks back the comparison column looks. */
export function useMetricsBoard(projectId: string, week: string | null, compare: number) {
  return useQuery({
    queryKey: [...boardsKey(projectId), week, compare] as const,
    queryFn: async () => {
      const qs = new URLSearchParams()
      if (week) qs.set("week", week)
      if (compare !== 1) qs.set("compare", String(compare))
      const q = qs.toString()
      return (await apiFetch<{ data: MetricsBoard }>(`${base(projectId)}${q ? `?${q}` : ""}`)).data
    },
    enabled: Boolean(projectId),
    staleTime: 30_000,
    // Stepping weeks keeps the sheet on screen (dimmed, boxes locked) instead of a skeleton.
    placeholderData: keepPreviousData,
  })
}

/** Every week's view shares the same rows, so a change to the list refreshes them all. */
function invalidate(qc: ReturnType<typeof useQueryClient>, projectId: string) {
  return qc.invalidateQueries({ queryKey: boardsKey(projectId) })
}

/**
 * One box: a metric's number for one week. Saved quietly (the sheet shows its own status), and
 * written into every loaded view that shows that week, so no refetch flashes an older number.
 */
export function useSaveMetricValue(projectId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: { metricId: string; weekStart: string; value: number | null }) =>
      apiFetch(
        `${base(projectId)}/entries`,
        json("PUT", {
          weekStart: input.weekStart,
          values: [{ metricId: input.metricId, value: input.value }],
        }),
      ),
    onSuccess: (_data, input) =>
      qc.setQueriesData<MetricsBoard>({ queryKey: boardsKey(projectId) }, (old) => {
        if (!old) return old
        const isCurrent = old.weekStart === input.weekStart
        const isPrevious = old.compareWeek === input.weekStart
        if (!isCurrent && !isPrevious) return old
        return {
          ...old,
          metrics: old.metrics.map((m) =>
            m.id === input.metricId
              ? {
                  ...m,
                  ...(isCurrent ? { current: input.value } : {}),
                  ...(isPrevious ? { previous: input.value } : {}),
                }
              : m,
          ),
        }
      }),
  })
}

export function useCreateMetric(projectId: string) {
  const qc = useQueryClient()
  return useMutation(
    mutationWithToast(qc, {
      mutationFn: (input: CreateMetricInput) => apiFetch(base(projectId), json("POST", input)),
      success: "Metric added",
      onSuccess: () => invalidate(qc, projectId),
    }),
  )
}

export function useSetActiveMetrics(projectId: string) {
  const qc = useQueryClient()
  return useMutation(
    mutationWithToast(qc, {
      mutationFn: (input: MetricSelectionInput) => apiFetch(base(projectId), json("PATCH", input)),
      success: "Metrics updated",
      onSuccess: () => invalidate(qc, projectId),
    }),
  )
}
