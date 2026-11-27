import { NextRequest } from "next/server"
import { withErrorHandler, respond } from "@/server/api-handler"
import { addQuizRound, getQuizScorecard } from "@/features/quiz-scorecard/server/quiz.service"
import { ValidationError } from "@/lib/errors"

export const GET = withErrorHandler(async (req: NextRequest) => {
  const employeeId = req.nextUrl.searchParams.get("employeeId")
  if (!employeeId) throw new ValidationError("employeeId is required")
  return respond(await getQuizScorecard(employeeId))
})

// Adds a round to that person's card, creating the card on the first one.
export const POST = withErrorHandler(async (req: NextRequest) => {
  const body = (await req.json()) as { employeeId?: string; startDate?: string; endDate?: string }
  if (!body.employeeId) throw new ValidationError("employeeId is required")
  if (!body.startDate || !body.endDate) throw new ValidationError("startDate and endDate are required")
  return respond(
    await addQuizRound(body.employeeId, { startDate: body.startDate, endDate: body.endDate }),
  )
})
