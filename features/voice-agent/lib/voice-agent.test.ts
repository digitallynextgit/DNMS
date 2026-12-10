import { describe, expect, it } from "vitest"

import { callRefusal, type CallRuleInput } from "./call-rules"
import { insideCallWindow, istNow, parseClock } from "./call-window"
import { parseContactLines } from "./contact-lines"
import { buildInstruction } from "./instruction"
import {
  allOutcomes,
  callVoice,
  hasListedVoices,
  KEYED_PROVIDERS,
  normaliseOutcome,
  normalisePhone,
  providerName,
  scriptOutcomes,
  voiceFitsProvider,
} from "./voice-options"
import { voiceAgentSettingsSchema, voiceScriptSchema } from "../schemas/voice-agent.schema"

describe("voice providers", () => {
  it("knows which voices belong to which provider", () => {
    expect(voiceFitsProvider("sarvam", "priya")).toBe(true)
    expect(voiceFitsProvider("sarvam", "21m00Tcm4TlvDq8ikWAM")).toBe(false)
    expect(voiceFitsProvider("elevenlabs", "21m00Tcm4TlvDq8ikWAM")).toBe(true)
    expect(voiceFitsProvider("elevenlabs", "")).toBe(false)
  })
  it("uses the script's own voice, else the agent's", () => {
    const sarvamAgent = { ttsProvider: "sarvam", voice: "priya" }
    const elevenAgent = { ttsProvider: "elevenlabs", voice: "21m00Tcm4TlvDq8ikWAM" }
    expect(callVoice(sarvamAgent, { ttsProvider: null, voice: null })).toEqual(sarvamAgent)
    expect(callVoice(elevenAgent, { ttsProvider: null, voice: null })).toEqual(elevenAgent)
    expect(
      callVoice(sarvamAgent, { ttsProvider: "elevenlabs", voice: "pNInz6obpgDQGcFmaJgB" }),
    ).toEqual({ ttsProvider: "elevenlabs", voice: "pNInz6obpgDQGcFmaJgB" })
    // An older script's Sarvam voice applies only while the agent is on Sarvam.
    expect(callVoice(sarvamAgent, { ttsProvider: null, voice: "rahul" })).toEqual({
      ttsProvider: "sarvam",
      voice: "rahul",
    })
    expect(callVoice(elevenAgent, { ttsProvider: null, voice: "rahul" })).toEqual(elevenAgent)
  })
  it("refuses a voice that doesn't fit the chosen provider", () => {
    const settings = {
      enabled: true,
      agentName: "Riya",
      brandName: null,
      ttsProvider: "elevenlabs" as const,
      voice: "priya",
      language: "en-IN",
      discloseAi: true,
      callWindowStart: "10:00",
      callWindowEnd: "19:00",
      callDays: [1],
      maxCallMinutes: 5,
      ringTimeoutSecs: 30,
      maxRealAttempts: 2,
      testNumbers: [],
      realCallsArmed: false,
    }
    expect(voiceAgentSettingsSchema.safeParse(settings).success).toBe(false)
    expect(
      voiceAgentSettingsSchema.safeParse({ ...settings, voice: "21m00Tcm4TlvDq8ikWAM" }).success,
    ).toBe(true)
    const script = {
      name: "Test",
      purpose: "SALES",
      language: null,
      openingLine: null,
      body: "Twenty characters or more of script.",
      outcomes: [],
      takeMessages: false,
      realAllowed: false,
      isActive: true,
    }
    expect(voiceScriptSchema.safeParse({ ...script, ttsProvider: null, voice: null }).success).toBe(
      true,
    )
    expect(
      voiceScriptSchema.safeParse({ ...script, ttsProvider: "elevenlabs", voice: null }).success,
    ).toBe(false)
    expect(
      voiceScriptSchema.safeParse({
        ...script,
        ttsProvider: "elevenlabs",
        voice: "21m00Tcm4TlvDq8ikWAM",
      }).success,
    ).toBe(true)
  })
  it("takes Cartesia as a provider, with its UUID voice ids", () => {
    const cid = "a0e99841-438c-4a64-b679-ae501e7d6091"
    expect(voiceFitsProvider("cartesia", cid)).toBe(true)
    expect(voiceFitsProvider("cartesia", "priya")).toBe(false)
    expect(voiceFitsProvider("cartesia", "21m00Tcm4TlvDq8ikWAM")).toBe(false)
    expect(hasListedVoices("cartesia")).toBe(true)
    expect(hasListedVoices("elevenlabs")).toBe(true)
    expect(hasListedVoices("sarvam")).toBe(false)
    expect(providerName("cartesia")).toBe("Cartesia")
    expect(KEYED_PROVIDERS.cartesia).toBe("CARTESIA_API_KEY")
    expect(
      callVoice({ ttsProvider: "sarvam", voice: "priya" }, { ttsProvider: "cartesia", voice: cid }),
    ).toEqual({ ttsProvider: "cartesia", voice: cid })
    const settings = {
      enabled: true,
      agentName: "Riya",
      brandName: null,
      ttsProvider: "cartesia" as const,
      voice: cid,
      language: "hi-IN",
      discloseAi: false,
      callWindowStart: "10:00",
      callWindowEnd: "19:00",
      callDays: [1],
      maxCallMinutes: 5,
      ringTimeoutSecs: 30,
      maxRealAttempts: 2,
      testNumbers: [],
      realCallsArmed: false,
    }
    expect(voiceAgentSettingsSchema.safeParse(settings).success).toBe(true)
    expect(voiceAgentSettingsSchema.safeParse({ ...settings, voice: "priya" }).success).toBe(false)
    expect(voiceAgentSettingsSchema.safeParse({ ...settings, ttsProvider: "playht" }).success).toBe(
      false,
    )
  })
})

