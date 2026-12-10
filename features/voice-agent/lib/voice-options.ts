// What the Voice Agent tab offers: voices, languages, script purposes and outcomes. Client-safe.

/** Sarvam bulbul:v3 voices. */
export const VOICES = [
  { value: "priya", label: "Priya", gender: "Female" },
  { value: "neha", label: "Neha", gender: "Female" },
  { value: "pooja", label: "Pooja", gender: "Female" },
  { value: "simran", label: "Simran", gender: "Female" },
  { value: "kavya", label: "Kavya", gender: "Female" },
  { value: "ishita", label: "Ishita", gender: "Female" },
  { value: "shreya", label: "Shreya", gender: "Female" },
  { value: "roopa", label: "Roopa", gender: "Female" },
  { value: "amit", label: "Amit", gender: "Male" },
  { value: "rahul", label: "Rahul", gender: "Male" },
  { value: "rohan", label: "Rohan", gender: "Male" },
  { value: "dev", label: "Dev", gender: "Male" },
] as const

/** Languages Sarvam listens and speaks in. */
export const LANGUAGES = [
  { value: "en-IN", label: "English (India)", name: "English" },
  { value: "hi-IN", label: "Hindi / Hinglish", name: "Hindi" },
  { value: "bn-IN", label: "Bengali", name: "Bengali" },
  { value: "gu-IN", label: "Gujarati", name: "Gujarati" },
  { value: "kn-IN", label: "Kannada", name: "Kannada" },
  { value: "ml-IN", label: "Malayalam", name: "Malayalam" },
  { value: "mr-IN", label: "Marathi", name: "Marathi" },
  { value: "od-IN", label: "Odia", name: "Odia" },
  { value: "pa-IN", label: "Punjabi", name: "Punjabi" },
  { value: "ta-IN", label: "Tamil", name: "Tamil" },
  { value: "te-IN", label: "Telugu", name: "Telugu" },
] as const

export const DAYS = [
  { value: 1, label: "Mon" },
  { value: 2, label: "Tue" },
  { value: 3, label: "Wed" },
  { value: 4, label: "Thu" },
  { value: 5, label: "Fri" },
  { value: 6, label: "Sat" },
  { value: 0, label: "Sun" },
] as const

/** Who speaks the agent's words. Listening is always Sarvam. */
export const TTS_PROVIDERS = [
  { value: "sarvam", label: "Sarvam (bulbul v3)" },
  { value: "elevenlabs", label: "ElevenLabs (v4 Turbo)" },
  { value: "cartesia", label: "Cartesia (Sonic, testing)" },
] as const
export type TtsProvider = (typeof TTS_PROVIDERS)[number]["value"]
export const TTS_PROVIDER_VALUES = [
  "sarvam",
  "elevenlabs",
  "cartesia",
] as const satisfies readonly [TtsProvider, ...TtsProvider[]]

/** Providers whose voices come from their own account (listed through the voice agent service),
 * and the voice agent env var that holds each one's key. */
export const KEYED_PROVIDERS: Record<string, string> = {
  elevenlabs: "ELEVENLABS_API_KEY",
  cartesia: "CARTESIA_API_KEY",
}

export function hasListedVoices(provider: string): boolean {
  return Object.hasOwn(KEYED_PROVIDERS, provider)
}

export function isTtsProvider(v: unknown): v is TtsProvider {
  return typeof v === "string" && TTS_PROVIDERS.some((p) => p.value === v)
}

export function providerLabel(v: string | null | undefined): string {
  return TTS_PROVIDERS.find((p) => p.value === v)?.label ?? v ?? ""
}

/** The provider's short name, e.g. "Cartesia". */
export function providerName(v: string): string {
  return providerLabel(v).replace(/\s*\(.*\)$/, "")
}

/** A Sarvam voice name. */
export function isVoice(v: unknown): v is string {
  return typeof v === "string" && VOICES.some((x) => x.value === v)
}

/** ElevenLabs voice ids are short opaque strings, e.g. "21m00Tcm4TlvDq8ikWAM". */
export function isElevenLabsVoiceId(v: unknown): v is string {
  return typeof v === "string" && /^[A-Za-z0-9_-]{8,60}$/.test(v)
}

/** Cartesia voice ids are UUIDs, e.g. "a0e99841-438c-4a64-b679-ae501e7d6091". */
export function isCartesiaVoiceId(v: unknown): v is string {
  return (
    typeof v === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)
  )
}

/** Whether `voice` is a voice the provider can speak with. */
export function voiceFitsProvider(provider: string, voice: string): boolean {
  if (provider === "elevenlabs") return isElevenLabsVoiceId(voice)
  if (provider === "cartesia") return isCartesiaVoiceId(voice)
  return isVoice(voice)
}

/**
 * Who speaks on a call: the script's own provider and voice when it sets one, else the agent's.
 * (A script voice without a provider is an older Sarvam choice, used only while the agent is on
 * Sarvam too.)
 */
