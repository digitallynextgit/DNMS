import { z } from "zod"
import { daysFromTo } from "@/lib/dates"
import { MAX_COST_RANGE_DAYS } from "../lib/cost-range"

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date in the form YYYY-MM-DD")

/** Which days the board covers: from-to, or the week around `week`, or (neither) this week so far. */
export const boardQuerySchema = z
  .object({
    from: isoDate.optional(),
    to: isoDate.optional(),
    week: isoDate.optional(),
    employeeId: z.string().uuid().optional(),
  })
  .refine((v) => !!v.from === !!v.to, {
    message: "Give both from and to, or neither",
    path: ["to"],
  })
  .refine((v) => !v.from || !v.to || v.from <= v.to, {
    message: "from must be on or before to",
    path: ["from"],
  })
  .refine((v) => !v.from || !v.to || daysFromTo(v.from, v.to) < MAX_COST_RANGE_DAYS, {
    message: `Pick at most ${MAX_COST_RANGE_DAYS} days`,
    path: ["to"],
  })

export const lockWeekSchema = z.object({
  week: isoDate,
  /** Locking again recomputes and overwrites the snapshot; unlocking deletes it. */
  unlock: z.boolean().optional(),
})

export type BoardQuery = z.infer<typeof boardQuerySchema>
export type LockWeekInput = z.infer<typeof lockWeekSchema>
