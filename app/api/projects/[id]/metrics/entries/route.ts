import { NextRequest, NextResponse } from "next/server"
import type { Session } from "next-auth"

import { withProjectAccess } from "@/features/projects/server/project-access"
import { saveEntries } from "@/features/metrics/server/metrics.service"
import { metricsFailure } from "@/features/metrics/server/route-helpers"
import { saveEntriesSchema } from "@/features/metrics/schemas/metrics.schema"
import { actorStampId } from "@/lib/audit"

// A week's numbers. Anyone on the project fills the sheet in; only managers change its metrics.
export const PUT = withProjectAccess(
  async (req: NextRequest, ctx: { params: Record<string, string> }, session: Session) => {
    try {
      const input = saveEntriesSchema.parse(await req.json().catch(() => ({})))
      return NextResponse.json({
        data: await saveEntries(ctx.params.id!, actorStampId(session), input),
      })
    } catch (e) {
      return metricsFailure(e, "ENTRIES_PUT")
    }
  },
)
