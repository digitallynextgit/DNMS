"use client"

import * as React from "react"
import { CheckCircle2 } from "lucide-react"
import { toast } from "sonner"

import { FormDialog } from "@/components/shared/form-dialog"
import { FileUpload } from "@/components/shared/file-upload"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { MAX_FILE_SIZE } from "@/lib/constants"
import { cn } from "@/lib/utils"
import { useUploadEmployeeDocuments } from "../hooks/use-documents"
import {
  EMPLOYEE_DOCUMENT_TYPES,
  EMPLOYEE_DOC_HEAD_BYTES,
  acceptFor,
  employeeDocFileProblem,
  employeeDocTitle,
  formatsLabel,
} from "../lib/employee-document-types"

/** Why a file can't be filed as that kind: the same strict check the server runs. */
async function fileProblem(docType: string, file: File): Promise<string | null> {
  const head = new Uint8Array(await file.slice(0, EMPLOYEE_DOC_HEAD_BYTES).arrayBuffer())
  return employeeDocFileProblem(docType, { name: file.name, type: file.type, head })
}

/**
 * HR Documents > Employee Documents > Upload: every kind of paper at once, each with its own drop
 * area and its kind already set. Drop in only the ones you have; each is filed as
 * "<name> - <kind>" and uploaded on its own, so one bad file doesn't stop the rest.
 */
