import "server-only"

import type { Prisma } from "@prisma/client"
import type { Session } from "next-auth"

import { db } from "@/server/db"
import { PERMISSIONS } from "@/lib/constants"
import { hasPermission } from "@/lib/permissions"
import { daysFromTo, indiaToday, todayUtc } from "@/lib/dates"
import { loadGoalOutputs } from "@/features/projects/server/goals.service"
import {
  GOAL_ORDER,
  GOAL_SELECT_LITE,
  summariseGoalRows,
  targetTypeKeys,
  ymd,
  type GoalActualMap,
  type GoalNode,
} from "@/features/projects/lib/goal-derivation"
import {
  goalVerdict,
  mainGoalVerdict,
  type GoalVerdict,
} from "@/features/projects/lib/goal-accountability"
import { groupGoalPlans, type GoalPlans } from "@/features/projects/lib/goal-plan"
import { sumOrders } from "@/features/projects/lib/goal-results"
import {
  monthPeriod,
  periodKey,
  planMonthPeriod,
  type GoalPeriod,
} from "@/features/projects/lib/goal-periods"
import { projectHref } from "@/features/projects/lib/project-href"
import { isProjectLead, leadConditions, ledBy } from "@/features/projects/lib/project-leads"
import {
  OWNER_GRACE_DAYS,
  availableScopes,
  badgeCount,
  canEnterResults,
  defaultScope,
  entryDaysFor,
  expectsEntryOn,
  hasEntryOn,
  isLiveTarget,
  metaRange,
  orderProjects,
  partsOf,
  projectsForScope,
  seriesPartKey,
  sumBetween,
  sumOn,
  sumRange,
  viewerRole,
  type DayRange,
  type WindowShape,
} from "../lib/targets"
import type {
  TargetGoal,
  TargetPart,
  TargetPerson,
  TargetProject,
  TargetResult,
  TargetsResponse,
  TargetsSummary,
  ViewerRole,
} from "../types"

// The Targets popup: each project's monthly targets with their service parts, worked out with the
// Goals tab's own summariser so the numbers, pace and verdicts match it exactly. A handful of batched
// queries per request, whatever the number of projects. Editions are not created here: the
// scheduler (and opening a Goals tab) does that.

interface Viewer {
  id: string
  /** project:write: manages every project (canManageProject). */
  managesAll: boolean
  /** project:read or project:write: opens every project (canAccessProject). */
  readsAll: boolean
  /** project:write or project:view_all: the All projects tab. */
  seesAll: boolean
}

function viewerOf(session: Session): Viewer {
  const managesAll = hasPermission(session, PERMISSIONS.PROJECT_WRITE)
  return {
    id: session.user.id,
    managesAll,
    readsAll: managesAll || hasPermission(session, PERMISSIONS.PROJECT_READ),
    seesAll: managesAll || hasPermission(session, PERMISSIONS.PROJECT_VIEW_ALL),
  }
}

const PERSON = {
  select: { id: true, firstName: true, lastName: true, profilePhoto: true },
} as const

type Named = { firstName: string; lastName: string | null }

const fullName = (p: Named) => `${p.firstName} ${p.lastName ?? ""}`.trim()

const person = (p: Named & { id: string; profilePhoto: string | null }): TargetPerson => ({
  id: p.id,
  firstName: p.firstName,
  lastName: p.lastName ?? "",
  photo: p.profilePhoto,
})

/** A yyyy-MM-dd as the DATE columns store it. */
const dayDate = (day: string) => new Date(`${day}T00:00:00.000Z`)

function groupBy<T>(items: readonly T[], key: (item: T) => string): Map<string, T[]> {
  const out = new Map<string, T[]>()
  for (const item of items) {
    const k = key(item)
    const list = out.get(k)
    if (list) list.push(item)
    else out.set(k, [item])
  }
  return out
}

