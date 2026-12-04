import { z } from "zod"
import { MAX_FIXED_COST_AMOUNT, MAX_FIXED_COST_ITEMS } from "../lib/fixed-cost"

export const fixedCostMonthSchema = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Use a month like 2026-12")

/** GET /api/cost/fixed: one month (default this month, India). */
export const fixedCostQuerySchema = z.object({ month: fixedCostMonthSchema.optional() })

const itemSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Give every row a name")
    .max(80, "Keep a row's name under 80 characters"),
  amount: z
    // zod 4 numbers already refuse NaN and Infinity.
    .number({ error: "Each amount is a number in rupees" })
    .min(0, "An amount can't be below 0")
    .max(MAX_FIXED_COST_AMOUNT, "That amount is too large"),
})

/** PUT /api/cost/fixed: a month's rows and the projects ticked as active. Replaces what was saved. */
export const saveFixedCostSchema = z.object({
  month: fixedCostMonthSchema,
  items: z
    .array(itemSchema)
    .min(1, "Add at least one cost")
    .max(MAX_FIXED_COST_ITEMS, `At most ${MAX_FIXED_COST_ITEMS} rows`)
    .refine(
      (items) => new Set(items.map((i) => i.name.trim().toLowerCase())).size === items.length,
      "Two rows have the same name",
    ),
  projectIds: z
    .array(z.string().min(1))
    .max(500)
    .refine((ids) => new Set(ids).size === ids.length, "A project is ticked twice"),
})

export type SaveFixedCostInput = z.infer<typeof saveFixedCostSchema>
