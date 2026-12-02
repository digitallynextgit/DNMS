import { z } from "zod"

import { MAX_RANGE_DAYS } from "../lib/targets"

const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2026-12-01")
  .refine((s) => {
    const d = new Date(`${s}T00:00:00.000Z`)
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s
  }, "Not a real date")

/**
 * GET /api/goals/targets: ?month=2026-12 for the popup, ?summary=1 for the floating button. from/to
 * pick the days the range column adds up (default: today); send both or neither.
 */
export const targetsQuerySchema = z
  .object({
    month: z
      .string()
      .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Use a month like 2026-12")
      .optional(),
    from: day.optional(),
    to: day.optional(),
    summary: z
      .enum(["0", "1", "true", "false"])
      .optional()
      .transform((v) => v === "1" || v === "true"),
  })
  .refine((q) => (q.from === undefined) === (q.to === undefined), {
    message: "Send both from and to, or neither",
    path: ["to"],
  })
  .refine((q) => !q.from || !q.to || q.from <= q.to, {
    message: "from must be on or before to",
    path: ["to"],
  })
  .refine(
    (q) =>
      !q.from ||
      !q.to ||
      (Date.parse(`${q.to}T00:00:00Z`) - Date.parse(`${q.from}T00:00:00Z`)) / 86_400_000 <
        MAX_RANGE_DAYS,
    { message: "Pick a range of three years or less", path: ["from"] },
  )

export type TargetsQuery = z.infer<typeof targetsQuerySchema>