/** A live main goal with a number in this month: an edition of it, or a one-time goal due in it. */
function targetsIn(period: GoalPeriod): Prisma.ProjectGoalWhereInput {
  return {
    parentId: null,
    isActive: true,
    status: { not: "DISCARDED" },
    metricLabel: { not: null },
    targetValue: { gt: 0 },
    OR: [
      { periodStart: { gte: period.start, lte: period.end } },
      { periodStart: null, targetDate: { gte: period.start, lte: period.end } },
    ],
  }
}

/** Those goals and their live sub-goals, in these projects. */
function monthRowsWhere(projectIds: string[], period: GoalPeriod): Prisma.ProjectGoalWhereInput {
  const main = targetsIn(period)
  return { projectId: { in: projectIds }, isActive: true, OR: [main, { parent: { is: main } }] }
}

/** Projects they lead, own a service on or own a goal in - and may open, like the result route. */
function involvedWhere(v: Viewer): Prisma.ProjectWhereInput {
  const involved: Prisma.ProjectWhereInput = {
    OR: [
      ...leadConditions(v.id),
      { serviceOwners: { some: { OR: [{ employeeId: v.id }, { secondaryEmployeeId: v.id }] } } },
      { projectGoals: { some: { ownerId: v.id, isActive: true } } },
    ],
  }
  if (v.readsAll) return involved
  return {
    AND: [
      involved,
      {
        OR: [
          ...leadConditions(v.id),
          { teams: { some: { members: { some: { employeeId: v.id } } } } },
        ],
      },
    ],
  }
}

/** canAccessProject: project:read/write, an Account Manager, or on one of its teams. */
function canAccess(
  v: Viewer,
  p: { ownerId: string; secondaryAccountManagerId: string | null; teams: { id: string }[] },
): boolean {
  return v.readsAll || isProjectLead(p, v.id) || p.teams.length > 0
}

type ServiceOwnerRow = { service: string; employeeId: string; secondaryEmployeeId: string | null }

const ownsService = (me: string, owners: readonly ServiceOwnerRow[]) =>
  owners.some((o) => o.employeeId === me || o.secondaryEmployeeId === me)

function projectSelect(me: string) {
  return {
    id: true,
    name: true,
    code: true,
    slug: true,
    status: true,
    priority: true,
    ownerId: true,
    secondaryAccountManagerId: true,
    owner: PERSON,
    serviceOwners: { select: { service: true, employeeId: true, secondaryEmployeeId: true } },
    // Membership decides access for people without project:read.
    teams: { where: { members: { some: { employeeId: me } } }, select: { id: true }, take: 1 },
    // Owning a live goal here is enough for the Mine tab.
    projectGoals: { where: { ownerId: me, isActive: true }, select: { id: true }, take: 1 },
    _count: { select: { tasks: true } },
  } satisfies Prisma.ProjectSelect
}

type ProjectRow = Prisma.ProjectGetPayload<{ select: ReturnType<typeof projectSelect> }>

/** The Goals tab's own select, plus the owner's photo and what the result route checks. */
const TARGET_GOAL_SELECT = {
  ...GOAL_SELECT_LITE,
  projectId: true,
  owner: PERSON,
  // The route refuses numbers on a goal with numbered sub-goals, deactivated ones included.
  _count: { select: { children: { where: { targetValue: { not: null } } } } },
} satisfies Prisma.ProjectGoalSelect

type GoalRow = Prisma.ProjectGoalGetPayload<{ select: typeof TARGET_GOAL_SELECT }>

const windowOf = (r: {
  periodStart: Date | null
  periodEnd: Date | null
  targetDate: Date | null
  createdAt: Date
}): WindowShape => ({
  periodStart: ymd(r.periodStart),
  periodEnd: ymd(r.periodEnd),
  targetDate: ymd(r.targetDate),
  createdAt: r.createdAt.toISOString(),
})

