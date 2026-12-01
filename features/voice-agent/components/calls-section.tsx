"use client"

import * as React from "react"
import { PhoneCall, PhoneOff } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { DataTable, type DataTableColumn } from "@/components/shared/data-table"
import { EmptyState } from "@/components/shared/empty-state"

import { useVoiceCalls } from "../hooks/use-voice-agent"
import { formatPhone } from "../lib/voice-options"
import type { VoiceCallRow, VoiceCallStatus } from "../types"
import { CallDetailDialog } from "./call-detail-dialog"
import {
  CallStatusBadge,
  ModeBadge,
  OutcomeChip,
  STATUS_LABELS,
  formatDuration,
  formatWhen,
} from "./voice-ui"

const ALL = "__all__"

export function CallsSection({
  projectRef,
  recentCalls,
  canPlace,
  onNewCall,
}: {
  projectRef: string
  /** The newest calls, from the tab's overview (kept fresh while a call runs). */
  recentCalls: VoiceCallRow[]
  canPlace: boolean
  onNewCall: () => void
}) {
  const [status, setStatus] = React.useState<string>(ALL)
  const [mode, setMode] = React.useState<string>(ALL)
  const [page, setPage] = React.useState(1)
  const [openCall, setOpenCall] = React.useState<string | null>(null)

  // Page 1 unfiltered is the overview's list; anything else reads the full log.
  const filtered = status !== ALL || mode !== ALL || page > 1
  const log = useVoiceCalls(
    projectRef,
    page,
    { status: status === ALL ? undefined : status, mode: mode === ALL ? undefined : mode },
    filtered || recentCalls.length >= 25,
  )
  const rows = filtered ? (log.data?.data ?? []) : recentCalls.slice(0, 25)
  const pagination = log.data?.pagination

  const columns: DataTableColumn<VoiceCallRow>[] = [
    {
      key: "when",
      header: "When",
      cell: (c) => <span className="text-xs whitespace-nowrap">{formatWhen(c.createdAt)}</span>,
    },
    {
      key: "who",
      header: "Who",
      cell: (c) => (
        <div className="min-w-0">
          <p className="truncate font-medium">{c.name}</p>
          <p className="text-muted-foreground font-mono text-[11px]">{formatPhone(c.phone)}</p>
        </div>
      ),
    },
    {
      key: "script",
      header: "Script",
      cell: (c) => (
        <div className="flex min-w-0 items-center gap-1.5">
          <ModeBadge mode={c.mode} />
          <span className="truncate text-sm">{c.scriptName}</span>
        </div>
      ),
    },
    { key: "status", header: "Status", cell: (c) => <CallStatusBadge status={c.status} /> },
    { key: "outcome", header: "Outcome", cell: (c) => <OutcomeChip outcome={c.outcome} /> },
    {
      key: "summary",
      header: "Summary",
      className: "max-w-80",
      cell: (c) => (
        <p className="text-muted-foreground line-clamp-2 text-xs">{c.summary ?? c.error ?? "-"}</p>
      ),
    },
    {
      key: "length",
      header: "Length",
      align: "right",
      cell: (c) => <span className="text-xs tabular-nums">{formatDuration(c.durationSec)}</span>,
    },
  ]

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={status}
            onValueChange={(v) => {
              setStatus(v)
              setPage(1)
            }}
          >
            <SelectTrigger className="h-8 w-40" aria-label="Status">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>Every status</SelectItem>
              {(Object.keys(STATUS_LABELS) as VoiceCallStatus[]).map((s) => (
                <SelectItem key={s} value={s}>
                  {STATUS_LABELS[s]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select
            value={mode}
            onValueChange={(v) => {
              setMode(v)
              setPage(1)
            }}
          >
            <SelectTrigger className="h-8 w-36" aria-label="Mode">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>Test and real</SelectItem>
              <SelectItem value="TEST">Test calls</SelectItem>
              <SelectItem value="REAL">Real calls</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <Button onClick={onNewCall} disabled={!canPlace}>
          <PhoneCall className="mr-1 h-4 w-4" />
          New call
        </Button>
      </div>

      {!filtered && rows.length === 0 ? (
        <EmptyState
          icon={PhoneOff}
          title="No calls yet"
          description="Write a script, add your own number as a test number in Settings, and place a test call to hear how it sounds."
          action={canPlace ? { label: "New call", onClick: onNewCall } : undefined}
          variant="card"
        />
      ) : (
        <DataTable
          columns={columns}
          rows={rows}
          rowKey={(c) => c.id}
          onRowClick={(c) => setOpenCall(c.id)}
          loading={filtered && log.isPending}
          minWidth="860px"
          pagination={
            pagination && (filtered || pagination.total > 25)
              ? {
                  page: pagination.page,
                  totalPages: pagination.totalPages,
                  total: pagination.total,
                  onPageChange: setPage,
                  itemLabel: "calls",
                  pageSize: pagination.limit,
                }
              : undefined
          }
        />
      )}

      <CallDetailDialog
        projectRef={projectRef}
        callId={openCall}
        onClose={() => setOpenCall(null)}
      />
    </div>
  )
}
