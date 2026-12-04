import { NextRequest } from "next/server"
import type { Session } from "next-auth"

import { withSession } from "@/server/api-handler"
import { getFixedCost, saveFixedCost } from "@/features/cost/server/fixed-cost.service"
import { respond } from "@/features/cost/server/route-helpers"

// Project cost > Fixed cost for one month. HR, payroll and admins read it; only admins save it. The
// service checks both.
export const GET = withSession(
  async (req: NextRequest, _ctx: { params: Record<string, string> }, session: Session) => {
    const month = req.nextUrl.searchParams.get("month") ?? undefined
    return respond(await getFixedCost({ month }, session), "FIXED_GET")
  },
)

export const PUT = withSession(
  async (req: NextRequest, _ctx: { params: Record<string, string> }, session: Session) => {
    const body = await req.json().catch(() => null)
    return respond(await saveFixedCost(body, session), "FIXED_PUT")
  },
)
