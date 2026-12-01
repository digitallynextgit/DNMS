"use client"

import * as React from "react"
import { Ban, ClipboardList, Pencil, PhoneCall, Plus, Trash2, Undo2, Users } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { ConfirmDialog } from "@/components/shared/confirm-dialog"
import { DataTable, type DataTableColumn } from "@/components/shared/data-table"
import { EmptyState } from "@/components/shared/empty-state"
import { FormDialog } from "@/components/shared/form-dialog"
import { SegmentedControl } from "@/components/shared/segmented-control"
import { TableSearch } from "@/components/shared/table-search"

import {
  useAddVoiceContact,
  useBulkAddVoiceContacts,
  useDeleteVoiceContact,
  useUpdateVoiceContact,
} from "../hooks/use-voice-agent"
import { parseContactLines } from "../lib/contact-lines"
import { formatPhone, normalisePhone } from "../lib/voice-options"
import type { VoiceContact } from "../types"
import { CallStatusBadge, Field, OutcomeChip, formatWhen } from "./voice-ui"

function splitTags(text: string): string[] {
  return [
    ...new Set(
      text
        .split(/[,;]/)
        .map((t) => t.trim())
        .filter(Boolean),
    ),
  ].slice(0, 10)
}

function ContactDialog({
  projectRef,
  contact,
  open,
  onOpenChange,
}: {
  projectRef: string
  /** null = a new contact. */
  contact: VoiceContact | null
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const [name, setName] = React.useState(contact?.name ?? "")
  const [phone, setPhone] = React.useState(contact ? formatPhone(contact.phone) : "")
  const [tags, setTags] = React.useState(contact?.tags.join(", ") ?? "")
  const [notes, setNotes] = React.useState(contact?.notes ?? "")
  const [details, setDetails] = React.useState(contact?.context ?? "")
  const add = useAddVoiceContact(projectRef)
  const update = useUpdateVoiceContact(projectRef)
  const phoneBad = phone.trim() !== "" && !normalisePhone(phone)
  const input = {
    name: name.trim(),
    phone,
    tags: splitTags(tags),
    notes: notes.trim() || null,
    context: details.trim() || null,
  }
  const done = { onSuccess: () => onOpenChange(false) }

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={contact ? `Edit ${contact.name}` : "Add a contact"}
      isEdit={!!contact}
      isPending={add.isPending || update.isPending}
      submitDisabled={!name.trim() || !normalisePhone(phone)}
      submitLabel={contact ? "Save" : "Add contact"}
      onSubmit={(e) => {
        e.preventDefault()
        if (contact) update.mutate({ id: contact.id, input }, done)
        else add.mutate(input, done)
      }}
    >
      <Field label="Name" htmlFor="vc-name">
        <Input
          id="vc-name"
          value={name}
          maxLength={80}
          onChange={(e) => setName(e.target.value)}
          autoFocus
        />
      </Field>
      <Field
        label="Phone"
        htmlFor="vc-phone"
        hint="10-digit Indian mobile, or +country code."
        error={phoneBad ? "That isn't a valid phone number" : null}
      >
        <Input
          id="vc-phone"
          inputMode="tel"
          placeholder="98765 43210"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
        />
      </Field>
      <Field label="Tags (optional)" htmlFor="vc-tags" hint="Comma-separated, e.g. lead, diwali">
        <Input id="vc-tags" value={tags} onChange={(e) => setTags(e.target.value)} />
      </Field>
      <Field
        label="Details for the agent (optional)"
        htmlFor="vc-details"
        hint="What the agent may know and mention on the call, e.g. what's in their cart and when they left it."
      >
        <Textarea
          id="vc-details"
          rows={3}
          maxLength={2000}
          placeholder="Cart: Flame Skull wall mount, Blaze Orange, 1 x 3,499 rupees. Left at payment on 30 Nov."
          value={details}
          onChange={(e) => setDetails(e.target.value)}
        />
      </Field>
      <Field
        label="Notes for the team (optional)"
        htmlFor="vc-notes"
        hint="The agent never sees these."
      >
        <Textarea
          id="vc-notes"
          rows={2}
          maxLength={500}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
      </Field>
    </FormDialog>
  )
}