/** The deliverables serving these goals, by team: loadGoalPlans for many projects in one query. */
async function loadPlans(projectIds: string[], goalIds: string[], today: Date): Promise<GoalPlans> {
  if (goalIds.length === 0) return {}
  const rows = await db.projectDeliverable.findMany({
    where: {
      projectId: { in: projectIds },
      status: { not: "DISCARDED" },
      OR: [
        { goalId: { in: goalIds } },
        { goalId: null, task: { is: { goalId: { in: goalIds } } } },
      ],
    },
    select: {
      id: true,
      goalId: true,
      teamId: true,
      team: { select: { name: true, manager: { select: { firstName: true, lastName: true } } } },
      type: true,
      title: true,
      quantity: true,
      deliveredQuantity: true,
      status: true,
      dueOn: true,
      employeeId: true,
      employee: { select: { firstName: true, lastName: true } },
      task: { select: { goalId: true } },
    },
  })
  return groupGoalPlans(
    rows.flatMap((r) => {
      // Single attribution, as on the Goals tab: the row's own goal wins over its task's.
      const goalId = r.goalId ?? r.task?.goalId
      if (!goalId) return []
      return [
        {
          id: r.id,
          goalId,
          teamId: r.teamId,
          teamName: r.team?.name ?? null,
          teamManagerName: r.team?.manager ? fullName(r.team.manager) : null,
          type: r.type,
          title: r.title,
          quantity: r.quantity,
          deliveredQuantity: r.deliveredQuantity,
          status: r.status,
          dueOn: r.dueOn,
          employeeId: r.employeeId,
          employeeName: r.employee ? fullName(r.employee) : null,
        },
      ]
    }),
    today,
  )
}

type Daily = ReadonlyMap<string, number>

const NO_DAYS: Daily = new Map()

/**
 * Meta purchases per project per day across these goals' windows and the range column's days, in
 * one query.
 */
async function loadMetaDaily(
  rows: readonly GoalRow[],
  todayIso: string,
  extra: DayRange,
): Promise<Map<string, Map<string, number>>> {
  const ranges = rows.map((r) => ({
    projectId: r.projectId,
    ...(metaRange(windowOf(r), todayIso) ?? extra),
  }))
  const out = new Map<string, Map<string, number>>()
  if (ranges.length === 0) return out
  const from = ranges.reduce((min, r) => (r.from < min ? r.from : min), extra.from)
  const to = ranges.reduce((max, r) => (r.to > max ? r.to : max), extra.to)
  const metrics = await db.metaCampaignMetric.findMany({
    where: {
      campaign: { projectId: { in: [...new Set(ranges.map((r) => r.projectId))] } },
      date: { gte: dayDate(from), lte: dayDate(to) },
    },
    select: { date: true, purchases: true, campaign: { select: { projectId: true } } },
  })
  for (const m of metrics) {
    const day = ymd(m.date)!
    const byDay = out.get(m.campaign.projectId) ?? new Map<string, number>()
    out.set(m.campaign.projectId, byDay)
    byDay.set(day, (byDay.get(day) ?? 0) + m.purchases)
  }
  return out
}

/**
 * Numbers entered on other months' editions of these repeating targets for days in the range, by
 * seriesPartKey, so a range across a month end counts both months. Only read when the range leaves
 * the month on screen; this month's own numbers are already on its rows.
 */
async function loadSeriesRange(
  projectIds: string[],
  rows: readonly GoalRow[],
  range: DayRange,
  period: GoalPeriod,
): Promise<Map<string, number>> {
  const out = new Map<string, number>()
  const seriesIds = [...new Set(rows.flatMap((r) => (r.seriesId ? [r.seriesId] : [])))]
  if (seriesIds.length === 0) return out
  if (range.from >= ymd(period.start)! && range.to <= ymd(period.end)!) return out
  const results = await db.projectGoalResult.findMany({
    where: {
      recordedFor: { gte: dayDate(range.from), lte: dayDate(range.to) },
      goalId: { notIn: rows.map((r) => r.id) },
      goal: {
        projectId: { in: projectIds },
        isActive: true,
        status: { not: "DISCARDED" },
        OR: [{ seriesId: { in: seriesIds } }, { parent: { is: { seriesId: { in: seriesIds } } } }],
      },
    },
    select: {
      value: true,
      goal: {
        select: {
          parentId: true,
          seriesId: true,
          service: true,
          title: true,
          parent: { select: { seriesId: true } },
        },
      },
    },
  })
  const add = (key: string, n: number) => out.set(key, (out.get(key) ?? 0) + n)
  for (const r of results) {
    const seriesId = r.goal.seriesId ?? r.goal.parent?.seriesId
    if (!seriesId) continue
    // Everything in the series counts toward a target that isn't split...
    add(seriesPartKey(seriesId, { self: true, service: null, title: "" }), r.value)
    // ...and a part's numbers toward the same part.
    if (r.goal.parentId !== null) {
      const part = { self: false, service: r.goal.service, title: r.goal.title }
      add(seriesPartKey(seriesId, part), r.value)
    }
  }
  return out
}

