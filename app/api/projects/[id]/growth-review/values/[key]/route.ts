import { NextRequest, NextResponse } from "next/server"
import type { Session } from "next-auth"

import { withProjectAccess } from "@/features/projects/server/project-access"
import { setGrowthValue } from "@/features/growth-review/server/growth-review.service"
import { growthValuePatchSchema } from "@/features/growth-review/schemas/growth-review.schema"
import { actorStampId } from "@/lib/audit"

// One metric's previous/current numbers on the Growth review. Anyone on the project fills them in.
export const PUT = withProjectAccess(
  async (req: NextRequest, ctx: { params: Record<string, string> }, session: Session) => {
    const { id: projectId, key } = ctx.params
    const patch = growthValuePatchSchema.parse(await req.json())
    return NextResponse.json({
      data: await setGrowthValue(projectId!, key!, patch, actorStampId(session)),
    })
  },
)
