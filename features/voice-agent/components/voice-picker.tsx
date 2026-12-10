"use client"

// Pick who speaks and in which voice: Sarvam's fixed list, or the ElevenLabs or Cartesia voices
// this account can use (fetched through the voice agent service), each with a short preview.

import * as React from "react"
import { Pause, Play } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"

import { useProviderVoices } from "../hooks/use-voice-agent"
import {
  KEYED_PROVIDERS,
  TTS_PROVIDERS,
  VOICES,
  hasListedVoices,
  providerName,
  voiceLabel,
} from "../lib/voice-options"
import type { ProviderVoice, VoiceServiceStatus } from "../types"

function describe(v: ProviderVoice): string {
  return [v.gender, v.accent, v.age].filter(Boolean).join(", ")
}

/** Plays one preview at a time. */
function usePreview() {
  const audio = React.useRef<HTMLAudioElement | null>(null)
  const [playing, setPlaying] = React.useState<string | null>(null)
  React.useEffect(() => () => audio.current?.pause(), [])
  const toggle = (id: string, url: string) => {
    audio.current?.pause()
    if (playing === id) {
      setPlaying(null)
      return
    }
    const a = new Audio(url)
    audio.current = a
    a.onended = () => setPlaying(null)
    void a.play().catch(() => setPlaying(null))
    setPlaying(id)
  }
  return { playing, toggle }
}

export function ProviderSelect({
  value,
  onChange,
  service,
  allowDefault,
  defaultLabel,
}: {
  value: string
  onChange: (provider: string) => void
  service: VoiceServiceStatus
  /** Adds an "agent default" choice (value ""). */
  allowDefault?: boolean
  defaultLabel?: string
}) {
  return (
    <Select
      value={value || "__default__"}
      onValueChange={(v) => onChange(v === "__default__" ? "" : v)}
    >
      <SelectTrigger aria-label="Voice provider">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {allowDefault ? (
          <SelectItem value="__default__">{defaultLabel ?? "Agent default"}</SelectItem>
        ) : null}
        {TTS_PROVIDERS.map((p) => {
          const state = service.ttsProviders[p.value]
          const unusable = p.value !== "sarvam" && state !== "ok"
          return (
            <SelectItem key={p.value} value={p.value} disabled={unusable && value !== p.value}>
              {p.label}
              {unusable ? (
                <span className="text-muted-foreground text-xs">
                  {" "}
                  ·{" "}
                  {state === "invalid"
                    ? "key rejected"
                    : `add ${KEYED_PROVIDERS[p.value]} to the voice agent`}
                </span>
              ) : null}
            </SelectItem>
          )
        })}
      </SelectContent>
    </Select>
  )
}

export function VoicePicker({
  projectRef,
  provider,
  value,
  onChange,
}: {
  projectRef: string
  provider: string
  value: string
  onChange: (voice: string) => void
}) {
  const listed = useProviderVoices(projectRef, provider, hasListedVoices(provider))
  const { playing, toggle } = usePreview()

  if (!hasListedVoices(provider)) {
    return (
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger aria-label="Voice">
          <SelectValue placeholder="Pick a voice" />
        </SelectTrigger>
        <SelectContent>
          {VOICES.map((v) => (
            <SelectItem key={v.value} value={v.value}>
              {v.label} <span className="text-muted-foreground">· {v.gender}</span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    )
  }

  const name = providerName(provider)
  const isEleven = provider === "elevenlabs"
  // ElevenLabs' own voices first: on the free plan they're the only ones the API may use.
  const voices = [...(listed.data?.voices ?? [])].sort(
    (a, b) =>
      Number(a.category !== "premade") - Number(b.category !== "premade") ||
      a.name.localeCompare(b.name),
  )
  const current = voices.find((v) => v.id === value)
  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-2">
        <Select value={current ? value : ""} onValueChange={onChange} disabled={listed.isPending}>
          <SelectTrigger aria-label={`${name} voice`} className="flex-1">
            <SelectValue
              placeholder={listed.isPending ? `Loading your ${name} voices...` : "Pick a voice"}
            />
          </SelectTrigger>
          <SelectContent className="max-h-80">
            {voices.map((v) => (
              <SelectItem key={v.id} value={v.id}>
                {v.name}
                <span className="text-muted-foreground text-xs">
                  {describe(v) ? ` · ${describe(v)}` : ""}
                  {isEleven && v.category === "professional"
                    ? " · Voice Library, paid plan only"
                    : v.category && v.category !== "premade"
                      ? ` · ${v.category}`
                      : ""}
                </span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {current?.previewUrl ? (
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="h-9 w-9 shrink-0"
            aria-label={
              playing === current.id ? "Stop the preview" : `Play a preview of ${current.name}`
            }
            onClick={() => toggle(current.id, current.previewUrl!)}
          >
            {playing === current.id ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
          </Button>
        ) : null}
      </div>
      {listed.data?.error ? (
        <p className="text-destructive text-xs">{listed.data.error}</p>
      ) : !listed.isPending && voices.length === 0 ? (
        <p className="text-muted-foreground text-xs">No voices found on the {name} account.</p>
      ) : value && !current && !listed.isPending ? (
        <p className="text-muted-foreground text-xs">
          The saved voice isn&apos;t on the account any more; pick another.
        </p>
      ) : isEleven ? (
        <p className="text-muted-foreground text-xs">
          On ElevenLabs&apos; free plan only its own voices work through the API (not Voice Library
          voices). Phone calls sound a little flatter than the preview.
        </p>
      ) : (
        <p className="text-muted-foreground text-xs">
          Cartesia&apos;s Hindi voices, then any of your own. Free plan: for testing only; real
          customer calls need a paid plan.
        </p>
      )}
    </div>
  )
}

/** A voice's display name: Sarvam's label, or the ElevenLabs or Cartesia voice's name. */
export function VoiceName({
  projectRef,
  provider,
  voice,
}: {
  projectRef: string
  provider: string
  voice: string
}) {
  const listed = useProviderVoices(projectRef, provider, hasListedVoices(provider))
  if (!hasListedVoices(provider)) return <>{voiceLabel(voice)}</>
  const name = providerName(provider)
  const v = listed.data?.voices.find((x) => x.id === voice)
  return <>{v ? `${v.name} (${name})` : `${name} voice`}</>
}
