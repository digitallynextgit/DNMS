export interface CostPerson {
  id: string
  name: string
  employeeNo: string | null
  designation: string | null
}

export interface CostProject {
  id: string | null
  name: string
  shortName: string | null
}

/** One project's slice of one person's days (or, rolled up, everyone's). */
export interface CostRow {
  project: CostProject
  hours: number
  /** Pay: the person's cost to company split by their hours. */
  cost: number
  /** Fixed cost: hours on the project x that month's fixed cost per project hour. */
  fixed: number
  /** cost + fixed. */
  total: number
  /** total / hours. */
  costPerHour: number | null
  /**
   * By person: units this person's goal parts recorded on the project in these days (the Owner on
   * the Targets popup). Null: the no-project row, By project, or a viewer without money.
   */
  units: number | null
  /**
   * By person: those units x the project's earnings per unit (set on its Overview), each unit at the
   * figure on its day. 0 with no units; null when the project has no figure, on the no-project row,
   * in By project, or for a viewer without money.
   */
  earnings: number | null
  /** Profitability: earnings - total. Null with no earnings. */
  profit: number | null
}

/** One person's days in the range, already split, week by week. */
export interface PersonCost {
  person: CostPerson
  /** Null when the viewer may not see money. */
  monthlyCost: number | null
  /** Their pay for the days shown (null when the viewer may not see money). */
  cost: number | null
  /** Fixed cost their project hours carry (0 when the viewer may not see money). */
  fixed: number
  projectHours: number
  overheadHours: number
  totalHours: number
  allocated: number
  unallocated: number
  rows: CostRow[]
}

/** How a month's fixed cost was priced on the board. */
export interface FixedMonthSummary {
  /** "2026-12" */
  month: string
  /** Saved for this month, carried from an earlier month, or not set up at all. */
  source: "saved" | "carried" | "none"
  /** The month whose figures were used ("carried"). */
  sourceMonth: string | null
  total: number
  projects: number
  workingDays: number
  /** Null when it can't be priced: not set up, no projects ticked, or no working days. */
  perHour: number | null
  /** The month's fixed cost for the working days of the range that fall in it. */
  forDays: number
}

export interface CostBoard {
  /** The days shown, yyyy-MM-dd, both included. */
  from: string
  to: string
  people: PersonCost[]
  /** Rolled up across everyone, for the project view. */
  byProject: CostRow[]
  totals: {
    projectHours: number
    overheadHours: number
    /** Pay charged to projects. */
    allocated: number
    /** Pay that reached no project. */
    unallocated: number
    /** Fixed cost charged to projects (hours on active projects x rate). */
    fixed: number
    /** The fixed cost of the days shown, by working day: what `fixed` is measured against. */
    fixedForDays: number
  }
  /** Each month the days touch, and how its fixed cost was priced. Empty without money. */
  fixedMonths: FixedMonthSummary[]
  /** Hours on projects not ticked as active in their month: no fixed cost on them. */
  fixedSkipped: { project: CostProject; hours: number }[]
  /**
   * People who logged hours on these days but have no salary structure. They are left out of every
   * figure above, never estimated. Only for viewers who may see money; empty otherwise.
   */
  withoutSalary: { person: CostPerson; hours: number }[]
  canSeeMoney: boolean
}

/** GET /api/cost/me: the signed-in person's own By person card (My Project Cost). */
export interface MyCost {
  from: string
  to: string
  /** No salary structure: no My Project Cost link, and nothing else is returned. */
  hasSalary: boolean
  /** Null with no salary structure, or when they weren't employed on these days. */
  person: PersonCost | null
  fixedMonths: FixedMonthSummary[]
}

/** GET/PUT /api/projects/[id]/earnings: what the company earns from a project. */
export interface ProjectEarnings {
  projectId: string
  /** Rupees. Null: not set. */
  earnings: number | null
  updatedAt: string | null
  updatedByName: string | null
  /** Admins, HR and payroll may change it. */
  canEdit: boolean
  /** Every change, newest first (the clock icon). */
  history: EarningsHistoryEntry[]
}

/** One change to a project's earnings. */
export interface EarningsHistoryEntry {
  /** The new figure; null = cleared. */
  earnings: number | null
  /** What it was before; null = not set. */
  previous: number | null
  /** yyyy-MM-dd: the first day the new figure applies to on Project cost. */
  effectiveFrom: string
  /** ISO. */
  changedAt: string
  /** Null when not recorded (the hidden admin account). */
  changedByName: string | null
}

/** A project offered in the "active projects" list. */
export interface FixedCostProjectOption {
  id: string
  name: string
  shortName: string | null
  code: string
  status: string
}

/** GET /api/cost/fixed?month=YYYY-MM: the Fixed cost tab for one month. */
export interface FixedCostView {
  month: string
  /** Saved for this month, carried from an earlier month, or the starting figures (none saved). */
  source: "saved" | "carried" | "none"
  sourceMonth: string | null
  items: { name: string; amount: number }[]
  /** Ticked as active. */
  projectIds: string[]
  /** How many active projects they make: RUDIONE and LEOCYM ticked together count once. */
  activeCount: number
  /** Every project in the Projects section, in its order. */
  projects: FixedCostProjectOption[]
  /** Project ids that count as one project (each group is ticked together). */
  combined: string[][]
  weekdays: number
  holidays: { date: string; name: string }[]
  workingDays: number
  hoursPerDay: number
  total: number
  perProject: number | null
  perProjectDay: number | null
  perHour: number | null
  /** Admins may change it; HR and payroll may only look. */
  canEdit: boolean
  updatedAt: string | null
  updatedByName: string | null
}
