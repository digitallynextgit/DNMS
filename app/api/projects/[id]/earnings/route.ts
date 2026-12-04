import { NextRequest } from "next/server"
import type { Session } from "next-auth"

import { withSession } from "@/server/api-handler"
import { getProjectEarnings, saveProjectEarnings } from "@/features/cost/server/earnings.service"
import { respond } from "@/features/cost/server/route-helpers"

// What the company earns from a project (its Overview), used by Project cost for profitability.
// Money: admins, HR and payroll read and change it, whether or not they're on the project. The
// service checks both.
export const GET = withSession(
  async (_req: NextRequest, ctx: { params: Record<string, string> }, session: Session) =>
    respond(await getProjectEarnings(ctx.params.id!, session), "EARNINGS_GET"),
)

export const PUT = withSession(
  async (req: NextRequest, ctx: { params: Record<string, string> }, session: Session) => {
    const body = await req.json().catch(() => null)
    return respond(await saveProjectEarnings(ctx.params.id!, body, session), "EARNINGS_PUT")
  },
)
