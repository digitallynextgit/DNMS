"use client"

import * as React from "react"
import { AlertTriangle } from "lucide-react"
import { toast } from "sonner"

import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { FormDialog } from "@/components/shared/form-dialog"
import { SegmentedControl } from "@/components/shared/segmented-control"

import { usePlaceVoiceCall } from "../hooks/use-voice-agent"
import { callRefusal } from "../lib/call-rules"
import { formatPhone, normalisePhone } from "../lib/voice-options"
import type { VoiceAgentOverview } from "../types"
import { Field } from "./voice-ui"

export interface PlaceCallPreset {
  contactId?: string
  scriptId?: string
}

export function PlaceCallDialog({
  projectRef,
  data,
  preset,
  open,
  onOpenChange,
}: {
  projectRef: string
  data: VoiceAgentOverview
  preset: PlaceCallPreset
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const scripts = data.scripts.filter((s) => s.isActive)
  const callable = data.contacts.filter((c) => !c.doNotCall)
  const [who, setWho] = React.useState<"contact" | "number">(
    preset.contactId || callable.length > 0 ? "contact" : "number",
  )
  const [contactId, setContactId] = React.useState(preset.contactId ?? "")
  const [contactSearch, setContactSearch] = React.useState("")
  const [name, setName] = React.useState("")
  const [phone, setPhone] = React.useState("")
  const [scriptId, setScriptId] = React.useState(
    preset.scriptId ?? (scripts.length === 1 ? scripts[0]!.id : ""),
  )
  const [mode, setMode] = React.useState<"TEST" | "REAL">("TEST")
  /** null = not edited: the contact's saved details are used. */
  const [details, setDetails] = React.useState<string | null>(null)
  const place = usePlaceVoiceCall(projectRef)

  const contact = who === "contact" ? data.contacts.find((c) => c.id === contactId) : undefined
  const shownDetails = details ?? contact?.context ?? ""
  const script = data.scripts.find((s) => s.id === scriptId) ?? null
  const to = who === "contact" ? (contact?.phone ?? null) : normalisePhone(phone)
  const knownDnc = !!to && data.contacts.some((c) => c.phone === to && c.doNotCall)

  // The same rules the server runs. Earlier real attempts are only known there.
  const refusal =
    (who === "contact" ? !contact : !name.trim() || !phone.trim()) || !script
      ? null
      : callRefusal({
          mode,
          phone: to,
          serviceReady: data.service.canDial,
          serviceProblem: data.service.error,
          agent: data.settings,
          script,
          doNotCall: knownDnc,
          realHistory: { attempts: 0, connected: false },
          activeCalls: data.calls.filter(
            (c) => c.status === "DIALING" || c.status === "IN_PROGRESS",
          ).length,
        })
  const incomplete = !script || (who === "contact" ? !contact : !name.trim() || !to)

  const needle = contactSearch.trim().toLowerCase()
  const shownContacts = (
    needle
      ? callable.filter(
          (c) =>
            c.name.toLowerCase().includes(needle) || c.phone.includes(needle.replace(/\D/g, "")),
        )
      : callable
  ).slice(0, 100)

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title="New call"
      description="The agent phones them now and the result appears in the call log."
      size="sm"
      isPending={place.isPending}
      submitDisabled={incomplete || !!refusal}
      submitLabel={mode === "REAL" ? "Place real call" : "Place test call"}
      onSubmit={(e) => {
        e.preventDefault()
        if (incomplete || refusal || !script) return
        place.mutate(
          {
            scriptId: script.id,
            mode,
            ...(who === "contact" ? { contactId } : { phone, name: name.trim() }),
            ...(details !== null || who === "number"
              ? { context: shownDetails.trim() || null }
              : {}),
          },
          {
            onSuccess: (res) => {
              if (res.status === "dialing") {
                toast.success(`Calling ${contact?.name ?? name.trim()}...`)
                onOpenChange(false)
              } else {
                toast.error(res.message ?? "The call wasn't placed")
              }
            },
          },
        )
      }}
    >
      <Field label="Who">
        <SegmentedControl
          value={who}
          onChange={setWho}
          options={[
            { value: "contact", label: "A contact" },
            { value: "number", label: "A number" },
          ]}
        />
      </Field>

      {who === "contact" ? (
        <Field
          label="Contact"
          hint={
            callable.length === 0
              ? "No contacts yet: add some in Contacts, or call a number."
              : undefined
          }
        >
          <Select
            value={contactId}
            onValueChange={(v) => {
              setContactId(v)
              setDetails(null)
            }}
          >
            <SelectTrigger aria-label="Contact">
              <SelectValue placeholder="Pick a contact" />
            </SelectTrigger>
            <SelectContent className="max-h-72">
              <div className="p-1">
                <Input
                  className="h-8 text-xs"
                  placeholder="Search"
                  value={contactSearch}
                  onChange={(e) => setContactSearch(e.target.value)}
                  onKeyDown={(e) => e.stopPropagation()}
                />
              </div>
              {shownContacts.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.name}{" "}
                  <span className="text-muted-foreground font-mono text-xs">
                    {formatPhone(c.phone)}
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Name" htmlFor="pc-name">
            <Input
              id="pc-name"
              value={name}
              maxLength={80}
              onChange={(e) => setName(e.target.value)}
            />
          </Field>
          {mode === "TEST" ? (
            // A test call can only ring the test numbers, so pick one of them.
            <Field
              label="Phone"
              hint={
                data.settings.testNumbers.length === 0
                  ? "No test numbers yet: add yours in Settings."
                  : "Test calls ring only these numbers (Settings)."
              }
            >
              <Select
                value={to && data.settings.testNumbers.includes(to) ? to : ""}
                onValueChange={setPhone}
                disabled={data.settings.testNumbers.length === 0}
              >
                <SelectTrigger aria-label="Test number">
                  <SelectValue placeholder="Pick a test number" />
                </SelectTrigger>
                <SelectContent>
                  {data.settings.testNumbers.map((n) => (
                    <SelectItem key={n} value={n}>
                      <span className="font-mono">{formatPhone(n)}</span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          ) : (
            <Field
              label="Phone"
              htmlFor="pc-phone"
              error={phone.trim() && !to ? "Not a valid number" : null}
            >
              <Input
                id="pc-phone"
                inputMode="tel"
                placeholder="98765 43210"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
            </Field>
          )}
        </div>
      )}

      <Field
        label="Script"
        hint={scripts.length === 0 ? "No active scripts: write one in Scripts first." : undefined}
      >
        <Select value={scriptId} onValueChange={setScriptId}>
          <SelectTrigger aria-label="Script">
            <SelectValue placeholder="Pick a script" />
          </SelectTrigger>
          <SelectContent>
            {scripts.map((s) => (
              <SelectItem key={s.id} value={s.id}>
                {s.name}{" "}
                <span className="text-muted-foreground text-xs">
                  {s.realAllowed ? "· real OK" : "· test only"}
                </span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>

      <Field
        label="Details for this call (optional)"
        htmlFor="pc-details"
        hint={
          who === "contact" && contact?.context && details === null
            ? "From the contact. Edit it for this call only."
            : "What the agent may mention, e.g. what's in their cart."
        }
      >
        <Textarea
          id="pc-details"
          rows={3}
          maxLength={2000}
          placeholder="Cart: Flame Skull wall mount, Blaze Orange, 1 x 3,499 rupees. Left at payment."
          value={shownDetails}
          onChange={(e) => setDetails(e.target.value)}
        />
      </Field>

      <Field
        label="Mode"
        hint={
          mode === "TEST"
            ? "Rings only the test numbers in Settings."
            : "Phones a real person. Needs real calls armed and a script approved for real calls."
        }
      >
        <SegmentedControl
          value={mode}
          onChange={setMode}
          options={[
            { value: "TEST", label: "Test" },
            { value: "REAL", label: "Real" },
          ]}
        />
      </Field>

      {refusal ? (
        <p className="flex items-start gap-1.5 rounded-sm border border-amber-500/50 bg-amber-500/5 p-2 text-xs text-amber-800 dark:text-amber-300">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          {refusal.message}
        </p>
      ) : null}
    </FormDialog>
  )
}
