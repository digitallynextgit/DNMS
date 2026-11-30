import { NextRequest } from "next/server"
import type { Session } from "next-auth"

import { withSession } from "@/server/api-handler"
import { ok } from "@/lib/api-response"
import { getTargets, getTargetsSummary } from "@/features/targets/server/targets.queries"
import { targetsQuerySchema } from "@/features/targets/schemas/targets.schema"

// The Targets popup (?month=2026-12) and its floating button (?summary=1). withSession, not a
// permission gate: staff only (client accounts get 403), and the query scopes what each person sees.
export const dynamic = "force-dynamic"

export const GET = withSession(
  async (req: NextRequest, _ctx: { params: Record<string, string> }, session: Session) => {
    const query = targetsQuerySchema.parse({
      month: req.nextUrl.searchParams.get("month") ?? undefined,
      summary: req.nextUrl.searchParams.get("summary") ?? undefined,
    })
    if (query.summary) return ok(await getTargetsSummary(session))
    return ok(await getTargets(session, query.month))
  },
)
