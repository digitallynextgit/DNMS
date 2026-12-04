import { NextRequest } from "next/server"
import type { Session } from "next-auth"

import { withSession } from "@/server/api-handler"
import { getMyCost, getMySalaryCheck } from "@/features/cost/server/cost.service"
import { respond } from "@/features/cost/server/route-helpers"

// The signed-in person's own cost for a span of days (My Project Cost, and the Project cost tab on
// their profile). Only their own row, and only when they have a salary structure; nobody else's is
// ever read here. ?summary=1 just says whether they have one (the sidebar link and the tabs).
export const GET = withSession(
  async (req: NextRequest, _ctx: { params: Record<string, string> }, session: Session) => {
    const q = req.nextUrl.searchParams
    if (q.get("summary") === "1") return respond(await getMySalaryCheck(session), "ME_CHECK")
    const pick = (name: string) => q.get(name) ?? undefined
    return respond(await getMyCost({ from: pick("from"), to: pick("to") }, session), "ME")
  },
)
