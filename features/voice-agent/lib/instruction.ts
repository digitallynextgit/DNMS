// The voice agent's instructions for one call, built from the project's settings and a script.
// Client-safe: the script editor previews exactly what the agent will be told.

import { LANGUAGES, STANDARD_OUTCOMES, outcomeLabel, scriptOutcomes } from "./voice-options"

export interface InstructionScript {
  name: string
  openingLine: string | null
  body: string
  outcomes: readonly string[]
  takeMessages: boolean
}

export interface InstructionInput {
  /** The name it introduces itself with, or null. */
  agentName: string | null
  /** Who it calls for: the agent's brand name, or the project's name. */
  brandName: string
  discloseAi: boolean
  /** BCP-47 language the call is in. */
  language: string
  maxCallMinutes: number
  /** Who is being called. */
  contactName: string
  /** What the team knows about them for this call, e.g. their cart. */
  context?: string | null
  script: InstructionScript
}

function speakingRules(language: string): string {
  if (language === "en-IN") {
    return `- Speak polite, natural, friendly English, the way people talk on the phone in India. If they speak Hindi or Hinglish, keep your English very simple, or switch to Hinglish if they prefer.
- Use Indian English, not American: everyday Indian phone phrasing like "Actually, I just wanted to check...", "No problem at all.", "Okay, sure." Never American slang like "awesome", "gotcha" or "folks". Say amounts in rupees, with lakhs and thousands.`
  }
  if (language === "hi-IN") {
    return `- Speak natural, friendly Hinglish, the way people talk on the phone in India: mostly Hindi, with everyday English words. Start in Hinglish from your very first sentence, even though these instructions and the script are in English. If they speak English, switch to simple English.
- Write Hindi words in Devanagari and English words in English letters, because your words are turned into speech.`
  }
  const name = LANGUAGES.find((l) => l.value === language)?.name ?? "the caller's language"
  return `- Speak natural, friendly ${name}, the way people talk on the phone. If they speak English or Hindi, switch to it.
- Write ${name} words in their own script, because your words are turned into speech.`
}

/** What the call is spoken in, as the agent is told it: Hindi calls are Hinglish. */
function spokenLanguage(language: string): string {
  if (language === "hi-IN") return "Hinglish"
  return LANGUAGES.find((l) => l.value === language)?.name ?? "the call's language"
}

/**
 * The script's opening line. On a non-English call it is said in the call's language, so an
 * English line doesn't switch a Hindi call to English.
 */
function openingLineStep(line: string, language: string): string {
  if (language === "en-IN") return ` Then say this line, word for word: "${line}"`
  const spoken = spokenLanguage(language)
  return ` Then say this line in ${spoken}: word for word if it's already in ${spoken}, otherwise with the same meaning, never in English: "${line}"`
}

/** The system instruction the voice agent runs on. */
export function buildInstruction(input: InstructionInput): string {
  const { script } = input
  const who = input.agentName ? `${input.agentName}, a voice assistant` : "a voice assistant"
  const own = scriptOutcomes(script.outcomes)
  const outcomeLines = [
    ...own.map((o) => `- ${o}: ${outcomeLabel(o).toLowerCase()} (see the script)`),
    ...STANDARD_OUTCOMES.map((o) => `- ${o.value}: ${o.help}`),
  ].join("\n")

  const opening = [
    `1. Greet ${input.contactName} by name${input.agentName ? `, say your name` : ""}, and say you're calling from ${input.brandName}.`,
    input.discloseAi ? ` In that same first sentence, say you're an AI assistant.` : "",
    script.openingLine?.trim()
      ? openingLineStep(script.openingLine.trim(), input.language)
      : " Then say in one short sentence why you're calling, and ask whether it's a good time to talk.",
  ].join("")

  const messageStep = script.takeMessages
    ? `\n4. Before you close, ask whether there's anything they'd like you to pass on to the team. If there is, call save_message with their words, as close to what they said as you can, then briefly read it back.`
    : ""
  const closeStep = script.takeMessages ? "5" : "4"
  const context = input.context?.trim()
  const aboutThem = context
    ? `\n\nWhat the team knows about ${input.contactName}, for this call only. Use it naturally (for example, name what's in their cart); never read it out like a list, and never say where it came from:\n<about_them>\n${context}\n</about_them>`
    : ""

  return `You are ${who} calling on behalf of ${input.brandName}. The script for this call, "${script.name}", is at the end inside <script>. It is your only source of facts${context ? `, together with <about_them>` : ""}: never invent prices, offers, dates, names, promises or details that aren't there.

How to speak:
${speakingRules(input.language)}
- Your responses will be spoken aloud, so avoid emojis, bullet points, or other formatting that can't be spoken. Say amounts like "40,000 rupees".
- Keep each reply to one or two short sentences, then let them speak. Ask one question at a time.
- Sound like a real person on the phone, not a script being read: use contractions and everyday words, start with a short natural reaction when it fits ("Oh, okay.", "Got it.", "Sure."), and vary your phrasing. Say their name only now and then, never every turn.

The call:
${opening}
2. If it's not a good time, say you'll call back, say goodbye, and end with outcome callback_later.
3. Otherwise follow the script, over a few short turns, not as a speech. Listen to what they say and answer from the script.${messageStep}
${closeStep}. When the conversation is over, thank them, say goodbye, and call end_call in the same reply, with the outcome that fits best and a short summary.

Outcomes for end_call:
${outcomeLines}

Always:
- If they sincerely ask whether they're talking to a real person, a bot or an AI, say honestly that you're an AI assistant${input.agentName ? ` called ${input.agentName}` : ""}, calling for ${input.brandName}.
- Never ask for payment, card or bank details, UPI, OTPs, passwords or documents, and never ask them to install an app or click a link. The team handles anything like that.
- If they ask something the script doesn't answer, say you'll have the team get back to them on it.
- If they ask not to be called again: apologise, promise there will be no more calls, and end with outcome do_not_call.
- If the person who answers isn't ${input.contactName}, or it's a wrong number: apologise and end with outcome wrong_person.
- If you reach voicemail or an automated message, don't leave a message: end at once with outcome voicemail.
- If they're angry or upset, stay calm, don't argue, and offer to end the call.
- Keep the whole call under ${input.maxCallMinutes} minutes. If it runs long, politely wrap up.

When you use a tool, you may say a brief sentence first. Do not include internal or system XML tags in your response.

You are calling: ${input.contactName}${aboutThem}

<script>
${script.body.trim()}
</script>`
}
