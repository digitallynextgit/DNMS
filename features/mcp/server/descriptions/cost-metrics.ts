import type { DescriptionMap } from "./types"

// Project Cost: what a project costs in people. Hours come from the HRS column of the My Work
// sheet (a dated task's allocated hours); a week's full cost to company is split across the
// projects by each one's share of that week's hours. Metrics: the weekly scorecard per project.
export const COST_METRICS: DescriptionMap = {
  "GET /api/cost/board": {
    summary:
      "What each project cost in people over a span of days, and where each person's time went, read live from the My Work sheet's hours. Each week's full cost to company (salary plus employer PF and ESI, monthly x 12 / 52, less approved unpaid leave) is split across the projects by each one's share of that week's hours; a range takes the hours logged on its days at their week's rate, so days add up to weeks and weeks to months. Hours on no project are overhead: the projects that person worked on carry the cost.",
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
      "Returns { from, to, people: [{ person, monthlyCost, cost (pay for the days), projectHours, overheadHours, totalHours, allocated, unallocated, rows }], byProject, totals, week (its Monday when the range is exactly one whole week, else null), locked, lockedWeeks, canManage, canSeeMoney }. canSeeMoney false (a manager, say) means every cost is 0 and only hours are real - do not read those zeros as free work. cost null means no salary structure is on file; the hours are still counted and the cost is never estimated. A locked week is read from its snapshot (only its frozen people and figures); when the range covers it in part, the frozen figures are cut to the range's days by where the sheet puts the hours.",
  },
  "POST /api/cost/lock": {
    summary:
      "Freeze one week's cost figures, or release them again. Locking stores a row per person per project from today's salary structures, so a later pay rise cannot change what that week appears to have cost. Unlocking deletes the snapshot and the week goes back to being computed live. HR and payroll only.",
    body: "{ week: YYYY-MM-DD (required, any day inside the week); unlock?: boolean - true releases a locked week instead of locking it }",
    keywords: ["lock week", "freeze cost", "unlock week", "close the week"],
    notes:
      "Locking a week that is already locked recomputes and replaces the snapshot. A person with no salary structure is skipped, so their hours stay visible but no cost is frozen for them.",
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
