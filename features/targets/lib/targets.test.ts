import { describe, expect, it } from "vitest"

import {
  OWNER_GRACE_DAYS,
  availableScopes,
  badgeCount,
  canEnterResults,
  checkEntry,
  defaultEntryDay,
  defaultScope,
  entryDaysFor,
  entryWindow,
  expectsEntryOn,
  hasEntryOn,
  isBehind,
  isLiveTarget,
  isNumberedPart,
  lastDayOf,
  metaRange,
  orderParts,
  orderProjects,
  parseEntry,
  partsOf,
  presetRange,
  projectProgress,
  projectsForScope,
  rangeLabel,
  seriesPartKey,
  shiftDay,
  shiftMonthKey,
  sumBetween,
  sumOn,
  sumRange,
  tallyParts,
  viewerRole,
  wholeMonthRange,
  type EntryRuleInput,
} from "./targets"
import { targetsQuerySchema } from "../schemas/targets.schema"
import { digestSummary, istMinutes, splitDigest } from "./targets-digest"
import type { TargetGoal, TargetPart, TargetProject, TargetsResponse, ViewerRole } from "../types"

const ME = "me"

describe("scopes", () => {
  it("offers the tabs someone's roles give them, in reading order", () => {
    expect(availableScopes({ seesAll: true, leadsAny: true, ownsAny: true })).toEqual([
      "mine",
      "managed",
      "all",
    ])
    expect(availableScopes({ seesAll: false, leadsAny: true, ownsAny: false })).toEqual(["managed"])
    expect(availableScopes({ seesAll: false, leadsAny: false, ownsAny: true })).toEqual(["mine"])
    expect(availableScopes({ seesAll: false, leadsAny: false, ownsAny: false })).toEqual([])
  })

  it("opens on the widest tab they have", () => {
    expect(defaultScope(["mine", "managed", "all"])).toBe("all")
    expect(defaultScope(["mine", "managed"])).toBe("managed")
    expect(defaultScope(["mine"])).toBe("mine")
    expect(defaultScope([])).toBeNull()
  })

  it("skips a tab with nothing in it this month for one that has targets", () => {
    // Leads a quiet project, but owns parts elsewhere: open on Mine, not an empty My projects.
    expect(defaultScope(["mine", "managed"], (s) => s === "mine")).toBe("mine")
    expect(defaultScope(["mine", "managed", "all"], (s) => s !== "all")).toBe("managed")
    // Nothing anywhere: still the widest tab.
    expect(defaultScope(["mine", "managed"], () => false)).toBe("managed")
  })
})

describe("viewerRole", () => {
  const owners = { employeeId: "primary", secondaryEmployeeId: "secondary" }

  it("is PRIMARY for the part's owner and the service's owner, SECONDARY for its cover", () => {
    expect(viewerRole(ME, { ownerId: ME, service: "SEO" }, owners)).toBe("PRIMARY")
    expect(viewerRole("primary", { ownerId: "someone", service: "SEO" }, owners)).toBe("PRIMARY")
    expect(viewerRole("secondary", { ownerId: "someone", service: "SEO" }, owners)).toBe(
      "SECONDARY",
    )
    expect(viewerRole("stranger", { ownerId: "someone", service: "SEO" }, owners)).toBeNull()
  })

  it("only lets service owners in through a part that has a service", () => {
    expect(viewerRole("primary", { ownerId: null, service: null }, owners)).toBeNull()
    expect(viewerRole(ME, { ownerId: ME, service: null }, null)).toBe("PRIMARY")
  })
})

