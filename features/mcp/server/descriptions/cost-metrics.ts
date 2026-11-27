import type { DescriptionMap } from "./types"

// Project Cost: what a project costs in people. Hours come from the HRS column of the My Work
// sheet (a dated task's allocated hours); a week's full cost to company is split across the
// projects by each one's share of that week's hours. Metrics: the weekly scorecard per project.
export const COST_METRICS: DescriptionMap = {
  "GET /api/cost/board": {
    summary:
      "What each project cost in people for one week, and where each person's week went. A week's full cost to company (salary components plus employer PF and ESI, spread monthly x 12 / 52) is split across the projects they allocated hours to, by each project's share of those hours. Hours on no project are overhead: they get no cost line, and the projects that person did work on carry the cost. Approved unpaid leave reduces the week before it is split.",
    query:
      "week: any YYYY-MM-DD inside the week (defaults to this week; it snaps to the Monday)",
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
}
