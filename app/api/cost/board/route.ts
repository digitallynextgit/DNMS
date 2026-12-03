import { NextRequest } from "next/server"
import type { Session } from "next-auth"

import { withSession } from "@/server/api-handler"
import { getBoard } from "@/features/cost/server/cost.service"
import { respond } from "@/features/cost/server/route-helpers"

// The cost board for a span of days (from-to), or one week. Open to any signed-in employee: the
// service decides whose rows they see and whether any money is shown at all.
export const GET = withSession(
  async (req: NextRequest, _ctx: { params: Record<string, string> }, session: Session) => {
    const q = req.nextUrl.searchParams
    const pick = (name: string) => q.get(name) ?? undefined
    return respond(
      await getBoard({ from: pick("from"), to: pick("to"), week: pick("week") }, session),
      "BOARD",
    )
  },
)
