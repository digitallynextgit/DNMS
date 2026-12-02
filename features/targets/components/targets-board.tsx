"use client"

import * as React from "react"
import { ArrowUpRight } from "lucide-react"

import { cn } from "@/lib/utils"
import { Link } from "@/components/tenant-link"
import { ProgressBar } from "@/features/projects/components/goal-status"
import type { GoalVerdict } from "@/features/projects/lib/goal-accountability"
import { projectProgress } from "../lib/targets"
import type { TargetProject, TargetScope } from "../types"
import { TargetGoalCard, type EntryState, type RangeView } from "./target-goal-card"

const sectionId = (projectId: string) => `targets-project-${projectId}`

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches
  )
}

/** The projects on a rail (md+) beside one scrolling column of project sections. */
export function TargetsBoard({
  projects,
  scope,
  today,
  range,
  entry,
  onWhy,
  onNavigate,
}: {
  projects: readonly TargetProject[]
  scope: TargetScope
  today: string
  range: RangeView
  entry: EntryState | null
  onWhy: (title: string, verdict: GoalVerdict) => void
  /** A link is leaving the popup for a project page. */
  onNavigate: () => void
}) {
  const paneRef = React.useRef<HTMLDivElement>(null)
  const [active, setActive] = React.useState<string | null>(projects[0]?.id ?? null)

  // The rail follows the reading position: the first section still in the top part of the pane.
  React.useEffect(() => {
    const pane = paneRef.current
    if (!pane || typeof IntersectionObserver === "undefined") return
    const sections = [...pane.querySelectorAll<HTMLElement>("[data-target-project]")]
    const inView = new Map<string, boolean>()
    const observer = new IntersectionObserver(
      (records) => {
        for (const r of records) {
          const id = (r.target as HTMLElement).dataset.targetProject
          if (id) inView.set(id, r.isIntersecting)
        }
        const first = sections.find((s) => inView.get(s.dataset.targetProject ?? ""))
        if (first?.dataset.targetProject) setActive(first.dataset.targetProject)
      },
      { root: pane, rootMargin: "0px 0px -55% 0px" },
    )
    sections.forEach((s) => observer.observe(s))
    return () => observer.disconnect()
  }, [projects])

  const jump = (projectId: string) => {
    setActive(projectId)
    const section = document.getElementById(sectionId(projectId))
    const pane = paneRef.current
    if (!section || !pane) return
    // Scroll only the pane: scrollIntoView would also move the dialog and push its header away.
    const top =
      section.getBoundingClientRect().top - pane.getBoundingClientRect().top + pane.scrollTop
    pane.scrollTo({ top, behavior: prefersReducedMotion() ? "auto" : "smooth" })
    // Keyboard and screen-reader users land on the project they picked.
    section.querySelector<HTMLElement>("h3")?.focus({ preventScroll: true })
  }

  return (
    <div className="grid h-full min-h-0 grid-rows-[minmax(0,1fr)] gap-4 md:grid-cols-[11rem_minmax(0,1fr)] lg:grid-cols-[14rem_minmax(0,1fr)]">
      <nav aria-label="Projects" className="hidden min-h-0 overflow-y-auto pr-1 md:block">
        <ul className="space-y-1">
          {projects.map((p) => {
            const pct = projectProgress(p, scope)
            const current = active === p.id
            return (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => jump(p.id)}
                  aria-current={current ? "location" : undefined}
                  className={cn(
                    "hover:bg-accent focus-visible:ring-ring w-full rounded-sm px-2.5 py-2 text-left transition-colors focus-visible:ring-2 focus-visible:outline-none",
                    current && "bg-accent",
                  )}
                >
                  <span className="flex items-baseline justify-between gap-2">
                    <span
                      className={cn("truncate text-sm", current ? "font-semibold" : "font-medium")}
                    >
                      {p.name}
                    </span>
                    <span className="text-muted-foreground shrink-0 text-[11px] tabular-nums">
                      {pct}%
                    </span>
                  </span>
                  <ProgressBar value={pct} className="mt-1.5 h-1" />
                  <span className="sr-only">
                    {p.goals.length} {p.goals.length === 1 ? "target" : "targets"}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      </nav>

      <div ref={paneRef} className="@container min-h-0 overflow-y-auto">
        <div className="space-y-6 pb-2">
          {projects.map((p) => {
            const headingId = `${sectionId(p.id)}-name`
            const amName = p.accountManager
              ? `${p.accountManager.firstName} ${p.accountManager.lastName}`.trim()
              : null
            return (
              <section
                key={p.id}
                id={sectionId(p.id)}
                data-target-project={p.id}
                aria-labelledby={headingId}
                className="scroll-mt-1 space-y-3"
              >
                <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-1 border-b pb-2">
                  <div className="min-w-0">
                    <h3
                      id={headingId}
                      tabIndex={-1}
                      className="truncate text-base font-semibold focus:outline-none"
                    >
                      {p.name}
                    </h3>
                    {amName && (
                      <p className="text-muted-foreground text-xs">
                        Account manager: {amName}
                        {p.managed && " · you lead this project"}
                      </p>
                    )}
                  </div>
                  <Link
                    href={p.goalsHref}
                    onClick={onNavigate}
                    className="text-muted-foreground hover:text-foreground focus-visible:ring-ring inline-flex items-center gap-1 rounded-sm text-xs font-medium underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:outline-none"
                  >
                    Open Goals tab <ArrowUpRight className="size-3.5" aria-hidden />
                  </Link>
                </div>
                {p.goals.map((g) => (
                  <TargetGoalCard
                    key={g.id}
                    goal={g}
                    amName={amName}
                    showOwner={scope !== "mine"}
                    range={range}
                    today={today}
                    entry={entry}
                    onWhy={onWhy}
                  />
                ))}
              </section>
            )
          })}
        </div>
      </div>
    </div>
  )
}
