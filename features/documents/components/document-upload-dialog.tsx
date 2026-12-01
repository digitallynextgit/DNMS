"use client"

import * as React from "react"

import { FormDialog } from "@/components/shared/form-dialog"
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
import { FileUpload } from "@/components/shared/file-upload"
import {
  useUploadDocument,
  useUploadEmployeeDocument,
} from "@/features/documents/hooks/use-documents"
import {
  ADMIN_ONLY_DOCUMENT_CATEGORIES,
  DOCUMENT_CATEGORY_LABELS,
  ALLOWED_FILE_TYPES,
  MAX_FILE_SIZE,
} from "@/lib/constants"
import {
  EMPLOYEE_DOCUMENT_CATEGORY,
  EMPLOYEE_DOCUMENT_TYPES,
  EMPLOYEE_DOC_HEAD_BYTES,
  acceptFor,
  employeeDocFileProblem,
  formatsLabel,
} from "../lib/employee-document-types"

interface DocumentUploadDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  employeeId?: string
  /** An Admin Document: seen by admins and HR only. */
  adminOnly?: boolean
  /** Only these categories are offered (default: every category except the admin-only ones). */
  categories?: readonly string[]
  defaultCategory?: string
  /** Employee Documents: the kind picked in advance (e.g. the tab's type filter). */
  defaultDocType?: string
}

const ACCEPTED_TYPES = ALLOWED_FILE_TYPES.join(",")

export function DocumentUploadDialog({
  open,
  onOpenChange,
  employeeId,
  adminOnly,
  categories,
  defaultCategory = "OTHER",
  defaultDocType = "",
}: DocumentUploadDialogProps) {
  // Locker uploads (employeeId set) go to EmployeeDocument, company uploads to Document.
  const companyUpload = useUploadDocument()
  const employeeUpload = useUploadEmployeeDocument(employeeId ?? "")
  const uploadMutation = employeeId ? employeeUpload : companyUpload

  const [file, setFile] = React.useState<File | null>(null)
  const [title, setTitle] = React.useState("")
  const [category, setCategory] = React.useState(defaultCategory)
  const [docType, setDocType] = React.useState(defaultDocType)
  const [description, setDescription] = React.useState("")

  const isEmployeeDoc = category === EMPLOYEE_DOCUMENT_CATEGORY

  // Auto-fill title from filename (strip extension)
  const handleFileSelect = (selected: File) => {
    setFile(selected)
    if (!title) {
      const baseName = selected.name.replace(/\.[^/.]+$/, "").replace(/[-_]+/g, " ")
      setTitle(baseName)
    }
  }

  // Strict check for employee papers: the extension, the reported type and the first bytes must
  // all be one of the kind's formats. The server runs the same check.
  const validateEmployeeDoc = React.useCallback(
    async (selected: File) => {
      const head = new Uint8Array(await selected.slice(0, EMPLOYEE_DOC_HEAD_BYTES).arrayBuffer())
      return employeeDocFileProblem(docType, { name: selected.name, type: selected.type, head })
    },
    [docType],
  )

  // A new kind (or category) may not take the file already picked, so pick again.
  const changeDocType = (next: string) => {
    setDocType(next)
    setFile(null)
  }
  const changeCategory = (next: string) => {
    setCategory(next)
    setFile(null)
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!file) return

    const formData = new FormData()
    formData.append("file", file)
    formData.append("title", title.trim() || file.name)
    formData.append("category", category)
    if (isEmployeeDoc) formData.append("docType", docType)
    if (description.trim()) formData.append("description", description.trim())
    if (employeeId) formData.append("employeeId", employeeId)
    else if (adminOnly) formData.append("adminOnly", "1")

    uploadMutation.mutate(formData, {
      onSuccess: () => {
        handleClose()
      },
    })
  }

  const handleClose = () => {
    if (uploadMutation.isPending) return
    setFile(null)
    setTitle("")
    setCategory(defaultCategory)
    setDocType(defaultDocType)
    setDescription("")
    onOpenChange(false)
  }

  const isSubmitting = uploadMutation.isPending
  const offered = Object.entries(DOCUMENT_CATEGORY_LABELS).filter(([value]) =>
    categories ? categories.includes(value) : !ADMIN_ONLY_DOCUMENT_CATEGORIES.includes(value),
  )
  const ready = Boolean(file) && Boolean(title.trim()) && (!isEmployeeDoc || Boolean(docType))

  return (
    <FormDialog
      open={open}
      onOpenChange={handleClose}
      title={adminOnly ? "Upload Admin Document" : "Upload Document"}
      description={adminOnly ? "Only admins and HR will see this document." : undefined}
      isPending={isSubmitting}
      submitDisabled={!ready}
      submitLabel={isSubmitting ? "Uploading..." : "Upload"}
      onSubmit={handleSubmit}
      contentClassName="sm:max-w-130"
    >
      <div className="flex flex-col gap-2">
        <Label htmlFor="doc-category">Category</Label>
        <Select value={category} onValueChange={changeCategory} disabled={isSubmitting}>
          <SelectTrigger id="doc-category">
            <SelectValue placeholder="Select category" />
          </SelectTrigger>
          <SelectContent>
            {offered.map(([value, label]) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {isEmployeeDoc && (
        <div className="flex flex-col gap-2">
          <Label required htmlFor="doc-type">
            Document type
          </Label>
          <Select value={docType} onValueChange={changeDocType} disabled={isSubmitting}>
            <SelectTrigger id="doc-type">
              <SelectValue placeholder="Select document type" />
            </SelectTrigger>
            <SelectContent>
              {EMPLOYEE_DOCUMENT_TYPES.map((t) => (
                <SelectItem key={t.value} value={t.value}>
                  {t.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {docType && (
            <p className="text-muted-foreground text-xs">Accepts {formatsLabel(docType)} only.</p>
          )}
        </div>
      )}

      <div className="flex flex-col gap-2">
        <Label required htmlFor="doc-file">
          File
        </Label>
        {isEmployeeDoc && !docType ? (
          <p className="text-muted-foreground rounded-sm border border-dashed px-3 py-6 text-center text-sm">
            Choose the document type first.
          </p>
        ) : (
          <FileUpload
            // Remounted per kind, so a file picked for another kind is cleared.
            key={isEmployeeDoc ? docType : "any"}
            accept={isEmployeeDoc ? acceptFor(docType) : ACCEPTED_TYPES}
            maxSize={MAX_FILE_SIZE}
            onFileSelect={handleFileSelect}
            validate={isEmployeeDoc ? validateEmployeeDoc : undefined}
            isUploading={isSubmitting}
          />
        )}
      </div>

      <div className="flex flex-col gap-2">
        <Label required htmlFor="doc-title">
          Title
        </Label>
        <Input
          id="doc-title"
          placeholder={isEmployeeDoc ? "e.g. Rahul Sharma - Aadhaar card" : "Document title"}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          disabled={isSubmitting}
          maxLength={200}
          required
        />
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="doc-description">
          Description <span className="text-muted-foreground text-xs">(optional)</span>
        </Label>
        <Textarea
          id="doc-description"
          placeholder="Brief description of this document..."
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          disabled={isSubmitting}
          maxLength={500}
          rows={3}
          className="resize-none"
        />
      </div>
    </FormDialog>
  )
}
