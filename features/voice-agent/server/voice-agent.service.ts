// Project -> Voice Agent. projectId comes from the route guard (withProjectManager) and every
// query filters on it. Placing a call runs every rule in lib/call-rules.ts first; the voice agent
// service only dials and talks.

import "server-only"

import { createHash, randomBytes } from "node:crypto"

import { db } from "@/server/db"
import { actorStampId, createAuditLog } from "@/lib/audit"
import { fail, ok, runAction, serialize, type ActionResult } from "@/server/action-result"
import type { Prisma } from "@prisma/client"
import type { Session } from "next-auth"

import { callRefusal } from "../lib/call-rules"
import { MAX_BULK_CONTACTS, parseContactLines } from "../lib/contact-lines"
import { DEFAULT_VOICE_AGENT, STALE_CALL_GRACE_MIN } from "../lib/defaults"
import { buildInstruction } from "../lib/instruction"
import {
  allOutcomes,
  callVoice,
  hasListedVoices,
  normalisePhone,
  scriptOutcomes,
} from "../lib/voice-options"
import {
  placeCallSchema,
  voiceAgentSettingsSchema,
  voiceContactBulkSchema,
  voiceContactSchema,
  voiceContactUpdateSchema,
  voiceScriptSchema,
} from "../schemas/voice-agent.schema"
import type { PlaceCallResult, VoiceAgentSettings, VoiceCallStatus } from "../types"
import { dial, providerVoices, resultUrl, serviceStatus } from "./agent-client"

const SETTINGS_SELECT = {
  enabled: true,
  agentName: true,
  brandName: true,
  ttsProvider: true,
  voice: true,
  language: true,
  discloseAi: true,
  callWindowStart: true,
  callWindowEnd: true,
  callDays: true,
  maxCallMinutes: true,
  ringTimeoutSecs: true,
  maxRealAttempts: true,
  testNumbers: true,
  realCallsArmed: true,
  updatedAt: true,
} as const

const CALL_ROW_SELECT = {
  id: true,
  name: true,
  phone: true,
  mode: true,
  status: true,
  outcome: true,
  summary: true,
  durationSec: true,
  scriptName: true,
  scriptId: true,
  contactId: true,
  error: true,
  createdAt: true,
  placedBy: { select: { firstName: true, lastName: true } },
} as const

const ACTIVE_STATUSES: VoiceCallStatus[] = ["DIALING", "IN_PROGRESS"]
const CONTACTS_SHOWN = 500
const CALLS_SHOWN = 50

async function loadSettings(projectId: string): Promise<VoiceAgentSettings> {
  const row = await db.projectVoiceAgent.findUnique({
    where: { projectId },
    select: SETTINGS_SELECT,
  })
  if (!row) return DEFAULT_VOICE_AGENT
  return { ...row, saved: true, updatedAt: row.updatedAt.toISOString() }
}

/**
 * A call the service never reported on (the service restarted, the result post was lost) would
 * block the project forever as "another call in progress". Past its length plus a grace period,
 * it is marked failed.
 */
async function expireStaleCalls(projectId: string, maxCallMinutes: number): Promise<void> {
  const cutoff = new Date(Date.now() - (maxCallMinutes + STALE_CALL_GRACE_MIN) * 60_000)
  await db.voiceCall.updateMany({
    where: { projectId, status: { in: ACTIVE_STATUSES }, createdAt: { lt: cutoff } },
    data: {
      status: "FAILED",
      error: "No result came back from the voice agent",
      endedAt: new Date(),
    },
  })
}

function monthStart(): Date {
  // The first of this month in India time, as a UTC instant.
  const ist = new Date(Date.now() + 330 * 60_000)
  return new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), 1) - 330 * 60_000)
}

