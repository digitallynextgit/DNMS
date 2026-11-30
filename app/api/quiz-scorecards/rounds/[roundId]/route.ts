import { NextRequest } from "next/server"
import { withErrorHandler, respond } from "@/server/api-handler"
import { removeQuizRound, scoreQuizRound } from "@/features/quiz-scorecard/server/quiz.service"

export const PATCH = withErrorHandler(
  async (req: NextRequest, ctx: { params: Record<string, string> }) => {
    const body = (await req.json()) as {
      day?: string
      scores?: Record<string, unknown>
      note?: string | null
    }
    return respond(await scoreQuizRound(ctx.params.roundId!, body))
  },
)

export const DELETE = withErrorHandler(
  async (_req: NextRequest, ctx: { params: Record<string, string> }) =>
    respond(await removeQuizRound(ctx.params.roundId!)),
)