describe("normalisePhone", () => {
  it("turns Indian numbers in any common form into E.164", () => {
    for (const raw of [
      "9876543210",
      "09876543210",
      "+91 98765 43210",
      "919876543210",
      "0091-98765-43210",
    ]) {
      expect(normalisePhone(raw)).toBe("+919876543210")
    }
  })
  it("keeps other countries' numbers that carry their + code", () => {
    expect(normalisePhone("+1 415 555 0100")).toBe("+14155550100")
  })
  it("refuses what isn't a phone number", () => {
    for (const raw of ["", "112", "12345", "hello", "+0123456789"]) {
      expect(normalisePhone(raw)).toBeNull()
    }
  })
})

describe("outcomes", () => {
  it("are snake_case, unique, and never repeat the standard ones", () => {
    expect(normaliseOutcome(" Not Interested! ")).toBe("not_interested")
    expect(scriptOutcomes(["Agreed", "agreed", "do not call", ""])).toEqual(["agreed"])
    expect(allOutcomes(["interested"])).toEqual([
      "interested",
      "callback_later",
      "do_not_call",
      "wrong_person",
      "voicemail",
    ])
  })
})

describe("call window (IST)", () => {
  const window = { callWindowStart: "10:00", callWindowEnd: "19:00", callDays: [1, 2, 3, 4, 5, 6] }
  it("reads clock times", () => {
    expect(parseClock("09:30")).toBe(570)
    expect(parseClock("24:00")).toBeNull()
    expect(parseClock("9:30")).toBeNull()
  })
  it("converts to India time", () => {
    // 04:30 UTC on Tuesday 1 Dec 2026 is 10:00 IST.
    expect(istNow(new Date("2026-12-01T04:30:00Z"))).toEqual({ day: 2, minute: 600 })
  })
  it("allows calls only inside the hours and days", () => {
    expect(insideCallWindow(window, new Date("2026-12-01T04:30:00Z"))).toBe(true) // Tue 10:00
    expect(insideCallWindow(window, new Date("2026-12-01T04:29:00Z"))).toBe(false) // Tue 09:59
    expect(insideCallWindow(window, new Date("2026-12-01T13:30:00Z"))).toBe(false) // Tue 19:00
    expect(insideCallWindow(window, new Date("2026-12-06T06:00:00Z"))).toBe(false) // Sun
  })
  it("never matches a window that ends before it starts", () => {
    expect(
      insideCallWindow(
        { ...window, callWindowStart: "19:00", callWindowEnd: "10:00" },
        new Date("2026-12-01T06:00:00Z"),
      ),
    ).toBe(false)
  })
})