/** A Meta-read part's log: each day in its window that had purchases, newest first. */
function metaResults(daily: Daily, range: { from: string; to: string } | null): TargetResult[] {
  if (!range) return []
  return [...daily]
    .filter(([day, n]) => n > 0 && day >= range.from && day <= range.to)
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([day, n]) => ({
      id: `meta-${day}`,
      recordedFor: day,
      value: n,
      orders: null,
      note: null,
      enteredByName: "Meta Ads",
      createdAt: null,
    }))
}

interface Ctx {
  v: Viewer
  /** Today in India: the "today" of the Today column and the badge. */
  day: string
  /** Today as a UTC midnight: the Goals tab's clock for pace, status and verdicts. */
  today: Date
  todayIso: string
  plans: GoalPlans
  monthKey: string
  currentMonth: string
  /** The days the range column adds up. */
  range: DayRange
  /** Other months' numbers for the range, by seriesPartKey (loadSeriesRange). */
  seriesRange: ReadonlyMap<string, number>
  /** Filled for the daily digest: part id -> everyone it is "mine" for, with their role. */
  holders?: Map<string, Map<string, ViewerRole>>
}

/** Everyone a part is "mine" for: its owner, and its service's primary and secondary owners. */
function holdersOf(
  part: { ownerId: string | null; service: string | null },
  owners: ServiceOwnerRow | null | undefined,
): Map<string, ViewerRole> {
  const out = new Map<string, ViewerRole>()
  for (const id of [part.ownerId, owners?.employeeId, owners?.secondaryEmployeeId]) {
    if (!id || out.has(id)) continue
    const role = viewerRole(id, part, owners)
    if (role) out.set(id, role)
  }
  return out
}

