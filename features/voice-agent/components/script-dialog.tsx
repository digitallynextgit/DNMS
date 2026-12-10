"use client"

import * as React from "react"
import { Eye, EyeOff, X } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { FormDialog } from "@/components/shared/form-dialog"

import { useSaveVoiceScript } from "../hooks/use-voice-agent"
import { buildInstruction } from "../lib/instruction"
import {
  LANGUAGES,
  PURPOSES,
  PURPOSE_KEYS,
  STANDARD_OUTCOMES,
  languageLabel,
  normaliseOutcome,
  outcomeLabel,
  providerLabel,
  voiceFitsProvider,
  type Purpose,
  type TtsProvider,
} from "../lib/voice-options"
import type { VoiceAgentSettings, VoiceScript, VoiceServiceStatus } from "../types"
import { ProviderSelect, VoiceName, VoicePicker } from "./voice-picker"
import { Field, ToggleRow } from "./voice-ui"

const DEFAULT = "__default__"

interface Draft {
  name: string
  purpose: Purpose
  language: string | null
  /** "" = the agent's voice. */
  ttsProvider: string
  voice: string | null
  openingLine: string
  body: string
  outcomes: string[]
  takeMessages: boolean
  realAllowed: boolean
  isActive: boolean
}

function blank(): Draft {
  return {
    name: "",
    purpose: "SALES",
    language: null,
    ttsProvider: "",
    voice: null,
    openingLine: "",
    body: PURPOSES.SALES.body,
    outcomes: [...PURPOSES.SALES.outcomes],
    takeMessages: false,
    realAllowed: false,
    isActive: true,
  }
}

function fromScript(s: VoiceScript): Draft {
  return {
    name: s.name,
    purpose: (s.purpose in PURPOSES ? s.purpose : "CUSTOM") as Purpose,
    language: s.language,
    // An older script with only a Sarvam voice reads as a Sarvam choice.
    ttsProvider: s.ttsProvider ?? (s.voice ? "sarvam" : ""),
    voice: s.voice,
    openingLine: s.openingLine ?? "",
    body: s.body,
    outcomes: s.outcomes,
    takeMessages: s.takeMessages,
    realAllowed: s.realAllowed,
    isActive: s.isActive,
  }
}

