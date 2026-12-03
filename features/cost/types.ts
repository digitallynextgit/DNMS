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
  /** Null when the viewer may not see money. */
  monthlyCost: number | null
  /** Their pay for the days shown (null when the viewer may not see money). */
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
  }
  /**
   * People who logged hours on these days but have no salary structure. They are left out of every
   * figure above, never estimated. Only for viewers who may see money; empty otherwise.
   */
  withoutSalary: { person: CostPerson; hours: number }[]
  canSeeMoney: boolean
}
