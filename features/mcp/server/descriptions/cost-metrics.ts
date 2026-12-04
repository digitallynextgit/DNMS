import type { DescriptionMap } from "./types"

// Project Cost: what a project costs in people. Hours come from the HRS column of the My Work
// sheet (a dated task's allocated hours); a week's full cost to company is split across the
// projects by each one's share of that week's hours. Metrics: the weekly scorecard per project.
export const COST_METRICS: DescriptionMap = {
  "GET /api/cost/board": {
    summary:
      "What each project cost in people over a span of days, read live from the My Work sheet (hours on the day each line sits in). Each week's cost to company (salary plus employer PF and ESI, monthly x 12 / 52, less unpaid leave and days not employed) is split across projects by that week's hours; a range takes its days' hours at the week's rate, so days add up to weeks. A paid week with no hours is not charged. No-project hours: the person's projects carry the cost.",
    query:
      "from, to: YYYY-MM-DD, both or neither, at most 366 days apart; or week: any YYYY-MM-DD inside a week (the whole Monday-Sunday week). With none, this week from Monday to today.",
    keywords: [
      "project cost",
      "what does this project cost",
      "cost per project",
      "employee cost",
      "cost per hour",
      "where did my week go",
      "people cost",
    ],
    notes:
      "Returns { from, to, people: [{ person, monthlyCost, cost (pay for the days), fixed (fixed cost on their hours), projectHours, overheadHours, totalHours, allocated, unallocated (pay not charged to any project), rows: [{ project, hours, cost (pay), fixed, total, costPerHour (total / hours), units (units this person's goal parts recorded on the project in these days - the part Owner gets the credit), earnings (units x the project's earnings per unit set on its Overview, each unit at the figure on its day; 0 with no units; null when no figure is in force), profit (earnings - total; null without earnings) }] }], byProject (per project: units = every unit recorded on its goals in these days, whoever owns the part; earnings = those units x earnings per unit; profit = earnings - the project's total cost; a project that sold units but logged no hours still gets a row), totals { projectHours, overheadHours, allocated, unallocated, fixed (fixed cost charged), fixedForDays (the office's fixed cost for these working days) }, fixedMonths: [{ month, source saved|carried|none, sourceMonth, total, projects, workingDays, perHour, forDays }], fixedSkipped: [{ project, hours }] (hours on projects not ticked as active: no fixed cost), withoutSalary: [{ person, hours }], canSeeMoney }. Fixed cost: each hour on a project ticked as active that month costs month total / (active projects x working days x 8), on top of pay (see GET /api/cost/fixed). With money (HR or payroll), people is everyone with a salary structure who was employed on these days, hours or not; anyone who logged hours with no salary structure is left out of every figure and listed in withoutSalary instead - never estimated. Today's salary structure prices every day asked for. canSeeMoney false (a manager, say): only the viewer's own people who logged hours, every cost and fixed 0 and cost null - only the hours are real, do not read the zeros as free work.",
  },

  "GET /api/cost/me": {
    summary:
      "The signed-in person's own project cost (My Project Cost in the sidebar): the By person card from Project cost for themselves only - their hours per project from My Work, their pay for the days split by those hours, and the fixed cost their hours on active projects carry. Only for someone with a salary structure.",
    query:
      "from, to: YYYY-MM-DD, both or neither, at most 366 days apart. With none, this week from Monday to today. summary=1: only { hasSalary }, whether they have a salary structure (nothing priced).",
    keywords: [
      "my project cost",
      "my cost",
      "what do I cost",
      "my cost per project",
      "my hours cost",
    ],
    notes:
      "Returns { from, to, hasSalary, person (the same shape as one of GET /api/cost/board's people, or null), fixedMonths }. hasSalary false: no salary structure yet - nothing else is returned. Never returns anyone else's figures.",
  },

  "GET /api/cost/fixed": {
    summary:
      "Project cost > Fixed cost for one month: the office's running costs (rent + electricity, Wi-Fi, office help, subscriptions...) with their total, the projects ticked as active, the month's working days (Monday-Friday less company holidays, not optional ones) and the rate: total / active projects / working days / 8 hours = fixed cost per project hour. HR, payroll and admins.",
    query: "month: YYYY-MM (default this month, India).",
    keywords: [
      "fixed cost",
      "office cost",
      "overhead cost",
      "rent",
      "active projects",
      "fixed cost per hour",
    ],
    notes:
      "Returns { month, source (saved | carried: nothing saved for this month, so the latest earlier month's figures apply | none: nothing saved yet, starting rows shown, nothing priced), sourceMonth, items: [{ name, amount }], projectIds (ticked), projects (every project, to tick from), weekdays, holidays, workingDays, hoursPerDay (8), total, perProject, perProjectDay, perHour (null when no project is ticked), canEdit (admins only), updatedAt, updatedByName }.",
  },

  "PUT /api/cost/fixed": {
    summary:
      "Save a month's fixed cost: its rows and the projects ticked as active (they share it equally). Replaces what that month had; later months with nothing of their own carry it. Admins only.",
    body: "{ month (required): YYYY-MM; items (required, 1-30): [{ name: string (1-80, unique), amount: rupees >= 0 }]; projectIds (required): ids of existing projects, no repeats (may be empty) }",
    keywords: ["set fixed cost", "change rent", "edit fixed cost", "tick active projects"],
    notes:
      "Send the full list each time: rows and projects not sent are removed for that month. Read GET /api/cost/fixed first and change only what is asked. Returns the month as GET /api/cost/fixed does. Recorded in the audit log. RUDIONE and LEOCYM count as one project: ticking either ticks both.",
  },

  "GET /api/projects/[id]/earnings": {
    summary:
      "What the company earns per unit sold on a project (set on the project's Overview). Project cost (By person) multiplies it by the units each person's goal parts record, with profitability = earnings - their cost. Admins, HR and payroll only, whether or not they are on the project.",
    keywords: [
      "project earnings",
      "earnings",
      "profitability",
      "project revenue",
      "what does this project earn",
    ],
    notes:
      "[id] is the project id or slug. Returns { projectId, earnings (the current figure, rupees per unit, null = not set), updatedAt, updatedByName, canEdit, history: [{ earnings (new), previous, effectiveFrom (YYYY-MM-DD it applies from), changedAt, changedByName }] newest first }. Each change applies on Project cost from its day on; earlier days keep the figure they had; a project's first figure also covers the days before it.",
  },

  "PUT /api/projects/[id]/earnings": {
    summary:
      "Set or clear what the company earns per unit sold on a project, from today (India) on: earlier days keep their figure on Project cost. Admins, HR and payroll only.",
    body: "{ earnings (required): rupees per unit >= 0, or null to clear }",
    keywords: ["set project earnings", "change earnings", "clear earnings", "earnings history"],
    notes:
      "Returns the project's earnings as GET does. Adds a history entry (who, when, from what) unless the figure is unchanged. Recorded in the audit log.",
  },

  "GET /api/projects/[id]/metrics": {
    summary:
      "A project's Growth metrics sheet (Analytics > Growth metrics, the weekly growth review): one row per metric it shows, in sheet order with its channel, how to calculate it and its healthy range, the number for the week asked for (current) and for the week it is compared with (previous). Anyone with access to the project. The first open seeds the standard set.",
    query:
      "week: any YYYY-MM-DD inside the week (defaults to the current week; weeks run Monday-Sunday); compare: how many weeks back the comparison week is, 1-52 (default 1 = the week before)",
    keywords: [
      "metrics",
      "growth metrics",
      "growth review",
      "weekly review",
      "scorecard",
      "weekly metrics",
      "previous week vs current week",
      "kpi",
      "MER",
      "AOV",
      "conversion rate",
    ],
    notes:
      "Returns { weekStart, compareWeek, metrics: [{ id, channel, name, unit: CURRENCY|PERCENT|COUNT|RATIO|NUMBER, howTo, healthyMin, healthyMax, healthyNote, goodWhen: UP|DOWN, current, previous }], choices: every metric incl. hidden ones with isActive, canManage, filledWeeks }. Numbers are plain numbers (a percent as 2.5, not 0.025); null = not entered.",
  },
  "POST /api/projects/[id]/metrics": {
    summary:
      "Add a metric of the project's own to its Growth metrics sheet. The project's Account Managers or project:write only. Every project already has the standard set, so add this only for something the set misses.",
    body: "{ channel (required): Overall|SEO|SMO|Email / WhatsApp / SMS|Ecommerce|PR|AEO|GEO; name (required); unit?: CURRENCY|PERCENT|COUNT|RATIO|NUMBER; goodWhen?: UP|DOWN; howTo?; healthyMin?; healthyMax?; healthyNote? }",
    keywords: ["add metric", "new metric", "track a metric"],
  },
  "PATCH /api/projects/[id]/metrics": {
    summary:
      "Choose which metrics the project's Growth metrics sheet shows; every other metric is hidden. The project's Account Managers or project:write only. Hidden metrics keep their numbers and come back with them when shown again.",
    body: "{ activeIds (required): metric ids to show, at least one - from GET's choices }",
    keywords: ["choose metrics", "hide metric", "show metric", "which metrics"],
    notes: "Returns { shown, hidden } counts. Ids from another project are ignored.",
  },
  "PATCH /api/projects/[id]/metrics/[metricId]": {
    summary:
      "Change a metric: its name, channel, unit, direction, healthy range or how-to text. The project's Account Managers or project:write only. Only the fields sent change.",
    body: "{ name?; channel?; unit?; goodWhen?: UP|DOWN; howTo?; healthyMin?; healthyMax?; healthyNote? }",
    keywords: ["edit metric", "rename metric", "healthy range"],
  },
  "DELETE /api/projects/[id]/metrics/[metricId]": {
    summary:
      "Hide one metric from the Growth metrics sheet. The project's Account Managers or project:write only. The numbers already entered are kept; PATCH /api/projects/[id]/metrics shows it again.",
    keywords: ["delete metric", "remove metric"],
  },
  "PUT /api/projects/[id]/metrics/entries": {
    summary:
      "Enter numbers on a project's Growth metrics sheet for one week. Anyone with access to the project. A null value clears that week's number rather than storing a zero, so an empty week stays empty.",
    body: "{ weekStart (required): any YYYY-MM-DD inside the week; values (required): [{ metricId, value: number | null, note?: string }] }",
    keywords: [
      "enter metrics",
      "fill metrics",
      "save metrics",
      "weekly figures",
      "fill growth review",
    ],
    notes: "Returns { saved, cleared }. A note left out is left as it was.",
  },

  "GET /api/quiz-scorecards": {
    summary:
      "One person's quiz scorecard: every round (a quiz period, usually a working week), each column scored 1-5, with the average worked out per round. HR and admins see anyone's, a reporting manager their reports', and an employee their own.",
    query: "employeeId (required): the employee id",
    keywords: ["quiz", "quiz scorecard", "quiz score", "weekly quiz", "quiz round"],
    notes:
      "Returns { scorecard, employee, defaultColumns, canEdit, canManage }. Each round carries its OWN column list, so changing the company default never alters a round already scored. canEdit = may score; canManage = may add or remove rounds and edit columns.",
  },
  "POST /api/quiz-scorecards": {
    summary:
      "Add a quiz round to someone's card, creating the card on the first one. The round copies the company default columns as they stand today. HR and admins only.",
    body: "{ employeeId (required); startDate: YYYY-MM-DD (required); endDate: YYYY-MM-DD (required, not before startDate, at most 31 days) }",
    keywords: ["add quiz round", "new quiz", "start a quiz round"],
    notes: "409 if a round already starts on that date for this person.",
  },
  "PATCH /api/quiz-scorecards/rounds/[roundId]": {
    summary:
      "Score one day of a quiz round, or change the round's note. A round has a row for every day from its start to its end date, each scored separately. HR, an admin or the person's reporting manager. Only the day and columns sent are touched, so one box can be saved on its own.",
    body: '{ day?: "YYYY-MM-DD" (required with scores; must be within the round), scores?: { "<columnKey>": 1-5 | null } - null clears that column on that day; note?: string | null }',
    keywords: ["score quiz", "fill quiz", "quiz marks"],
    notes:
      "Who scored it and when are stamped on the first score and not changed after. An unknown column key is refused (422).",
  },
  "DELETE /api/quiz-scorecards/rounds/[roundId]": {
    summary: "Remove a quiz round and every score on it. HR and admins only. Cannot be undone.",
    keywords: ["delete quiz round", "remove quiz round"],
  },
  "PUT /api/quiz-scorecards/rounds/[roundId]/columns": {
    summary:
      "Change one round's own columns - rename, reorder, add or hide - leaving every other round and the company default alone. This is how one person's card comes to differ from the rest. HR and admins only.",
    body: "{ items: [{ key: string | null (null adds a new column), label, isActive }] in display order }",
    keywords: ["quiz columns for one round", "change quiz columns", "rename quiz column"],
    notes:
      "A column left out of items is hidden, never deleted, so the scores already given keep their meaning and stop counting towards the average.",
  },
  "GET /api/quiz-scorecards/columns": {
    summary:
      "The company default quiz columns that new rounds start from, hidden ones included. The built-in four until HR first edits them.",
    keywords: ["quiz columns", "default quiz columns"],
  },
  "PUT /api/quiz-scorecards/columns": {
    summary:
      "Set the company default quiz columns for rounds added from now on. HR and admins only. Rounds already created keep their own copy and are not touched.",
    body: "{ items: [{ key: string | null, label, isActive }] in display order }",
    keywords: ["edit quiz columns", "set default quiz columns"],
  },
}