function toPart(
  node: GoalNode,
  main: GoalNode,
  mainVerdict: GoalVerdict | null,
  row: GoalRow,
  project: {
    manager: boolean
    access: boolean
    amName: string | null
    owners: Map<string, ServiceOwnerRow>
    daily: Daily
  },
  ctx: Ctx,
): TargetPart {
  const meta = node.actualSource === "META_PURCHASES"
  const window: WindowShape = {
    periodStart: node.periodStart,
    periodEnd: node.periodEnd,
    targetDate: node.targetDate,
    createdAt: node.createdAt,
  }
  const results: TargetResult[] = meta
    ? metaResults(project.daily, metaRange(window, ctx.todayIso))
    : node.results.map((r) => ({
        id: r.id,
        recordedFor: r.recordedFor,
        value: r.value,
        orders: r.orders,
        note: r.note,
        enteredByName: r.enteredByName,
        createdAt: r.createdAt,
      }))
  const serviceOwners = node.service ? project.owners.get(node.service) : null
  const role = viewerRole(ctx.v.id, node, serviceOwners)
  ctx.holders?.set(node.id, holdersOf(node, serviceOwners))
  const self = node.id === main.id
  const seriesId = node.seriesId ?? main.seriesId
  const otherMonths = seriesId
    ? (ctx.seriesRange.get(
        seriesPartKey(seriesId, { self, service: node.service, title: node.title }),
      ) ?? 0)
    : 0
  return {
    id: node.id,
    self,
    service: node.service,
    title: node.title,
    owner: row.owner ? person(row.owner) : null,
    viewerRole: role,
    mine: role !== null,
    metricLabel: node.metricLabel,
    targetValue: node.targetValue,
    actualValue: node.actualValue ?? 0,
    // Meta reports purchases only, with no units/orders split.
    ordersValue: meta ? null : sumOrders(results),
    paceValue: node.paceValue,
    progress: node.progress,
    status: node.status,
    verdict:
      node.id === main.id
        ? mainVerdict
        : goalVerdict({
            goal: node,
            plan: ctx.plans[node.id],
            amName: project.amName,
            today: ctx.today,
          }),
    actualSource: node.actualSource,
    todayValue: sumOn(results, ctx.day),
    // A Meta-read part counts the project's purchases on those days, whichever month they fall in.
    rangeValue: meta
      ? sumRange(project.daily, ctx.range)
      : sumBetween(results, ctx.range) + otherMonths,
    lastResultOn: meta ? (results[0]?.recordedFor ?? null) : node.lastResultOn,
    lastResultAt: results.reduce<string | null>(
      (max, r) => (r.createdAt && (!max || r.createdAt > max) ? r.createdAt : max),
      null,
    ),
    canEnter: canEnterResults({
      canAccess: project.access,
      manager: project.manager,
      role,
      isActive: row.isActive,
      metricLabel: row.metricLabel,
      targetValue: row.targetValue,
      actualSource: row.actualSource,
      numberedChildren: row._count.children,
      periodEnd: ymd(row.periodEnd),
      today: ctx.todayIso,
    }),
    missingToday:
      expectsEntryOn({ ...window, actualSource: node.actualSource }, ctx.day) &&
      !hasEntryOn(results, ctx.day),
    results,
  }
}

function toProject(
  p: ProjectRow,
  rows: readonly GoalRow[],
  mains: readonly GoalNode[],
  daily: Daily,
  ctx: Ctx,
): TargetProject {
  const { v } = ctx
  const managed = isProjectLead(p, v.id)
  const facts = {
    manager: v.managesAll || managed,
    access: canAccess(v, p),
    amName: p.owner ? fullName(p.owner) : null,
    owners: new Map(p.serviceOwners.map((o) => [o.service, o])),
    daily,
  }
  const rowById = new Map(rows.map((r) => [r.id, r]))
  // Their own projects and the All tab show every goal; elsewhere only goals holding their parts.
  const showsAll = v.seesAll || managed

  const goals: TargetGoal[] = []
  for (const main of mains) {
    if (!isLiveTarget(main)) continue
    const verdict = mainGoalVerdict(main, ctx.plans, facts.amName, ctx.today)
    const { rows: nodes, split } = partsOf(main, main.children)
    const parts = nodes.map((node) =>
      toPart(node, main, verdict, rowById.get(node.id)!, facts, ctx),
    )
    if (!showsAll && !parts.some((x) => x.mine)) continue
    goals.push({
      id: main.id,
      title: main.title,
      metricLabel: main.metricLabel!,
      targetValue: main.targetValue!,
      actualValue: main.actualValue ?? 0,
      ordersValue: sumOrders(parts.map((x) => ({ orders: x.ordersValue }))),
      paceValue: main.paceValue,
      progress: main.progress,
      status: main.status,
      slipping: main.slipping,
      verdict,
      actualSource: main.actualSource,
      recurring: main.seriesId !== null,
      periodStart: main.periodStart,
      periodEnd: main.periodEnd,
      targetDate: main.targetDate,
      todayValue: parts.reduce((s, x) => s + x.todayValue, 0),
      rangeValue: parts.reduce((s, x) => s + x.rangeValue, 0),
      split,
      closedForOwners:
        main.periodEnd !== null && daysFromTo(main.periodEnd, ctx.todayIso) > OWNER_GRACE_DAYS,
      parts,
    })
  }

  return {
    id: p.id,
    name: p.name,
    code: p.code,
    slug: p.slug,
    goalsHref: projectHref(p, "goals", {
      month: ctx.monthKey === ctx.currentMonth ? null : ctx.monthKey,
    }),
    managed,
    accountManager: p.owner ? person(p.owner) : null,
    goals,
  }
}

