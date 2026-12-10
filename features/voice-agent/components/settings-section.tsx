"use client"

import * as React from "react"
import { ShieldAlert } from "lucide-react"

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
import { ConfirmDialog } from "@/components/shared/confirm-dialog"
import { TimeField } from "@/components/shared/time-field"
import { cn } from "@/lib/utils"

import { useSaveVoiceSettings } from "../hooks/use-voice-agent"
import { parseClock } from "../lib/call-window"
import {
  DAYS,
  LANGUAGES,
  formatPhone,
  isTtsProvider,
  normalisePhone,
  voiceFitsProvider,
} from "../lib/voice-options"
import type { VoiceAgentSettings, VoiceServiceStatus } from "../types"
import { ServiceChecklist } from "./service-checklist"
import { ProviderSelect, VoicePicker } from "./voice-picker"
import { Field, ToggleRow } from "./voice-ui"

function Section({
  title,
  description,
  children,
}: {
  title: string
  description?: string
  children: React.ReactNode
}) {
  return (
    <section className="space-y-3 rounded-sm border p-4">
      <div>
        <h3 className="text-sm font-semibold">{title}</h3>
        {description ? <p className="text-muted-foreground text-xs">{description}</p> : null}
      </div>
      {children}
    </section>
  )
}

type Draft = Omit<VoiceAgentSettings, "saved" | "updatedAt" | "testNumbers"> & {
  testNumbersText: string
}

function toDraft(s: VoiceAgentSettings): Draft {
  const { saved: _saved, updatedAt: _updatedAt, testNumbers, ...rest } = s
  return { ...rest, testNumbersText: testNumbers.map(formatPhone).join("\n") }
}

