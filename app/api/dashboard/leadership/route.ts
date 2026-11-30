import { NextRequest, NextResponse } from "next/server"
import type { Session } from "next-auth"

import { withSession } from "@/server/api-handler"
import { ForbiddenError } from "@/lib/errors"
import { getLeadershipDashboard } from "@/features/dashboard/server/leadership.queries"
import { seesLeadershipDashboard } from "@/features/dashboard/lib/leadership-access"

// The leadership home page: the company today, what waits on a decision, projects needing a look,
// delivery, and the people and money numbers. Admin, admin_ and Project Controller only; each HR
// part comes only with the scope that guards it, so a Project Controller gets the project side.
export const dynamic = "force-dynamic"

export const GET = withSession(async (_req: NextRequest, _ctx: unknown, session: Session) => {
  if (!seesLeadershipDashboard(session.user.roles ?? [])) {
    throw new ForbiddenError("The leadership dashboard is for admins and project controllers.")
  }
  return NextResponse.json({ data: await getLeadershipDashboard(session) })
})