/**
 * The viewer's targets for a month ("2026-12"; default this month in India), grouped by project in
 * the Projects tab's order, with the tabs they may use. Every project's goals for All, their own
 * projects' for My projects, and the goals holding their parts elsewhere for Mine. `range` is the
 * days each row's rangeValue adds up (default today, India).
 */
export async function getTargets(
  session: Session,
  month?: string | null,
  range?: DayRange | null,
): Promise<TargetsResponse> {
  return loadTargets(viewerOf(session), month, range)
}

/** Sees every project, as the All tab does; nobody's own parts. */
const EVERYONE: Viewer = { id: "", managesAll: false, readsAll: true, seesAll: true }

/**
 * This month's targets on every project, as the All tab shows them, plus who holds each part (its
 * owner and its service's owners): what the 8 PM digest splits into one mail per person. Today
 * only, so `rangeValue` is today's number.
 */
export async function getTargetsForDigest(): Promise<{
  data: TargetsResponse
  holders: Map<string, Map<string, ViewerRole>>
}> {
  const holders = new Map<string, Map<string, ViewerRole>>()
  const data = await loadTargets(EVERYONE, null, null, holders)
  return { data, holders }
}

async function loadTargets(
  v: Viewer,
  month?: string | null,
  range?: DayRange | null,
  holders?: Map<string, Map<string, ViewerRole>>,
): Promise<TargetsResponse> {
  const period = monthPeriod(month) ?? planMonthPeriod()
  const monthKey = periodKey(period.start)
  const day = indiaToday()
  const today = todayUtc()
  const todayIso = ymd(today)!
  const days: DayRange = range ?? { from: day, to: day }

  const projects = await db.project.findMany({
    where: v.seesAll ? {} : involvedWhere(v),
    select: projectSelect(v.id),
  })
  const scopes = availableScopes({
    seesAll: v.seesAll,
    leadsAny: projects.some((p) => isProjectLead(p, v.id)),
    ownsAny: projects.some(
      (p) => canAccess(v, p) && (p.projectGoals.length > 0 || ownsService(v.id, p.serviceOwners)),
    ),
  })
  const response: TargetsResponse = {
    month: monthKey,
    today: day,
    range: days,
    entryDays: entryDaysFor(monthKey, day),
    scopes,
    defaultScope: defaultScope(scopes),
    projects: [],
  }
  if (scopes.length === 0 || projects.length === 0) return response

  const rows = await db.projectGoal.findMany({
    where: monthRowsWhere(
      projects.map((p) => p.id),
      period,
    ),
    orderBy: GOAL_ORDER,
    select: TARGET_GOAL_SELECT,
  })
  if (rows.length === 0) return response

  const byProject = groupBy(rows, (r) => r.projectId)
  const live = orderProjects(projects.filter((p) => byProject.has(p.id)))
  const liveIds = live.map((p) => p.id)
  const [outputs, plans, metaDaily, seriesRange] = await Promise.all([
    loadGoalOutputs(liveIds, targetTypeKeys(rows)),
    loadPlans(
      liveIds,
      rows.map((r) => r.id),
      today,
    ),
    loadMetaDaily(
      rows.filter((r) => r.actualSource === "META_PURCHASES"),
      todayIso,
      days,
    ),
    loadSeriesRange(liveIds, rows, days, period),
  ])

  const ctx: Ctx = {
    v,
    day,
    today,
    todayIso,
    plans,
    monthKey,
    currentMonth: periodKey(planMonthPeriod().start),
    range: days,
    seriesRange,
    holders,
  }
  for (const p of live) {
    const own = byProject.get(p.id)!
    const daily = metaDaily.get(p.id) ?? NO_DAYS
    // loadMetaActuals' numbers, from the one batched read.
    const actuals: GoalActualMap = new Map(
      own
        .filter((r) => r.actualSource === "META_PURCHASES")
        .map((r) => [r.id, sumRange(daily, metaRange(windowOf(r), todayIso))]),
    )
    const tree = summariseGoalRows(own, today, outputs, actuals)
    const project = toProject(p, own, tree.goals, daily, ctx)
    if (project.goals.length > 0) response.projects.push(project)
  }
  response.defaultScope = defaultScope(
    scopes,
    (s) => projectsForScope(response.projects, s).length > 0,
  )
  return response
}