function BulkAddDialog({
  projectRef,
  open,
  onOpenChange,
}: {
  projectRef: string
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const [text, setText] = React.useState("")
  const [tags, setTags] = React.useState("")
  const [extra, setExtra] = React.useState<"tags" | "context">("tags")
  const bulk = useBulkAddVoiceContacts(projectRef)
  const parsed = React.useMemo(() => parseContactLines(text, extra), [text, extra])

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Add many contacts"
      description="One per line: name, phone. Rows copied from a sheet work too."
      isPending={bulk.isPending}
      submitDisabled={parsed.contacts.length === 0}
      submitLabel={parsed.contacts.length ? `Add ${parsed.contacts.length}` : "Add"}
      onSubmit={(e) => {
        e.preventDefault()
        bulk.mutate(
          { text, tags: splitTags(tags), extra },
          { onSuccess: () => onOpenChange(false) },
        )
      }}
    >
      <Field label="After the name and number come">
        <SegmentedControl
          value={extra}
          onChange={setExtra}
          options={[
            { value: "tags", label: "Tags" },
            { value: "context", label: "Details for the agent (e.g. the cart)" },
          ]}
        />
      </Field>
      <Textarea
        rows={10}
        className="font-mono text-xs"
        placeholder={
          extra === "tags"
            ? "Rahul Sharma, 98765 43210\nPriya Verma, +91 91234 56789, vip"
            : "Rahul Sharma, 98765 43210, Flame Skull Blaze Orange x1, 3499 rupees, left at payment\nPriya Verma, 91234 56789, Piston Skull Trio, 7999 rupees"
        }
        value={text}
        onChange={(e) => setText(e.target.value)}
        autoFocus
      />
      <Field label="Tag every new contact (optional)" htmlFor="vb-tags">
        <Input
          id="vb-tags"
          placeholder="diwali-2026"
          value={tags}
          onChange={(e) => setTags(e.target.value)}
        />
      </Field>
      {text.trim() ? (
        <div className="text-xs">
          <p>
            <span className="font-medium">{parsed.contacts.length}</span> ready to add
            {parsed.problems.length ? (
              <>
                , <span className="text-destructive font-medium">{parsed.problems.length}</span>{" "}
                lines skipped
              </>
            ) : null}
            . Numbers already in the contacts are left as they are.
          </p>
          {parsed.problems.length ? (
            <ul className="text-muted-foreground mt-1 max-h-24 overflow-auto">
              {parsed.problems.slice(0, 20).map((p) => (
                <li key={p.line}>
                  Line {p.line}: {p.problem} ({p.text.slice(0, 40)})
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </FormDialog>
  )
}

export function ContactsSection({
  projectRef,
  contacts,
  contactCount,
  doNotCallCount,
  onCall,
}: {
  projectRef: string
  contacts: VoiceContact[]
  contactCount: number
  doNotCallCount: number
  onCall: (contactId: string) => void
}) {
  const [search, setSearch] = React.useState("")
  const [adding, setAdding] = React.useState<"one" | "many" | null>(null)
  const [editing, setEditing] = React.useState<VoiceContact | null>(null)
  const [blocking, setBlocking] = React.useState<VoiceContact | null>(null)
  const [unblocking, setUnblocking] = React.useState<VoiceContact | null>(null)
  const [removing, setRemoving] = React.useState<VoiceContact | null>(null)
  const update = useUpdateVoiceContact(projectRef)
  const remove = useDeleteVoiceContact(projectRef)

  const needle = search.trim().toLowerCase()
  const digits = needle.replace(/\D/g, "")
  const rows = needle
    ? contacts.filter(
        (c) =>
          c.name.toLowerCase().includes(needle) ||
          (digits.length >= 3 && c.phone.includes(digits)) ||
          c.tags.some((t) => t.toLowerCase().includes(needle)),
      )
    : contacts

  const columns: DataTableColumn<VoiceContact>[] = [
    {
      key: "name",
      header: "Name",
      sortValue: (c) => c.name,
      cell: (c) => (
        <div className="max-w-72 min-w-0">
          <p className="truncate font-medium">{c.name}</p>
          {c.context ? (
            <p className="text-muted-foreground line-clamp-2 text-xs" title={c.context}>
              {c.context}
            </p>
          ) : c.notes ? (
            <p className="text-muted-foreground truncate text-xs italic">{c.notes}</p>
          ) : null}
        </div>
      ),
    },
    {
      key: "phone",
      header: "Phone",
      cell: (c) => (
        <span className="font-mono text-xs whitespace-nowrap">{formatPhone(c.phone)}</span>
      ),
    },
    {
      key: "tags",
      header: "Tags",
      cell: (c) =>
        c.tags.length ? (
          <div className="flex flex-wrap gap-1">
            {c.tags.map((t) => (
              <span key={t} className="bg-muted rounded-sm px-1.5 py-0.5 text-[11px]">
                {t}
              </span>
            ))}
          </div>
        ) : (
          <span className="text-muted-foreground text-xs">-</span>
        ),
    },
    {
      key: "last",
      header: "Last call",
      cell: (c) =>
        c.doNotCall ? (
          <span className="bg-destructive/10 text-destructive rounded-sm px-1.5 py-0.5 text-xs font-medium">
            Do not call
          </span>
        ) : c.lastCall ? (
          <div className="flex items-center gap-1.5">
            {c.lastCall.status === "COMPLETED" ? (
              <OutcomeChip outcome={c.lastCall.outcome} />
            ) : (
              <CallStatusBadge status={c.lastCall.status} />
            )}
            <span className="text-muted-foreground text-xs">
              {formatWhen(c.lastCall.createdAt)}
            </span>
          </div>
        ) : (
          <span className="text-muted-foreground text-xs">Never called</span>
        ),
    },
    {
      key: "actions",
      header: "",
      align: "right",
      cell: (c) => (
        <div className="flex justify-end gap-1">
          <Button
            variant="ghost"
            className="h-7 px-2"
            disabled={c.doNotCall}
            onClick={() => onCall(c.id)}
          >
            <PhoneCall className="mr-1 h-3.5 w-3.5" />
            Call
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7"
            aria-label={`Edit ${c.name}`}
            title="Edit"
            onClick={() => setEditing(c)}
          >
            <Pencil className="h-3.5 w-3.5" />
          </Button>
          {c.doNotCall ? (
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              aria-label={`Make ${c.name} callable again`}
              title="Callable again"
              onClick={() => setUnblocking(c)}
            >
              <Undo2 className="h-3.5 w-3.5" />
            </Button>
          ) : (
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              aria-label={`Mark ${c.name} do not call`}
              title="Do not call"
              onClick={() => setBlocking(c)}
            >
              <Ban className="h-3.5 w-3.5" />
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon"
            className="text-muted-foreground hover:text-destructive h-7 w-7"
            aria-label={`Remove ${c.name}`}
            title={c.doNotCall ? "Do-not-call contacts are kept" : "Remove"}
            disabled={c.doNotCall}
            onClick={() => setRemoving(c)}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      ),
    },
  ]

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <TableSearch
            value={search}
            onChange={setSearch}
            placeholder="Search name, number or tag"
          />
          <span className="text-muted-foreground text-xs whitespace-nowrap">
            {contactCount} contacts{doNotCallCount ? `, ${doNotCallCount} do not call` : ""}
            {contactCount > contacts.length ? ` (newest ${contacts.length} shown)` : ""}
          </span>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => setAdding("many")}>
            <ClipboardList className="mr-1 h-4 w-4" />
            Add many
          </Button>
          <Button onClick={() => setAdding("one")}>
            <Plus className="mr-1 h-4 w-4" />
            Add contact
          </Button>
        </div>
      </div>

      {contacts.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No contacts yet"
          description="Add the people the agent may call, one at a time or pasted from a sheet. You can also call a number without saving it."
          action={{ label: "Add contact", onClick: () => setAdding("one") }}
          secondaryAction={{ label: "Add many", onClick: () => setAdding("many") }}
          variant="card"
        />
      ) : (
        <DataTable columns={columns} rows={rows} rowKey={(c) => c.id} minWidth="720px" />
      )}

      {adding === "one" ? (
        <ContactDialog
          projectRef={projectRef}
          contact={null}
          open
          onOpenChange={(o) => !o && setAdding(null)}
        />
      ) : null}
      {editing ? (
        <ContactDialog
          key={editing.id}
          projectRef={projectRef}
          contact={editing}
          open
          onOpenChange={(o) => !o && setEditing(null)}
        />
      ) : null}
      {adding === "many" ? (
        <BulkAddDialog projectRef={projectRef} open onOpenChange={(o) => !o && setAdding(null)} />
      ) : null}

      <ConfirmDialog
        open={!!blocking}
        onOpenChange={(open) => !open && setBlocking(null)}
        title={`Never call ${blocking?.name ?? ""} again?`}
        description="The agent will refuse every call to this number, test or real. The contact is kept so the number stays blocked."
        confirmLabel="Do not call"
        variant="destructive"
        isLoading={update.isPending}
        onConfirm={() =>
          blocking &&
          update.mutate(
            { id: blocking.id, input: { doNotCall: true } },
            { onSuccess: () => setBlocking(null) },
          )
        }
      />
      <ConfirmDialog
        open={!!unblocking}
        onOpenChange={(open) => !open && setUnblocking(null)}
        title={`Make ${unblocking?.name ?? ""} callable again?`}
        description="Only do this if they told you they're happy to be called again."
        confirmLabel="Callable again"
        isLoading={update.isPending}
        onConfirm={() =>
          unblocking &&
          update.mutate(
            { id: unblocking.id, input: { doNotCall: false } },
            { onSuccess: () => setUnblocking(null) },
          )
        }
      />
      <ConfirmDialog
        open={!!removing}
        onOpenChange={(open) => !open && setRemoving(null)}
        title={`Remove ${removing?.name ?? ""}?`}
        description="Their past calls stay in the call log."
        confirmLabel="Remove"
        variant="destructive"
        isLoading={remove.isPending}
        onConfirm={() =>
          removing && remove.mutate(removing.id, { onSuccess: () => setRemoving(null) })
        }
      />
    </div>
  )
}
