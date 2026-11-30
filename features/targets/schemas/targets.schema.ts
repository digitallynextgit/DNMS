import { z } from "zod"

/** GET /api/goals/targets: ?month=2026-12 for the popup, ?summary=1 for the floating button. */
export const targetsQuerySchema = z.object({
  month: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Use a month like 2026-12")
    .optional(),
  summary: z
    .enum(["0", "1", "true", "false"])
    .optional()
    .transform((v) => v === "1" || v === "true"),
})

export type TargetsQuery = z.infer<typeof targetsQuerySchema>
