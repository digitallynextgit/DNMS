// HTTP client for the voice agent service (a Python/Pipecat app on Plivo, outside this repo's
// Next.js server). DNMS runs every safety check before it asks the service to dial.
//
// Contract:
//   GET  {VOICE_AGENT_URL}/health          -> { ok, plivo, dryRun?, fromNumber? }
//   POST {VOICE_AGENT_URL}/calls           (Authorization: Bearer VOICE_AGENT_API_KEY)
//        { to, name, mode, language, ttsProvider, voice, instruction, outcomes, takeMessages,
//          ringTimeoutSecs, timeLimitSecs, resultUrl, resultToken }
//        -> { status: "dialing", ref } | { status: "skipped"|"failed", reason?, error? }
//   The service then POSTs the result to resultUrl (same Bearer key):
//        { token, ref, status: in_progress|completed|no_answer|busy|failed, outcome, summary,
//          message, transcript, durationSec, error }

import "server-only"

import type { ProviderVoice, VoiceServiceStatus } from "../types"

const HEALTH_TIMEOUT_MS = 4000
const DIAL_TIMEOUT_MS = 15000

function serviceUrl(): string | null {
  const url = (process.env.VOICE_AGENT_URL ?? "").trim().replace(/\/+$/, "")
  return url || null
}

function serviceKey(): string | null {
  return (process.env.VOICE_AGENT_API_KEY ?? "").trim() || null
}

export function serviceConfigured(): boolean {
  return !!serviceUrl() && !!serviceKey()
}

/** The shared key the service sends back with results. */
export function expectedServiceKey(): string | null {
  return serviceKey()
}

/** Where the service posts a call's result. */
export function resultUrl(callId: string): string {
  const base = (
    process.env.VOICE_AGENT_RESULT_BASE_URL ||
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.NEXTAUTH_URL ||
    "https://dnms.digitallynext.com"
  ).replace(/\/+$/, "")
  return `${base}/api/voice-agent/hook/${callId}`
}

export async function serviceStatus(): Promise<VoiceServiceStatus> {
  const url = serviceUrl()
  const status: VoiceServiceStatus = {
    configured: serviceConfigured(),
    reachable: false,
    canDial: false,
    dryRun: false,
    callerNumber: null,
    agentUrl: url,
    // Narrowed below once the service says which public link Plivo uses.
    local: !!url && /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/i.test(url),
    publicUrl: null,
    publicUrlOk: null,
    ttsProviders: {},
    error: null,
  }
  if (!url) return status
  try {
    const res = await fetch(`${url}/health`, {
      signal: AbortSignal.timeout(HEALTH_TIMEOUT_MS),
      cache: "no-store",
    })
    const body = (await res.json().catch(() => ({}))) as Record<string, unknown>
    // Keys the service found rejected (e.g. a revoked Anthropic key): calls would connect silent.
    const problems = Array.isArray(body.problems)
      ? body.problems.filter((p): p is string => typeof p === "string")
      : []
    status.reachable = res.ok
    status.dryRun = body.dryRun === true
    status.canDial = res.ok && (body.plivo === true || status.dryRun) && problems.length === 0
    status.callerNumber = typeof body.fromNumber === "string" ? body.fromNumber : null
    status.publicUrl = typeof body.publicUrl === "string" ? body.publicUrl : null
    status.publicUrlOk = typeof body.publicUrlOk === "boolean" ? body.publicUrlOk : null
    if (body.ttsProviders && typeof body.ttsProviders === "object") {
      for (const [name, state] of Object.entries(body.ttsProviders as Record<string, unknown>)) {
        if (state === "ok" || state === "missing" || state === "invalid") {
          status.ttsProviders[name] = state
        }
      }
    }
    // On the VPS the service is on 127.0.0.1 too, but Plivo reaches it through the site's own
    // domain; "local" (your PC) means an ngrok link, or none yet.
    status.local = status.local && (!status.publicUrl || /ngrok/i.test(status.publicUrl))
    if (!res.ok) status.error = `The service answered HTTP ${res.status}`
    else if (problems.length) status.error = problems.join("; ")
  } catch (e) {
    status.error =
      e instanceof Error && e.name === "TimeoutError"
        ? "The service didn't answer in time"
        : "The service can't be reached"
  }
  return status
}

export interface DialRequest {
  to: string
  name: string
  mode: "test" | "real"
  language: string
  /** Who speaks: "sarvam", "elevenlabs" or "cartesia"; `voice` is that provider's voice. */
  ttsProvider: string
  voice: string
  instruction: string
  outcomes: string[]
  takeMessages: boolean
  ringTimeoutSecs: number
  timeLimitSecs: number
  resultUrl: string
  resultToken: string
}

export type DialResult = { ok: true; ref: string | null } | { ok: false; error: string }

/** The voices the service can speak with for a provider (ElevenLabs or Cartesia). */
export async function providerVoices(
  provider: string,
): Promise<{ voices: ProviderVoice[]; error: string | null }> {
  const url = serviceUrl()
  const key = serviceKey()
  if (!url || !key) return { voices: [], error: "The voice agent service isn't configured" }
  try {
    const res = await fetch(`${url}/voices?provider=${encodeURIComponent(provider)}`, {
      headers: { Authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(DIAL_TIMEOUT_MS),
      cache: "no-store",
    })
    const body = (await res.json().catch(() => ({}))) as {
      voices?: ProviderVoice[]
      error?: string
      detail?: string
    }
    if (!res.ok)
      return { voices: [], error: body.detail ?? `The service answered HTTP ${res.status}` }
    return { voices: Array.isArray(body.voices) ? body.voices : [], error: body.error ?? null }
  } catch {
    return { voices: [], error: "The voice agent service can't be reached" }
  }
}

export async function dial(request: DialRequest): Promise<DialResult> {
  const url = serviceUrl()
  const key = serviceKey()
  if (!url || !key) return { ok: false, error: "The voice agent service isn't configured" }
  try {
    const res = await fetch(`${url}/calls`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify(request),
      signal: AbortSignal.timeout(DIAL_TIMEOUT_MS),
      cache: "no-store",
    })
    const body = (await res.json().catch(() => ({}))) as Record<string, unknown>
    if (res.ok && body.status === "dialing") {
      return { ok: true, ref: typeof body.ref === "string" ? body.ref : null }
    }
    const why =
      (typeof body.error === "string" && body.error) ||
      (typeof body.reason === "string" && body.reason) ||
      (typeof body.detail === "string" && body.detail) ||
      `HTTP ${res.status}`
    return { ok: false, error: `The voice agent didn't place the call: ${why}` }
  } catch (e) {
    return {
      ok: false,
      error:
        e instanceof Error && e.name === "TimeoutError"
          ? "The voice agent service didn't answer in time"
          : "The voice agent service can't be reached",
    }
  }
}