/** The whole tab in one round trip. */
export async function getVoiceAgent(projectId: string): Promise<ActionResult<unknown>> {
  return runAction(async () => {
    const project = await db.project.findUnique({
      where: { id: projectId },
      select: { name: true },
    })
    if (!project) return fail("Project not found", undefined, 404)
    const settings = await loadSettings(projectId)
    await expireStaleCalls(projectId, settings.maxCallMinutes)

    const since = monthStart()
    const [
      scripts,
      contacts,
      contactCount,
      doNotCallCount,
      calls,
      monthCalls,
      outcomeRows,
      service,
    ] = await Promise.all([
      db.voiceScript.findMany({
        where: { projectId },
        orderBy: [{ isActive: "desc" }, { name: "asc" }],
        include: { _count: { select: { calls: true } } },
      }),
      db.voiceContact.findMany({
        where: { projectId },
        orderBy: { createdAt: "desc" },
        take: CONTACTS_SHOWN,
        include: {
          calls: {
            select: { status: true, outcome: true, createdAt: true },
            orderBy: { createdAt: "desc" },
            take: 1,
          },
        },
      }),
      db.voiceContact.count({ where: { projectId } }),
      db.voiceContact.count({ where: { projectId, doNotCall: true } }),
      db.voiceCall.findMany({
        where: { projectId },
        select: CALL_ROW_SELECT,
        orderBy: { createdAt: "desc" },
        take: CALLS_SHOWN,
      }),
      db.voiceCall.findMany({
        where: { projectId, createdAt: { gte: since } },
        select: { status: true, durationSec: true },
      }),
      db.voiceCall.groupBy({
        by: ["outcome"],
        where: { projectId, createdAt: { gte: since }, outcome: { not: null } },
        _count: { _all: true },
      }),
      serviceStatus(),
    ])

    const connected = monthCalls.filter((c) => c.status === "COMPLETED")
    const talked = connected.map((c) => c.durationSec ?? 0)
    return ok(
      serialize({
        projectName: project.name,
        settings,
        scripts: scripts.map(({ _count, ...s }) => ({ ...s, callCount: _count.calls })),
        contacts: contacts.map(({ calls: last, ...c }) => ({ ...c, lastCall: last[0] ?? null })),
        contactCount,
        doNotCallCount,
        calls,
        stats: {
          callsThisMonth: monthCalls.length,
          connectedThisMonth: connected.length,
          avgDurationSec: talked.length
            ? Math.round(talked.reduce((a, b) => a + b, 0) / talked.length)
            : 0,
          outcomes: outcomeRows
            .map((r) => ({ outcome: r.outcome as string, count: r._count._all }))
            .sort((a, b) => b.count - a.count),
        },
        service,
      }),
    )
  })
}

export async function saveVoiceAgentSettings(
  projectId: string,
  body: unknown,
  session: Session,
): Promise<ActionResult<unknown>> {
  return runAction(async () => {
    const input = voiceAgentSettingsSchema.parse(body)
    const before = await db.projectVoiceAgent.findUnique({
      where: { projectId },
      select: { realCallsArmed: true, enabled: true },
    })
    const data = {
      ...input,
      agentName: input.agentName || null,
      brandName: input.brandName || null,
      callDays: [...new Set(input.callDays)].sort(),
      testNumbers: [...new Set(input.testNumbers)],
      updatedById: actorStampId(session),
    }
    const row = await db.projectVoiceAgent.upsert({
      where: { projectId },
      create: { projectId, ...data },
      update: data,
      select: SETTINGS_SELECT,
    })
    await createAuditLog(session, {
      action: "voice_agent:settings",
      module: "project",
      entityType: "ProjectVoiceAgent",
      entityId: projectId,
      changes: {
        enabled: input.enabled,
        realCallsArmed: input.realCallsArmed,
        ...(before?.realCallsArmed !== input.realCallsArmed && {
          realCalls: input.realCallsArmed ? "armed" : "disarmed",
        }),
      },
    })
    return ok(serialize({ ...row, saved: true }))
  })
}

// ── Scripts ─────────────────────────────────────────────────────────────────────────────────

function scriptData(body: unknown) {
  const input = voiceScriptSchema.parse(body)
  return {
    ...input,
    openingLine: input.openingLine || null,
    outcomes: scriptOutcomes(input.outcomes),
    // No provider = the agent's voice; a lone voice is kept only as an older Sarvam override.
    voice: input.voice || null,
  }
}