export function callVoice(
  agent: { ttsProvider: string; voice: string },
  script: { ttsProvider: string | null; voice: string | null },
): { ttsProvider: string; voice: string } {
  if (script.ttsProvider && script.voice) {
    return { ttsProvider: script.ttsProvider, voice: script.voice }
  }
  if (script.voice && agent.ttsProvider === "sarvam" && isVoice(script.voice)) {
    return { ttsProvider: "sarvam", voice: script.voice }
  }
  return { ttsProvider: agent.ttsProvider, voice: agent.voice }
}

export function isLanguage(v: unknown): v is string {
  return typeof v === "string" && LANGUAGES.some((x) => x.value === v)
}

export function voiceLabel(v: string | null | undefined): string {
  const voice = VOICES.find((x) => x.value === v)
  return voice ? `${voice.label} (${voice.gender.toLowerCase()})` : (v ?? "")
}

export function languageLabel(v: string | null | undefined): string {
  return LANGUAGES.find((x) => x.value === v)?.label ?? v ?? ""
}

/** Every call can end one of these ways, whatever the script. */
export const STANDARD_OUTCOMES = [
  { value: "callback_later", help: "busy, or asked to be called another time" },
  { value: "do_not_call", help: "asked not to be called again (never called again)" },
  { value: "wrong_person", help: "someone else answered, or the wrong number" },
  { value: "voicemail", help: "an answering machine or automated message" },
] as const

export const PURPOSES = {
  SALES: {
    label: "Sales offer",
    outcomes: ["interested", "agreed", "not_interested"],
    body: `## Who you are
- Your name and company are in the agent settings.

## Why you're calling
They enquired about our product, and you are calling to tell them about it.

## The product
(What it is, the price, and the one or two things that matter most.)

## The offer
(Any discount or deal, and until when. Leave this out if there is none.)

## When they say yes
Say: "Great, our team will contact you soon with the next steps."

## Don't
- Don't promise delivery dates, warranty or anything not written here.`,
  },
  FOLLOW_UP: {
    label: "Lead follow-up",
    outcomes: ["interested", "needs_info", "not_interested"],
    body: `## Why you're calling
They filled in our enquiry form. Find out what they need and whether they'd like the team to get in touch.

## Ask
1. What they were looking for.
2. When would suit them for a call from the team.

## What we offer
(The services, in two or three plain lines.)`,
  },
  FEEDBACK: {
    label: "Feedback call",
    outcomes: ["positive", "neutral", "negative"],
    body: `## Why you're calling
They recently bought from us. Ask how it went, in a friendly way, in under two minutes.

## Ask
1. How happy they are with it, on a scale of 1 to 5.
2. One thing we could do better.

## If they had a problem
Say sorry, ask what happened, and say the team will call them back about it.`,
  },
  REMINDER: {
    label: "Reminder",
    outcomes: ["confirmed", "rescheduled", "cancelled"],
    body: `## Why you're calling
To remind them about their appointment and confirm they're coming.

## The appointment
(What it is, the date, time and place.)

## If they can't make it
Ask what day and time suits them better, and say the team will confirm.`,
  },
  CUSTOM: {
    label: "Custom",
    outcomes: ["done", "not_done"],
    body: `## Why you're calling
(In two or three sentences.)

## What to say and ask
1.
2.

## Facts you may use
- `,
  },
} as const

export type Purpose = keyof typeof PURPOSES
export const PURPOSE_KEYS = Object.keys(PURPOSES) as Purpose[]

export function isPurpose(v: unknown): v is Purpose {
  return typeof v === "string" && v in PURPOSES
}

/** "Not Interested!" -> "not_interested". Empty when nothing usable is left. */
export function normaliseOutcome(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40)
}

/** A script's own outcomes, cleaned, without duplicates or the standard ones. */
export function scriptOutcomes(raw: readonly string[]): string[] {
  const standard = new Set<string>(STANDARD_OUTCOMES.map((o) => o.value))
  return [...new Set(raw.map(normaliseOutcome))].filter((o) => o && !standard.has(o)).slice(0, 12)
}

/** Everything a call on this script can end with: its own outcomes first, then the standard ones. */
export function allOutcomes(raw: readonly string[]): string[] {
  return [...scriptOutcomes(raw), ...STANDARD_OUTCOMES.map((o) => o.value)]
}

export function outcomeLabel(outcome: string | null | undefined): string {
  if (!outcome) return ""
  return outcome.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase())
}

/**
 * '98765 43210', '098765-43210', '+91 98765 43210', '0091…' -> '+919876543210'.
 * Other countries need their + code. Null if it isn't a phone number.
 */
export function normalisePhone(raw: string | null | undefined): string | null {
  if (!raw) return null
  let digits = raw.replace(/[\s\-().]/g, "")
  if (digits.startsWith("00")) digits = "+" + digits.slice(2)
  if (/^0?[6-9]\d{9}$/.test(digits)) digits = "+91" + digits.slice(-10)
  if (/^91[6-9]\d{9}$/.test(digits)) digits = "+" + digits
  return /^\+[1-9]\d{7,14}$/.test(digits) ? digits : null
}

/** +919876543210 -> +91 98765 43210, for display. */
export function formatPhone(e164: string): string {
  const m = /^\+91(\d{5})(\d{5})$/.exec(e164)
  return m ? `+91 ${m[1]} ${m[2]}` : e164
}