describe("canEnterResults (mirrors the result route)", () => {
  const base: EntryRuleInput = {
    canAccess: true,
    manager: false,
    role: "PRIMARY",
    isActive: true,
    metricLabel: "Orders",
    targetValue: 500,
    actualSource: "MANUAL",
    numberedChildren: 0,
    periodEnd: "2026-12-31",
    today: "2026-12-10",
  }

  it("lets the owner, the service's cover and managers in", () => {
    expect(canEnterResults(base)).toBe(true)
    expect(canEnterResults({ ...base, role: "SECONDARY" })).toBe(true)
    expect(canEnterResults({ ...base, role: null, manager: true })).toBe(true)
    expect(canEnterResults({ ...base, role: null })).toBe(false)
  })

  it("refuses without project access, a number, by-hand entry, or with numbered parts", () => {
    expect(canEnterResults({ ...base, canAccess: false, manager: true })).toBe(false)
    expect(canEnterResults({ ...base, isActive: false })).toBe(false)
    expect(canEnterResults({ ...base, targetValue: null })).toBe(false)
    expect(canEnterResults({ ...base, metricLabel: null })).toBe(false)
    expect(canEnterResults({ ...base, actualSource: "META_PURCHASES", manager: true })).toBe(false)
    expect(canEnterResults({ ...base, numberedChildren: 2, manager: true })).toBe(false)
  })

  it("closes a month to owners a week after it ends, never to managers", () => {
    const end = "2026-11-30"
    expect(canEnterResults({ ...base, periodEnd: end, today: "2026-12-07" })).toBe(true)
    expect(OWNER_GRACE_DAYS).toBe(7)
    expect(canEnterResults({ ...base, periodEnd: end, today: "2026-12-08" })).toBe(false)
    expect(
      canEnterResults({ ...base, role: null, manager: true, periodEnd: end, today: "2027-02-01" }),
    ).toBe(true)
    // A one-time goal has no month to close.
    expect(canEnterResults({ ...base, periodEnd: null, today: "2030-01-01" })).toBe(true)
  })
})

describe("which rows a goal shows", () => {
  const goal = (over: Partial<Parameters<typeof partsOf>[0]> & { id: string }) => ({
    isActive: true,
    status: "IN_PROGRESS",
    metricLabel: "Orders",
    targetValue: 100,
    service: null as string | null,
    ...over,
  })

  it("keeps live main goals with a number", () => {
    expect(isLiveTarget(goal({ id: "a" }))).toBe(true)
    expect(isLiveTarget(goal({ id: "a", status: "DISCARDED" }))).toBe(false)
    expect(isLiveTarget(goal({ id: "a", isActive: false }))).toBe(false)
    expect(isLiveTarget(goal({ id: "a", targetValue: null }))).toBe(false)
    expect(isLiveTarget(goal({ id: "a", targetValue: 0 }))).toBe(false)
    expect(isLiveTarget(goal({ id: "a", metricLabel: "" }))).toBe(false)
  })

  it("counts a part that adds into the number, even with its target cleared", () => {
    expect(isNumberedPart(goal({ id: "p", targetValue: null }))).toBe(true)
    expect(isNumberedPart(goal({ id: "p", metricLabel: null }))).toBe(false)
    expect(isNumberedPart(goal({ id: "p", status: "DISCARDED" }))).toBe(false)
  })

  it("orders parts as PROJECT_SERVICES lists them, the rest after in stored order", () => {
    const parts = ["INF", null, "PM", "SMO", "XYZ", "SEO"].map((service, i) =>
      goal({ id: `p${i}`, service }),
    )
    expect(orderParts(parts).map((p) => p.service)).toEqual([
      "SMO",
      "SEO",
      "PM",
      "INF",
      null,
      "XYZ",
    ])
  })

  it("shows the numbered parts of a split goal, else the goal itself", () => {
    const main = goal({ id: "main" })
    const split = partsOf(main, [
      goal({ id: "web", service: "WEB" }),
      goal({ id: "smo", service: "SMO" }),
      goal({ id: "gone", service: "SEO", status: "DISCARDED" }),
      goal({ id: "work", service: null, metricLabel: null }),
    ])
    expect(split.split).toBe(true)
    expect(split.rows.map((r) => r.id)).toEqual(["smo", "web"])

    const whole = partsOf(main, [goal({ id: "work", metricLabel: null })])
    expect(whole).toEqual({ rows: [main], split: false })
  })
})

