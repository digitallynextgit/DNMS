import { z } from "zod"

import {
  isLanguage,
  isPurpose,
  isVoice,
  normalisePhone,
  TTS_PROVIDER_VALUES,
  voiceFitsProvider,
} from "../lib/voice-options"
import { parseClock } from "../lib/call-window"

const clock = z
  .string()
  .trim()
  .refine((v) => parseClock(v) !== null, "Use a time like 10:00")

const phone = z
  .string()
  .trim()
  .min(7, "Enter a phone number")
  .max(30)
  .refine((v) => normalisePhone(v) !== null, "Enter a valid phone number, e.g. 98765 43210")
  .transform((v) => normalisePhone(v)!)

export const voiceAgentSettingsSchema = z
  .object({
    enabled: z.boolean(),
    agentName: z.string().trim().max(40).nullable(),
    brandName: z.string().trim().max(80).nullable(),
    ttsProvider: z.enum(TTS_PROVIDER_VALUES).default("sarvam"),
    voice: z.string().trim().min(1, "Pick a voice").max(60),
    language: z.string().refine(isLanguage, "Pick a language"),
    discloseAi: z.boolean(),
    callWindowStart: clock,
    callWindowEnd: clock,
    callDays: z.array(z.number().int().min(0).max(6)).max(7),
    maxCallMinutes: z.number().int().min(1, "At least 1 minute").max(20, "At most 20 minutes"),
    ringTimeoutSecs: z.number().int().min(10).max(60),
    maxRealAttempts: z.number().int().min(1).max(5),
    testNumbers: z.array(phone).max(20, "At most 20 test numbers"),
    realCallsArmed: z.boolean(),
  })
  .refine((v) => parseClock(v.callWindowEnd)! > parseClock(v.callWindowStart)!, {
    message: "Calling hours must end after they start",
    path: ["callWindowEnd"],
  })
  .refine((v) => voiceFitsProvider(v.ttsProvider, v.voice), {
    message: "Pick a voice for this provider",
    path: ["voice"],
  })
export type VoiceAgentSettingsInput = z.input<typeof voiceAgentSettingsSchema>

export const voiceScriptSchema = z
  .object({
    name: z.string().trim().min(2, "Give the script a name").max(80),
    purpose: z.string().refine(isPurpose, "Pick a purpose"),
    language: z.string().refine(isLanguage, "Pick a language").nullable(),
    /** Null (with voice null, or a Sarvam voice for older scripts) = the agent's voice. */
    ttsProvider: z.enum(TTS_PROVIDER_VALUES).nullable().default(null),
    voice: z.string().trim().max(60).nullable(),
    openingLine: z.string().trim().max(400).nullable(),
    body: z
      .string()
      .trim()
      .min(20, "Write what the agent should say (at least a few lines)")
      .max(8000),
    outcomes: z.array(z.string().trim().max(40)).max(12),
    takeMessages: z.boolean(),
    realAllowed: z.boolean(),
    isActive: z.boolean(),
  })
  .refine(
    (v) =>
      v.ttsProvider
        ? !!v.voice && voiceFitsProvider(v.ttsProvider, v.voice)
        : !v.voice || isVoice(v.voice),
    { message: "Pick a voice for this provider", path: ["voice"] },
  )
export type VoiceScriptInput = z.input<typeof voiceScriptSchema>

export const voiceContactSchema = z.object({
  name: z.string().trim().min(1, "Enter a name").max(80),
  phone,
  tags: z.array(z.string().trim().min(1).max(40)).max(10).default([]),
  notes: z.string().trim().max(500).nullable().default(null),
  /** What the agent may know and use, e.g. their cart. */
  context: z.string().trim().max(2000).nullable().default(null),
})
export type VoiceContactInput = z.input<typeof voiceContactSchema>

/** Changing an existing contact: any field, plus the do-not-call flag. */
export const voiceContactUpdateSchema = z.object({
  name: z.string().trim().min(1, "Enter a name").max(80).optional(),
  phone: phone.optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(10).optional(),
  notes: z.string().trim().max(500).nullable().optional(),
  context: z.string().trim().max(2000).nullable().optional(),
  doNotCall: z.boolean().optional(),
})
export type VoiceContactUpdateInput = z.input<typeof voiceContactUpdateSchema>

/** Pasted lines: "Name, phone[, tag; tag]". Parsed on the server too. */
export const voiceContactBulkSchema = z.object({
  text: z.string().max(400_000),
  tags: z.array(z.string().trim().min(1).max(40)).max(10).default([]),
  /** What the columns after name and number are: tags, or details for the agent (e.g. the cart). */
  extra: z.enum(["tags", "context"]).default("tags"),
})
export type VoiceContactBulkInput = z.input<typeof voiceContactBulkSchema>

export const placeCallSchema = z
  .object({
    scriptId: z.string().uuid("Pick a script"),
    mode: z.enum(["TEST", "REAL"]),
    contactId: z.string().uuid().optional(),
    phone: z.string().trim().max(30).optional(),
    name: z.string().trim().max(80).optional(),
    /** Details for this call (e.g. their cart). Omitted = the contact's saved details. */
    context: z.string().trim().max(2000).nullable().optional(),
  })
  .refine((v) => v.contactId || (v.phone && v.name), {
    message: "Pick a contact, or enter a name and a number",
    path: ["phone"],
  })
export type PlaceCallInput = z.input<typeof placeCallSchema>

/** What the voice agent service posts back when a call ends (or changes state). */
export const callResultSchema = z.object({
  token: z.string().min(16).max(200),
  ref: z.string().max(200).optional(),
  status: z.enum(["in_progress", "completed", "no_answer", "busy", "failed"]),
  outcome: z.string().max(60).nullish(),
  summary: z.string().max(4000).nullish(),
  message: z.string().max(4000).nullish(),
  transcript: z.string().max(100_000).nullish(),
  durationSec: z
    .number()
    .int()
    .min(0)
    .max(24 * 3600)
    .nullish(),
  error: z.string().max(500).nullish(),
})
export type CallResultInput = z.input<typeof callResultSchema>
