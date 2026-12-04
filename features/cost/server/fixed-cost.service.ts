import "server-only"

import type { Session } from "next-auth"
import { db } from "@/server/db"
import { actorStampId, createAuditLog } from "@/lib/audit"
import { indiaToday } from "@/lib/dates"
import { getAuditMeta } from "@/server/action-guard"
import { fail, ok, runAction, type ActionResult } from "@/server/action-result"
import {
  COMBINED_PROJECTS,
  DEFAULT_FIXED_COSTS,
  FIXED_COST_HOURS_PER_DAY,
  countActiveProjects,
  expandCombined,
  fixedRate,
  fixedTotal,
  monthOfDay,
  round2,
} from "../lib/fixed-cost"
import { fixedCostQuerySchema, saveFixedCostSchema } from "../schemas/fixed-cost.schema"
import type { FixedCostView } from "../types"
import { canEditFixedCost, canSeeMoney } from "./cost-access"
import { loadFixedMonths, projectOptions } from "./fixed-cost.queries"

async function viewOf(month: string, session: Session): Promise<FixedCostView> {
  const [resolved, projects] = await Promise.all([
    loadFixedMonths([month]).then((m) => m.get(month)!),
    projectOptions(),
  ])
  // Nothing saved anywhere yet: start from the office's usual rows, nothing ticked.
  const items =
    resolved.source === "none" ? DEFAULT_FIXED_COSTS.map((i) => ({ ...i })) : resolved.items
  const total = fixedTotal(items)
  const known = new Set(projects.map((p) => p.id))
  const projectIds = resolved.projectIds.filter((id) => known.has(id))
  // RUDIONE and LEOCYM ticked together count as one (COMBINED_PROJECTS).
  const activeCount = countActiveProjects(projectIds)
  const rate = fixedRate(total, activeCount, resolved.working.workingDays)
  const updatedBy = resolved.updatedById
    ? await db.employee.findUnique({
        where: { id: resolved.updatedById },
        select: { firstName: true, lastName: true },
      })
    : null

  return {
    month,
    source: resolved.source,
    sourceMonth: resolved.sourceMonth,
    items,
    projectIds,
    activeCount,
    projects,
    combined: COMBINED_PROJECTS.map((g) => [...g]),
    weekdays: resolved.working.weekdays,
    holidays: [...resolved.holidayNames].map(([date, name]) => ({ date, name })),
    workingDays: resolved.working.workingDays,
    hoursPerDay: FIXED_COST_HOURS_PER_DAY,
    total,
    perProject: rate ? round2(rate.perProject) : null,
    perProjectDay: rate ? round2(rate.perProjectDay) : null,
    perHour: rate ? round2(rate.perHour) : null,
    canEdit: canEditFixedCost(session),
    updatedAt: resolved.updatedAt?.toISOString() ?? null,
    updatedByName: updatedBy ? `${updatedBy.firstName} ${updatedBy.lastName ?? ""}`.trim() : null,
  }
}

const NOT_ALLOWED = "Only HR, payroll and admins can see the fixed cost"

/** The Fixed cost tab for one month (default: this month, India). */
export async function getFixedCost(
  input: unknown,
  session: Session,
): Promise<ActionResult<FixedCostView>> {
  return runAction(async () => {
    if (!canSeeMoney(session)) return fail(NOT_ALLOWED, undefined, 403)
    const q = fixedCostQuerySchema.parse(input)
    return ok(await viewOf(q.month ?? monthOfDay(indiaToday()), session))
  })
}

/**
 * Save a month's fixed cost: its rows and the projects ticked as active. Replaces what that month
 * had; earlier months keep theirs, later months without their own figures now carry these.
 */
export async function saveFixedCost(
  input: unknown,
  session: Session,
): Promise<ActionResult<FixedCostView>> {
  return runAction(async () => {
    if (!canEditFixedCost(session)) {
      return fail("Only admins can change the fixed cost", undefined, 403)
    }
    const parsed = saveFixedCostSchema.parse(input)
    // Ticking RUDIONE or LEOCYM ticks both: they are one project.
    const data = { ...parsed, projectIds: expandCombined(parsed.projectIds) }

    // Only projects that exist (in this company) can be ticked.
    const found = await db.project.findMany({
      where: { id: { in: data.projectIds } },
      select: { id: true },
    })
    if (found.length !== data.projectIds.length) {
      return fail(
        "Some of the ticked projects no longer exist. Reload and tick them again.",
        undefined,
        422,
      )
    }

    const before = (await loadFixedMonths([data.month])).get(data.month)!
    const items = data.items.map((i, sortOrder) => ({
      name: i.name.trim().replace(/\s+/g, " "),
      amount: round2(i.amount),
      sortOrder,
    }))

    const monthId = await db.$transaction(async (tx) => {
      const existing = await tx.fixedCostMonth.findFirst({
        where: { month: data.month },
        select: { id: true },
      })
      let id: string
      if (existing) {
        id = existing.id
        await tx.fixedCostItem.deleteMany({ where: { monthId: id } })
        await tx.fixedCostProject.deleteMany({ where: { monthId: id } })
        await tx.fixedCostMonth.update({
          where: { id },
          data: { updatedById: actorStampId(session) },
        })
      } else {
        id = (
          await tx.fixedCostMonth.create({
            data: { month: data.month, updatedById: actorStampId(session) },
            select: { id: true },
          })
        ).id
      }
      await tx.fixedCostItem.createMany({ data: items.map((i) => ({ ...i, monthId: id })) })
      if (data.projectIds.length > 0) {
        await tx.fixedCostProject.createMany({
          data: data.projectIds.map((projectId) => ({ monthId: id, projectId })),
        })
      }
      return id
    })

    await createAuditLog(session, {
      action: "fixed_cost.save",
      module: "payroll",
      entityType: "FixedCostMonth",
      entityId: monthId,
      changes: {
        month: data.month,
        before:
          before.source === "saved"
            ? {
                total: before.total,
                items: before.items,
                projects: countActiveProjects(before.projectIds),
              }
            : null,
        after: {
          total: fixedTotal(items),
          items: items.map(({ name, amount }) => ({ name, amount })),
          projects: countActiveProjects(data.projectIds),
        },
      },
      // Outside a request (a script) there are no headers to read; the save already happened.
      ...(await getAuditMeta().catch(() => ({}))),
    })

    return ok(await viewOf(data.month, session))
  })
}
