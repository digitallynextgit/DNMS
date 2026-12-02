import "server-only"

import { db } from "@/server/db"
import { createNotifications } from "@/lib/notifications"
import { addEmailJob } from "@/lib/queue"
import { BRAND_NAME, wrapEmail } from "@/lib/email-layout"
import { indiaToday } from "@/lib/dates"
import { SYSTEM_ROLES } from "@/lib/constants"
import {
  DIGEST_MINUTE_IST,
  digestSummary,
  istMinutes,
  splitDigest,
  type DigestLine,
  type PersonDigest,
} from "../lib/targets-digest"
import { getTargetsForDigest } from "./targets.queries"

// Every day at 8 PM India, each person holding a target part (its owner, or its service's primary
// or secondary owner) gets ONE mail and one notification with their own parts on every project:
// today's number, achieved vs target, and whether they are on pace. Claimed per day in
// digest_runs, so blue/green servers and restarts send it once.

const DIGEST_KIND = "targets-daily"

/** Opens the Targets popup (TargetsLauncher reads ?targets=1). */
const POPUP_LINK = "/dashboard?targets=1"

export interface TargetsDigestResult {
  sent: number
  /** Before 8 PM, or today's digest was already claimed. */
  skipped: boolean
}

async function claim(day: Date): Promise<boolean> {
  try {
    await db.digestRun.create({ data: { kind: DIGEST_KIND, periodStart: day } })
    return true
  } catch (err) {
    if ((err as { code?: string })?.code === "P2002") return false
    throw err
  }
}

export async function runTargetsDigest(now = new Date()): Promise<TargetsDigestResult> {
  if (istMinutes(now) < DIGEST_MINUTE_IST) return { sent: 0, skipped: true }
  const today = indiaToday(now)
  if (!(await claim(new Date(`${today}T00:00:00.000Z`)))) return { sent: 0, skipped: true }

  const { data, holders } = await getTargetsForDigest()
  const digests = splitDigest(data, holders)
  if (digests.size === 0) return { sent: 0, skipped: false }

  const recipients = await db.employee.findMany({
    where: {
      id: { in: [...digests.keys()] },
      isActive: true,
      // The hidden admin role leaves no trace, mail included.
      NOT: { employeeRoles: { some: { role: { name: SYSTEM_ROLES.ADMIN_ } } } },
    },
    select: { id: true, firstName: true, email: true },
  })

  const base = (process.env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/$/, "")
  const notifications: Array<{
    employeeId: string
    title: string
    message: string
    type: "info" | "warning"
    link: string
  }> = []
  let sent = 0
  for (const r of recipients) {
    const digest = digests.get(r.id)
    if (!digest) continue
    notifications.push({
      employeeId: r.id,
      title: "Your targets today",
      message: digestSummary(digest),
      type: digest.counts.behind > 0 || digest.counts.missingToday > 0 ? "warning" : "info",
      link: POPUP_LINK,
    })
    if (r.email) {
      const mail = renderTargetsDigestEmail({
        firstName: r.firstName,
        today,
        digest,
        base,
      })
      addEmailJob({ to: r.email, subject: mail.subject, html: mail.html, text: mail.text })
    }
    sent++
  }
  if (notifications.length > 0) await createNotifications(notifications)

  console.info(`[TARGETS_DIGEST] ${today}: ${sent} recipient(s)`)
  return { sent, skipped: false }
}

const NUMBER = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 })
const fmt = (n: number | null) => (n === null ? "-" : NUMBER.format(n))

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]
const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
]

/** "2026-12-02" -> "Wednesday, 2 December". */
function longDay(day: string): string {
  const d = new Date(`${day}T00:00:00.000Z`)
  return `${WEEKDAYS[d.getUTCDay()]}, ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`
}

/** Escape before inlining anything user-typed into email HTML. */
function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
}

const GREEN = "#047857"
const AMBER = "#b45309"
const RED = "#b91c1c"
const GREY = "#6b7280"

const STATUS: Record<DigestLine["status"], { label: (l: DigestLine) => string; color: string }> = {
  done: { label: () => "Done", color: GREEN },
  "on-track": { label: () => "On track", color: GREEN },
  behind: { label: (l) => `Behind by ${fmt(l.behindBy)}`, color: AMBER },
  "no-target": { label: () => "-", color: GREY },
}

/** "Need 23 a day for 29 days", "672 to go, last day", or nothing once it's reached. */
function needLine(l: DigestLine): string {
  if (l.status === "done" || l.left === null || l.left <= 0) return ""
  if (l.perDay !== null) {
    return `Need ${fmt(l.perDay)} a day for ${l.daysLeft} ${l.daysLeft === 1 ? "day" : "days"}`
  }
  return `${fmt(l.left)} to go, last day`
}

function lineName(l: DigestLine): string {
  return l.partName ?? l.goalTitle
}

function chip(label: string, color: string, background: string): string {
  return `<td style="padding:0 6px 6px 0;">
    <span style="display:inline-block; padding:5px 10px; border-radius:4px; background:${background}; color:${color}; font-size:13px; font-weight:600; white-space:nowrap;">${label}</span>
  </td>`
}