export function EmployeeDocumentsUploadDialog({
  open,
  onOpenChange,
  defaultDocType,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** The tab's type filter: that kind is scrolled to and marked. */
  defaultDocType?: string
}) {
  const upload = useUploadEmployeeDocuments()
  const [person, setPerson] = React.useState("")
  const [description, setDescription] = React.useState("")
  const [files, setFiles] = React.useState<Readonly<Record<string, File>>>({})
  const [errors, setErrors] = React.useState<Readonly<Record<string, string>>>({})
  const [saved, setSaved] = React.useState<ReadonlySet<string>>(new Set())
  // Bumped per kind to clear its drop area after that file is uploaded.
  const [resets, setResets] = React.useState<Readonly<Record<string, number>>>({})
  const rowRefs = React.useRef<Record<string, HTMLElement | null>>({})

  React.useEffect(() => {
    if (!open || !defaultDocType) return
    // After the dialog has laid out, so the row is there to scroll to.
    const t = window.setTimeout(
      () => rowRefs.current[defaultDocType]?.scrollIntoView({ block: "nearest" }),
      50,
    )
    return () => window.clearTimeout(t)
  }, [open, defaultDocType])

  const picked = EMPLOYEE_DOCUMENT_TYPES.filter((t) => files[t.value])
  const pending = upload.isPending
  const ready = picked.length > 0 && person.trim() !== "" && !pending

  const pick = (docType: string, file: File) => {
    setFiles((f) => ({ ...f, [docType]: file }))
    setErrors(({ [docType]: _, ...rest }) => rest)
    setSaved((s) => {
      if (!s.has(docType)) return s
      const next = new Set(s)
      next.delete(docType)
      return next
    })
  }
  const unpick = (docType: string) => setFiles(({ [docType]: _, ...rest }) => rest)

  const close = () => {
    if (pending) return
    onOpenChange(false)
  }

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!ready) return
    const note = description.trim() || undefined
    upload.mutate(
      picked.map((t) => ({
        docType: t.value,
        file: files[t.value]!,
        title: employeeDocTitle(person, t.value),
        description: note,
      })),
      {
        onSuccess: (outcomes) => {
          const done = outcomes.filter((o) => o.ok).map((o) => o.docType)
          const failed = outcomes.filter((o) => !o.ok)
          setFiles((f) => {
            const next = { ...f }
            for (const d of done) delete next[d]
            return next
          })
          setResets((r) => {
            const next = { ...r }
            for (const d of done) next[d] = (next[d] ?? 0) + 1
            return next
          })
          setSaved((s) => new Set([...s, ...done]))
          setErrors((er) => {
            const next = { ...er }
            for (const o of outcomes) {
              if (o.ok) delete next[o.docType]
              else next[o.docType] = o.error
            }
            return next
          })
          const count = (n: number) => `${n} ${n === 1 ? "document" : "documents"}`
          if (failed.length === 0) {
            toast.success(`${count(done.length)} uploaded for ${person.trim()}`)
            onOpenChange(false)
          } else {
            toast.error(
              `${count(failed.length)} didn't upload${done.length ? ` (${done.length} did)` : ""} - see the rows marked in red`,
            )
          }
        },
        onError: (err) => toast.error(err.message || "Couldn't upload the documents"),
      },
    )
  }

  const who = person.trim()
  return (
    <FormDialog
      open={open}
      onOpenChange={close}
      title="Add employee documents"
      description="Only admins and HR will see these. Drop a file into each document you have - leave the rest empty."
      isPending={pending}
      submitDisabled={!ready}
      submitLabel={
        pending
          ? "Uploading..."
          : picked.length
            ? `Upload ${picked.length} ${picked.length === 1 ? "document" : "documents"}`
            : "Upload"
      }
      onSubmit={submit}
      contentClassName="sm:max-w-2xl"
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <Label required htmlFor="emp-doc-person">
            Employee name
          </Label>
          <Input
            id="emp-doc-person"
            autoFocus
            placeholder="e.g. Rahul Sharma"
            value={person}
            onChange={(e) => setPerson(e.target.value)}
            disabled={pending}
            maxLength={120}
            required
          />
          <p className="text-muted-foreground text-xs">
            Each file is saved as &ldquo;{who || "Name"} - document type&rdquo;.
          </p>
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="emp-doc-description">
            Note <span className="text-muted-foreground text-xs">(optional, added to each)</span>
          </Label>
          <Textarea
            id="emp-doc-description"
            placeholder="e.g. Joining documents, Dec 2026"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            disabled={pending}
            maxLength={500}
            rows={2}
            className="resize-none"
          />
        </div>
      </div>

      <div className="space-y-2">
        <p className="text-muted-foreground text-[11px] tracking-widest uppercase">
          Documents ({picked.length} of {EMPLOYEE_DOCUMENT_TYPES.length} added)
        </p>
        <ul className="space-y-3">
          {EMPLOYEE_DOCUMENT_TYPES.map((t) => {
            const error = errors[t.value]
            const done = saved.has(t.value) && !files[t.value]
            return (
              <li
                key={t.value}
                ref={(el) => {
                  rowRefs.current[t.value] = el
                }}
                className={cn(
                  "space-y-2 rounded-sm border p-3",
                  t.value === defaultDocType && "border-primary/50",
                  error && "border-destructive/60",
                )}
              >
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                  <p className="text-sm font-medium">{t.label}</p>
                  <span className="text-muted-foreground text-xs">
                    {formatsLabel(t.value)} only
                  </span>
                </div>
                <FileUpload
                  key={`${t.value}-${resets[t.value] ?? 0}`}
                  compact
                  accept={acceptFor(t.value)}
                  maxSize={MAX_FILE_SIZE}
                  validate={(file) => fileProblem(t.value, file)}
                  onFileSelect={(file) => pick(t.value, file)}
                  onFileRemove={() => unpick(t.value)}
                  isUploading={pending && Boolean(files[t.value])}
                />
                {error && (
                  <p role="alert" className="text-destructive text-xs font-medium">
                    {error}
                  </p>
                )}
                {done && (
                  <p className="flex items-center gap-1 text-xs text-emerald-600 dark:text-emerald-400">
                    <CheckCircle2 className="size-3.5" aria-hidden /> Uploaded
                  </p>
                )}
              </li>
            )
          })}
        </ul>
      </div>
    </FormDialog>
  )
}
