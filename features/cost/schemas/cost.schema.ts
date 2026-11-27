import { z } from "zod"

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date in the form YYYY-MM-DD")

export const weekQuerySchema = z.object({
  week: isoDate.optional(),
  employeeId: z.string().uuid().optional(),
})

export const lockWeekSchema = z.object({
  week: isoDate,
  /** Locking again recomputes and overwrites the snapshot; unlocking deletes it. */
  unlock: z.boolean().optional(),
})

export type LockWeekInput = z.infer<typeof lockWeekSchema>
