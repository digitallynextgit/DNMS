import { NextRequest } from "next/server"
import type { Session } from "next-auth"

import { withAuth } from "@/server/api-handler"
import { PERMISSIONS } from "@/lib/constants"
import { lockWeek } from "@/features/cost/server/cost.service"
import { respond } from "@/features/cost/server/route-helpers"

// Freeze a week's figures, or release them. Payroll only; the service checks again.
export const POST = withAuth(
  PERMISSIONS.PAYROLL_WRITE,
  async (req: NextRequest, _ctx: { params: Record<string, string> }, session: Session) => {
    return respond(await lockWeek(await req.json(), session), "LOCK")
  },
)
