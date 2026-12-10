"use client"

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { apiFetch } from "@/lib/api-fetch"
import { mutationWithToast } from "@/lib/query/mutation-with-toast"

import { hasListedVoices } from "../lib/voice-options"
import type {
  PlaceCallResult,
  ProviderVoice,
  VoiceAgentOverview,
  VoiceAgentSettings,
  VoiceCallDetail,
  VoiceCallRow,
} from "../types"
import type {
  PlaceCallInput,
  VoiceAgentSettingsInput,
  VoiceContactBulkInput,
  VoiceContactInput,
  VoiceContactUpdateInput,
  VoiceScriptInput,
} from "../schemas/voice-agent.schema"

type Envelope<T> = { success: true; data: T }

const base = (projectRef: string) => `/api/projects/${projectRef}/voice-agent`
export const voiceAgentKey = (projectRef: string) => ["voice-agent", projectRef] as const

function json(method: string, body: unknown): RequestInit {
  return { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }
}

/** The whole tab. Polls fast while a call is ringing or talking, so its result shows up. */
export function useVoiceAgent(projectRef: string) {
  return useQuery({
    queryKey: voiceAgentKey(projectRef),
    queryFn: async () => (await apiFetch<Envelope<VoiceAgentOverview>>(base(projectRef))).data,
    refetchInterval: (q) =>
      (q.state.data?.calls ?? []).some((c) => c.status === "DIALING" || c.status === "IN_PROGRESS")
        ? 4_000
        : 60_000,
    refetchIntervalInBackground: true,
  })
}

export function useVoiceCalls(
  projectRef: string,
  page: number,
  filters: { status?: string; mode?: string },
  enabled: boolean,
) {
  const q = new URLSearchParams({ page: String(page) })
  if (filters.status) q.set("status", filters.status)
  if (filters.mode) q.set("mode", filters.mode)
  return useQuery({
    queryKey: [...voiceAgentKey(projectRef), "calls", page, filters],
    queryFn: async () =>
      (
        await apiFetch<
          Envelope<{
            data: VoiceCallRow[]
            pagination: { page: number; limit: number; total: number; totalPages: number }
          }>
        >(`${base(projectRef)}/calls?${q.toString()}`)
      ).data,
    enabled,
    placeholderData: keepPreviousData,
  })
}

/** The account's ElevenLabs or Cartesia voices (via the voice agent service), for the pickers. */
export function useProviderVoices(projectRef: string, provider: string, enabled: boolean) {
  return useQuery({
    queryKey: [...voiceAgentKey(projectRef), "voices", provider],
    queryFn: async () =>
      (
        await apiFetch<Envelope<{ voices: ProviderVoice[]; error: string | null }>>(
          `${base(projectRef)}/voices?provider=${encodeURIComponent(provider)}`,
        )
      ).data,
    enabled: enabled && hasListedVoices(provider),
    staleTime: 10 * 60_000,
  })
}

export function useVoiceCall(projectRef: string, callId: string | null) {
  return useQuery({
    queryKey: [...voiceAgentKey(projectRef), "call", callId],
    queryFn: async () =>
      (await apiFetch<Envelope<VoiceCallDetail>>(`${base(projectRef)}/calls/${callId}`)).data,
    enabled: !!callId,
    refetchInterval: (q) =>
      q.state.data?.status === "DIALING" || q.state.data?.status === "IN_PROGRESS" ? 4_000 : false,
  })
}

export function useSaveVoiceSettings(projectRef: string) {
  const qc = useQueryClient()
  return useMutation(
    mutationWithToast(qc, {
      mutationFn: async (input: VoiceAgentSettingsInput) =>
        (await apiFetch<Envelope<VoiceAgentSettings>>(base(projectRef), json("PUT", input))).data,
      invalidate: [voiceAgentKey(projectRef)],
      success: "Voice agent settings saved",
    }),
  )
}

export function useSaveVoiceScript(projectRef: string) {
  const qc = useQueryClient()
  return useMutation(
    mutationWithToast(qc, {
      mutationFn: ({ id, input }: { id: string | null; input: VoiceScriptInput }) =>
        apiFetch(
          id ? `${base(projectRef)}/scripts/${id}` : `${base(projectRef)}/scripts`,
          json(id ? "PUT" : "POST", input),
        ),
      invalidate: [voiceAgentKey(projectRef)],
      success: (_d, v) => (v.id ? "Script saved" : "Script added"),
    }),
  )
}

export function useDeleteVoiceScript(projectRef: string) {
  const qc = useQueryClient()
  return useMutation(
    mutationWithToast(qc, {
      mutationFn: (id: string) =>
        apiFetch(`${base(projectRef)}/scripts/${id}`, { method: "DELETE" }),
      invalidate: [voiceAgentKey(projectRef)],
      success: "Script deleted",
    }),
  )
}

export function useAddVoiceContact(projectRef: string) {
  const qc = useQueryClient()
  return useMutation(
    mutationWithToast(qc, {
      mutationFn: (input: VoiceContactInput) =>
        apiFetch(`${base(projectRef)}/contacts`, json("POST", input)),
      invalidate: [voiceAgentKey(projectRef)],
      success: "Contact added",
    }),
  )
}

export function useBulkAddVoiceContacts(projectRef: string) {
  const qc = useQueryClient()
  return useMutation(
    mutationWithToast(qc, {
      mutationFn: async (input: VoiceContactBulkInput) =>
        (
          await apiFetch<
            Envelope<{
              added: number
              alreadyThere: number
              problems: { line: number; text: string; problem: string }[]
              problemCount: number
            }>
          >(`${base(projectRef)}/contacts/bulk`, json("POST", input))
        ).data,
      invalidate: [voiceAgentKey(projectRef)],
      success: (d) =>
        `${d.added} added` +
        (d.alreadyThere ? `, ${d.alreadyThere} already there` : "") +
        (d.problemCount ? `, ${d.problemCount} lines skipped` : ""),
    }),
  )
}

export function useUpdateVoiceContact(projectRef: string) {
  const qc = useQueryClient()
  return useMutation(
    mutationWithToast(qc, {
      mutationFn: ({ id, input }: { id: string; input: VoiceContactUpdateInput }) =>
        apiFetch(`${base(projectRef)}/contacts/${id}`, json("PATCH", input)),
      invalidate: [voiceAgentKey(projectRef)],
      success: (_d, v) =>
        v.input.doNotCall === true
          ? "Marked do not call"
          : v.input.doNotCall === false
            ? "Callable again"
            : "Contact saved",
    }),
  )
}

export function useDeleteVoiceContact(projectRef: string) {
  const qc = useQueryClient()
  return useMutation(
    mutationWithToast(qc, {
      mutationFn: (id: string) =>
        apiFetch(`${base(projectRef)}/contacts/${id}`, { method: "DELETE" }),
      invalidate: [voiceAgentKey(projectRef)],
      success: "Contact removed",
    }),
  )
}

/** Resolves with the server's answer; a refusal is not an error (the dialog shows the reason). */
export function usePlaceVoiceCall(projectRef: string) {
  const qc = useQueryClient()
  return useMutation(
    mutationWithToast(qc, {
      mutationFn: async (input: PlaceCallInput) =>
        (
          await apiFetch<Envelope<PlaceCallResult>>(
            `${base(projectRef)}/calls`,
            json("POST", input),
          )
        ).data,
      invalidate: [voiceAgentKey(projectRef)],
    }),
  )
}
