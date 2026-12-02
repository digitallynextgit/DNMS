export interface MetricRow {
  id: string
  channel: string
  name: string
  unit: string
  howTo: string | null
  healthyMin: number | null
  healthyMax: number | null
  goodWhen: string
  healthyNote: string | null
  sortOrder: number
  /** The value for the week being viewed, and for the week it is compared with. */
  current: number | null
  previous: number | null
  note: string | null
}

/** Every metric the project has ever had, for the managers' "which metrics" picker. */
export interface MetricChoice {
  id: string
  channel: string
  name: string
  isActive: boolean
}

export interface MetricsBoard {
  /** The Monday of the week on screen. */
  weekStart: string
  /** The Monday of the week it is compared with (the week before, unless asked otherwise). */
  compareWeek: string
  /** The metrics on the scorecard, in sheet order. */
  metrics: MetricRow[]
  /** Shown and hidden metrics alike, in sheet order. */
  choices: MetricChoice[]
  canManage: boolean
  /** Weeks that already hold at least one number, newest first. */
  filledWeeks: string[]
}