describe("projects in the Projects tab's order", () => {
  const p = (name: string, status: string, priority: string, tasks: number) => ({
    name,
    status,
    priority,
    _count: { tasks },
  })

  it("matches listProjects: live and urgent first, then workload, then name", () => {
    const ordered = orderProjects([
      p("REALTY CANVAS", "ACTIVE", "MEDIUM", 70),
      p("HARD2SOFT", "ACTIVE", "MEDIUM", 290),
      p("Next is Here", "PLANNING", "MEDIUM", 0),
      p("KNOW YOUR GENES", "ACTIVE", "HIGH", 208),
      p("HAPPY GANGA", "ACTIVE", "HIGH", 216),
    ])
    expect(ordered.map((x) => x.name)).toEqual([
      "HAPPY GANGA",
      "KNOW YOUR GENES",
      "HARD2SOFT",
      "REALTY CANVAS",
      "Next is Here",
    ])
  })
})

describe("days and today's numbers", () => {
  const edition = {
    periodStart: "2026-12-01",
    periodEnd: "2026-12-31",
    targetDate: "2026-12-31",
    createdAt: "2026-11-20T10:00:00.000Z",
    actualSource: "MANUAL",
  }
  const oneOff = {
    periodStart: null,
    periodEnd: null,
    targetDate: "2026-12-15",
    createdAt: "2026-10-05T18:45:00.000Z",
    actualSource: "MANUAL",
  }

  it("takes an edition's numbers in its month, a one-time goal's from the day it was made", () => {
    expect(entryWindow(edition)).toEqual({ from: "2026-12-01", to: "2026-12-31" })
    expect(entryWindow(oneOff)).toEqual({ from: "2026-10-05", to: "2026-12-15" })
    expect(entryWindow({ ...oneOff, targetDate: null })).toEqual({ from: "2026-10-05", to: null })
  })

  it("expects a number only for a by-hand goal on a day inside its window", () => {
    expect(expectsEntryOn(edition, "2026-12-10")).toBe(true)
    expect(expectsEntryOn(edition, "2026-11-30")).toBe(false)
    expect(expectsEntryOn(oneOff, "2026-12-16")).toBe(false)
    expect(expectsEntryOn({ ...oneOff, targetDate: null }, "2027-06-01")).toBe(true)
    expect(expectsEntryOn({ ...edition, actualSource: "META_PURCHASES" }, "2026-12-10")).toBe(false)
  })

  it("adds up every entry for a day", () => {
    const results = [
      { recordedFor: "2026-12-10", value: 40 },
      { recordedFor: "2026-12-10", value: 2.5 },
      { recordedFor: "2026-12-09", value: 100 },
    ]
    expect(sumOn(results, "2026-12-10")).toBe(42.5)
    expect(sumOn(results, "2026-12-11")).toBe(0)
    expect(hasEntryOn(results, "2026-12-09")).toBe(true)
    expect(hasEntryOn(results, "2026-12-11")).toBe(false)
    // A zero entered still counts as reported.
    expect(hasEntryOn([{ recordedFor: "2026-12-11" }], "2026-12-11")).toBe(true)
  })

  it("reads Meta over the window up to today, like loadMetaActuals", () => {
    expect(metaRange(edition, "2026-12-10")).toEqual({ from: "2026-12-01", to: "2026-12-10" })
    expect(metaRange(edition, "2027-01-20")).toEqual({ from: "2026-12-01", to: "2026-12-31" })
    expect(metaRange(edition, "2026-11-30")).toBeNull()
    expect(metaRange({ ...oneOff, targetDate: null }, "2026-11-01")).toEqual({
      from: "2026-10-05",
      to: "2026-11-01",
    })

    const daily = new Map([
      ["2026-11-30", 9],
      ["2026-12-01", 3],
      ["2026-12-10", 4],
      ["2026-12-11", 50],
    ])
    expect(sumRange(daily, metaRange(edition, "2026-12-10"))).toBe(7)
    expect(sumRange(daily, null)).toBe(0)
  })
})

