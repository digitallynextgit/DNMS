import type { DescriptionMap } from "./types"

// Project Cost: what a project costs in people. Hours come from the HRS column of the My Work
// sheet (a dated task's allocated hours); a week's full cost to company is split across the
// projects by each one's share of that week's hours. Metrics: the weekly scorecard per project.
export const COST_METRICS: DescriptionMap = {
  "GET /api/cost/board": {
    summary:
      "What each project cost in people for one week, and where each person's week went. A week's full cost to company (salary components plus employer PF and ESI, spread monthly x 12 / 52) is split across the projects they allocated hours to, by each project's share of those hours. Hours on no project are overhead: they get no cost line, and the projects that person did work on carry the cost. Approved unpaid leave reduces the week before it is split.",
    query: "week: any YYYY-MM-DD inside the week (defaults to this week; it snaps to the Monday)",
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
      "Returns { weekStart, people: [{ person, monthlyCost, weeklyCost, projectHours, overheadHours, totalHours, allocated, unallocated, rows, lockedAt }], byProject, totals, locked, canManage, canSeeMoney }. canSeeMoney false (a manager, say) means every cost is 0 and only hours are real - do not read those zeros as free work. monthlyCost null means no salary structure is on file; the hours are still counted and the cost is never estimated. A locked week is read from its snapshot, not recomputed.",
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
      "A project's weekly metrics scorecard: one row per metric, grouped by channel, with this week's value, the week before it and the change between them. Anyone on the project.",
    query: "week: any YYYY-MM-DD inside the week (defaults to the current week)",
    keywords: ["metrics", "scorecard", "weekly metrics", "growth metrics", "kpi"],
  },
  "POST /api/projects/[id]/metrics": {
    summary:
      "Add a metric to a project's scorecard. The project's managers only. A project opened for the first time is seeded with the standard set, so add this only for something the standard set misses.",
    body: "{ channel (required); name (required); unit; goodWhen: UP|DOWN }",
    keywords: ["add metric", "new metric", "track a metric"],
  },
  "PATCH /api/projects/[id]/metrics/[metricId]": {
    summary: "Rename a metric or change its unit or direction. The project's managers only.",
    body: "{ name?; unit?; goodWhen?: UP|DOWN }",
    keywords: ["edit metric", "rename metric"],
  },
  "DELETE /api/projects/[id]/metrics/[metricId]": {
    summary:
      "Remove a metric from the scorecard. The project's managers only. It is a soft delete: the figures already entered are kept.",
    keywords: ["delete metric", "remove metric"],
  },
  "PUT /api/projects/[id]/metrics/entries": {
    summary:
      "Save one week's figures for a project's metrics. Anyone on the project. A cleared box deletes that week's figure rather than storing a zero, so an empty week stays empty.",
    body: "{ week: YYYY-MM-DD (required); entries: [{ metricId, value: number | null }] }",
    keywords: ["enter metrics", "fill metrics", "save metrics", "weekly figures"],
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
