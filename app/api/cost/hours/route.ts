import { NextRequest } from "next/server"
import type { Session } from "next-auth"

import { withSession } from "@/server/api-handler"
import { getHoursWeek, saveHours } from "@/features/cost/server/cost.service"
import { respond } from "@/features/cost/server/route-helpers"

// A person's week of hours. Without employeeId it is the caller's own.
export const GET = withSession(
  async (req: NextRequest, _ctx: { params: Record<string, string> }, session: Session) => {
    const p = req.nextUrl.searchParams
    return respond(
      await getHoursWeek(
        { week: p.get("week") ?? undefined, employeeId: p.get("employeeId") ?? undefined },
        session,
      ),
      "HOURS_GET",
    )
  },
)

export const PUT = withSession(
  async (req: NextRequest, _ctx: { params: Record<string, string> }, session: Session) => {
    return respond(await saveHours(await req.json(), session), "HOURS_PUT")
  },
)