describe("badge", () => {
  it("counts parts on their own projects they may fill in that have nothing for today", () => {
    expect(
      badgeCount([
        { managed: true, canEnter: true, missingToday: true },
        { managed: true, canEnter: true, missingToday: false },
        { managed: true, canEnter: false, missingToday: true },
        { managed: false, canEnter: true, missingToday: true },
        { managed: true, canEnter: true, missingToday: true },
      ]),
    ).toBe(2)
    expect(badgeCount([])).toBe(0)
  })
})

function part(over: Partial<TargetPart> & { id: string }): TargetPart {
  return {
    self: false,
    service: "SMO",
    title: "SMO",
    owner: null,
    viewerRole: null,
    mine: false,
    metricLabel: "Orders",
    targetValue: 100,
    actualValue: 50,
    ordersValue: null,
    paceValue: 40,
    progress: 50,
    status: "IN_PROGRESS",
    verdict: null,
    actualSource: "MANUAL",
    todayValue: 0,
    rangeValue: 0,
    lastResultOn: null,
    lastResultAt: null,
    canEnter: false,
    missingToday: false,
    results: [],
    ...over,
  }
}

function goalOf(id: string, parts: TargetPart[], progress = 50): TargetGoal {
  return {
    id,
    title: id,
    metricLabel: "Orders",
    targetValue: 1000,
    actualValue: 500,
    ordersValue: null,
    paceValue: 400,
    progress,
    status: "IN_PROGRESS",
    slipping: false,
    verdict: null,
    actualSource: "MANUAL",
    recurring: true,
    periodStart: "2026-12-01",
    periodEnd: "2026-12-31",
    targetDate: "2026-12-31",
    todayValue: 0,
    rangeValue: 0,
    split: true,
    closedForOwners: false,
    parts,
  }
}

function projectOf(id: string, managed: boolean, goals: TargetGoal[]): TargetProject {
  return {
    id,
    name: id,
    code: id.toUpperCase(),
    slug: id,
    goalsHref: `/projects/${id}?tab=goals`,
    managed,
    accountManager: null,
    goals,
  }
}

describe("tabs", () => {
  const projects = [
    projectOf("happy-ganga", true, [
      goalOf("sales", [part({ id: "smo", mine: true }), part({ id: "seo", service: "SEO" })]),
      goalOf("leads", [part({ id: "web", service: "WEB" })]),
    ]),
    projectOf("h2s", false, [
      goalOf("units", [part({ id: "pm", service: "PM", mine: true, viewerRole: "SECONDARY" })]),
    ]),
    projectOf("realty", false, [goalOf("leads2", [part({ id: "all", service: "ALL" })])]),
  ]

  it("shows everything on All and only their own projects on My projects", () => {
    expect(projectsForScope(projects, "all").map((p) => p.id)).toEqual([
      "happy-ganga",
      "h2s",
      "realty",
    ])
    expect(projectsForScope(projects, "managed").map((p) => p.id)).toEqual(["happy-ganga"])
  })

  it("keeps only their own parts on Mine, dropping goals and projects left empty", () => {
    const mine = projectsForScope(projects, "mine")
    expect(mine.map((p) => p.id)).toEqual(["happy-ganga", "h2s"])
    expect(mine[0]!.goals.map((g) => g.id)).toEqual(["sales"])
    expect(mine[0]!.goals[0]!.parts.map((x) => x.id)).toEqual(["smo"])
    expect(mine[1]!.goals[0]!.parts.map((x) => x.id)).toEqual(["pm"])
    // The source list is untouched.
    expect(projects[0]!.goals[0]!.parts).toHaveLength(2)
  })

  it("tallies rows on pace, behind it, and missing today", () => {
    const view = [
      projectOf("x", true, [
        goalOf("g", [
          part({ id: "ahead", actualValue: 60, paceValue: 40 }),
          part({ id: "behind", actualValue: 10, paceValue: 40, missingToday: true }),
          part({ id: "done", actualValue: 10, paceValue: 40, status: "DONE" }),
          part({ id: "unnumbered", targetValue: null, missingToday: true }),
        ]),
      ]),
    ]
    expect(tallyParts(view)).toEqual({ onTrack: 2, behind: 1, missingToday: 2 })
    expect(isBehind(part({ id: "a", actualValue: 39, paceValue: 40 }))).toBe(true)
    expect(isBehind(part({ id: "b", actualValue: 40, paceValue: 40 }))).toBe(false)
    expect(isBehind(part({ id: "c", actualValue: 0, paceValue: null }))).toBe(false)
  })

  it("fills a project's rail bar from its goals, or its own parts on Mine", () => {
    const p = projectOf("x", true, [
      goalOf("a", [part({ id: "1", progress: 20 }), part({ id: "2", progress: 80 })], 30),
      goalOf("b", [part({ id: "3", progress: 90 })], 61),
    ])
    expect(projectProgress(p, "all")).toBe(46)
    expect(projectProgress(p, "mine")).toBe(63)
    expect(projectProgress(projectOf("empty", true, []), "all")).toBe(0)
  })
})

