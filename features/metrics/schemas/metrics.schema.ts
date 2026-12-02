import { z } from "zod"
import { CHANNELS, GOOD_WHEN, UNITS } from "../lib/metrics"

const week = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a week")
const text = (max: number) => z.string().trim().max(max).nullable().optional()
/** "" from a cleared input means "none". */
const blankIsNull = (v: unknown) => (typeof v === "string" && v.trim() === "" ? null : v)
const num = z.preprocess(blankIsNull, z.number().finite().nullable().optional())

const metricFields = z.object({
  channel: z.enum(CHANNELS),
  name: z.string().trim().min(1, "Name the metric").max(120),
  unit: z.enum(UNITS),
  howTo: text(600),
  healthyMin: num,
  healthyMax: num,
  goodWhen: z.enum(GOOD_WHEN),
  healthyNote: text(120),
  sortOrder: z.number().int().min(0).max(9999).optional(),
})

export const createMetricSchema = metricFields.extend({
  unit: z.enum(UNITS).default("NUMBER"),
  goodWhen: z.enum(GOOD_WHEN).default("UP"),
})

// Built from the fields without defaults: zod 4's .partial() keeps a default, so a PATCH that only
// renames would otherwise reset the unit and direction.
export const updateMetricSchema = metricFields.partial()

/**
 * Numbers for one week. The sheet saves a box at a time; a whole week can go in one call. A note
 * left out is left as it is.
 */
export const saveEntriesSchema = z.object({
  weekStart: week,
  values: z
    .array(
      z.object({
        metricId: z.string().uuid(),
        value: num,
        note: text(300),
      }),
    )
    .min(1, "There is nothing to save")
    .max(200),
})

/** Which of the project's metrics the scorecard shows; the rest are hidden, their numbers kept. */
export const metricSelectionSchema = z.object({
  activeIds: z.array(z.string().uuid()).min(1, "Keep at least one metric").max(500),
})

/** The `compare` query: how many weeks back the comparison column looks. */
export const compareWeeksSchema = z.coerce.number().int().min(1).max(52).catch(1)

export type CreateMetricInput = z.infer<typeof createMetricSchema>
export type UpdateMetricInput = z.infer<typeof updateMetricSchema>
export type SaveEntriesInput = z.infer<typeof saveEntriesSchema>
export type MetricSelectionInput = z.infer<typeof metricSelectionSchema>
