// Why a call must not be placed. Pure, so the rules are unit-tested and the server and the
// "New call" dialog can't disagree. Checked in this order; the first that applies wins.

import { DAYS } from "./voice-options"
import { insideCallWindow } from "./call-window"

export interface CallRuleInput {
  mode: "TEST" | "REAL"
  /** E.164, or null when the number didn't parse. */
  phone: string | null
  serviceReady: boolean
  /** Why the service can't dial, when it says (e.g. a rejected API key). */
  serviceProblem?: string | null
  agent: {
    enabled: boolean
    testNumbers: readonly string[]
    realCallsArmed: boolean
    maxRealAttempts: number
    callWindowStart: string
    callWindowEnd: string
    callDays: readonly number[]
  }
  script: { isActive: boolean; realAllowed: boolean } | null
  doNotCall: boolean
  /** Earlier REAL calls to this number on this script. */
  realHistory: { attempts: number; connected: boolean }
  /** Calls of this project still ringing or talking. */
  activeCalls: number
  now?: Date
}

export interface CallRefusal {
  reason: string
  message: string
}

function windowText(agent: CallRuleInput["agent"]): string {
  const days = DAYS.filter((d) => agent.callDays.includes(d.value))
    .map((d) => d.label)
    .join(", ")
  return `${agent.callWindowStart}-${agent.callWindowEnd} IST, ${days || "no days"}`
}

export function callRefusal(input: CallRuleInput): CallRefusal | null {
  const { agent, script, mode } = input
  if (!agent.enabled) {
    return {
      reason: "voice_agent_off",
      message: "The voice agent is switched off. Turn it on in Settings.",
    }
  }
  if (!input.serviceReady) {
    return {
      reason: "service_not_connected",
      message: input.serviceProblem
        ? `The voice agent service can't call right now: ${input.serviceProblem}.`
        : "The voice agent service isn't connected, so no call can be placed yet.",
    }
  }
  if (!input.phone) {
    return { reason: "invalid_number", message: "That isn't a valid phone number." }
  }
  if (!script) return { reason: "no_script", message: "Pick a script for the call." }
  if (!script.isActive) {
    return { reason: "script_off", message: "That script is switched off." }
  }
  if (mode === "REAL" && !script.realAllowed) {
    return {
      reason: "script_test_only",
      message: "This script is for test calls only. Approve it for real calls in Scripts first.",
    }
  }
  if (input.doNotCall) {
    return { reason: "do_not_call", message: "This number asked not to be called again." }
  }
  if (mode === "REAL") {
    if (input.realHistory.connected) {
      return {
        reason: "already_spoke_to_them",
        message: "A real call on this script already reached this number. It isn't called again.",
      }
    }
    if (input.realHistory.attempts >= agent.maxRealAttempts) {
      return {
        reason: "no_more_attempts",
        message: `This number was already tried ${input.realHistory.attempts} times on this script.`,
      }
    }
  }
  if (mode === "TEST" && !agent.testNumbers.includes(input.phone)) {
    return {
      reason: "not_a_test_number",
      message: "Test calls ring only the test numbers in Settings.",
    }
  }
  if (mode === "REAL" && !agent.realCallsArmed) {
    return {
      reason: "real_calls_not_armed",
      message: "Real calls are switched off. Arm them in Settings once a test call sounds right.",
    }
  }
  if (mode === "REAL" && !insideCallWindow(agent, input.now)) {
    return {
      reason: "outside_calling_hours",
      message: `Real calls only ring in calling hours (${windowText(agent)}).`,
    }
  }
  if (input.activeCalls > 0) {
    return {
      reason: "another_call_in_progress",
      message: "Another call from this project is still going. Wait for it to end.",
    }
  }
  return null
}