describe("months and the day picker", () => {
  it("steps months across years", () => {
    expect(shiftMonthKey("2026-12", 1)).toBe("2027-01")
    expect(shiftMonthKey("2026-01", -1)).toBe("2025-12")
    expect(shiftMonthKey("2026-11", 14)).toBe("2028-01")
    expect(shiftMonthKey("2026-03", -15)).toBe("2024-12")
  })

  it("knows the last day of a month", () => {
    expect(lastDayOf("2026-12")).toBe("2026-12-31")
    expect(lastDayOf("2028-02")).toBe("2028-02-29")
    expect(lastDayOf("2026-02")).toBe("2026-02-28")
  })

  it("offers the month's days up to today, none before it starts", () => {
    expect(entryDaysFor("2026-11", "2026-11-30")).toEqual({
      from: "2026-11-01",
      to: "2026-11-30",
    })
    expect(entryDaysFor("2026-12", "2026-12-10")).toEqual({
      from: "2026-12-01",
      to: "2026-12-10",
    })
    expect(entryDaysFor("2026-10", "2026-12-10")).toEqual({
      from: "2026-10-01",
      to: "2026-10-31",
    })
    expect(entryDaysFor("2026-12", "2026-11-30")).toBeNull()
  })

  it("starts the picker on today, else the last day offered", () => {
    expect(defaultEntryDay({ from: "2026-12-01", to: "2026-12-10" }, "2026-12-10")).toBe(
      "2026-12-10",
    )
    expect(defaultEntryDay({ from: "2026-10-01", to: "2026-10-31" }, "2026-12-10")).toBe(
      "2026-10-31",
    )
    expect(defaultEntryDay(null, "2026-12-10")).toBeNull()
  })

  it("accepts the numbers the result route accepts", () => {
    expect(parseEntry("12")).toBe(12)
    expect(parseEntry(" 0 ")).toBe(0)
    expect(parseEntry("2.5")).toBe(2.5)
    expect(parseEntry("")).toBeNull()
    expect(parseEntry("-1")).toBeNull()
    expect(parseEntry("abc")).toBeNull()
    expect(parseEntry("2000000000")).toBeNull()
  })

  it("reads a row's units with its optional orders, never more orders than units", () => {
    expect(checkEntry("", "")).toEqual({ kind: "empty" })
    // A trio pack in one order: 3 units, 1 order.
    expect(checkEntry("3", "1")).toEqual({ kind: "ok", value: 3, orders: 1 })
    expect(checkEntry("3", "")).toEqual({ kind: "ok", value: 3, orders: null })
    expect(checkEntry("3", " 3 ")).toEqual({ kind: "ok", value: 3, orders: 3 })
    expect(checkEntry("0", "0")).toEqual({ kind: "ok", value: 0, orders: 0 })
    expect(checkEntry("", "2")).toEqual({ kind: "invalid", error: "Enter the units too." })
    expect(checkEntry("abc", "1")).toMatchObject({ kind: "invalid" })
    expect(checkEntry("2", "3")).toMatchObject({
      kind: "invalid",
      error: expect.stringMatching(/more than units/),
    })
    expect(checkEntry("5", "1.5")).toMatchObject({
      kind: "invalid",
      error: expect.stringMatching(/whole number/),
    })
    expect(checkEntry("5", "-1")).toMatchObject({ kind: "invalid" })
    expect(checkEntry("5", "x")).toMatchObject({ kind: "invalid" })
  })
})

