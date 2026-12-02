"use client"

/**
 * Project -> Voice Agent: an AI voice agent that phones people for the project's brand.
 * Calls, scripts, contacts and settings. DNMS runs every safety check (test numbers, armed real
 * calls, approved scripts, calling hours, do-not-call); the voice agent service only dials.
 */

import * as React from "react"
import {
  Activity,
  CheckCircle2,
  Clock,
  FileText,
  PhoneCall,
  PhoneForwarded,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  Users,
  XCircle,
} from "lucide-react"

import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsContent } from "@/components/ui/tabs"
import { EmptyState } from "@/components/shared/empty-state"
import { StatStrip } from "@/components/shared/stat-strip"
import { TabsBar } from "@/components/shared/tabs-bar"
import { cn } from "@/lib/utils"

import { useVoiceAgent } from "../hooks/use-voice-agent"
import { outcomeLabel } from "../lib/voice-options"
import type { VoiceAgentOverview } from "../types"
import { CallsSection } from "./calls-section"
import { ContactsSection } from "./contacts-section"
import { PlaceCallDialog, type PlaceCallPreset } from "./place-call-dialog"
import { ScriptsSection } from "./scripts-section"
import { ServiceChecklist } from "./service-checklist"
import { SettingsSection } from "./settings-section"
import { formatDuration } from "./voice-ui"

function Pill({
  tone,
  icon: Icon,
  children,
  title,
}: {
  tone: "good" | "warn" | "bad" | "muted"
  icon: React.ElementType
  children: React.ReactNode
  title?: string
}) {
  return (
    <span
      title={title}
      className={cn(
        "inline-flex items-center gap-1 rounded-sm border px-2 py-1 text-xs font-medium",
        tone === "good" &&
          "border-emerald-500/40 bg-emerald-500/5 text-emerald-700 dark:text-emerald-400",
        tone === "warn" && "border-amber-500/40 bg-amber-500/5 text-amber-700 dark:text-amber-400",
        tone === "bad" && "border-destructive/40 bg-destructive/5 text-destructive",
        tone === "muted" && "text-muted-foreground",
      )}
    >
      <Icon className="h-3.5 w-3.5" />
      {children}
    </span>
  )
}

function StatusLine({ data }: { data: VoiceAgentOverview }) {
  const { settings, service } = data
  return (
    <div className="flex flex-wrap items-center gap-2">
      {settings.enabled ? (
        <Pill tone="good" icon={CheckCircle2}>
          Agent on
        </Pill>
      ) : (
        <Pill tone="muted" icon={XCircle}>
          Agent off
        </Pill>
      )}
      {!service.configured ? (
        <Pill
          tone="warn"
          icon={Activity}
          title="VOICE_AGENT_URL / VOICE_AGENT_API_KEY are not set on the server"
        >
          Service not connected
        </Pill>
      ) : !service.reachable ? (
        <Pill tone="bad" icon={Activity} title={service.error ?? undefined}>
          Service unreachable
        </Pill>
      ) : service.dryRun ? (
        <Pill tone="warn" icon={Activity}>
          Service in dry run
        </Pill>
      ) : service.canDial ? (
        <Pill tone="good" icon={Activity}>
          Service ready
        </Pill>
      ) : (
        <Pill tone="bad" icon={Activity} title={service.error ?? undefined}>
          {service.error ? `Service can't call: ${service.error}` : "Service can't dial yet"}
        </Pill>
      )}
      {settings.realCallsArmed ? (
        <Pill tone="warn" icon={ShieldAlert}>
          Real calls armed
        </Pill>
      ) : (
        <Pill tone="muted" icon={ShieldCheck}>
          Test calls only
        </Pill>
      )}
      <Pill tone="muted" icon={Clock}>
        Real calls {settings.callWindowStart}-{settings.callWindowEnd} IST
      </Pill>
    </div>
  )
}

