import { z } from "zod"

/** Enough for a picker that lists everyone at once (the monitoring owner select). */
export const PEOPLE_OPTIONS_MAX = 500

/** GET /api/people/options?search=&limit= */
export const peopleOptionsQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  limit: z.coerce.number().int().min(1).max(PEOPLE_OPTIONS_MAX).default(20),
})

export type PeopleOptionsQuery = z.infer<typeof peopleOptionsQuerySchema>
