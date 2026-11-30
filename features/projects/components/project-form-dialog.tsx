"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { apiFetch } from "@/lib/api-fetch"
import { toastError } from "@/lib/error-message"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { FormDialog } from "@/components/shared/form-dialog"
import { DateField } from "@/components/shared/date-field"
import { EmployeeCombobox } from "@/features/employees/components/employee-combobox"
import { usePeopleOptions } from "@/features/employees/hooks/use-employees"
import { usePermissions } from "@/features/admin/hooks/use-permissions"
// Concrete module, not the clients barrel - the barrel would make the two features load each other.
import { ClientCombobox } from "@/features/clients/components/client-combobox"
import { ClientFormDialog } from "@/features/clients/components/client-form-dialog"
import { ProjectLogoPicker } from "./project-logo-picker"
import { ServicePicker } from "./service-chips"
import { SHORT_NAME_MAX } from "../lib/project-services"
import { LEAD_LABEL } from "../lib/project-leads"
import {
  PERMISSIONS,
  PROJECT_STAGE_LABELS,
  PROJECT_STATUS_LABELS,
  TASK_PRIORITY_LABELS,
} from "@/lib/constants"
import { IndianRupee, Plus } from "lucide-react"

interface ProjectFormValues {
  name: string
  /** Unique per company, e.g. "DN" or "H2S". */
  shortName: string
  /** Service codes (PROJECT_SERVICES). */
  services: string[]
  code?: string // legacy, ignored on create (auto-generated)
  description: string
  status: string
  priority: string
  /** Lifecycle "Phase" (LAUNCH…DECLINE); "" = not set. */
  stage: string
  startDate: string // labelled "Onboarding Date" in UI
  budget: string
  /** The Account Managers (lib/project-leads.ts); "" = not set. */
  accountManagerId: string
  secondaryAccountManagerId: string
  /** Display only: names for them, so a locked picker can show who it is. */
  leadNames?: Record<string, string>
  /** The company this is delivered for. Empty = internal. */
  clientId: string
  /** Display only: the chosen client's name, so the picker can show it before a search. */
  clientName?: string
}

/** The Phase picker's "not set" choice (a Select item cannot have value ""). */
const NO_STAGE = "__none__"

const EMPTY_FORM: ProjectFormValues = {
  name: "",
  shortName: "",
  services: [],
  description: "",
  status: "PLANNING",
  priority: "MEDIUM",
  stage: "",
  startDate: "",
  budget: "",
  accountManagerId: "",
  secondaryAccountManagerId: "",
  clientId: "",
}

const LEAD_KEYS = ["accountManagerId", "secondaryAccountManagerId"] as const

interface Props {
  open: boolean
  onClose: () => void
  mode: "create" | "edit"
  projectId?: string
  initial?: Partial<ProjectFormValues>
  logo?: string | null
  onSuccess?: (projectId: string) => void
}

