import { NextRequest } from "next/server"
import { withErrorHandler, respond } from "@/server/api-handler"
import { setRoundColumns } from "@/features/quiz-scorecard/server/quiz.service"
import { ValidationError } from "@/lib/errors"

// One round's own columns, so a person's card can differ from the company default.
export const PUT = withErrorHandler(
  async (req: NextRequest, ctx: { params: Record<string, string> }) => {
    const body = (await req.json()) as { items?: unknown }
    if (!Array.isArray(body.items)) throw new ValidationError("items must be a list of columns")
    return respond(await setRoundColumns(ctx.params.roundId!, body.items))
  },
)
