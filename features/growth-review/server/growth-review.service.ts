import "server-only"

import { db } from "@/server/db"
import { NotFoundError, ValidationError } from "@/lib/errors"
import { growthMetric, isValidValue, selectedMetrics } from "../lib/catalogue"
import type { GrowthReviewPatch, GrowthValuePatch } from "../schemas/growth-review.schema"
import type { GrowthPeriod, GrowthReviewView } from "../types"

// Analytics > Growth review: the H2S weekly review sheet, one per project. The metrics come from
// the catalogue in code; the database holds each project's two periods, its choice of metrics, and
// the numbers. Rows appear on first save (upsert).

const ymd = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null)
const dayDate = (day: string) => new Date(`${day}T00:00:00.000Z`)

function periodOf(from: Date | null, to: Date | null): GrowthPeriod | null {
  const f = ymd(from)
  const t = ymd(to)
  return f && t ? { from: f, to: t } : null
}

export async function getGrowthReview(
  projectId: string,
  canChoose: boolean,
): Promise<GrowthReviewView> {
  const [review, values] = await Promise.all([
    db.projectGrowthReview.findUnique({ where: { projectId } }),
    db.projectGrowthValue.findMany({
      where: { projectId },
      select: { metricKey: true, previous: true, current: true },
    }),
  ])
  const byKey = new Map(values.map((v) => [v.metricKey, v]))
  const metricKeys = review?.metricKeys ?? []
  return {
    previous: review ? periodOf(review.previousFrom, review.previousTo) : null,
    current: review ? periodOf(review.currentFrom, review.currentTo) : null,
    rows: selectedMetrics(metricKeys).map((m, i) => ({
      key: m.key,
      srNo: i + 1,
      channel: m.channel,
      name: m.name,
      howTo: m.howTo,
      healthy: m.healthy,
      parts: m.parts,
      previous: byKey.get(m.key)?.previous ?? "",
      current: byKey.get(m.key)?.current ?? "",
    })),
    metricKeys,
    canChoose,
  }
}

/** The periods (anyone on the project) and the metric choice (the route checks who may). */
export async function updateGrowthReview(
  projectId: string,
  patch: GrowthReviewPatch,
  canChoose: boolean,
): Promise<GrowthReviewView> {
  const data: {
    previousFrom?: Date | null
    previousTo?: Date | null
    currentFrom?: Date | null
    currentTo?: Date | null
    metricKeys?: string[]
  } = {}
  if (patch.previous !== undefined) {
    data.previousFrom = patch.previous ? dayDate(patch.previous.from) : null
    data.previousTo = patch.previous ? dayDate(patch.previous.to) : null
  }
  if (patch.current !== undefined) {
    data.currentFrom = patch.current ? dayDate(patch.current.from) : null
    data.currentTo = patch.current ? dayDate(patch.current.to) : null
  }
  if (patch.metricKeys !== undefined) data.metricKeys = [...new Set(patch.metricKeys)]
  await db.projectGrowthReview.upsert({
    where: { projectId },
    create: { projectId, ...data },
    update: data,
  })
  return getGrowthReview(projectId, canChoose)
}

/** One metric's numbers. Returns just what was saved: the sheet keeps its own typing state. */
export async function setGrowthValue(
  projectId: string,
  key: string,
  patch: GrowthValuePatch,
  actorId: string | null,
): Promise<{ key: string; previous: string; current: string }> {
  const metric = growthMetric(key)
  if (!metric) throw new NotFoundError("Metric")
  for (const v of [patch.previous, patch.current]) {
    if (v !== undefined && !isValidValue(v, metric.parts.length)) {
      throw new ValidationError(
        metric.parts.length > 1
          ? `Enter numbers only (${metric.parts.map((p) => p.label).join(" / ")})`
          : "Enter a number only",
      )
    }
  }
  const data = {
    ...(patch.previous !== undefined ? { previous: patch.previous } : {}),
    ...(patch.current !== undefined ? { current: patch.current } : {}),
    updatedById: actorId,
  }
  const row = await db.projectGrowthValue.upsert({
    where: { projectId_metricKey: { projectId, metricKey: key } },
    create: { projectId, metricKey: key, ...data },
    update: data,
    select: { metricKey: true, previous: true, current: true },
  })
  return { key: row.metricKey, previous: row.previous, current: row.current }
}
