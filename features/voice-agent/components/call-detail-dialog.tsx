"use client"

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"

import { useVoiceCall } from "../hooks/use-voice-agent"
import { formatPhone } from "../lib/voice-options"
import { CallStatusBadge, ModeBadge, OutcomeChip, formatDuration, formatWhen } from "./voice-ui"

/** "[Speaker] text" lines -> speaker and text; anything else is shown as is. */
function transcriptLines(text: string): { speaker: string | null; text: string }[] {
  return text
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const m = /^\[([^\]]{1,60})\]\s*(.*)$/.exec(l)
      return m ? { speaker: m[1]!, text: m[2]! } : { speaker: null, text: l }
    })
}

export function CallDetailDialog({
  projectRef,
  callId,
  onClose,
}: {
  projectRef: string
  callId: string | null
  onClose: () => void
}) {
  const { data: call, isPending } = useVoiceCall(projectRef, callId)

  return (
    <Dialog open={!!callId} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="rounded-sm sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{call ? `Call with ${call.name}` : "Call"}</DialogTitle>
          <DialogDescription>
            {call
              ? `${formatPhone(call.phone)} · ${call.scriptName} · ${formatWhen(call.createdAt)}`
              : " "}
          </DialogDescription>
        </DialogHeader>

        {isPending || !call ? (
          <div className="space-y-2">
            <Skeleton className="h-5 w-48" />
            <Skeleton className="h-24 w-full" />
          </div>
        ) : (
          <div className="max-h-[65vh] space-y-4 overflow-y-auto pr-1">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <ModeBadge mode={call.mode} />
              <CallStatusBadge status={call.status} />
              {call.outcome ? <OutcomeChip outcome={call.outcome} /> : null}
              <span className="text-muted-foreground">{formatDuration(call.durationSec)}</span>
              {call.placedBy ? (
                <span className="text-muted-foreground">
                  · placed by {call.placedBy.firstName} {call.placedBy.lastName}
                </span>
              ) : null}
            </div>

            {call.error ? (
              <p className="bg-destructive/5 text-destructive rounded-sm border border-current/20 p-2 text-sm">
                {call.error}
              </p>
            ) : null}

            {call.context ? (
              <section className="space-y-1">
                <h4 className="text-muted-foreground text-xs font-medium uppercase">
                  What the agent knew about them
                </h4>
                <p className="text-muted-foreground text-sm whitespace-pre-wrap">{call.context}</p>
              </section>
            ) : null}

            {call.summary ? (
              <section className="space-y-1">
                <h4 className="text-muted-foreground text-xs font-medium uppercase">Summary</h4>
                <p className="text-sm whitespace-pre-wrap">{call.summary}</p>
              </section>
            ) : null}

            {call.message ? (
              <section className="space-y-1">
                <h4 className="text-muted-foreground text-xs font-medium uppercase">
                  Their message for the team
                </h4>
                <p className="bg-muted/40 rounded-sm border p-2 text-sm whitespace-pre-wrap">
                  {call.message}
                </p>
              </section>
            ) : null}

            <section className="space-y-1">
              <h4 className="text-muted-foreground text-xs font-medium uppercase">Transcript</h4>
              {call.transcript ? (
                <ol className="space-y-2">
                  {transcriptLines(call.transcript).map((line, i) => {
                    const agent = line.speaker === "Agent"
                    const tool = line.speaker?.startsWith("tool")
                    return (
                      <li
                        key={i}
                        className={cn(
                          "rounded-sm px-2 py-1.5 text-sm",
                          agent
                            ? "bg-primary/5"
                            : tool
                              ? "text-muted-foreground text-xs"
                              : "bg-muted/50",
                        )}
                      >
                        {line.speaker ? (
                          <span className="mr-1.5 text-xs font-semibold">{line.speaker}</span>
                        ) : null}
                        {line.text}
                      </li>
                    )
                  })}
                </ol>
              ) : (
                <p className="text-muted-foreground text-sm">
                  {call.status === "DIALING" || call.status === "IN_PROGRESS"
                    ? "The transcript appears when the call ends."
                    : "Nothing was said."}
                </p>
              )}
            </section>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
