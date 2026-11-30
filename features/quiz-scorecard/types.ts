import type { QuizColumn } from "./lib/quiz"

export interface QuizPerson {
  id: string
  firstName: string
  lastName: string
}

/** One quiz period on a person's card. */
export interface QuizRound {
  id: string
  roundNumber: number
  /** ISO dates (UTC midnight). */
  startDate: string
  endDate: string
  /** This round's own column list, hidden ones included. */
  columns: QuizColumn[]
  /** By day ("2026-12-03"), then by column key, 1-5. Only days inside the round, only scored ones. */
  scoresByDay: Record<string, Record<string, number>>
  note: string | null
  scoredBy: QuizPerson | null
  scoredAt: string | null
}

export interface QuizScorecardData {
  id: string
  employeeId: string
  rounds: QuizRound[]
}

/** GET /api/quiz-scorecards?employeeId= */
export interface QuizScorecardResponse {
  scorecard: QuizScorecardData | null
  employee: QuizPerson & {
    employeeNo: string
    designation: { title: string } | null
    manager: QuizPerson | null
  }
  /** The columns a new round would start from (the company default), hidden ones included. */
  defaultColumns: QuizColumn[]
  /** Score a round (HR, or the reporting manager). */
  canEdit: boolean
  /** Add or remove a round, and edit the columns (HR and admins). */
  canManage: boolean
}

/** GET/PUT /api/quiz-scorecards/columns - the company default for new rounds. */
export interface QuizColumnsResponse {
  columns: QuizColumn[]
}
