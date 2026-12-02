// The 8 PM targets digest, PURE: splits the All tab's targets into one list per person who holds a
// part (its owner, or its service's primary or secondary owner), and works out the plain-language
// status each line shows. The service sends it; the tests read it.

import { daysFromTo } from "@/lib/dates"
import { serviceInfo } from "@/features/projects/lib/project-services"
import { isBehind, lastDayOf } from "./targets"
import type { TargetGoal, TargetPart, TargetsResponse, ViewerRole } from "../types"

/** 8 PM India: the digest goes out at or after this, once a day. */
export const DIGEST_MINUTE_IST = 20 * 60

/** Minutes past midnight in India (UTC+5:30, no daylight saving). */
export function istMinutes(now: Date): number {
  return (now.getUTCHours() * 60 + now.getUTCMinutes() + 330) % 1440
}

export type DigestStatus = "done" | "on-track" | "behind" | "no-target"

export interface DigestLine {
  partId: string
  /** "December Sales Target" */
  goalTitle: string
  /** The service ("Social Media"), the part's own title, or null when the goal isn't split. */
  partName: string | null
  metricLabel: string | null
  role: ViewerRole
  target: number | null
  achieved: number
  progress: number
  /** Entered for today; Meta purchases for a Meta-read part. */
  today: number
  /** Filled by hand and nothing entered for today yet. */
  missingToday: boolean
  meta: boolean
  status: DigestStatus
  /** How far under "expected by today" it is, when behind. */
  behindBy: number
  /** Still to reach the target; null without one. */
  left: number | null
  /** Days after today until the target's end. */
  daysLeft: number
  /** What each remaining day needs to reach the target, rounded up; null when nothing is left. */
  perDay: number | null
}

export interface DigestProject {
  id: string
  name: string
  goalsHref: string
  lines: DigestLine[]
}

export interface PersonDigest {
  employeeId: string
  projects: DigestProject[]
  counts: {
    lines: number
    onTrack: number
    behind: number
    done: number
    missingToday: number
  }
}

/**
 * A part's name in the mail: its service's short label ("Organic"), with its own title when it was
 * renamed, or just its title; null for a goal that isn't split.
 */
function nameOf(part: TargetPart): string | null {
  if (part.self) return null
  const info = part.service ? serviceInfo(part.service) : undefined
  if (!info) return part.title
  return part.title === info.name ? info.label : `${info.label} (${part.title})`
}

function statusOf(part: TargetPart): DigestStatus {
  if (part.targetValue === null) return "no-target"
  if (part.status === "DONE" || part.actualValue >= part.targetValue) return "done"
  return isBehind(part) ? "behind" : "on-track"
}

/** The day a target closes: its month's end, else its target date. */
function endOf(goal: TargetGoal, month: string): string {
  return goal.periodEnd ?? goal.targetDate ?? lastDayOf(month)
}

export function digestLine(
  goal: TargetGoal,
  part: TargetPart,
  role: ViewerRole,
  today: string,
  month: string,
): DigestLine {
  const status = statusOf(part)
  const left = part.targetValue === null ? null : Math.max(0, part.targetValue - part.actualValue)
  const daysLeft = Math.max(0, daysFromTo(today, endOf(goal, month)))
  return {
    partId: part.id,
    goalTitle: goal.title,
    partName: nameOf(part),
    metricLabel: part.metricLabel ?? goal.metricLabel,
    role,
    target: part.targetValue,
    achieved: part.actualValue,
    progress: part.progress,
    today: part.todayValue,
    missingToday: part.missingToday,
    meta: part.actualSource === "META_PURCHASES",
    status,
    behindBy:
      status === "behind" && part.paceValue !== null
        ? Math.ceil(part.paceValue - part.actualValue)
        : 0,
    left,
    daysLeft,
    perDay: left && daysLeft > 0 ? Math.ceil(left / daysLeft) : null,
  }
}

/**
 * One digest per person holding a part, their projects in the Projects tab's order and their lines
 * in each target's own order. Someone holding nothing this month gets none.
 */
export function splitDigest(
  data: TargetsResponse,
  holders: ReadonlyMap<string, ReadonlyMap<string, ViewerRole>>,
): Map<string, PersonDigest> {
  const out = new Map<string, PersonDigest>()
  for (const project of data.projects) {
    for (const goal of project.goals) {
      for (const part of goal.parts) {
        for (const [employeeId, role] of holders.get(part.id) ?? []) {
          let person = out.get(employeeId)
          if (!person) {
            person = {
              employeeId,
              projects: [],
              counts: { lines: 0, onTrack: 0, behind: 0, done: 0, missingToday: 0 },
            }
            out.set(employeeId, person)
          }
          let section = person.projects.find((p) => p.id === project.id)
          if (!section) {
            section = {
              id: project.id,
              name: project.name,
              goalsHref: project.goalsHref,
              lines: [],
            }
            person.projects.push(section)
          }
          const line = digestLine(goal, part, role, data.today, data.month)
          section.lines.push(line)
          const c = person.counts
          c.lines++
          if (line.status === "on-track") c.onTrack++
          if (line.status === "behind") c.behind++
          if (line.status === "done") c.done++
          if (line.missingToday) c.missingToday++
        }
      }
    }
  }
  return out
}

/** The in-app line: "4 targets on 2 projects: 1 on track, 3 behind. 2 have no number for today." */
export function digestSummary(d: PersonDigest): string {
  const { lines, onTrack, behind, done, missingToday } = d.counts
  const projects = d.projects.length
  const parts = [
    onTrack > 0 && `${onTrack} on track`,
    behind > 0 && `${behind} behind`,
    done > 0 && `${done} done`,
  ].filter(Boolean)
  const head = `${lines} ${lines === 1 ? "target" : "targets"} on ${projects} ${projects === 1 ? "project" : "projects"}`
  const missing =
    missingToday > 0
      ? ` ${missingToday} ${missingToday === 1 ? "has" : "have"} no number for today.`
      : ""
  return `${head}${parts.length > 0 ? `: ${parts.join(", ")}` : ""}.${missing}`
}
