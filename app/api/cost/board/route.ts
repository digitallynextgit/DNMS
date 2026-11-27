import { NextRequest } from "next/server"
import type { Session } from "next-auth"

import { withSession } from "@/server/api-handler"
import { getBoard } from "@/features/cost/server/cost.service"
import { respond } from "@/features/cost/server/route-helpers"

// One week's cost board. Open to any signed-in employee: the service decides whose rows they see
// and whether any money is shown at all.
export const GET = withSession(
  async (req: NextRequest, _ctx: { params: Record<string, string> }, session: Session) => {
    const week = req.nextUrl.searchParams.get("week") ?? undefined
    return respond(await getBoard({ week }, session), "BOARD")
  },
)