/** The voices a provider offers, for the voice pickers (ElevenLabs and Cartesia: the account's). */
export async function listProviderVoices(provider: string): Promise<ActionResult<unknown>> {
  return runAction(async () => {
    if (!hasListedVoices(provider))
      return fail("Only ElevenLabs and Cartesia voices are listed here", undefined, 422)
    const { voices, error } = await providerVoices(provider)
    return ok({ voices, error })
  })
}

export async function createVoiceScript(
  projectId: string,
  body: unknown,
  session: Session,
): Promise<ActionResult<unknown>> {
  return runAction(async () => {
    const data = scriptData(body)
    const script = await db.voiceScript.create({
      data: { ...data, projectId, createdById: actorStampId(session) },
    })
    await createAuditLog(session, {
      action: "voice_agent:script_create",
      module: "project",
      entityType: "VoiceScript",
      entityId: script.id,
      changes: { name: script.name, realAllowed: script.realAllowed },
    })
    return ok(serialize(script))
  })
}

export async function updateVoiceScript(
  projectId: string,
  scriptId: string,
  body: unknown,
  session: Session,
): Promise<ActionResult<unknown>> {
  return runAction(async () => {
    const data = scriptData(body)
    const found = await db.voiceScript.findFirst({ where: { id: scriptId, projectId } })
    if (!found) return fail("Script not found", undefined, 404)
    const script = await db.voiceScript.update({ where: { id: scriptId }, data })
    await createAuditLog(session, {
      action: "voice_agent:script_update",
      module: "project",
      entityType: "VoiceScript",
      entityId: scriptId,
      changes: {
        name: script.name,
        ...(found.realAllowed !== script.realAllowed && { realAllowed: script.realAllowed }),
      },
    })
    return ok(serialize(script))
  })
}

export async function deleteVoiceScript(
  projectId: string,
  scriptId: string,
  session: Session,
): Promise<ActionResult<unknown>> {
  return runAction(async () => {
    const found = await db.voiceScript.findFirst({
      where: { id: scriptId, projectId },
      select: { name: true },
    })
    if (!found) return fail("Script not found", undefined, 404)
    const active = await db.voiceCall.count({
      where: { scriptId, status: { in: ACTIVE_STATUSES } },
    })
    if (active > 0)
      return fail("A call on this script is still going. Try again after it ends.", undefined, 409)
    // Its calls keep their record: scriptId goes null, scriptName stays.
    await db.voiceScript.delete({ where: { id: scriptId } })
    await createAuditLog(session, {
      action: "voice_agent:script_delete",
      module: "project",
      entityType: "VoiceScript",
      entityId: scriptId,
      changes: { name: found.name },
    })
    return ok({ id: scriptId })
  })
}

// ── Contacts ────────────────────────────────────────────────────────────────────────────────

function isUniqueClash(e: unknown): boolean {
  return (e as { code?: string }).code === "P2002"
}

export async function createVoiceContact(
  projectId: string,
  body: unknown,
): Promise<ActionResult<unknown>> {
  return runAction(async () => {
    const input = voiceContactSchema.parse(body)
    try {
      const contact = await db.voiceContact.create({
        data: {
          projectId,
          name: input.name,
          phone: input.phone,
          tags: input.tags,
          notes: input.notes || null,
          context: input.context || null,
        },
      })
      return ok(serialize(contact))
    } catch (e) {
      if (isUniqueClash(e)) return fail("This number is already in the contacts.", undefined, 409)
      throw e
    }
  })
}

/** Pasted lines. New numbers are added; numbers already there are left as they are. */
export async function bulkAddVoiceContacts(
  projectId: string,
  body: unknown,
): Promise<ActionResult<unknown>> {
  return runAction(async () => {
    const input = voiceContactBulkSchema.parse(body)
    const { contacts, problems } = parseContactLines(input.text, input.extra)
    if (contacts.length === 0) {
      return fail("No usable lines. Write one contact per line: name, phone.", { problems }, 422)
    }
    if (contacts.length > MAX_BULK_CONTACTS) {
      return fail(`At most ${MAX_BULK_CONTACTS} contacts at a time.`, undefined, 422)
    }
    const extraTags = input.tags ?? []
    const result = await db.voiceContact.createMany({
      data: contacts.map((c) => ({
        projectId,
        name: c.name,
        phone: c.phone,
        tags: [...new Set([...c.tags, ...extraTags])].slice(0, 10),
        context: c.context,
      })),
      skipDuplicates: true,
    })
    return ok({
      added: result.count,
      alreadyThere: contacts.length - result.count,
      problems: problems.slice(0, 50),
      problemCount: problems.length,
    })
  })
}

