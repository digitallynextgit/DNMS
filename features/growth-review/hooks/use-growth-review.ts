"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"

import { apiFetch } from "@/lib/api-fetch"
import type { GrowthPeriod, GrowthReviewView } from "../types"

export const growthReviewKey = (projectId: string) => ["growth-review", projectId] as const

export function useGrowthReview(projectId: string) {
  return useQuery({
    queryKey: growthReviewKey(projectId),
    enabled: !!projectId,
    queryFn: async () =>
      (await apiFetch<{ data: GrowthReviewView }>(`/api/projects/${projectId}/growth-review`)).data,
  })
}

/** The two periods, or (managers) which metrics the project uses. */
export function useUpdateGrowthReview(projectId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (patch: {
      previous?: GrowthPeriod | null
      current?: GrowthPeriod | null
      metricKeys?: string[]
    }) =>
      (
        await apiFetch<{ data: GrowthReviewView }>(`/api/projects/${projectId}/growth-review`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(patch),
        })
      ).data,
    onSuccess: (data) => qc.setQueryData(growthReviewKey(projectId), data),
    onError: (e) => toast.error(e instanceof Error ? e.message : "Couldn't save"),
  })
}

/**
 * One metric's numbers. The sheet keeps what was typed; on success the cache takes the saved
 * value so a refetch never flashes an older one.
 */
export function useSaveGrowthValue(projectId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ key, ...patch }: { key: string; previous?: string; current?: string }) =>
      (
        await apiFetch<{ data: { key: string; previous: string; current: string } }>(
          `/api/projects/${projectId}/growth-review/values/${encodeURIComponent(key)}`,
          {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(patch),
          },
        )
      ).data,
    onSuccess: (saved) =>
      qc.setQueryData<GrowthReviewView>(growthReviewKey(projectId), (old) =>
        old
          ? {
              ...old,
              rows: old.rows.map((r) =>
                r.key === saved.key
                  ? { ...r, previous: saved.previous, current: saved.current }
                  : r,
              ),
            }
          : old,
      ),
  })
}
