import "server-only"

import type { Session } from "next-auth"
import { db } from "@/server/db"
import { NotFoundError } from "@/lib/errors"
import { canAccessProject, canManageProject } from "@/features/projects/server/project-access"
import { shiftWeek, STANDARD_METRICS, weekStartOf } from "../lib/metrics"
import type {
  CreateMetricInput,
  MetricSelectionInput,
  SaveEntriesInput,
  UpdateMetricInput,
} from "../schemas/metrics.schema"
import type { MetricRow, MetricsBoard } from "../types"

const asDate = (weekStart: string) => new Date(`${weekStart}T00:00:00.000Z`)

export async function metricsAccess(session: Session, projectId: string) {
  if (!(await canAccessProject(session, projectId))) return { canView: false, canManage: false }
  return { canView: true, canManage: await canManageProject(session, projectId) }
}

/**
 * A project's scorecard lines: the standard set on first open, and any standard metric added to
 * the set since. Matching is by name across hidden metrics too, so one a manager hid stays hidden.
 * Seeding here rather than at project creation means older projects get it as well.
 */
export async function ensureMetrics(projectId: string): Promise<void> {
  const have = await db.projectMetric.findMany({ where: { projectId }, select: { name: true } })
  const names = new Set(have.map((m) => m.name.toLowerCase()))
  for (const m of STANDARD_METRICS) {
    if ([m.name, ...(m.formerNames ?? [])].some((n) => names.has(n.toLowerCase()))) continue
    // One at a time: createMany trips the pg adapter here (see the roles route).
    await db.projectMetric.create({
      data: {
        projectId,
        channel: m.channel,
        name: m.name,
        unit: m.unit,
        howTo: m.howTo,
        healthyMin: m.healthyMin ?? null,
        healthyMax: m.healthyMax ?? null,
        goodWhen: m.goodWhen ?? "UP",
        healthyNote: m.healthyNote ?? null,
        sortOrder: m.order,
      },
    })
  }
}

/** The scorecard for one week, with the week it is compared with (`compare` weeks before). */
export async function getBoard(
  projectId: string,
  session: Session,
  weekStartRaw?: string | null,
  compare = 1,
): Promise<MetricsBoard> {
  await ensureMetrics(projectId)
  const weekStart = weekStartRaw ? weekStartOf(weekStartRaw) : weekStartOf(new Date())
  const compareWeek = shiftWeek(weekStart, -compare)

  const all = await db.projectMetric.findMany({
    where: { projectId },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: {
      id: true,
      channel: true,
      name: true,
      unit: true,
      howTo: true,
      healthyMin: true,
      healthyMax: true,
      goodWhen: true,
      healthyNote: true,
      sortOrder: true,
      isActive: true,
      entries: {
        where: { weekStart: { in: [asDate(weekStart), asDate(compareWeek)] } },
        select: { weekStart: true, value: true, note: true },
      },
    },
  })

  const rows: MetricRow[] = all
    .filter((m) => m.isActive)
    .map((m) => {
      const cur = m.entries.find((e) => e.weekStart.toISOString().slice(0, 10) === weekStart)
      const prev = m.entries.find((e) => e.weekStart.toISOString().slice(0, 10) === compareWeek)
      const { entries: _entries, isActive: _isActive, ...rest } = m
      return {
        ...rest,
        current: cur?.value ?? null,
        previous: prev?.value ?? null,
        note: cur?.note ?? null,
      }
    })

  const filled = await db.projectMetricEntry.findMany({
    where: { metric: { projectId }, value: { not: null } },
    distinct: ["weekStart"],
    orderBy: { weekStart: "desc" },
    select: { weekStart: true },
    take: 52,
  })

  return {
    weekStart,
    compareWeek,
    metrics: rows,
    choices: all.map((m) => ({ id: m.id, channel: m.channel, name: m.name, isActive: m.isActive })),
    canManage: (await metricsAccess(session, projectId)).canManage,
    filledWeeks: filled.map((f) => f.weekStart.toISOString().slice(0, 10)),
  }
}