function renderRow(l: DigestLine): string {
  const cell = "padding:10px 8px; border-top:1px solid #f0f0f0; vertical-align:top;"
  const small = `font-size:12px; color:${GREY}; line-height:1.5;`
  const status = STATUS[l.status]
  const need = needLine(l)
  const today = l.missingToday
    ? `<span style="color:${RED}; font-weight:600;">Not entered</span>`
    : `<strong style="color:#111827;">${fmt(l.today)}</strong>${l.meta ? `<div style="${small}">Meta Ads</div>` : ""}`
  return `<tr>
    <td style="${cell}">
      <div style="font-size:14px; font-weight:600; color:#111827;">${escapeHtml(lineName(l))}${
        l.role === "SECONDARY"
          ? ` <span style="font-size:11px; font-weight:500; color:${GREY};">(secondary)</span>`
          : ""
      }</div>
      ${l.partName ? `<div style="${small}">${escapeHtml(l.goalTitle)}</div>` : ""}
      <div style="${small}">Target ${fmt(l.target)}${l.metricLabel ? ` ${escapeHtml(l.metricLabel)}` : ""}</div>
    </td>
    <td style="${cell} text-align:right; font-size:14px; white-space:nowrap;">${today}</td>
    <td style="${cell} text-align:right; white-space:nowrap;">
      <div style="font-size:14px; color:#111827;"><strong>${fmt(l.achieved)}</strong> <span style="color:${GREY};">/ ${fmt(l.target)}</span></div>
      <div style="${small}">${l.progress}%</div>
    </td>
    <td style="${cell}">
      <div style="font-size:13px; font-weight:600; color:${status.color};">${status.label(l)}</div>
      ${need ? `<div style="${small}">${need}</div>` : ""}
    </td>
  </tr>`
}

export function renderTargetsDigestEmail(input: {
  firstName: string
  today: string
  digest: PersonDigest
  /** The app's origin, for absolute links. */
  base: string
}): { subject: string; html: string; text: string } {
  const { firstName, today, digest, base } = input
  const { counts, projects } = digest
  const day = longDay(today)
  const subject = `Your targets for ${day}`
  const para = "margin:0 0 16px; font-size:15px; line-height:1.7; color:#374151;"
  const head = `padding:8px; font-size:11px; font-weight:600; text-transform:uppercase; letter-spacing:0.5px; color:${GREY};`
  const url = `${base}${POPUP_LINK}`

  const chips = [
    counts.onTrack > 0 && chip(`${counts.onTrack} on track`, GREEN, "#ecfdf5"),
    counts.behind > 0 && chip(`${counts.behind} behind`, AMBER, "#fffbeb"),
    counts.missingToday > 0 && chip(`${counts.missingToday} not entered today`, RED, "#fef2f2"),
    counts.done > 0 && chip(`${counts.done} done`, GREEN, "#ecfdf5"),
  ]
    .filter(Boolean)
    .join("")

  const sections = projects
    .map(
      (p) => `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:24px 0 0;">
      <tr>
        <td style="padding:0 0 6px; font-size:16px; font-weight:700; color:#111827;">${escapeHtml(p.name)}</td>
        <td style="padding:0 0 6px; text-align:right;">
          <a href="${base}${p.goalsHref}" style="font-size:12px; color:${GREY}; text-decoration:underline;">Goals tab</a>
        </td>
      </tr>
    </table>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #e5e7eb; border-radius:4px; border-collapse:separate;">
      <tr style="background:#f9fafb;">
        <td style="${head}">Target</td>
        <td style="${head} text-align:right;">Today</td>
        <td style="${head} text-align:right;">Achieved</td>
        <td style="${head}">Status</td>
      </tr>
      ${p.lines.map(renderRow).join("")}
    </table>`,
    )
    .join("")

  const body = `
    <h1 style="margin:0 0 14px; font-size:20px; font-weight:600; color:#111827;">Your targets today</h1>
    <p style="margin:0 0 18px; font-size:15px; color:#111827;">Hi ${escapeHtml(firstName)},</p>
    <p style="${para}">
      Here is where your targets stand on <strong style="color:#111827;">${day}</strong>:
      ${counts.lines} ${counts.lines === 1 ? "target" : "targets"} on ${projects.length}
      ${projects.length === 1 ? "project" : "projects"}.
      ${counts.missingToday > 0 ? "Please add today&rsquo;s numbers before you log off." : ""}
    </p>
    ${chips ? `<table role="presentation" cellpadding="0" cellspacing="0"><tr>${chips}</tr></table>` : ""}
    ${sections}
    <table role="presentation" cellpadding="0" cellspacing="0" style="margin:28px 0 0;">
      <tr><td style="border-radius:4px; background:#171717;">
        <a href="${url}" style="display:inline-block; padding:12px 24px; font-size:14px; font-weight:600; color:#ffffff; text-decoration:none;">
          Open my targets
        </a>
      </td></tr>
    </table>
    <p style="margin:20px 0 0; font-size:12px; line-height:1.6; color:#9ca3af;">
      You get this at 8 PM every day because these targets are assigned to you.
    </p>`

  const text = [
    `Your targets for ${day}`,
    "",
    `Hi ${firstName}, ${digestSummary(digest)}`,
    ...projects.flatMap((p) => [
      "",
      p.name.toUpperCase(),
      ...p.lines.map((l) => {
        const name = l.partName ? `${l.partName} - ${l.goalTitle}` : l.goalTitle
        const today = l.missingToday ? "not entered" : fmt(l.today)
        const need = needLine(l)
        return `- ${name}: today ${today}, achieved ${fmt(l.achieved)} / ${fmt(l.target)} (${l.progress}%), ${STATUS[l.status].label(l)}${need ? `. ${need}` : ""}`
      }),
    ]),
    "",
    url,
    "",
    `- ${BRAND_NAME}`,
  ].join("\n")

  return { subject, html: wrapEmail({ title: subject, bodyHtml: body }), text }
}
