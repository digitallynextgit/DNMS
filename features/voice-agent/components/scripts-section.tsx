"use client"

import * as React from "react"
import { FileText, Pencil, PhoneCall, Plus, Trash2 } from "lucide-react"

import { Button } from "@/components/ui/button"
import { ConfirmDialog } from "@/components/shared/confirm-dialog"
import { EmptyState } from "@/components/shared/empty-state"
import { cn } from "@/lib/utils"

import { useDeleteVoiceScript } from "../hooks/use-voice-agent"
import {
  PURPOSES,
  callVoice,
  languageLabel,
  outcomeLabel,
  scriptOutcomes,
} from "../lib/voice-options"
import type { VoiceAgentSettings, VoiceScript, VoiceServiceStatus } from "../types"
import { ScriptDialog } from "./script-dialog"
import { VoiceName } from "./voice-picker"

export function ScriptsSection({
  projectRef,
  projectName,
  settings,
  service,
  scripts,
  onCall,
}: {
  projectRef: string
  projectName: string
  settings: VoiceAgentSettings
  service: VoiceServiceStatus
  scripts: VoiceScript[]
  /** Opens "New call" with this script picked. */
  onCall: (scriptId: string) => void
}) {
  const [editing, setEditing] = React.useState<VoiceScript | "new" | null>(null)
  const [removing, setRemoving] = React.useState<VoiceScript | null>(null)
  const remove = useDeleteVoiceScript(projectRef)
  // The voice a call on this script really uses (its own, or the agent's).
  const voiceOf = (s: VoiceScript) => {
    const v = callVoice(settings, s)
    return { provider: v.ttsProvider, voice: v.voice }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-muted-foreground text-sm">
          Each script is one kind of call. The agent uses only what&apos;s written in it.
        </p>
        <Button onClick={() => setEditing("new")}>
          <Plus className="mr-1 h-4 w-4" />
          New script
        </Button>
      </div>

      {scripts.length === 0 ? (
        <EmptyState
          icon={FileText}
          title="No scripts yet"
          description="Write what the agent should say: a sales offer, a lead follow-up, a feedback call or a reminder."
          action={{ label: "New script", onClick: () => setEditing("new") }}
          variant="card"
        />
      ) : (
        <div className="@container">
          <ul className="grid gap-2 @2xl:grid-cols-2">
            {scripts.map((s) => (
              <li
                key={s.id}
                className={cn(
                  "flex min-w-0 flex-col gap-2 rounded-sm border p-3",
                  !s.isActive && "bg-muted/40 border-dashed",
                )}
              >
                <div className="flex min-w-0 items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p
                      className={cn("truncate font-medium", !s.isActive && "text-muted-foreground")}
                    >
                      {s.name}
                    </p>
                    <p className="text-muted-foreground text-xs">
                      {PURPOSES[s.purpose as keyof typeof PURPOSES]?.label ?? s.purpose} ·{" "}
                      {languageLabel(s.language ?? settings.language)} ·{" "}
                      <VoiceName projectRef={projectRef} {...voiceOf(s)} />
                    </p>
                  </div>
                  <div className="flex shrink-0 gap-1">
                    <span
                      className={cn(
                        "rounded-sm px-1.5 py-0.5 text-[10px] font-semibold",
                        s.realAllowed
                          ? "bg-primary text-primary-foreground"
                          : "bg-muted text-muted-foreground border",
                      )}
                      title={
                        s.realAllowed ? "Approved for real calls" : "Test calls only until approved"
                      }
                    >
                      {s.realAllowed ? "REAL OK" : "TEST ONLY"}
                    </span>
                    {!s.isActive ? (
                      <span className="bg-muted text-muted-foreground rounded-sm border px-1.5 py-0.5 text-[10px]">
                        OFF
                      </span>
                    ) : null}
                  </div>
                </div>

                {s.openingLine ? (
                  <p className="text-muted-foreground line-clamp-2 text-xs italic">
                    &ldquo;{s.openingLine}&rdquo;
                  </p>
                ) : null}
                <div className="flex flex-wrap gap-1">
                  {scriptOutcomes(s.outcomes).map((o) => (
                    <span key={o} className="bg-muted rounded-sm px-1.5 py-0.5 text-[11px]">
                      {outcomeLabel(o)}
                    </span>
                  ))}
                  {s.takeMessages ? (
                    <span className="rounded-sm border px-1.5 py-0.5 text-[11px]">
                      Takes messages
                    </span>
                  ) : null}
                </div>

                <div className="mt-auto flex items-center justify-between gap-2 pt-1">
                  <span className="text-muted-foreground text-xs">
                    {s.callCount} {s.callCount === 1 ? "call" : "calls"}
                  </span>
                  <div className="flex gap-1">
                    <Button
                      variant="ghost"
                      className="h-7 px-2"
                      disabled={!s.isActive}
                      onClick={() => onCall(s.id)}
                    >
                      <PhoneCall className="mr-1 h-3.5 w-3.5" />
                      Call
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7"
                      aria-label={`Edit ${s.name}`}
                      onClick={() => setEditing(s)}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="text-muted-foreground hover:text-destructive h-7 w-7"
                      aria-label={`Delete ${s.name}`}
                      onClick={() => setRemoving(s)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {editing ? (
        <ScriptDialog
          key={editing === "new" ? "new" : editing.id}
          projectRef={projectRef}
          projectName={projectName}
          settings={settings}
          service={service}
          script={editing === "new" ? null : editing}
          open
          onOpenChange={(open) => !open && setEditing(null)}
        />
      ) : null}

      <ConfirmDialog
        open={!!removing}
        onOpenChange={(open) => !open && setRemoving(null)}
        title={`Delete "${removing?.name ?? ""}"?`}
        description="Calls already made on it keep their record and transcript."
        confirmLabel="Delete"
        variant="destructive"
        isLoading={remove.isPending}
        onConfirm={() =>
          removing && remove.mutate(removing.id, { onSuccess: () => setRemoving(null) })
        }
      />
    </div>
  )
}