export async function updateVoiceContact(
  projectId: string,
  contactId: string,
  body: unknown,
  session: Session,
): Promise<ActionResult<unknown>> {
  return runAction(async () => {
    const input = voiceContactUpdateSchema.parse(body)
    const found = await db.voiceContact.findFirst({
      where: { id: contactId, projectId },
      select: { doNotCall: true, phone: true },
    })
    if (!found) return fail("Contact not found", undefined, 404)
    const data: Prisma.VoiceContactUpdateInput = {
      ...(input.name !== undefined && { name: input.name }),
      ...(input.phone !== undefined && { phone: input.phone }),
      ...(input.tags !== undefined && { tags: input.tags }),
      ...(input.notes !== undefined && { notes: input.notes || null }),
      ...(input.context !== undefined && { context: input.context || null }),
      ...(input.doNotCall !== undefined && {
        doNotCall: input.doNotCall,
        doNotCallAt: input.doNotCall ? new Date() : null,
      }),
    }
    try {
      const contact = await db.voiceContact.update({ where: { id: contactId }, data })
      if (input.doNotCall !== undefined && input.doNotCall !== found.doNotCall) {
        await createAuditLog(session, {
          action: input.doNotCall ? "voice_agent:do_not_call" : "voice_agent:callable_again",
          module: "project",
          entityType: "VoiceContact",
          entityId: contactId,
          changes: { phone: contact.phone },
        })
      }
      return ok(serialize(contact))
    } catch (e) {
      if (isUniqueClash(e)) return fail("Another contact already has this number.", undefined, 409)
      throw e
    }
  })
}

export async function deleteVoiceContact(
  projectId: string,
  contactId: string,
): Promise<ActionResult<unknown>> {
  return runAction(async () => {
    const found = await db.voiceContact.findFirst({
      where: { id: contactId, projectId },
      select: { doNotCall: true },
    })
    if (!found) return fail("Contact not found", undefined, 404)
    // Deleting would forget the request: the number could be added back and called again.
    if (found.doNotCall) {
      return fail(
        "This person asked not to be called. The contact stays, so the number is never called again.",
        undefined,
        409,
      )
    }
    await db.voiceContact.delete({ where: { id: contactId } })
    return ok({ id: contactId })
  })
}

// ── Calls ───────────────────────────────────────────────────────────────────────────────────