describe("date range", () => {
  const today = "2026-12-02"

  it("shifts days across month and year ends", () => {
    expect(shiftDay("2026-12-01", -1)).toBe("2026-11-30")
    expect(shiftDay("2026-12-31", 1)).toBe("2027-01-01")
    expect(shiftDay("2028-02-28", 1)).toBe("2028-02-29")
  })

  it("counts the quick picks back from today", () => {
    expect(presetRange("today", today)).toEqual({ from: today, to: today })
    expect(presetRange("yesterday", today)).toEqual({ from: "2026-12-01", to: "2026-12-01" })
    expect(presetRange("last7", today)).toEqual({ from: "2026-11-26", to: today })
    expect(presetRange("last30", today)).toEqual({ from: "2026-11-03", to: today })
    expect(presetRange("month", today)).toEqual({ from: "2026-12-01", to: today })
    expect(presetRange("lastMonth", today)).toEqual({ from: "2026-11-01", to: "2026-11-30" })
    expect(presetRange("lastMonth", "2027-01-15")).toEqual({
      from: "2026-12-01",
      to: "2026-12-31",
    })
  })

  it("shows a whole month, cut at today while it runs", () => {
    expect(wholeMonthRange("2026-11", today)).toEqual({ from: "2026-11-01", to: "2026-11-30" })
    expect(wholeMonthRange("2026-12", today)).toEqual({ from: "2026-12-01", to: today })
    expect(wholeMonthRange("2027-01", today)).toEqual({ from: "2027-01-01", to: "2027-01-31" })
  })

  it("labels a range by its days", () => {
    expect(rangeLabel({ from: today, to: today }, today)).toBe("Today")
    expect(rangeLabel({ from: "2026-12-01", to: "2026-12-01" }, today)).toBe("Yesterday")
    expect(rangeLabel({ from: "2026-11-20", to: "2026-11-20" }, today)).toBe("20 Nov")
    expect(rangeLabel({ from: "2026-11-26", to: today }, today)).toBe("26 Nov - 2 Dec")
    expect(rangeLabel({ from: "2025-12-26", to: "2026-01-02" }, today)).toBe("26 Dec 2025 - 2 Jan")
  })

  it("adds up only the days inside the range", () => {
    const results = [
      { recordedFor: "2026-11-30", value: 5 },
      { recordedFor: "2026-12-01", value: 2 },
      { recordedFor: "2026-12-01", value: 3 },
      { recordedFor: "2026-12-02", value: 4 },
    ]
    expect(sumBetween(results, { from: "2026-12-01", to: "2026-12-01" })).toBe(5)
    expect(sumBetween(results, { from: "2026-11-30", to: "2026-12-02" })).toBe(14)
    expect(sumBetween(results, { from: "2026-12-03", to: "2026-12-09" })).toBe(0)
  })

  it("matches a part with the same part in another month's edition", () => {
    expect(seriesPartKey("s1", { self: true, service: "SMO", title: "x" })).toBe("s1|*")
    expect(seriesPartKey("s1", { self: false, service: "SMO", title: "Social" })).toBe("s1|s:SMO")
    expect(seriesPartKey("s1", { self: false, service: null, title: "Walk-ins" })).toBe(
      "s1|t:Walk-ins",
    )
  })

  it("takes both ends of a range or neither, in order and real", () => {
    const ok = (q: Record<string, string>) => targetsQuerySchema.safeParse(q).success
    expect(ok({ month: "2026-12", from: "2026-11-26", to: "2026-12-02" })).toBe(true)
    expect(ok({ month: "2026-12" })).toBe(true)
    expect(ok({ month: "2026-12", from: "2026-11-26" })).toBe(false)
    expect(ok({ month: "2026-12", from: "2026-12-02", to: "2026-11-26" })).toBe(false)
    expect(ok({ month: "2026-12", from: "2026-02-31", to: "2026-03-01" })).toBe(false)
    expect(ok({ month: "2026-12", from: "2020-01-01", to: "2026-12-02" })).toBe(false)
  })
})

