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

/** One project's slice of one person's week. */
export interface CostRow {
  project: CostProject
  hours: number
  cost: number
  costPerHour: number | null
}

/** One person's days in the range, already split, week by week. */
export interface PersonCost {
  person: CostPerson
  /** Null when nobody has filled a salary structure in: the hours still show, the money does not. */
  monthlyCost: number | null
  /** Their pay for the days shown (null: no salary on file). */
  cost: number | null
  projectHours: number
  overheadHours: number
  totalHours: number
  allocated: number
  unallocated: number
  rows: CostRow[]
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
    allocated: number
    unallocated: number
    peopleWithoutSalary: number
  }
  /** The Monday when the range is exactly one whole week: the only range that can be locked. */
  week: string | null
  /** That week is locked. */
  locked: boolean
  /** Weeks in the range read from a lock's snapshot (their Mondays). */
  lockedWeeks: string[]
  canManage: boolean
  canSeeMoney: boolean
}