export async function createMetric(projectId: string, input: CreateMetricInput) {
  // A custom metric goes to the end of its channel, so the sheet keeps its channel grouping.
  const inChannel = await db.projectMetric.findFirst({
    where: { projectId, channel: input.channel },
    orderBy: { sortOrder: "desc" },
    select: { sortOrder: true },
  })
  const last =
    inChannel ??
    (await db.projectMetric.findFirst({
      where: { projectId },
      orderBy: { sortOrder: "desc" },
      select: { sortOrder: true },
    }))
  return db.projectMetric.create({
    data: {
      projectId,
      channel: input.channel,
      name: input.name,
      unit: input.unit,
      howTo: input.howTo ?? null,
      healthyMin: input.healthyMin ?? null,
      healthyMax: input.healthyMax ?? null,
      goodWhen: input.goodWhen,
      healthyNote: input.healthyNote ?? null,
      sortOrder: input.sortOrder ?? (last?.sortOrder ?? 0) + 1,
    },
    select: { id: true },
  })
}

async function metricFor(projectId: string, metricId: string) {
  const m = await db.projectMetric.findFirst({
    where: { id: metricId, projectId },
    select: { id: true },
  })
  if (!m) throw new NotFoundError("Metric")
  return m
}

export async function updateMetric(projectId: string, metricId: string, input: UpdateMetricInput) {
  await metricFor(projectId, metricId)
  return db.projectMetric.update({
    where: { id: metricId },
    data: {
      ...(input.channel === undefined ? {} : { channel: input.channel }),
      ...(input.name === undefined ? {} : { name: input.name }),
      ...(input.unit === undefined ? {} : { unit: input.unit }),
      ...(input.howTo === undefined ? {} : { howTo: input.howTo }),
      ...(input.healthyMin === undefined ? {} : { healthyMin: input.healthyMin }),
      ...(input.healthyMax === undefined ? {} : { healthyMax: input.healthyMax }),
      ...(input.goodWhen === undefined ? {} : { goodWhen: input.goodWhen }),
      ...(input.healthyNote === undefined ? {} : { healthyNote: input.healthyNote }),
      ...(input.sortOrder === undefined ? {} : { sortOrder: input.sortOrder }),
    },
    select: { id: true },
  })
}

/** Soft delete: the line leaves the scorecard, past weeks keep their numbers. */
export async function removeMetric(projectId: string, metricId: string) {
  await metricFor(projectId, metricId)
  await db.projectMetric.update({ where: { id: metricId }, data: { isActive: false } })
}

/**
 * Show exactly these metrics and hide the rest. Hidden ones keep their numbers and come back with
 * them when shown again. Ids from another project are ignored.
 */
export async function setActiveMetrics(
  projectId: string,
  input: MetricSelectionInput,
): Promise<{ shown: number; hidden: number }> {
  const ids = [...new Set(input.activeIds)]
  const shown = await db.projectMetric.updateMany({
    where: { projectId, id: { in: ids } },
    data: { isActive: true },
  })
  const hidden = await db.projectMetric.updateMany({
    where: { projectId, id: { notIn: ids }, isActive: true },
    data: { isActive: false },
  })
  return { shown: shown.count, hidden: hidden.count }
}

/**
 * Save numbers for one week. A cleared box removes that number rather than storing a nought; the
 * row itself goes only when it has no note either. A note left out of the input is left alone.
 */
export async function saveEntries(
  projectId: string,
  actorId: string | null,
  input: SaveEntriesInput,
): Promise<{ saved: number; cleared: number }> {
  const weekStart = asDate(weekStartOf(input.weekStart))
  const mine = await db.projectMetric.findMany({
    where: { projectId, id: { in: input.values.map((v) => v.metricId) } },
    select: { id: true },
  })
  const allowed = new Set(mine.map((m) => m.id))

  let saved = 0
  let cleared = 0
  for (const v of input.values) {
    if (!allowed.has(v.metricId)) continue
    const where = { metricId_weekStart: { metricId: v.metricId, weekStart } }
    const note = v.note === undefined ? undefined : v.note?.trim() || null
    const value = v.value ?? null

    if (value == null) {
      const existing = await db.projectMetricEntry.findUnique({ where, select: { note: true } })
      const keptNote = note === undefined ? (existing?.note ?? null) : note
      if (!keptNote) {
        if (existing) {
          await db.projectMetricEntry.delete({ where })
          cleared++
        }
        continue
      }
    }

    await db.projectMetricEntry.upsert({
      where,
      create: { metricId: v.metricId, weekStart, value, note: note ?? null, enteredById: actorId },
      update: { value, ...(note === undefined ? {} : { note }), enteredById: actorId },
    })
    saved++
  }
  return { saved, cleared }
}
