"use client"

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { apiFetch } from "@/lib/api-fetch"
import type { DayRange } from "@/lib/day-range"
import type { CostBoard, FixedCostView, MyCost, ProjectEarnings } from "../types"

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

/** Their own By person card (My Project Cost). With no range: this week so far. */
export function useMyCost(range?: DayRange, enabled = true) {
  return useQuery({
    queryKey: ["cost-me", range?.from ?? null, range?.to ?? null] as const,
    queryFn: async () => (await apiFetch<{ data: MyCost }>(`/api/cost/me${qs({ ...range })}`)).data,
    enabled,
    staleTime: 30_000,
    refetchInterval: COST_REFRESH_MS,
    placeholderData: keepPreviousData,
  })
}

/**
 * Whether they have a salary structure: shows the My Project Cost link in the sidebar.
 * A light check (nothing priced), read rarely - HR adds a structure once.
 */
export function useHasSalaryStructure(enabled = true) {
  const q = useQuery({
    queryKey: ["cost-me", "has-salary"] as const,
    queryFn: async () =>
      (await apiFetch<{ data: { hasSalary: boolean } }>("/api/cost/me?summary=1")).data,
    enabled,
    staleTime: 10 * 60_000,
    refetchOnWindowFocus: false,
  })
  return q.data?.hasSalary === true
}

export function useFixedCost(month: string, enabled = true) {
  return useQuery({
    queryKey: ["fixed-cost", month] as const,
    queryFn: async () =>
      (await apiFetch<{ data: FixedCostView }>(`/api/cost/fixed${qs({ month })}`)).data,
    enabled,
    staleTime: 30_000,
    placeholderData: keepPreviousData,
  })
}

/** A project's earnings (its Overview). Only asked for by viewers who may see money. */
export function useProjectEarnings(projectId: string, enabled = true) {
  return useQuery({
    queryKey: ["project-earnings", projectId] as const,
    queryFn: async () =>
      (await apiFetch<{ data: ProjectEarnings }>(`/api/projects/${projectId}/earnings`)).data,
    enabled: enabled && !!projectId,
    staleTime: 60_000,
    retry: false,
  })
}

/** Set or clear a project's earnings; Project cost re-reads. */
export function useSaveProjectEarnings(projectId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (earnings: number | null) =>
      (
        await apiFetch<{ data: ProjectEarnings }>(`/api/projects/${projectId}/earnings`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ earnings }),
        })
      ).data,
    onSuccess: (view) => {
      qc.setQueryData(["project-earnings", projectId], view)
      void qc.invalidateQueries({ queryKey: ["cost-board"] })
      void qc.invalidateQueries({ queryKey: ["cost-me"] })
      toast.success(view.earnings === null ? "Earnings cleared" : "Earnings saved")
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Couldn't save the earnings"),
  })
}

export interface SaveFixedCost {
  month: string
  items: { name: string; amount: number }[]
  projectIds: string[]
}

/** Admins save a month's rows and active projects; every cost view re-reads. */
export function useSaveFixedCost() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (input: SaveFixedCost) =>
      (
        await apiFetch<{ data: FixedCostView }>("/api/cost/fixed", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(input),
        })
      ).data,
    onSuccess: (view) => {
      qc.setQueryData(["fixed-cost", view.month], view)
      void qc.invalidateQueries({ queryKey: ["fixed-cost"] })
      void qc.invalidateQueries({ queryKey: ["cost-board"] })
      void qc.invalidateQueries({ queryKey: ["cost-me"] })
      toast.success("Fixed cost saved")
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Couldn't save the fixed cost"),
  })
}
