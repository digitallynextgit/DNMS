import { NextRequest } from "next/server"
import type { Session } from "next-auth"

import { withSession } from "@/server/api-handler"
import { ok } from "@/lib/api-response"
import { getTargets, getTargetsSummary } from "@/features/targets/server/targets.queries"
import { targetsQuerySchema } from "@/features/targets/schemas/targets.schema"

// The Targets popup (?month=2026-12&from=2026-11-26&to=2026-12-02) and its floating button
// (?summary=1). withSession, not a permission gate: staff only (client accounts get 403), and the
// query scopes what each person sees.
export const dynamic = "force-dynamic"

export const GET = withSession(
  async (req: NextRequest, _ctx: { params: Record<string, string> }, session: Session) => {
    const params = req.nextUrl.searchParams
    const query = targetsQuerySchema.parse({
      month: params.get("month") ?? undefined,
      from: params.get("from") ?? undefined,
      to: params.get("to") ?? undefined,
      summary: params.get("summary") ?? undefined,
    })
    if (query.summary) return ok(await getTargetsSummary(session))
    const range = query.from && query.to ? { from: query.from, to: query.to } : null
    return ok(await getTargets(session, query.month, range))
  },
)