export function ProjectFormDialog({
  open,
  onClose,
  mode,
  projectId,
  initial,
  logo,
  onSuccess,
}: Props) {
  const qc = useQueryClient()
  const { can, userId } = usePermissions()
  const canSeeBudget = can(PERMISSIONS.PROJECT_WRITE)
  // The Account Manager (as they are when it opened) or an admin changes both: hands the project
  // over, or picks the secondary. The secondary changes neither.
  const opened = { ...EMPTY_FORM, ...initial }
  const mayChangeAms =
    can(PERMISSIONS.PROJECT_WRITE) ||
    mode === "create" ||
    (!!userId && opened.accountManagerId === userId)
  const canSeeClients = can(PERMISSIONS.CLIENT_READ)
  const canAddClient = can(PERMISSIONS.CLIENT_WRITE)

  const [form, setForm] = useState<ProjectFormValues>(EMPTY_FORM)
  // Create mode: the logo waits here and is POSTed once creation returns an id.
  const [pendingLogo, setPendingLogo] = useState<File | null>(null)
  const [newClientOpen, setNewClientOpen] = useState(false)

  // Seed only when it opens: callers pass `initial` inline (new each render), which wiped edits mid-typing.
  const wasOpen = useRef(false)
  useEffect(() => {
    if (open && !wasOpen.current) {
      setForm({ ...EMPTY_FORM, ...initial })
      setPendingLogo(null)
    }
    wasOpen.current = open
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  // Resolve the leads' names for the comboboxes (edit mode only has ids).
  const { data: peopleData } = usePeopleOptions({ limit: 100 }, { enabled: open })
  const names = useMemo(() => {
    const map = new Map<string, string>(Object.entries(initial?.leadNames ?? {}))
    for (const e of peopleData ?? []) map.set(e.id, `${e.firstName} ${e.lastName}`)
    return map
  }, [peopleData, initial?.leadNames])
  const nameOf = (id: string) => (id ? names.get(id) : undefined)

  const create = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      apiFetch<{ data?: { id?: string } }>("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
    onSuccess: async (data) => {
      const newId = data?.data?.id as string | undefined
      // A logo failure must not read as "the project wasn't created" - it was.
      if (newId && pendingLogo) {
        try {
          const body = new FormData()
          body.append("file", pendingLogo)
          const res = await fetch(`/api/projects/${newId}/logo`, { method: "POST", body })
          if (!res.ok) throw new Error("logo upload failed")
        } catch {
          toast.warning("Project created, but the logo didn't upload. Add it from Edit.")
        }
      }
      qc.invalidateQueries({ queryKey: ["projects"] })
      // The client's own page counts its projects.
      qc.invalidateQueries({ queryKey: ["clients"] })
      qc.invalidateQueries({ queryKey: ["client"] })
      toast.success("Project created")
      onSuccess?.(newId as string)
      onClose()
    },
    onError: (e) => toastError(e, "Couldn't create the project"),
  })

  const update = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      apiFetch(`/api/projects/${projectId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["projects"] })
      qc.invalidateQueries({ queryKey: ["project", projectId] })
      qc.invalidateQueries({ queryKey: ["clients"] })
      qc.invalidateQueries({ queryKey: ["client"] })
      toast.success("Project updated")
      onSuccess?.(projectId!)
      onClose()
    },
    onError: (e) => toastError(e, "Couldn't save the project"),
  })

  const isPending = create.isPending || update.isPending
  const canSubmit = form.name.trim() && form.shortName.trim() && form.accountManagerId

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!canSubmit || isPending) return
    const payload: Record<string, unknown> = {
      name: form.name.trim(),
      shortName: form.shortName.trim(),
      services: form.services,
      description: form.description.trim() || null,
      status: form.status,
      priority: form.priority,
      stage: form.stage || null,
      startDate: form.startDate || null,
    }
    // Only the Account Managers that changed, so nobody trips a rule over a field they didn't touch.
    for (const key of LEAD_KEYS) {
      if (mode === "create" || form[key] !== opened[key]) payload[key] = form[key] || null
    }
    // Only someone who can see the picker sends clientId, so an edit never silently clears it.
    if (canSeeClients) payload.clientId = form.clientId || null
    if (canSeeBudget) {
      payload.budget = form.budget ? Number(form.budget) : null
    }
    if (mode === "create") {
      // code is auto-generated server-side as DN##
      create.mutate(payload)
    } else {
      update.mutate(payload)
    }
  }

  return (
    <>
      <FormDialog
        open={open}
        onOpenChange={(o) => !o && !isPending && onClose()}
        title={mode === "create" ? "New Project" : "Edit Project"}
        isEdit={mode === "edit"}
        isPending={isPending}
        submitDisabled={!canSubmit}
        submitLabel={mode === "create" ? "Create Project" : "Save Changes"}
        onSubmit={handleSubmit}
        contentClassName="sm:max-w-lg"
      >
        <div className="space-y-4">
          <div className="space-y-2">
            <Label>Logo</Label>
            <ProjectLogoPicker
              projectId={mode === "edit" ? projectId : undefined}
              value={mode === "edit" ? logo : null}
              onPendingFileChange={setPendingLogo}
            />
          </div>

          <div className="space-y-2">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_9rem]">
              <div className="space-y-2">
                <Label htmlFor="project-name">Project Name *</Label>
                <Input
                  id="project-name"
                  value={form.name}
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="e.g. Acme Website Redesign"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="project-short-name">Short name *</Label>
                <Input
                  id="project-short-name"
                  value={form.shortName}
                  maxLength={SHORT_NAME_MAX}
                  onChange={(e) => setForm((f) => ({ ...f, shortName: e.target.value }))}
                  placeholder="e.g. DN"
                />
              </div>
            </div>
            <p className="text-muted-foreground text-[11px]">
              The short name is how the team refers to the project, like DN or H2S - no two projects
              can share one.
            </p>
            {mode === "create" && (
              <p className="text-muted-foreground text-[11px]">
                A code <span className="font-mono font-medium">DN#####</span> will be auto-generated
                for this project.
              </p>
            )}
            {mode === "edit" && form.code && (
              <p className="text-muted-foreground text-[11px]">
                Code: <span className="font-mono font-medium">{form.code}</span> (auto-generated,
                cannot be changed)
              </p>
            )}
          </div>

          {canSeeClients && (
            <div className="space-y-2">
              <Label>Client</Label>
              <p className="text-muted-foreground text-xs">
                The company this project is delivered for. Leave empty for internal work.
              </p>
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  {/* Keyed on the id so a client created via "New" remounts with its name shown. */}
                  <ClientCombobox
                    key={form.clientId}
                    value={form.clientId || undefined}
                    onChange={(v) => setForm((f) => ({ ...f, clientId: v ?? "" }))}
                    initialLabel={form.clientName}
                    placeholder="Search clients..."
                  />
                </div>
                {canAddClient && (
                  <Button
                    type="button"
                    variant="outline"
                    className="shrink-0 gap-1"
                    onClick={() => setNewClientOpen(true)}
                  >
                    <Plus className="h-4 w-4" /> New
                  </Button>
                )}
              </div>
            </div>
          )}

          <div className="space-y-2">
            <Label htmlFor="project-desc">Description</Label>
            <Textarea
              id="project-desc"
              value={form.description}
              onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
              rows={2}
              placeholder="What is this project about?"
            />
          </div>

          <div className="space-y-2">
            <Label>Services</Label>
            <p className="text-muted-foreground text-xs">What we do for this project.</p>
            <ServicePicker
              value={form.services}
              onChange={(services) => setForm((f) => ({ ...f, services }))}
            />
          </div>

          <div className="space-y-3 rounded-md border p-3">
            <p className="text-muted-foreground text-xs">
              Both can manage the whole project. The Account Manager (or an admin) picks the
              secondary, who covers whenever they are away, and can hand the project over.
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <LeadPicker
                label={`${LEAD_LABEL.ACCOUNT_MANAGER} *`}
                value={form.accountManagerId}
                onChange={(v) => setForm((f) => ({ ...f, accountManagerId: v }))}
                nameOf={nameOf}
                lockedReason={mayChangeAms ? null : "changed by the Account Manager or an admin"}
              />
              <LeadPicker
                label={LEAD_LABEL.SECONDARY_ACCOUNT_MANAGER}
                value={form.secondaryAccountManagerId}
                onChange={(v) => setForm((f) => ({ ...f, secondaryAccountManagerId: v }))}
                nameOf={nameOf}
                excludeId={form.accountManagerId}
                lockedReason={mayChangeAms ? null : "picked by the Account Manager or an admin"}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="space-y-2">
              <Label>Status</Label>
              <Select
                value={form.status}
                onValueChange={(v) => setForm((f) => ({ ...f, status: v }))}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(PROJECT_STATUS_LABELS).map(([k, v]) => (
                    <SelectItem key={k} value={k}>
                      {v}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Priority</Label>
              <Select
                value={form.priority}
                onValueChange={(v) => setForm((f) => ({ ...f, priority: v }))}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(TASK_PRIORITY_LABELS).map(([k, v]) => (
                    <SelectItem key={k} value={k}>
                      {v}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Phase</Label>
              <Select
                value={form.stage || NO_STAGE}
                onValueChange={(v) => setForm((f) => ({ ...f, stage: v === NO_STAGE ? "" : v }))}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_STAGE}>Not set</SelectItem>
                  {Object.entries(PROJECT_STAGE_LABELS).map(([k, v]) => (
                    <SelectItem key={k} value={k}>
                      {v}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-2">
            <Label>Onboarding Date</Label>
            {/* `modal` because this sits inside a Dialog. */}
            <DateField
              value={form.startDate}
              onChange={(v) => setForm((f) => ({ ...f, startDate: v }))}
              placeholder="Pick the onboarding date"
              modal
            />
            <p className="text-muted-foreground text-[11px]">
              The day the client / project was onboarded.
            </p>
          </div>

          {canSeeBudget && (
            <div className="space-y-2">
              <Label htmlFor="project-budget">
                Budget{" "}
                <span className="text-muted-foreground font-normal">
                  (optional, admin-only field)
                </span>
              </Label>
              <div className="relative">
                <IndianRupee className="text-muted-foreground absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2" />
                <Input
                  id="project-budget"
                  type="number"
                  min="0"
                  step="1000"
                  value={form.budget}
                  onChange={(e) => setForm((f) => ({ ...f, budget: e.target.value }))}
                  placeholder="500000"
                  className="pl-7"
                />
              </div>
            </div>
          )}
        </div>
      </FormDialog>

      {/* Stacked on the project form, so a missing client doesn't mean abandoning it. */}
      {canAddClient && (
        <ClientFormDialog
          open={newClientOpen}
          onClose={() => setNewClientOpen(false)}
          mode="create"
          onSuccess={(client) =>
            setForm((f) => ({ ...f, clientId: client.id, clientName: client.name }))
          }
        />
      )}
    </>
  )
}

/** One lead's picker, or a read-only line when this person may not change it. */
function LeadPicker({
  label,
  value,
  onChange,
  nameOf,
  excludeId,
  lockedReason,
}: {
  label: string
  value: string
  onChange: (id: string) => void
  nameOf: (id: string) => string | undefined
  excludeId?: string
  /** Why it can't be changed here; null = editable. */
  lockedReason: string | null
}) {
  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      {lockedReason ? (
        <div className="bg-muted/40 rounded-md border px-3 py-2 text-sm">
          {nameOf(value) ?? (value ? "Someone" : "Not set")}
          <span className="text-muted-foreground block text-[11px]">{lockedReason}</span>
        </div>
      ) : (
        <EmployeeCombobox
          value={value || undefined}
          onChange={(v) => onChange(v ?? "")}
          initialLabel={nameOf(value)}
          excludeId={excludeId || undefined}
          placeholder="Search employees..."
          source="people"
        />
      )}
    </div>
  )
}
