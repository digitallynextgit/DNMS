// A project's voice agent before anyone saves its settings. Client-safe.

import type { VoiceAgentSettings } from "../types"

export const DEFAULT_VOICE_AGENT: VoiceAgentSettings = {
  saved: false,
  enabled: false,
  agentName: null,
  brandName: null,
  ttsProvider: "sarvam",
  voice: "priya",
  language: "en-IN",
  discloseAi: true,
  callWindowStart: "10:00",
  callWindowEnd: "19:00",
  callDays: [1, 2, 3, 4, 5, 6],
  maxCallMinutes: 8,
  ringTimeoutSecs: 30,
  maxRealAttempts: 2,
  testNumbers: [],
  realCallsArmed: false,
  updatedAt: null,
}

/** A call still ringing or talking after this long gets no result any more: it is marked failed. */
export const STALE_CALL_GRACE_MIN = 10
