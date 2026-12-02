// The Growth review tab's data (Analytics > Growth review).

import type { GrowthPart } from "./lib/catalogue"

/** A period the sheet compares, yyyy-MM-dd, both ends included. */
export interface GrowthPeriod {
  from: string
  to: string
}

export interface GrowthRow {
  key: string
  /** 1, 2, 3... in the project's own selection. */
  srNo: number
  channel: string
  name: string
  howTo: string
  healthy: string
  parts: readonly GrowthPart[]
  /** "" when empty; "59438/12" for a two-number metric. */
  previous: string
  current: string
}

/** GET /api/projects/[id]/growth-review */
export interface GrowthReviewView {
  previous: GrowthPeriod | null
  current: GrowthPeriod | null
  /** The project's metrics, in sheet order. */
  rows: GrowthRow[]
  /** Catalogue keys the project uses; empty = all. */
  metricKeys: string[]
  /** May change which metrics the project uses (an Account Manager or project:write). */
  canChoose: boolean
}
