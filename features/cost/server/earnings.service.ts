import "server-only"

import type { Session } from "next-auth"
import { z } from "zod"
import { db } from "@/server/db"
import { actorStampId, createAuditLog } from "@/lib/audit"
import { indiaToday } from "@/lib/dates"
import { getAuditMeta } from "@/server/action-guard"
import { fail, ok, runAction, type ActionResult } from "@/server/action-result"
import { resolveProjectId } from "@/features/projects/server/project-access"
import { MAX_EARNINGS } from "../lib/cost"
import { round2 } from "../lib/fixed-cost"
import type { ProjectEarnings } from "../types"
import { canSeeMoney } from "./cost-access"

/** PUT /api/projects/[id]/earnings: rupees, 0 or more; null clears it. */
export const saveEarningsSchema = z.object({
  earnings: z
    .number({ error: "Earnings is a number in rupees" })
    .min(0, "Earnings can't be below 0")
    .max(MAX_EARNINGS, "That amount is too large")
    .nullable(),
})

const NOT_ALLOWED = "Only admins, HR and payroll can see or change a project's earnings"

const isoOf = (d: Date) => d.toISOString().slice(0, 10)
const nameOf = (e: { firstName: string; lastName: string | null } | null) =>
  e ? `${e.firstName} ${e.lastName ?? ""}`.trim() : null

async function viewOf(projectId: string, session: Session): Promise<ProjectEarnings | null> {
  const p = await db.project.findUnique({
    where: { id: projectId },
    select: { id: true, earnings: true, earningsUpdatedAt: true, earningsUpdatedById: true },
  })
  if (!p) return null
  const changes = await db.projectEarningsChange.findMany({
    where: { projectId },
    orderBy: { changedAt: "desc" },
    select: {
      earnings: true,
      previous: true,
      effectiveFrom: true,
      changedAt: true,
      changedById: true,
    },
  })
  const ids = [
    ...new Set(
      [p.earningsUpdatedById, ...changes.map((c) => c.changedById)].filter(
        (id): id is string => !!id,
      ),
    ),
  ]
  const people = ids.length
    ? await db.employee.findMany({
        where: { id: { in: ids } },
        select: { id: true, firstName: true, lastName: true },
      })
    : []
  const byId = new Map(people.map((e) => [e.id, nameOf(e)]))
  return {
    projectId: p.id,
    earnings: p.earnings,
    updatedAt: p.earningsUpdatedAt?.toISOString() ?? null,
    updatedByName: p.earningsUpdatedById ? (byId.get(p.earningsUpdatedById) ?? null) : null,
    canEdit: canSeeMoney(session),
    history: changes.map((c) => ({
      earnings: c.earnings,
      previous: c.previous,
      effectiveFrom: isoOf(c.effectiveFrom),
      changedAt: c.changedAt.toISOString(),
      changedByName: c.changedById ? (byId.get(c.changedById) ?? null) : null,
    })),
  }
}

/** A project's earnings (Overview) and their history, for admins, HR and payroll. */
export async function getProjectEarnings(
  idOrSlug: string,
  session: Session,
): Promise<ActionResult<ProjectEarnings>> {
  return runAction(async () => {
    if (!canSeeMoney(session)) return fail(NOT_ALLOWED, undefined, 403)
    const projectId = await resolveProjectId(idOrSlug)
    const view = projectId ? await viewOf(projectId, session) : null
    return view ? ok(view) : fail("Project not found", undefined, 404)
  })
}

/**
 * Set (or clear) what the company earns from a project. The new figure applies on Project cost from
 * today (India) on; earlier days keep theirs. The change is kept in the project's earnings history
 * (who, when, from what) and the audit log. Saving the same figure again changes nothing.
 */
export async function saveProjectEarnings(
  idOrSlug: string,
  input: unknown,
  session: Session,
): Promise<ActionResult<ProjectEarnings>> {
  return runAction(async () => {
    if (!canSeeMoney(session)) return fail(NOT_ALLOWED, undefined, 403)
    const { earnings } = saveEarningsSchema.parse(input)
    const projectId = await resolveProjectId(idOrSlug)
    if (!projectId) return fail("Project not found", undefined, 404)
    const before = await db.project.findUnique({
      where: { id: projectId },
      select: { earnings: true, name: true },
    })
    if (!before) return fail("Project not found", undefined, 404)

    const value = earnings === null ? null : round2(earnings)
    if (value === before.earnings) return ok((await viewOf(projectId, session))!)

    const now = new Date()
    const actor = actorStampId(session)
    const effectiveFrom = indiaToday()
    await db.$transaction(async (tx) => {
      await tx.project.update({
        where: { id: projectId },
        data: { earnings: value, earningsUpdatedAt: now, earningsUpdatedById: actor },
      })
      await tx.projectEarningsChange.create({
        data: {
          projectId,
          earnings: value,
          previous: before.earnings,
          effectiveFrom: new Date(`${effectiveFrom}T00:00:00.000Z`),
          changedById: actor,
          changedAt: now,
        },
      })
    })
    await createAuditLog(session, {
      action: "project.earnings",
      module: "project",
      entityType: "Project",
      entityId: projectId,
      changes: { project: before.name, before: before.earnings, after: value, effectiveFrom },
      // Outside a request (a script) there are no headers to read; the change already happened.
      ...(await getAuditMeta().catch(() => ({}))),
    })
    return ok((await viewOf(projectId, session))!)
  })
}
