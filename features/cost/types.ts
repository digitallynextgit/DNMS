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

/** One person's whole week, already split. */
export interface PersonWeek {
  person: CostPerson
  /** Null when nobody has filled a salary structure in: the hours still show, the money does not. */
  monthlyCost: number | null
  weeklyCost: number | null
  projectHours: number
  overheadHours: number
  totalHours: number
  allocated: number
  unallocated: number
  rows: CostRow[]
  /** Set when the week was locked: these figures came from the snapshot, not from today's salary. */
  lockedAt: string | null
}

export interface CostBoard {
  weekStart: string
  people: PersonWeek[]
  /** Rolled up across everyone, for the project view. */
  byProject: CostRow[]
  totals: {
    projectHours: number
    overheadHours: number
    allocated: number
    unallocated: number
    peopleWithoutSalary: number
  }
  locked: boolean
  canManage: boolean
  canSeeMoney: boolean
}

/** One typed day, as the sheet reads and writes it. */
export interface HourCell {
  id: string
  employeeId: string
  projectId: string | null
  workedOn: string
  hours: number
  note: string | null
}

export interface HoursWeek {
  weekStart: string
  employeeId: string
  entries: HourCell[]
  /** The projects this person may book against: the ones they are on, plus any already booked. */
  projects: CostProject[]
  canEdit: boolean
  locked: boolean
}
