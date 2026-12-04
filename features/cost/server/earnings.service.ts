import "server-only"

import type { Session } from "next-auth"
import { z } from "zod"
import { db } from "@/server/db"
import { actorStampId, createAuditLog } from "@/lib/audit"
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

async function viewOf(projectId: string, session: Session): Promise<ProjectEarnings | null> {
  const p = await db.project.findUnique({
    where: { id: projectId },
    select: { id: true, earnings: true, earningsUpdatedAt: true, earningsUpdatedById: true },
  })
  if (!p) return null
  const by = p.earningsUpdatedById
    ? await db.employee.findUnique({
        where: { id: p.earningsUpdatedById },
        select: { firstName: true, lastName: true },
      })
    : null
  return {
    projectId: p.id,
    earnings: p.earnings,
    updatedAt: p.earningsUpdatedAt?.toISOString() ?? null,
    updatedByName: by ? `${by.firstName} ${by.lastName ?? ""}`.trim() : null,
    canEdit: canSeeMoney(session),
  }
}

/** A project's earnings (Overview), for admins, HR and payroll. */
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
 * Set (or clear) what the company earns from a project. Project cost shows it beside the project's
 * cost, with profitability = earnings - total. Audited.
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
    await db.project.update({
      where: { id: projectId },
      data: {
        earnings: value,
        earningsUpdatedAt: new Date(),
        earningsUpdatedById: actorStampId(session),
      },
    })
    await createAuditLog(session, {
      action: "project.earnings",
      module: "project",
      entityType: "Project",
      entityId: projectId,
      changes: { project: before.name, before: before.earnings, after: value },
      // Outside a request (a script) there are no headers to read; the change already happened.
      ...(await getAuditMeta().catch(() => ({}))),
    })
    return ok((await viewOf(projectId, session))!)
  })
}