const SUMMARY_GOAL_SELECT = {
  id: true,
  parentId: true,
  projectId: true,
  ownerId: true,
  service: true,
  isActive: true,
  status: true,
  metricLabel: true,
  targetValue: true,
  actualSource: true,
  periodStart: true,
  periodEnd: true,
  targetDate: true,
  createdAt: true,
  _count: { select: { children: { where: { targetValue: { not: null } } } } },
} satisfies Prisma.ProjectGoalSelect

/**
 * The floating button, kept light: whether they have a target this month in any tab (always, with
 * the All tab), and how many parts on projects they account-manage they may fill in but have
 * nothing for today (India).
 */
export async function getTargetsSummary(session: Session): Promise<TargetsSummary> {
  const v = viewerOf(session)
  const period = planMonthPeriod()
  const day = indiaToday()
  const todayIso = ymd(todayUtc())!

  // With the All tab the button always shows; the badge still counts only the projects they lead.
  const projects = await db.project.findMany({
    where: v.seesAll ? ledBy(v.id) : involvedWhere(v),
    select: {
      id: true,
      ownerId: true,
      secondaryAccountManagerId: true,
      serviceOwners: { select: { service: true, employeeId: true, secondaryEmployeeId: true } },
      teams: { where: { members: { some: { employeeId: v.id } } }, select: { id: true }, take: 1 },
    },
  })
  if (projects.length === 0) return { visible: v.seesAll, badge: 0 }

  const rows = await db.projectGoal.findMany({
    where: monthRowsWhere(
      projects.map((p) => p.id),
      period,
    ),
    select: {
      ...SUMMARY_GOAL_SELECT,
      results: { where: { recordedFor: dayDate(day) }, select: { id: true }, take: 1 },
    },
  })

  const projectById = new Map(projects.map((p) => [p.id, p]))
  const childrenOf = groupBy(
    rows.filter((r) => r.parentId !== null),
    (r) => r.parentId!,
  )
  const leaves: { managed: boolean; mine: boolean; canEnter: boolean; missingToday: boolean }[] = []
  let leadsATarget = false
  for (const main of rows) {
    if (main.parentId !== null || !isLiveTarget(main)) continue
    const p = projectById.get(main.projectId)
    if (!p) continue
    const managed = isProjectLead(p, v.id)
    leadsATarget ||= managed
    const owners = new Map(p.serviceOwners.map((o) => [o.service, o]))
    for (const part of partsOf(main, childrenOf.get(main.id) ?? []).rows) {
      const role = viewerRole(v.id, part, part.service ? owners.get(part.service) : null)
      leaves.push({
        managed,
        mine: role !== null,
        canEnter: canEnterResults({
          canAccess: canAccess(v, p),
          manager: v.managesAll || managed,
          role,
          isActive: part.isActive,
          metricLabel: part.metricLabel,
          targetValue: part.targetValue,
          actualSource: part.actualSource,
          numberedChildren: part._count.children,
          periodEnd: ymd(part.periodEnd),
          today: todayIso,
        }),
        missingToday:
          expectsEntryOn({ ...windowOf(part), actualSource: part.actualSource }, day) &&
          part.results.length === 0,
      })
    }
  }

  return {
    visible: v.seesAll || leadsATarget || leaves.some((l) => l.mine),
    badge: badgeCount(leaves),
  }
}
