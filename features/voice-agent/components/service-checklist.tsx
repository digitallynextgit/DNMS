"use client"

// What has to be running for a call to work, each with a live check and (locally) the command
// that starts it: DNMS, the voice agent service, and the public link Plivo calls (ngrok).

import * as React from "react"
import { CheckCircle2, Copy, MinusCircle, XCircle } from "lucide-react"
import { toast } from "sonner"

import { cn } from "@/lib/utils"

import { formatPhone } from "../lib/voice-options"
import type { VoiceServiceStatus } from "../types"

type State = "ok" | "bad" | "off"

function Mark({ state }: { state: State }) {
  if (state === "ok") return <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
  if (state === "bad") return <XCircle className="text-destructive h-4 w-4 shrink-0" />
  return <MinusCircle className="text-muted-foreground h-4 w-4 shrink-0" />
}

function Command({ text }: { text: string }) {
  return (
    <button
      type="button"
      className="bg-muted hover:bg-muted/70 inline-flex max-w-full items-center gap-1.5 rounded-sm border px-1.5 py-0.5 text-left font-mono text-[11px]"
      title="Copy"
      onClick={() => {
        void navigator.clipboard
          ?.writeText(text)
          .then(() => toast.success("Copied"))
          .catch(() => {})
      }}
    >
      <span className="truncate">{text}</span>
      <Copy className="text-muted-foreground h-3 w-3 shrink-0" />
    </button>
  )
}

function Row({
  n,
  title,
  state,
  status,
  how,
}: {
  n: number
  title: string
  state: State
  status: React.ReactNode
  how?: React.ReactNode
}) {
  return (
    <li className="flex min-w-0 gap-3 py-2">
      <span className="text-muted-foreground w-4 shrink-0 pt-0.5 text-xs tabular-nums">{n}.</span>
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <span className="text-sm font-medium">{title}</span>
          <span
            className={cn(
              "flex min-w-0 items-center gap-1.5 text-xs",
              state === "bad" ? "text-destructive" : "text-muted-foreground",
            )}
          >
            <Mark state={state} />
            <span className="min-w-0 truncate">{status}</span>
          </span>
        </div>
        {how ? <div className="flex flex-wrap items-center gap-1.5 text-xs">{how}</div> : null}
      </div>
    </li>
  )
}

export function ServiceChecklist({ service }: { service: VoiceServiceStatus }) {
  const local = service.local
  const agentState: State = !service.configured ? "off" : service.reachable ? "ok" : "bad"
  const linkState: State = !service.reachable
    ? "off"
    : service.publicUrlOk === true
      ? "ok"
      : service.publicUrlOk === false
        ? "bad"
        : service.dryRun
          ? "off"
          : "bad"
  // Keys and Plivo: whatever the service says still stops it from dialling.
  const lineProblem = service.reachable && !service.canDial ? service.error : null
  const lineState: State = !service.reachable ? "off" : service.canDial ? "ok" : "bad"

  return (
    <div className="space-y-2">
      <ol className="divide-y">
        <Row
          n={1}
          title="DNMS"
          state="ok"
          status={local ? "Running (you're using it)" : "Running"}
          how={
            local ? (
              <>
                <span className="text-muted-foreground">In the DNMS folder:</span>
                <Command text="pnpm dev" />
                <span className="text-muted-foreground">(port 3000)</span>
              </>
            ) : null
          }
        />
        <Row
          n={2}
          title="Voice agent"
          state={agentState}
          status={
            !service.configured
              ? "Not set up: VOICE_AGENT_URL and VOICE_AGENT_API_KEY in DNMS's .env"
              : service.reachable
                ? `Running at ${service.agentUrl}`
                : `Not running (${service.agentUrl})`
          }
          how={
            local ? (
              <>
                <span className="text-muted-foreground">In DNMS\voice-agent:</span>
                <Command text="uv run bot.py --port 7862" />
              </>
            ) : (
              <span className="text-muted-foreground">Runs under pm2 on the server.</span>
            )
          }
        />
        <Row
          n={3}
          title={local ? "Public link for Plivo (ngrok)" : "Public link for Plivo"}
          state={linkState}
          status={
            !service.reachable
              ? "Checked once the voice agent runs"
              : service.dryRun && !service.publicUrl
                ? "Not needed in dry run"
                : !service.publicUrl
                  ? "No PUBLIC_BASE_URL in voice-agent/.env"
                  : service.publicUrlOk
                    ? `Up: ${service.publicUrl}`
                    : `Can't be reached: ${service.publicUrl}`
          }
          how={
            local ? (
              <>
                <Command text="ngrok http 7862" />
                <span className="text-muted-foreground">
                  then put its https URL in voice-agent/.env as PUBLIC_BASE_URL and restart the
                  agent
                </span>
              </>
            ) : null
          }
        />
        <Row
          n={4}
          title="Phone line and AI keys"
          state={lineState}
          status={
            !service.reachable
              ? "Checked once the voice agent runs"
              : service.canDial
                ? service.dryRun
                  ? "Dry run: calls are pretended"
                  : `Ready, calling from ${service.callerNumber ? formatPhone(service.callerNumber) : "the Plivo number"}`
                : (lineProblem ?? "Not ready")
          }
        />
      </ol>
      {local ? (
        <p className="text-muted-foreground border-t pt-2 text-xs">
          Shortcut: <Command text=".\voice-agent\start-local.ps1" /> starts 2 and 3 together and
          writes the ngrok link into voice-agent/.env. Free ngrok gives a new link each time, so run
          it again after a restart.
        </p>
      ) : null}
    </div>
  )
}
