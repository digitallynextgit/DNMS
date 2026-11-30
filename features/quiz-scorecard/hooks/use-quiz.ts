"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { apiFetch } from "@/lib/api-fetch"
import { mutationWithToast } from "@/lib/query/mutation-with-toast"
import type { QuizColumnsResponse, QuizScorecardResponse } from "../types"

const json = (method: string, body?: unknown): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json" },
  ...(body === undefined ? {} : { body: JSON.stringify(body) }),
})

const cardKey = (employeeId: string) => ["quiz-scorecard", employeeId] as const

export function useQuizScorecard(employeeId: string) {
  return useQuery({
    queryKey: cardKey(employeeId),
    queryFn: async () =>
      (
        await apiFetch<{ data: QuizScorecardResponse }>(
          `/api/quiz-scorecards?employeeId=${encodeURIComponent(employeeId)}`,
        )
      ).data,
    enabled: Boolean(employeeId),
    staleTime: 30_000,
  })
}

export function useAddQuizRound(employeeId: string) {
  const qc = useQueryClient()
  return useMutation(
    mutationWithToast(qc, {
      mutationFn: (input: { startDate: string; endDate: string }) =>
        apiFetch("/api/quiz-scorecards", json("POST", { employeeId, ...input })),
      success: "Round added",
      onSuccess: () => qc.invalidateQueries({ queryKey: cardKey(employeeId) }),
    }),
  )
}

export function useScoreQuizRound(employeeId: string) {
  const qc = useQueryClient()
  return useMutation(
    mutationWithToast(qc, {
      mutationFn: ({
        roundId,
        ...body
      }: {
        roundId: string
        /** "2026-12-03": the day the scores are for. */
        day?: string
        scores?: Record<string, number | null>
        note?: string | null
      }) => apiFetch(`/api/quiz-scorecards/rounds/${roundId}`, json("PATCH", body)),
      success: "Saved",
      onSuccess: () => qc.invalidateQueries({ queryKey: cardKey(employeeId) }),
    }),
  )
}

export function useRemoveQuizRound(employeeId: string) {
  const qc = useQueryClient()
  return useMutation(
    mutationWithToast(qc, {
      mutationFn: (roundId: string) =>
        apiFetch(`/api/quiz-scorecards/rounds/${roundId}`, json("DELETE")),
      success: "Round removed",
      onSuccess: () => qc.invalidateQueries({ queryKey: cardKey(employeeId) }),
    }),
  )
}

type ColumnEdit = { key: string | null; label: string; isActive: boolean }

/** One round's own columns - this person's card only. */
export function useSetRoundColumns(employeeId: string) {
  const qc = useQueryClient()
  return useMutation(
    mutationWithToast(qc, {
      mutationFn: ({ roundId, items }: { roundId: string; items: ColumnEdit[] }) =>
        apiFetch(`/api/quiz-scorecards/rounds/${roundId}/columns`, json("PUT", { items })),
      success: "Columns saved",
      onSuccess: () => qc.invalidateQueries({ queryKey: cardKey(employeeId) }),
    }),
  )
}

/** The company default for rounds added from now on. */
export function useQuizColumns(enabled = true) {
  return useQuery({
    queryKey: ["quiz-columns"] as const,
    queryFn: async () =>
      (await apiFetch<{ data: QuizColumnsResponse }>("/api/quiz-scorecards/columns")).data,
    enabled,
    staleTime: 60_000,
  })
}

export function useSetQuizColumns(employeeId?: string) {
  const qc = useQueryClient()
  return useMutation(
    mutationWithToast(qc, {
      mutationFn: (items: ColumnEdit[]) =>
        apiFetch("/api/quiz-scorecards/columns", json("PUT", { items })),
      success: "Default columns saved",
      onSuccess: () => {
        void qc.invalidateQueries({ queryKey: ["quiz-columns"] })
        if (employeeId) void qc.invalidateQueries({ queryKey: cardKey(employeeId) })
      },
    }),
  )
}
