import { z } from "zod"

import { GROWTH_METRICS } from "../lib/catalogue"

const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2026-12-01")
  .refine((s) => {
    const d = new Date(`${s}T00:00:00.000Z`)
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s
  }, "Not a real date")

const period = z
  .object({ from: day, to: day })
  .refine((p) => p.from <= p.to, {
    message: "The start must be on or before the end",
    path: ["to"],
  })
  .nullable()

const KEYS = new Set(GROWTH_METRICS.map((m) => m.key))

/** PATCH /api/projects/[id]/growth-review: the periods, and (managers) which metrics it uses. */
export const growthReviewPatchSchema = z
  .object({
    previous: period.optional(),
    current: period.optional(),
    metricKeys: z
      // Empty = every metric.
      .array(z.string().refine((k) => KEYS.has(k), "Unknown metric"))
      .max(GROWTH_METRICS.length)
      .optional(),
  })
  .refine((p) => Object.values(p).some((v) => v !== undefined), "Nothing to change")

export type GrowthReviewPatch = z.infer<typeof growthReviewPatchSchema>

/** PUT /api/projects/[id]/growth-review/values/[key]: one or both numbers; the metric checks shape. */
export const growthValuePatchSchema = z
  .object({
    previous: z.string().max(40).optional(),
    current: z.string().max(40).optional(),
  })
  .refine((p) => p.previous !== undefined || p.current !== undefined, "Nothing to change")

export type GrowthValuePatch = z.infer<typeof growthValuePatchSchema>
