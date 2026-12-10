import type { DescriptionMap } from "./types"

// Project -> Voice Agent: an AI voice agent that phones people for the project's brand (Plivo
// calls). Every route is for the project's Account Managers and project:write holders only.
// "[id]" is the project id or slug (from GET /api/projects).
export const VOICE_AGENT: DescriptionMap = {
  "GET /api/projects/[id]/voice-agent": {
    summary:
      "Everything in a project's AI voice agent (phone calling agent): its settings (on/off, agent name, brand, voice, language, calling hours, test numbers, whether real calls are armed), call scripts, contacts (newest 500, with do-not-call flags), the 50 latest calls with outcome and summary, this month's call stats, and whether the voice agent service is connected.",
    keywords: [
      "voice agent",
      "ai calling",
      "phone calls",
      "call log",
      "calling agent",
      "voice bot",
      "telecalling",
    ],
  },
  "PUT /api/projects/[id]/voice-agent": {
    summary:
      "Save a project's voice agent settings (all fields every time): switch it on or off, its name and brand, voice and language, calling hours and days for real calls, call length, ring time, real attempts per number, test numbers, and whether real calls are armed.",
    body: "{ enabled: boolean; agentName: string|null; brandName: string|null; ttsProvider: sarvam|elevenlabs|cartesia (who speaks; cartesia is being tried out); voice: for sarvam priya|neha|pooja|simran|kavya|ishita|shreya|roopa|amit|rahul|rohan|dev, for elevenlabs or cartesia a voice id from GET .../voice-agent/voices?provider=<provider>; language: en-IN|hi-IN|bn-IN|gu-IN|kn-IN|ml-IN|mr-IN|od-IN|pa-IN|ta-IN|te-IN; discloseAi: boolean; callWindowStart, callWindowEnd: HH:MM (IST); callDays: 0-6 (0 = Sunday); maxCallMinutes: 1-20; ringTimeoutSecs: 10-60; maxRealAttempts: 1-5; testNumbers: phone numbers (max 20); realCallsArmed: boolean }",
    keywords: ["voice agent settings", "arm real calls", "calling hours", "test numbers"],
    notes:
      "Arming real calls lets the agent phone real people. Confirm with the user before setting realCallsArmed: true.",
  },
  "GET /api/projects/[id]/voice-agent/voices": {
    summary:
      "The ElevenLabs or Cartesia voices the voice agent can speak with (ElevenLabs: this account's voices; Cartesia: its Hindi voices and the account's own. Each has id, name, gender, accent, category, preview link), for choosing a project's or script's voice.",
    query: "provider: elevenlabs|cartesia",
    keywords: ["elevenlabs voices", "cartesia voices", "agent voice list", "choose voice"],
  },
  "POST /api/projects/[id]/voice-agent/scripts": {
    summary:
      "Add a call script to a project's voice agent: what the agent says and the facts it may use on one kind of call (sales offer, lead follow-up, feedback, reminder or custom), and how the call can end.",
    body: "{ name (required); purpose: SALES|FOLLOW_UP|FEEDBACK|REMINDER|CUSTOM; language: code or null (agent default); ttsProvider: sarvam|elevenlabs|cartesia or null (agent's voice); voice: that provider's voice (Sarvam name, or ElevenLabs or Cartesia id), or null; openingLine: text or null; body (required, 20-8000 chars): the script in plain words; outcomes: up to 12 snake_case outcomes (callback_later, do_not_call, wrong_person and voicemail are always added); takeMessages: boolean; realAllowed: boolean (approved for real calls); isActive: boolean }",
    keywords: ["call script", "voice script", "what the agent says"],
  },
  "PUT /api/projects/[id]/voice-agent/scripts/[scriptId]": {
    summary:
      "Replace a voice agent call script (all fields, as in POST .../voice-agent/scripts). [scriptId] from scripts in GET /api/projects/[id]/voice-agent.",
    body: "Same as POST /api/projects/[id]/voice-agent/scripts",
    keywords: ["edit call script", "approve script for real calls"],
  },
  "DELETE /api/projects/[id]/voice-agent/scripts/[scriptId]": {
    summary:
      "Delete a voice agent call script. Calls already made on it keep their record. Refused while a call on it is still going.",
    keywords: ["delete call script"],
    notes: "Permanent.",
  },
  "POST /api/projects/[id]/voice-agent/contacts": {
    summary: "Add one person the project's voice agent may call.",
    body: "{ name (required); phone (required): Indian 10-digit or +country code; tags?: strings; notes?: text for the team only; context?: details the agent may use on calls, e.g. what's in their cart (max 2000 chars) }",
    keywords: ["add call contact", "add phone number"],
    notes: "409 when the number is already a contact.",
  },
  "POST /api/projects/[id]/voice-agent/contacts/bulk": {
    summary:
      "Add many voice agent contacts from pasted lines, one per line: 'name, phone' (either order, or tab-separated rows copied from a sheet; anything after is read as tags). Numbers already there are skipped. Returns { added, alreadyThere, problems }.",
    body: "{ text (required): the lines; tags?: tags added to every new contact; extra?: tags|context - what the columns after name and phone are (default tags; context = details for the agent such as the cart) }",
    keywords: ["import call contacts", "bulk add phone numbers"],
  },
  "PATCH /api/projects/[id]/voice-agent/contacts/[contactId]": {
    summary:
      "Change a voice agent contact, or mark them do-not-call (never called again) or callable again.",
    body: "{ name?; phone?; tags?; notes?; context?: details the agent may use, or null; doNotCall?: boolean }",
    keywords: ["do not call", "block number", "edit call contact"],
    notes:
      "doNotCall false makes a number callable again after the person asked not to be called: only do that if the user confirms the person agreed.",
  },
  "DELETE /api/projects/[id]/voice-agent/contacts/[contactId]": {
    summary:
      "Remove a voice agent contact. Refused for do-not-call contacts, so their number is never called again.",
    keywords: ["delete call contact"],
  },
  "GET /api/projects/[id]/voice-agent/calls": {
    summary:
      "The project's voice agent call log, newest first, 25 per page: who was called, test or real, status, outcome, summary, length, script and who placed it.",
    query: "page; status: DIALING|IN_PROGRESS|COMPLETED|NO_ANSWER|BUSY|FAILED; mode: TEST|REAL",
    keywords: ["call history", "voice agent calls", "call outcomes"],
  },
  "POST /api/projects/[id]/voice-agent/calls": {
    summary:
      "Have the project's AI voice agent phone someone now, on a script. TEST calls ring only the project's test numbers; REAL calls need real calls armed, a script approved for real calls, calling hours, and a number not on the do-not-call list. Returns { status: dialing|refused|failed, callId?, reason?, message? }; the result arrives later in the call log.",
    body: "{ scriptId (required); mode (required): TEST|REAL; contactId? or both phone and name; context?: details for this call, e.g. their cart (omitted = the contact's saved details) }",
    keywords: ["call someone", "place a call", "phone a lead", "ai call"],
    notes:
      "Places a real phone call that costs money and reaches a real person. Always confirm the person, number, script and mode with the user first.",
  },
  "GET /api/projects/[id]/voice-agent/calls/[callId]": {
    summary:
      "One voice agent call in full: outcome, summary, the message they left, and the whole transcript. [callId] from GET .../voice-agent/calls.",
    keywords: ["call transcript", "what was said on the call"],
  },
}
