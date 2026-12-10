// Shapes the Voice Agent API returns (dates as ISO strings). Client-safe.

export type VoiceCallMode = "TEST" | "REAL"
export type VoiceCallStatus =
  | "DIALING"
  | "IN_PROGRESS"
  | "COMPLETED"
  | "NO_ANSWER"
  | "BUSY"
  | "FAILED"

export interface VoiceAgentSettings {
  /** False until the settings are first saved (the values are then the defaults). */
  saved: boolean
  enabled: boolean
  agentName: string | null
  brandName: string | null
  /** "sarvam", "elevenlabs" or "cartesia". */
  ttsProvider: string
  /** A Sarvam voice name, or an ElevenLabs or Cartesia voice id. */
  voice: string
  language: string
  discloseAi: boolean
  callWindowStart: string
  callWindowEnd: string
  callDays: number[]
  maxCallMinutes: number
  ringTimeoutSecs: number
  maxRealAttempts: number
  testNumbers: string[]
  realCallsArmed: boolean
  updatedAt: string | null
}

export interface VoiceScript {
  id: string
  name: string
  purpose: string
  language: string | null
  ttsProvider: string | null
  voice: string | null
  openingLine: string | null
  body: string
  outcomes: string[]
  takeMessages: boolean
  realAllowed: boolean
  isActive: boolean
  updatedAt: string
  callCount: number
}

export interface VoiceContact {
  id: string
  name: string
  phone: string
  tags: string[]
  notes: string | null
  /** What the agent may use on a call, e.g. their cart. */
  context: string | null
  doNotCall: boolean
  doNotCallAt: string | null
  createdAt: string
  lastCall: { status: VoiceCallStatus; outcome: string | null; createdAt: string } | null
}

export interface VoiceCallRow {
  id: string
  name: string
  phone: string
  mode: VoiceCallMode
  status: VoiceCallStatus
  outcome: string | null
  summary: string | null
  durationSec: number | null
  scriptName: string
  scriptId: string | null
  contactId: string | null
  error: string | null
  createdAt: string
  placedBy: { firstName: string; lastName: string } | null
}

export interface VoiceCallDetail extends VoiceCallRow {
  context: string | null
  message: string | null
  transcript: string | null
  connectedAt: string | null
  endedAt: string | null
}

export interface VoiceServiceStatus {
  /** VOICE_AGENT_URL and VOICE_AGENT_API_KEY are set on the server. */
  configured: boolean
  reachable: boolean
  /** The service can dial (Plivo set up), or it is in dry-run mode. */
  canDial: boolean
  dryRun: boolean
  callerNumber: string | null
  /** Where DNMS reaches the service (VOICE_AGENT_URL), e.g. http://localhost:7862. */
  agentUrl: string | null
  /** The service runs on this machine (local development: ngrok gives Plivo its public link). */
  local: boolean
  /** The public link Plivo calls (the ngrok URL locally), and whether it answers. */
  publicUrl: string | null
  publicUrlOk: boolean | null
  /** Whether each voice provider is usable on the service: ok | missing (no key) | invalid. */
  ttsProviders: Record<string, "ok" | "missing" | "invalid">
  error: string | null
}

/** A voice the agent can speak with (ElevenLabs or Cartesia: from their accounts). */
export interface ProviderVoice {
  id: string
  name: string
  category: string | null
  gender: string | null
  accent: string | null
  age: string | null
  description: string | null
  previewUrl: string | null
}

export interface VoiceAgentStats {
  callsThisMonth: number
  connectedThisMonth: number
  avgDurationSec: number
  outcomes: { outcome: string; count: number }[]
}

export interface VoiceAgentOverview {
  projectName: string
  settings: VoiceAgentSettings
  scripts: VoiceScript[]
  contacts: VoiceContact[]
  contactCount: number
  doNotCallCount: number
  calls: VoiceCallRow[]
  stats: VoiceAgentStats
  service: VoiceServiceStatus
}

export interface PlaceCallResult {
  status: "dialing" | "refused" | "failed"
  callId?: string
  reason?: string
  message?: string
}
