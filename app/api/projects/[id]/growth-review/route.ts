import { NextRequest, NextResponse } from "next/server"
import type { Session } from "next-auth"

import { canManageProject, withProjectAccess } from "@/features/projects/server/project-access"
import {
  getGrowthReview,
  updateGrowthReview,
} from "@/features/growth-review/server/growth-review.service"
import { growthReviewPatchSchema } from "@/features/growth-review/schemas/growth-review.schema"
import { ForbiddenError } from "@/lib/errors"

// Analytics > Growth review. Anyone on the project reads it and sets the two periods; changing
// which metrics it uses is for its Account Managers (or project:write).

export const GET = withProjectAccess(
  async (_req: NextRequest, ctx: { params: Record<string, string> }, session: Session) => {
    const projectId = ctx.params.id!
    const canChoose = await canManageProject(session, projectId)
    return NextResponse.json({ data: await getGrowthReview(projectId, canChoose) })
  },
)

export const PATCH = withProjectAccess(
  async (req: NextRequest, ctx: { params: Record<string, string> }, session: Session) => {
    const projectId = ctx.params.id!
    const patch = growthReviewPatchSchema.parse(await req.json())
    const canChoose = await canManageProject(session, projectId)
    if (patch.metricKeys !== undefined && !canChoose) {
      throw new ForbiddenError("Only the project's Account Managers can change its metrics")
    }
    return NextResponse.json({ data: await updateGrowthReview(projectId, patch, canChoose) })
  },
)
