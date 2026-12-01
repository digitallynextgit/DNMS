// The voice agent service posts a call's result here (POST /api/voice-agent/hook/[callId]).
// No session: the caller proves itself twice, with the shared service key and the call's own
// one-time token, whose hash was stored when the call was placed. The call's row says which
// company it belongs to, and everything after that runs scoped to it.

import "server-only"

import { createHash, timingSafeEqual } from "node:crypto"

import { db } from "@/server/db"
import { runUnscoped, runWithTenant } from "@/server/tenant-context"
import type { VoiceCallStatus } from "@prisma/client"

import { normaliseOutcome } from "../lib/voice-options"
import { callResultSchema } from "../schemas/voice-agent.schema"
import { expectedServiceKey } from "./agent-client"

const STATUS: Record<string, VoiceCallStatus> = {
  in_progress: "IN_PROGRESS",
  completed: "COMPLETED",
  no_answer: "NO_ANSWER",
  busy: "BUSY",
  failed: "FAILED",
}
const FINAL: VoiceCallStatus[] = ["COMPLETED", "NO_ANSWER", "BUSY", "FAILED"]

function sameSecret(a: string, b: string): boolean {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

export interface HookResponse {
  status: number
  body: Record<string, unknown>
}

export async function recordCallResult(
  callId: string,
  authorization: string | null,
  raw: unknown,
): Promise<HookResponse> {
  const key = expectedServiceKey()
  const sent = (authorization ?? "").replace(/^Bearer\s+/i, "").trim()
  if (!key || !sent || !sameSecret(sent, key)) {
    return { status: 401, body: { error: "unauthorized" } }
  }
  const parsed = callResultSchema.safeParse(raw)
  if (!parsed.success) return { status: 422, body: { error: "invalid result" } }
  const input = parsed.data

  // Which company the call belongs to: unknown until the row is read.
  const found = await runUnscoped("voice agent result hook: find the call's company", () =>
    db.voiceCall.findUnique({
      where: { id: callId },
      select: { tenantId: true, resultTokenHash: true },
    }),
  )
  const tokenHash = createHash("sha256").update(input.token).digest("hex")
  if (!found?.resultTokenHash || !sameSecret(tokenHash, found.resultTokenHash)) {
    return { status: 404, body: { error: "unknown call" } }
  }
  const tenant = await runUnscoped("voice agent result hook: company slug", () =>
    db.tenant.findUnique({ where: { id: found.tenantId }, select: { id: true, slug: true } }),
  )
  if (!tenant) return { status: 404, body: { error: "unknown call" } }

  return runWithTenant({ tenantId: tenant.id, slug: tenant.slug }, async () => {
    const call = await db.voiceCall.findUnique({
      where: { id: callId },
      select: { status: true, projectId: true, phone: true, name: true, contactId: true },
    })
    if (!call) return { status: 404, body: { error: "unknown call" } }
    // A finished call is never reopened, so a late or repeated post changes nothing.
    if (FINAL.includes(call.status)) return { status: 200, body: { ok: true, unchanged: true } }

    const status = STATUS[input.status]!
    const now = new Date()
    const outcome = input.outcome ? normaliseOutcome(input.outcome) || null : null
    const duration = input.durationSec ?? null
    await db.voiceCall.update({
      where: { id: callId },
      data: {
        status,
        ...(input.ref && { agentRef: input.ref }),
        ...(status === "IN_PROGRESS" && { connectedAt: now }),
        ...(FINAL.includes(status) && {
          endedAt: now,
          outcome,
          summary: input.summary?.trim() || null,
          message: input.message?.trim() || null,
          transcript: input.transcript?.trim() || null,
          durationSec: duration,
          error: status === "FAILED" ? input.error?.trim() || "The call failed" : null,
          ...(duration && { connectedAt: new Date(now.getTime() - duration * 1000) }),
        }),
      },
    })

    // They asked never to be called again: remembered on the project's contacts for good.
    if (outcome === "do_not_call") {
      await db.voiceContact.upsert({
        where: { projectId_phone: { projectId: call.projectId, phone: call.phone } },
        create: {
          projectId: call.projectId,
          name: call.name,
          phone: call.phone,
          doNotCall: true,
          doNotCallAt: now,
          notes: "Asked not to be called again, on a voice agent call.",
        },
        update: { doNotCall: true, doNotCallAt: now },
      })
    }
    return { status: 200, body: { ok: true } }
  })
}