export function VoiceAgentTab({
  projectRef,
  canManage,
}: {
  projectRef: string
  canManage: boolean
}) {
  const { data, isPending, error } = useVoiceAgent(projectRef)
  const [tab, setTab] = React.useState("calls")
  const [calling, setCalling] = React.useState<PlaceCallPreset | null>(null)

  if (!canManage) {
    return (
      <EmptyState
        icon={PhoneCall}
        title="Not available"
        description="Only the Account Manager or a project admin can use the voice agent."
        variant="card"
      />
    )
  }
  if (isPending) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-96 rounded-sm" />
        <Skeleton className="h-16 w-full rounded-sm" />
        <Skeleton className="h-64 w-full rounded-sm" />
      </div>
    )
  }
  if (error || !data) {
    return (
      <EmptyState
        icon={XCircle}
        title="Couldn't load the voice agent"
        description={error?.message ?? "Please try again."}
        variant="card"
      />
    )
  }

  const { settings, stats } = data
  const topOutcome = stats.outcomes[0]
  const activeScripts = data.scripts.filter((s) => s.isActive).length
  const needsSetup = !settings.saved || activeScripts === 0 || settings.testNumbers.length === 0

  return (
    <div className="space-y-4">
      <StatusLine data={data} />

      <StatStrip
        items={[
          { label: "Calls this month", value: stats.callsThisMonth, icon: PhoneCall },
          {
            label: "Conversations",
            value: stats.connectedThisMonth,
            icon: PhoneForwarded,
            tone: stats.connectedThisMonth ? "success" : "default",
          },
          {
            label: "Average length",
            value: formatDuration(stats.avgDurationSec),
            isText: true,
            icon: Clock,
          },
          {
            label: "Top outcome",
            value: topOutcome ? `${outcomeLabel(topOutcome.outcome)} (${topOutcome.count})` : "-",
            isText: true,
            icon: CheckCircle2,
          },
        ]}
      />

      {!data.service.canDial ? (
        <div className="rounded-sm border border-amber-500/40 bg-amber-500/5 p-3">
          <p className="text-sm font-medium">Calls can&apos;t go out yet</p>
          <p className="text-muted-foreground mb-1 text-xs">
            Everything below has to be running. Each part is checked live.
          </p>
          <ServiceChecklist service={data.service} />
        </div>
      ) : null}

      {needsSetup ? (
        <div className="bg-muted/30 rounded-sm border p-3 text-sm">
          <p className="font-medium">Getting started</p>
          <ol className="text-muted-foreground mt-1 list-decimal space-y-0.5 pl-5 text-xs">
            <li className={cn(settings.saved && "line-through")}>
              In Settings, name the agent, pick a voice, add your own number as a test number, and
              switch it on.
            </li>
            <li className={cn(activeScripts > 0 && "line-through")}>
              Write a script: what the agent says and the facts it may use.
            </li>
            <li>Place a test call to your own phone and listen.</li>
            <li>
              When it sounds right, approve the script for real calls and arm real calls in
              Settings.
            </li>
          </ol>
        </div>
      ) : null}

      <Tabs value={tab} onValueChange={setTab} className="space-y-4">
        <TabsBar
          spacing="none"
          variant="underline"
          items={[
            {
              value: "calls",
              label: "Calls",
              icon: PhoneCall,
              count: data.calls.length || undefined,
            },
            {
              value: "scripts",
              label: "Scripts",
              icon: FileText,
              count: data.scripts.length || undefined,
            },
            {
              value: "contacts",
              label: "Contacts",
              icon: Users,
              count: data.contactCount || undefined,
            },
            { value: "settings", label: "Settings", icon: Settings2 },
          ]}
        />

        <TabsContent value="calls">
          <CallsSection
            projectRef={projectRef}
            recentCalls={data.calls}
            canPlace={activeScripts > 0}
            onNewCall={() => setCalling({})}
          />
        </TabsContent>
        <TabsContent value="scripts">
          <ScriptsSection
            projectRef={projectRef}
            projectName={data.projectName}
            settings={settings}
            service={data.service}
            scripts={data.scripts}
            onCall={(scriptId) => setCalling({ scriptId })}
          />
        </TabsContent>
        <TabsContent value="contacts">
          <ContactsSection
            projectRef={projectRef}
            contacts={data.contacts}
            contactCount={data.contactCount}
            doNotCallCount={data.doNotCallCount}
            onCall={(contactId) =>
              activeScripts > 0 ? setCalling({ contactId }) : setTab("scripts")
            }
          />
        </TabsContent>
        <TabsContent value="settings">
          <SettingsSection
            key={settings.updatedAt ?? "new"}
            projectRef={projectRef}
            projectName={data.projectName}
            settings={settings}
            service={data.service}
          />
        </TabsContent>
      </Tabs>

      {calling ? (
        <PlaceCallDialog
          projectRef={projectRef}
          data={data}
          preset={calling}
          open
          onOpenChange={(open) => !open && setCalling(null)}
        />
      ) : null}

      {data.calls.some((c) => c.status === "DIALING" || c.status === "IN_PROGRESS") ? (
        <p className="text-muted-foreground text-xs">
          A call is in progress. This page updates by itself when it ends.
        </p>
      ) : null}
    </div>
  )
}
