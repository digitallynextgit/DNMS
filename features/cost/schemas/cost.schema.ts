import { z } from "zod"

import { MAX_HOURS_PER_DAY } from "../lib/cost"

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date in the form YYYY-MM-DD")

export const weekQuerySchema = z.object({
  week: isoDate.optional(),
  employeeId: z.string().uuid().optional(),
})

/** One typed day. hours 0 means "remove this row", which is how a cleared box reaches the server. */
export const saveHoursSchema = z.object({
  employeeId: z.string().uuid(),
  entries: z
    .array(
      z.object({
        projectId: z.string().uuid().nullable(),
        workedOn: isoDate,
        hours: z.number().min(0).max(MAX_HOURS_PER_DAY),
        note: z.string().max(500).nullable().optional(),
      }),
    )
    .max(200, "Too many rows in one save"),
})

export const lockWeekSchema = z.object({
  week: isoDate,
  /** Locking again recomputes and overwrites the snapshot; unlocking deletes it. */
  unlock: z.boolean().optional(),
})

export type SaveHoursInput = z.infer<typeof saveHoursSchema>
export type LockWeekInput = z.infer<typeof lockWeekSchema>