describe("8 PM digest", () => {
  const response = (projects: TargetProject[]): TargetsResponse => ({
    month: "2026-12",
    today: "2026-12-02",
    range: { from: "2026-12-02", to: "2026-12-02" },
    entryDays: { from: "2026-12-01", to: "2026-12-02" },
    scopes: ["all"],
    defaultScope: "all",
    projects,
  })
  const holders = (entries: Record<string, Record<string, ViewerRole>>) =>
    new Map(Object.entries(entries).map(([id, h]) => [id, new Map(Object.entries(h))]))

  it("reads India time", () => {
    expect(istMinutes(new Date("2026-12-02T14:30:00Z"))).toBe(20 * 60)
    expect(istMinutes(new Date("2026-12-02T14:29:00Z"))).toBe(20 * 60 - 1)
    expect(istMinutes(new Date("2026-12-02T18:45:00Z"))).toBe(15)
  })

  it("gives each holder only their own parts, project by project", () => {
    const data = response([
      projectOf("happy-ganga", false, [
        goalOf("sales", [
          part({ id: "smo", service: "SMO", title: "SMO" }),
          part({ id: "seo", service: "SEO", title: "Organic: SEO | AEO | GEO" }),
        ]),
      ]),
      projectOf("skelmet", false, [goalOf("orders", [part({ id: "sk-smo", service: "SMO" })])]),
    ])
    const out = splitDigest(
      data,
      holders({
        smo: { arghadeep: "PRIMARY" },
        seo: { prashant: "PRIMARY", arghadeep: "SECONDARY" },
        "sk-smo": { arghadeep: "PRIMARY" },
      }),
    )
    expect([...out.keys()].sort()).toEqual(["arghadeep", "prashant"])
    const a = out.get("arghadeep")!
    expect(a.projects.map((p) => p.id)).toEqual(["happy-ganga", "skelmet"])
    expect(a.projects[0]!.lines.map((l) => [l.partId, l.role, l.partName])).toEqual([
      ["smo", "PRIMARY", "SMO"],
      ["seo", "SECONDARY", "Organic"],
    ])
    expect(out.get("prashant")!.projects.map((p) => p.lines.length)).toEqual([1])
  })

  it("says where each line stands and what each day still needs", () => {
    const data = response([
      projectOf("p", false, [
        goalOf("g", [
          // 50 of 100 with 40 expected by today: on track; 50 left over the 29 days after the 2nd.
          part({ id: "ok" }),
          part({ id: "late", actualValue: 10, paceValue: 40, missingToday: true }),
          part({ id: "hit", actualValue: 120, progress: 100 }),
        ]),
      ]),
    ])
    const d = splitDigest(
      data,
      holders({ ok: { me: "PRIMARY" }, late: { me: "PRIMARY" }, hit: { me: "PRIMARY" } }),
    ).get("me")!
    const [ok, late, hit] = d.projects[0]!.lines
    expect([ok!.status, ok!.left, ok!.daysLeft, ok!.perDay]).toEqual(["on-track", 50, 29, 2])
    expect([late!.status, late!.behindBy, late!.missingToday]).toEqual(["behind", 30, true])
    expect([hit!.status, hit!.left, hit!.perDay]).toEqual(["done", 0, null])
    expect(d.counts).toEqual({ lines: 3, onTrack: 1, behind: 1, done: 1, missingToday: 1 })
    expect(digestSummary(d)).toBe(
      "3 targets on 1 project: 1 on track, 1 behind, 1 done. 1 has no number for today.",
    )
  })

  it("sends nothing to someone holding no part", () => {
    const data = response([projectOf("p", false, [goalOf("g", [part({ id: "x" })])])])
    expect(splitDigest(data, holders({ x: {} })).size).toBe(0)
  })
})
