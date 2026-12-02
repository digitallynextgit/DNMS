import { NextRequest, NextResponse } from "next/server"
import type { Session } from "next-auth"

import { withProjectAccess } from "@/features/projects/server/project-access"
import {
  createMetric,
  getBoard,
  metricsAccess,
  setActiveMetrics,
} from "@/features/metrics/server/metrics.service"
import { metricsFailure } from "@/features/metrics/server/route-helpers"
import {
  compareWeeksSchema,
  createMetricSchema,
  metricSelectionSchema,
} from "@/features/metrics/schemas/metrics.schema"

// Analytics > Growth metrics: one week's scorecard, next to the week it is compared with.
export const GET = withProjectAccess(
  async (req: NextRequest, ctx: { params: Record<string, string> }, session: Session) => {
    try {
      const week = req.nextUrl.searchParams.get("week")
      const compare = compareWeeksSchema.parse(req.nextUrl.searchParams.get("compare") ?? undefined)
      return NextResponse.json({ data: await getBoard(ctx.params.id!, session, week, compare) })
    } catch (e) {
      return metricsFailure(e, "GET")
    }
  },
)

export const POST = withProjectAccess(
  async (req: NextRequest, ctx: { params: Record<string, string> }, session: Session) => {
    const projectId = ctx.params.id!
    if (!(await metricsAccess(session, projectId)).canManage) {
      return NextResponse.json({ error: "Only the project managers can add metrics" }, { status: 403 })
    }
    try {
      const input = createMetricSchema.parse(await req.json().catch(() => ({})))
      return NextResponse.json({ data: await createMetric(projectId, input) }, { status: 201 })
    } catch (e) {
      return metricsFailure(e, "POST")
    }
  },
)

// Which metrics the scorecard shows. Hidden ones keep their numbers.
export const PATCH = withProjectAccess(
  async (req: NextRequest, ctx: { params: Record<string, string> }, session: Session) => {
    const projectId = ctx.params.id!
    if (!(await metricsAccess(session, projectId)).canManage) {
      return NextResponse.json(
        { error: "Only the project managers can choose the metrics" },
        { status: 403 },
      )
    }
    try {
      const input = metricSelectionSchema.parse(await req.json().catch(() => ({})))
      return NextResponse.json({ data: await setActiveMetrics(projectId, input) })
    } catch (e) {
      return metricsFailure(e, "PATCH")
    }
  },
)