export function SettingsSection({
  projectRef,
  projectName,
  settings,
  service,
}: {
  projectRef: string
  projectName: string
  settings: VoiceAgentSettings
  service: VoiceServiceStatus
}) {
  const [draft, setDraft] = React.useState<Draft>(() => toDraft(settings))
  const [confirmArm, setConfirmArm] = React.useState(false)
  const save = useSaveVoiceSettings(projectRef)
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) =>
    setDraft((d) => ({ ...d, [key]: value }))

  const testLines = draft.testNumbersText
    .split(/[\n,]+/)
    .map((l) => l.trim())
    .filter(Boolean)
  const badTest = testLines.find((l) => !normalisePhone(l))
  const windowBad =
    parseClock(draft.callWindowStart) === null ||
    parseClock(draft.callWindowEnd) === null ||
    parseClock(draft.callWindowEnd)! <= parseClock(draft.callWindowStart)!
  const voiceBad = !voiceFitsProvider(draft.ttsProvider, draft.voice)
  const dirty = JSON.stringify(draft) !== JSON.stringify(toDraft(settings))

  const submit = () => {
    const { testNumbersText: _t, ...rest } = draft
    save.mutate({
      ...rest,
      ttsProvider: isTtsProvider(rest.ttsProvider) ? rest.ttsProvider : "sarvam",
      agentName: rest.agentName?.trim() || null,
      brandName: rest.brandName?.trim() || null,
      testNumbers: testLines,
    })
  }

  return (
    <div className="space-y-4">
      <Section
        title="Agent"
        description="Who the agent is on the phone. Scripts can pick their own voice and language."
      >
        <ToggleRow
          title="Voice agent on"
          description="Off: no calls of any kind, test or real."
          control={
            <Switch
              checked={draft.enabled}
              onCheckedChange={(v) => set("enabled", v)}
              aria-label="Voice agent on"
            />
          }
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Agent name"
            htmlFor="va-name"
            hint='How it introduces itself, e.g. "Riya". Empty: "a voice assistant".'
          >
            <Input
              id="va-name"
              value={draft.agentName ?? ""}
              maxLength={40}
              placeholder="Riya"
              onChange={(e) => set("agentName", e.target.value)}
            />
          </Field>
          <Field label="Calls on behalf of" htmlFor="va-brand" hint={`Empty: "${projectName}".`}>
            <Input
              id="va-brand"
              value={draft.brandName ?? ""}
              maxLength={80}
              placeholder={projectName}
              onChange={(e) => set("brandName", e.target.value)}
            />
          </Field>
          <Field
            label="Voice provider"
            hint="Who speaks. Listening is always Sarvam. ElevenLabs sounds more human; Cartesia is being tried out."
          >
            <ProviderSelect
              value={draft.ttsProvider}
              service={service}
              onChange={(p) =>
                setDraft((d) => ({
                  ...d,
                  ttsProvider: p,
                  // A Sarvam name isn't an ElevenLabs or Cartesia id: pick again for the new one.
                  voice: p === "sarvam" ? "priya" : "",
                }))
              }
            />
          </Field>
          <Field label="Voice">
            <VoicePicker
              projectRef={projectRef}
              provider={draft.ttsProvider}
              value={draft.voice}
              onChange={(v) => set("voice", v)}
            />
          </Field>
          <Field label="Language">
            <Select value={draft.language} onValueChange={(v) => set("language", v)}>
              <SelectTrigger aria-label="Language">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {LANGUAGES.map((l) => (
                  <SelectItem key={l.value} value={l.value}>
                    {l.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        </div>
        <ToggleRow
          title="Say it's an AI in the first sentence"
          description="Off: it says so only when someone sincerely asks. It never claims to be a person."
          control={
            <Switch
              checked={draft.discloseAi}
              onCheckedChange={(v) => set("discloseAi", v)}
              aria-label="Say it's an AI in the first sentence"
            />
          }
        />
      </Section>

      <Section
        title="Calling rules"
        description="Real calls ring only inside these hours and days (India time). Test calls ring any time."
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Calls from">
            <TimeField value={draft.callWindowStart} onChange={(v) => set("callWindowStart", v)} />
          </Field>
          <Field label="Until" error={windowBad ? "Must end after it starts" : null}>
            <TimeField value={draft.callWindowEnd} onChange={(v) => set("callWindowEnd", v)} />
          </Field>
        </div>
        <Field label="Days">
          <div className="flex flex-wrap gap-1.5">
            {DAYS.map((d) => {
              const on = draft.callDays.includes(d.value)
              return (
                <Button
                  key={d.value}
                  type="button"
                  variant={on ? "default" : "outline"}
                  className="h-8 w-12"
                  aria-pressed={on}
                  onClick={() =>
                    set(
                      "callDays",
                      on
                        ? draft.callDays.filter((x) => x !== d.value)
                        : [...draft.callDays, d.value],
                    )
                  }
                >
                  {d.label}
                </Button>
              )
            })}
          </div>
        </Field>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Longest call (minutes)" htmlFor="va-max" hint="The call is cut after this.">
            <Input
              id="va-max"
              type="number"
              min={1}
              max={20}
              value={draft.maxCallMinutes}
              onChange={(e) => set("maxCallMinutes", Number(e.target.value))}
            />
          </Field>
          <Field label="Ring for (seconds)" htmlFor="va-ring">
            <Input
              id="va-ring"
              type="number"
              min={10}
              max={60}
              value={draft.ringTimeoutSecs}
              onChange={(e) => set("ringTimeoutSecs", Number(e.target.value))}
            />
          </Field>
          <Field
            label="Real attempts per number"
            htmlFor="va-attempts"
            hint="Per script. After one conversation, never again."
          >
            <Input
              id="va-attempts"
              type="number"
              min={1}
              max={5}
              value={draft.maxRealAttempts}
              onChange={(e) => set("maxRealAttempts", Number(e.target.value))}
            />
          </Field>
        </div>
      </Section>

      <Section
        title="Safety"
        description="Try every script on your own phone first. Real calls stay locked until you arm them."
      >
        <Field
          label="Test numbers"
          htmlFor="va-test"
          hint="The team's own phones, one per line. A test call can ring only these."
          error={badTest ? `"${badTest}" isn't a valid phone number` : null}
        >
          <Textarea
            id="va-test"
            rows={3}
            placeholder={"98765 43210\n+91 91234 56789"}
            value={draft.testNumbersText}
            onChange={(e) => set("testNumbersText", e.target.value)}
          />
        </Field>
        <ToggleRow
          className={cn(draft.realCallsArmed && "border-amber-500/60 bg-amber-500/5")}
          title={
            <span className="flex items-center gap-1.5">
              {draft.realCallsArmed ? <ShieldAlert className="h-4 w-4 text-amber-600" /> : null}
              Real calls armed
            </span>
          }
          description="On: the agent may phone real people, on scripts approved for real calls, inside calling hours. Numbers that asked not to be called are never rung."
          control={
            <Switch
              checked={draft.realCallsArmed}
              onCheckedChange={(v) => (v ? setConfirmArm(true) : set("realCallsArmed", false))}
              aria-label="Real calls armed"
            />
          }
        />
      </Section>

      <Section
        title="What must be running"
        description="Calls go DNMS -> voice agent -> Plivo. Each part is checked live."
      >
        <ServiceChecklist service={service} />
      </Section>

      <div className="flex items-center justify-end gap-2">
        {dirty ? (
          <Button
            variant="ghost"
            onClick={() => setDraft(toDraft(settings))}
            disabled={save.isPending}
          >
            Discard changes
          </Button>
        ) : null}
        <Button
          onClick={submit}
          disabled={
            save.isPending || !!badTest || windowBad || voiceBad || (!dirty && settings.saved)
          }
        >
          {save.isPending ? "Saving..." : "Save settings"}
        </Button>
      </div>

      <ConfirmDialog
        open={confirmArm}
        onOpenChange={setConfirmArm}
        title="Arm real calls?"
        description="The agent will be able to phone real people on scripts approved for real calls. Do this only after a test call on your own phone sounded right. It takes effect when you save."
        confirmLabel="Arm real calls"
        onConfirm={() => {
          set("realCallsArmed", true)
          setConfirmArm(false)
        }}
      />
    </div>
  )
}