export async function listVoiceCalls(
  projectId: string,
  query: { page?: string | null; status?: string | null; mode?: string | null },
): Promise<ActionResult<unknown>> {
  return runAction(async () => {
    const page = Math.max(1, Number(query.page) || 1)
    const limit = 25
    const where: Prisma.VoiceCallWhereInput = {
      projectId,
      ...(query.status && { status: query.status as VoiceCallStatus }),
      ...((query.mode === "TEST" || query.mode === "REAL") && { mode: query.mode }),
    }
    const [rows, total] = await Promise.all([
      db.voiceCall.findMany({
        where,
        select: CALL_ROW_SELECT,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      db.voiceCall.count({ where }),
    ])
    return ok(
      serialize({
        data: rows,
        pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
      }),
    )
  })
}

export async function getVoiceCall(
  projectId: string,
  callId: string,
): Promise<ActionResult<unknown>> {
  return runAction(async () => {
    const call = await db.voiceCall.findFirst({
      where: { id: callId, projectId },
      select: {
        ...CALL_ROW_SELECT,
        context: true,
        message: true,
        transcript: true,
        connectedAt: true,
        endedAt: true,
      },
    })
    if (!call) return fail("Call not found", undefined, 404)
    return ok(serialize(call))
  })
}

export async function placeVoiceCall(
  projectId: string,
  body: unknown,
  session: Session,
): Promise<ActionResult<PlaceCallResult>> {
  return runAction<PlaceCallResult>(async () => {
    const input = placeCallSchema.parse(body)
    const [project, agent, script] = await Promise.all([
      db.project.findUnique({ where: { id: projectId }, select: { name: true } }),
      loadSettings(projectId),
      db.voiceScript.findFirst({ where: { id: input.scriptId, projectId } }),
    ])
    if (!project) return fail("Project not found", undefined, 404)
    await expireStaleCalls(projectId, agent.maxCallMinutes)

    const contact = input.contactId
      ? await db.voiceContact.findFirst({ where: { id: input.contactId, projectId } })
      : null
    if (input.contactId && !contact) return fail("Contact not found", undefined, 404)
    const phone = contact?.phone ?? normalisePhone(input.phone)
    const name = (contact?.name ?? input.name ?? "").trim()

    // A number typed by hand may belong to a contact who asked not to be called.
    const known =
      contact ??
      (phone
        ? await db.voiceContact.findUnique({ where: { projectId_phone: { projectId, phone } } })
        : null)

    // Asked live: a service that is up but can't really call (e.g. a revoked API key) would
    // ring them and then say nothing.
    const [history, activeCalls, service] = await Promise.all([
      phone && script
        ? db.voiceCall.findMany({
            where: { projectId, phone, scriptId: script.id, mode: "REAL" },
            select: { status: true },
          })
        : Promise.resolve([]),
      db.voiceCall.count({ where: { projectId, status: { in: ACTIVE_STATUSES } } }),
      serviceStatus(),
    ])

    const refusal = callRefusal({
      mode: input.mode,
      phone,
      serviceReady: service.canDial,
      serviceProblem: service.error,
      agent,
      script,
      doNotCall: !!known?.doNotCall,
      realHistory: {
        attempts: history.length,
        connected: history.some((h) => h.status === "COMPLETED"),
      },
      activeCalls,
    })
    if (refusal) {
      return ok({ status: "refused", reason: refusal.reason, message: refusal.message })
    }
    // callRefusal returns null only with a phone and a script.
    const to = phone!
    const s = script!
    // Typed for this call, or else what's saved on the contact (e.g. their cart).
    const context = (input.context !== undefined ? input.context : known?.context)?.trim() || null

    const token = randomBytes(32).toString("base64url")
    const call = await db.voiceCall.create({
      data: {
        projectId,
        scriptId: s.id,
        contactId: known?.id ?? null,
        scriptName: s.name,
        name: name || known?.name || "there",
        phone: to,
        mode: input.mode,
        context,
        status: "DIALING",
        resultTokenHash: createHash("sha256").update(token).digest("hex"),
        placedById: actorStampId(session),
      },
      select: { id: true, name: true },
    })

    const language = s.language ?? agent.language
    const { ttsProvider, voice } = callVoice(agent, s)
    const result = await dial({
      to,
      name: call.name,
      mode: input.mode === "REAL" ? "real" : "test",
      language,
      ttsProvider,
      voice,
      instruction: buildInstruction({
        agentName: agent.agentName,
        brandName: agent.brandName || project.name,
        discloseAi: agent.discloseAi,
        language,
        maxCallMinutes: agent.maxCallMinutes,
        contactName: call.name,
        context,
        script: s,
      }),
      outcomes: allOutcomes(s.outcomes),
      takeMessages: s.takeMessages,
      ringTimeoutSecs: agent.ringTimeoutSecs,
      timeLimitSecs: agent.maxCallMinutes * 60,
      resultUrl: resultUrl(call.id),
      resultToken: token,
    })

    if (!result.ok) {
      await db.voiceCall.update({
        where: { id: call.id },
        data: { status: "FAILED", error: result.error, endedAt: new Date() },
      })
      return ok({ status: "failed", callId: call.id, message: result.error })
    }
    await db.voiceCall.update({ where: { id: call.id }, data: { agentRef: result.ref } })
    await createAuditLog(session, {
      action: "voice_agent:call",
      module: "project",
      entityType: "VoiceCall",
      entityId: call.id,
      changes: { mode: input.mode, script: s.name, phone: to },
    })
    return ok({ status: "dialing", callId: call.id })
  })
}