describe("callRefusal", () => {
  const ok: CallRuleInput = {
    mode: "TEST",
    phone: "+919876543210",
    serviceReady: true,
    agent: {
      enabled: true,
      testNumbers: ["+919876543210"],
      realCallsArmed: false,
      maxRealAttempts: 2,
      callWindowStart: "10:00",
      callWindowEnd: "19:00",
      callDays: [1, 2, 3, 4, 5, 6],
    },
    script: { isActive: true, realAllowed: false },
    doNotCall: false,
    realHistory: { attempts: 0, connected: false },
    activeCalls: 0,
    now: new Date("2026-12-01T06:00:00Z"), // Tue 11:30 IST
  }
  const real: CallRuleInput = {
    ...ok,
    mode: "REAL",
    phone: "+919811122233",
    agent: { ...ok.agent, realCallsArmed: true },
    script: { isActive: true, realAllowed: true },
  }
  const reason = (input: CallRuleInput) => callRefusal(input)?.reason ?? null

  it("lets a test call to a test number through", () => {
    expect(reason(ok)).toBeNull()
  })
  it("never rings anyone else in test mode", () => {
    expect(reason({ ...ok, phone: "+919811122233" })).toBe("not_a_test_number")
  })
  it("needs the agent on and the service connected", () => {
    expect(reason({ ...ok, agent: { ...ok.agent, enabled: false } })).toBe("voice_agent_off")
    expect(reason({ ...ok, serviceReady: false })).toBe("service_not_connected")
  })
  it("refuses bad numbers, missing or switched-off scripts", () => {
    expect(reason({ ...ok, phone: null })).toBe("invalid_number")
    expect(reason({ ...ok, script: null })).toBe("no_script")
    expect(reason({ ...ok, script: { isActive: false, realAllowed: true } })).toBe("script_off")
  })
  it("lets an approved, armed real call through inside calling hours", () => {
    expect(reason(real)).toBeNull()
  })
  it("refuses real calls on test-only scripts, unarmed, or outside calling hours", () => {
    expect(reason({ ...real, script: { isActive: true, realAllowed: false } })).toBe(
      "script_test_only",
    )
    expect(reason({ ...real, agent: { ...real.agent, realCallsArmed: false } })).toBe(
      "real_calls_not_armed",
    )
    expect(reason({ ...real, now: new Date("2026-12-01T15:00:00Z") })).toBe("outside_calling_hours")
  })
  it("never calls a do-not-call number, in either mode", () => {
    expect(reason({ ...ok, doNotCall: true })).toBe("do_not_call")
    expect(reason({ ...real, doNotCall: true })).toBe("do_not_call")
  })
  it("stops after one conversation or the attempt limit", () => {
    expect(reason({ ...real, realHistory: { attempts: 1, connected: true } })).toBe(
      "already_spoke_to_them",
    )
    expect(reason({ ...real, realHistory: { attempts: 2, connected: false } })).toBe(
      "no_more_attempts",
    )
    // Test calls don't count against real attempts.
    expect(reason({ ...ok, realHistory: { attempts: 5, connected: true } })).toBeNull()
  })
  it("runs one call at a time per project", () => {
    expect(reason({ ...ok, activeCalls: 1 })).toBe("another_call_in_progress")
  })
})

