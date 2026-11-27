import { NextRequest } from "next/server"
import { withErrorHandler, respond } from "@/server/api-handler"
import { getQuizColumns, setQuizColumns } from "@/features/quiz-scorecard/server/quiz.service"
import { ValidationError } from "@/lib/errors"

export const GET = withErrorHandler(async () => respond(await getQuizColumns()))

// The company default for NEW rounds; rounds already created keep their own copy.
export const PUT = withErrorHandler(async (req: NextRequest) => {
  const body = (await req.json()) as { items?: unknown }
  if (!Array.isArray(body.items)) throw new ValidationError("items must be a list of columns")
  return respond(await setQuizColumns(body.items))
})
