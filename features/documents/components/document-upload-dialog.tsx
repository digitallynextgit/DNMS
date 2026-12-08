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
import { EMPLOYEE_DOCUMENT_CATEGORY } from "../lib/employee-document-types"

interface DocumentUploadDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  employeeId?: string
  /** Private HR file on the selected employee's profile. */
  hrOnly?: boolean
  /** An Admin Document: seen by admins and HR only. */
  adminOnly?: boolean
  /** Only these categories are offered (default: every category except the admin-only ones). */
  categories?: readonly string[]
  defaultCategory?: string
  /**
   * Employee Documents are added in their own dialog (every kind with its own drop area): picking
   * that category here hands over to it. Without this, the category isn't offered.
   */
  onEmployeeDocuments?: () => void
}

const ACCEPTED_TYPES = ALLOWED_FILE_TYPES.join(",")

export function DocumentUploadDialog({
  open,
  onOpenChange,
  employeeId,
  hrOnly,
  adminOnly,
  categories,
  defaultCategory = "OTHER",
  onEmployeeDocuments,
}: DocumentUploadDialogProps) {
  // Locker uploads (employeeId set) go to EmployeeDocument, company uploads to Document.
  const companyUpload = useUploadDocument()
  const employeeUpload = useUploadEmployeeDocument(employeeId ?? "")
  const uploadMutation = employeeId ? employeeUpload : companyUpload

  const [file, setFile] = React.useState<File | null>(null)
  const [title, setTitle] = React.useState("")
  const [category, setCategory] = React.useState(defaultCategory)
  const [description, setDescription] = React.useState("")

  // Auto-fill title from filename (strip extension)
  const handleFileSelect = (selected: File) => {
    setFile(selected)
    if (!title) {
      const baseName = selected.name.replace(/\.[^/.]+$/, "").replace(/[-_]+/g, " ")
      setTitle(baseName)
    }
  }

  const changeCategory = (next: string) => {
    if (next === EMPLOYEE_DOCUMENT_CATEGORY && onEmployeeDocuments) {
      onEmployeeDocuments()
      return
    }
    setCategory(next)
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!file) return

    const formData = new FormData()
    formData.append("file", file)
    formData.append("title", title.trim() || file.name)
    formData.append("category", category)
    if (description.trim()) formData.append("description", description.trim())
    if (employeeId) {
      formData.append("employeeId", employeeId)
      if (hrOnly) formData.append("hrOnly", "1")
    } else if (adminOnly) {
      formData.append("adminOnly", "1")
    }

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
    setDescription("")
    onOpenChange(false)
  }

  const isSubmitting = uploadMutation.isPending
  const offered = Object.entries(DOCUMENT_CATEGORY_LABELS).filter(([value]) =>
    value === EMPLOYEE_DOCUMENT_CATEGORY
      ? Boolean(onEmployeeDocuments) && (!categories || categories.includes(value))
      : categories
        ? categories.includes(value)
        : !ADMIN_ONLY_DOCUMENT_CATEGORIES.includes(value),
  )
  const ready = Boolean(file) && Boolean(title.trim())

  return (
    <FormDialog
      open={open}
      onOpenChange={handleClose}
      title={adminOnly || hrOnly ? "Upload HR Document" : "Upload Document"}
      description={adminOnly || hrOnly ? "Only admins and HR will see this document." : undefined}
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

      <div className="flex flex-col gap-2">
        <Label required htmlFor="doc-file">
          File
        </Label>
        <FileUpload
          accept={ACCEPTED_TYPES}
          maxSize={MAX_FILE_SIZE}
          onFileSelect={handleFileSelect}
          onFileRemove={() => setFile(null)}
          isUploading={isSubmitting}
        />
      </div>

      <div className="flex flex-col gap-2">
        <Label required htmlFor="doc-title">
          Title
        </Label>
        <Input
          id="doc-title"
          placeholder="Document title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          disabled={isSubmitting}
          maxLength={200}
          required
        />
      </div>

      {!hrOnly && (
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
      )}
    </FormDialog>
  )
}