describe("parseContactLines", () => {
  it("reads name and number in either order, sheet rows, and tags", () => {
    const { contacts, problems } = parseContactLines(
      "Rahul Sharma, 98765 43210\n+91 91234 56789, Priya\nAmit\t08123456789\tvip; lead\n\n",
    )
    expect(problems).toEqual([])
    expect(contacts).toEqual([
      { name: "Rahul Sharma", phone: "+919876543210", tags: [], context: null },
      { name: "Priya", phone: "+919123456789", tags: [], context: null },
      { name: "Amit", phone: "+918123456789", tags: ["vip", "lead"], context: null },
    ])
  })
  it("reads the rest of the row as details for the agent when asked", () => {
    const { contacts } = parseContactLines(
      "Rahul, 98765 43210, Flame Skull Blaze Orange x1, 3499 rupees\nPriya\t9123456789",
      "context",
    )
    expect(contacts).toEqual([
      {
        name: "Rahul",
        phone: "+919876543210",
        tags: [],
        context: "Flame Skull Blaze Orange x1, 3499 rupees",
      },
      { name: "Priya", phone: "+919123456789", tags: [], context: null },
    ])
  })
  it("reports lines it can't use", () => {
    const { contacts, problems } = parseContactLines(
      "No number here\n9876543210\nA, 9876543210\nB, 9876543210",
    )
    expect(contacts).toHaveLength(1)
    expect(problems.map((p) => p.problem)).toEqual([
      "No valid phone number",
      "No name",
      "Same number as an earlier line",
    ])
  })
})

describe("buildInstruction", () => {
  const base = {
    agentName: "Riya",
    brandName: "Happy Ganga",
    discloseAi: true,
    language: "en-IN",
    maxCallMinutes: 5,
    contactName: "Rahul",
    script: {
      name: "Diwali offer",
      openingLine: null,
      body: "## The product\nGanga jal, 500 ml, 199 rupees.",
      outcomes: ["interested", "not_interested"],
      takeMessages: false,
    },
  }
  it("names the brand, the contact and the script, and carries its facts", () => {
    const text = buildInstruction(base)
    expect(text).toContain("Riya, a voice assistant calling on behalf of Happy Ganga")
    expect(text).toContain("You are calling: Rahul")
    expect(text).toContain("Ganga jal, 500 ml, 199 rupees.")
    expect(text).toContain("say you're an AI assistant")
  })
  it("lists the script's outcomes and the standard ones", () => {
    const text = buildInstruction(base)
    for (const o of [
      "interested",
      "not_interested",
      "callback_later",
      "do_not_call",
      "wrong_person",
      "voicemail",
    ]) {
      expect(text).toContain(`- ${o}:`)
    }
  })
  it("never asks for payment details, and stays honest when asked", () => {
    const text = buildInstruction({ ...base, discloseAi: false })
    expect(text).not.toContain("In that same first sentence, say you're an AI assistant")
    expect(text).toContain("say honestly that you're an AI assistant")
    expect(text).toContain("Never ask for payment, card or bank details, UPI, OTPs")
  })
  it("uses the opening line word for word, and takes messages when asked", () => {
    const text = buildInstruction({
      ...base,
      script: {
        ...base.script,
        openingLine: "Kya aap Ganga jal mangwana chahenge?",
        takeMessages: true,
      },
    })
    expect(text).toContain('word for word: "Kya aap Ganga jal mangwana chahenge?"')
    expect(text).toContain("call save_message")
  })
  it("gives the agent this person's details, and only when there are some", () => {
    const withCart = buildInstruction({ ...base, context: "Cart: Flame Skull, 3,499 rupees" })
    expect(withCart).toContain("<about_them>\nCart: Flame Skull, 3,499 rupees\n</about_them>")
    expect(withCart).toContain("together with <about_them>")
    expect(buildInstruction(base)).not.toContain("<about_them>")
    expect(buildInstruction({ ...base, context: "   " })).not.toContain("<about_them>")
  })
  it("says the opening line in Hinglish on a Hindi call, even when it's written in English", () => {
    const text = buildInstruction({
      ...base,
      language: "hi-IN",
      script: { ...base.script, openingLine: "Do you have two minutes?" },
    })
    expect(text).toContain("Then say this line in Hinglish:")
    expect(text).toContain("never in English")
    expect(text).toContain('"Do you have two minutes?"')
    expect(text).not.toContain("this line, word for word:")
  })
  it("speaks Hinglish in Devanagari for Hindi", () => {
    expect(buildInstruction({ ...base, language: "hi-IN" })).toContain("Devanagari")
  })
})