export function ScriptDialog({
  projectRef,
  projectName,
  settings,
  service,
  script,
  open,
  onOpenChange,
}: {
  projectRef: string
  projectName: string
  settings: VoiceAgentSettings
  service: VoiceServiceStatus
  /** null = a new script. */
  script: VoiceScript | null
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const [draft, setDraft] = React.useState<Draft>(() => (script ? fromScript(script) : blank()))
  const [outcomeText, setOutcomeText] = React.useState("")
  const [preview, setPreview] = React.useState(false)
  const save = useSaveVoiceScript(projectRef)
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) =>
    setDraft((d) => ({ ...d, [key]: value }))

  // A new script's starter text follows the purpose until someone edits it.
  const pickPurpose = (p: Purpose) =>
    setDraft((d) => {
      const untouched = !script && d.body === PURPOSES[d.purpose].body
      return {
        ...d,
        purpose: p,
        ...(untouched && { body: PURPOSES[p].body, outcomes: [...PURPOSES[p].outcomes] }),
      }
    })

  const addOutcome = () => {
    const o = normaliseOutcome(outcomeText)
    if (o && !draft.outcomes.includes(o) && !STANDARD_OUTCOMES.some((s) => s.value === o)) {
      set("outcomes", [...draft.outcomes, o].slice(0, 12))
    }
    setOutcomeText("")
  }

  const problem =
    draft.name.trim().length < 2
      ? "Give the script a name"
      : draft.body.trim().length < 20
        ? "Write what the agent should say"
        : draft.ttsProvider && !voiceFitsProvider(draft.ttsProvider, draft.voice ?? "")
          ? "Pick a voice"
          : null

  const instruction = preview
    ? buildInstruction({
        agentName: settings.agentName,
        brandName: settings.brandName || projectName,
        discloseAi: settings.discloseAi,
        language: draft.language ?? settings.language,
        maxCallMinutes: settings.maxCallMinutes,
        contactName: "Rahul",
        script: {
          name: draft.name || "Untitled",
          openingLine: draft.openingLine || null,
          body: draft.body,
          outcomes: draft.outcomes,
          takeMessages: draft.takeMessages,
        },
      })
    : ""

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={script ? `Edit "${script.name}"` : "New call script"}
      description="What the agent says on this kind of call. It uses only the facts written here."
      isEdit={!!script}
      isPending={save.isPending}
      submitDisabled={!!problem}
      size="lg"
      onSubmit={(e) => {
        e.preventDefault()
        if (problem) return
        save.mutate(
          {
            id: script?.id ?? null,
            input: {
              ...draft,
              name: draft.name.trim(),
              openingLine: draft.openingLine.trim() || null,
              ttsProvider: (draft.ttsProvider || null) as TtsProvider | null,
              voice: draft.ttsProvider ? draft.voice : null,
            },
          },
          { onSuccess: () => onOpenChange(false) },
        )
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name" htmlFor="vs-name">
          <Input
            id="vs-name"
            value={draft.name}
            maxLength={80}
            placeholder="Diwali offer call"
            onChange={(e) => set("name", e.target.value)}
            autoFocus
          />
        </Field>
        <Field
          label="Purpose"
          hint={script ? undefined : "Fills in a starter script you can edit."}
        >
          <Select value={draft.purpose} onValueChange={(v) => pickPurpose(v as Purpose)}>
            <SelectTrigger aria-label="Purpose">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PURPOSE_KEYS.map((p) => (
                <SelectItem key={p} value={p}>
                  {PURPOSES[p].label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field label="Language">
          <Select
            value={draft.language ?? DEFAULT}
            onValueChange={(v) => set("language", v === DEFAULT ? null : v)}
          >
            <SelectTrigger aria-label="Language">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={DEFAULT}>
                Agent default ({languageLabel(settings.language)})
              </SelectItem>
              {LANGUAGES.map((l) => (
                <SelectItem key={l.value} value={l.value}>
                  {l.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field label="Voice provider">
          <ProviderSelect
            value={draft.ttsProvider}
            service={service}
            allowDefault
            defaultLabel={`Agent default (${providerLabel(settings.ttsProvider)})`}
            onChange={(p) =>
              setDraft((d) => ({ ...d, ttsProvider: p, voice: p === "sarvam" ? "priya" : null }))
            }
          />
        </Field>
      </div>
      {draft.ttsProvider ? (
        <Field label="Voice">
          <VoicePicker
            projectRef={projectRef}
            provider={draft.ttsProvider}
            value={draft.voice ?? ""}
            onChange={(v) => set("voice", v)}
          />
        </Field>
      ) : (
        <p className="text-muted-foreground -mt-2 text-xs">
          Uses the agent&apos;s voice:{" "}
          <VoiceName
            projectRef={projectRef}
            provider={settings.ttsProvider}
            voice={settings.voice}
          />
          .
        </p>
      )}

      <Field
        label="Opening line (optional)"
        htmlFor="vs-open"
        hint="Said word for word right after the greeting (on a Hindi or other non-English call, in that language). Empty: the agent says why it's calling in its own words."
      >
        <Input
          id="vs-open"
          value={draft.openingLine}
          maxLength={400}
          placeholder="We have a special Diwali price on Ganga jal this week."
          onChange={(e) => set("openingLine", e.target.value)}
        />
      </Field>

      <Field
        label="Script"
        htmlFor="vs-body"
        hint="Plain words: why you're calling, the facts, prices, what to ask, what to say when they agree, and anything it must not say."
      >
        <Textarea
          id="vs-body"
          rows={12}
          className="font-mono text-xs"
          value={draft.body}
          onChange={(e) => set("body", e.target.value)}
        />
      </Field>

      <Field
        label="How a call can end"
        hint={`Always included: ${STANDARD_OUTCOMES.map((o) => outcomeLabel(o.value).toLowerCase()).join(", ")}.`}
      >
        <div className="flex flex-wrap items-center gap-1.5">
          {draft.outcomes.map((o) => (
            <span
              key={o}
              className="bg-muted inline-flex items-center gap-1 rounded-sm border px-2 py-0.5 text-xs"
            >
              {outcomeLabel(o)}
              <button
                type="button"
                className="text-muted-foreground hover:text-foreground"
                aria-label={`Remove ${outcomeLabel(o)}`}
                onClick={() =>
                  set(
                    "outcomes",
                    draft.outcomes.filter((x) => x !== o),
                  )
                }
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
          <Input
            className="h-7 w-44 text-xs"
            placeholder="Add an outcome, Enter"
            value={outcomeText}
            onChange={(e) => setOutcomeText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault()
                addOutcome()
              }
            }}
            onBlur={addOutcome}
          />
        </div>
      </Field>

      <div className="grid gap-2 sm:grid-cols-3">
        <ToggleRow
          title="Take messages"
          description="Offers to pass a message to the team, and saves it."
          control={
            <Switch
              checked={draft.takeMessages}
              onCheckedChange={(v) => set("takeMessages", v)}
              aria-label="Take messages"
            />
          }
        />
        <ToggleRow
          title="Approved for real calls"
          description="Off: test calls only. Approve after a test call."
          control={
            <Switch
              checked={draft.realAllowed}
              onCheckedChange={(v) => set("realAllowed", v)}
              aria-label="Approved for real calls"
            />
          }
        />
        <ToggleRow
          title="Active"
          description="Off: it can't be used for calls."
          control={
            <Switch
              checked={draft.isActive}
              onCheckedChange={(v) => set("isActive", v)}
              aria-label="Active"
            />
          }
        />
      </div>

      <div className="space-y-2">
        <Button type="button" variant="outline" onClick={() => setPreview((p) => !p)}>
          {preview ? <EyeOff className="mr-1 h-3.5 w-3.5" /> : <Eye className="mr-1 h-3.5 w-3.5" />}
          {preview ? "Hide" : "Preview"} what the agent is told
        </Button>
        {preview ? (
          <pre className="bg-muted/40 max-h-72 overflow-auto rounded-sm border p-3 text-[11px] leading-relaxed whitespace-pre-wrap">
            {instruction}
          </pre>
        ) : null}
      </div>
    </FormDialog>
  )
}
