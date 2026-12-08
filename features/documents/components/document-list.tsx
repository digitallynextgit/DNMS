"use client"

import { FolderOpen } from "lucide-react"

import { EmptyState } from "@/components/shared/empty-state"
import { Pagination } from "@/components/shared/pagination"
import { Skeleton } from "@/components/ui/skeleton"
import { DocumentCard } from "@/features/documents/components/document-card"
import {
  useEmployeeDocuments,
  useCompanyDocuments,
  useDeleteDocument,
  useDeleteEmployeeDocument,
} from "@/features/documents/hooks/use-documents"
import type { DocumentScope, EmployeeDocumentScope } from "../types"

interface DocumentListProps {
  employeeId?: string
  employeeScope?: EmployeeDocumentScope
  isLoading?: boolean
  canUpload?: boolean
  canDelete?: boolean
  selectedCategory?: string
  onUploadClick?: () => void
  /** Current page for the company-document list (server-side pagination). */
  page?: number
  onPageChange?: (page: number) => void
  /** Selects the company, HR, or job description list. */
  scope?: DocumentScope
  /** Employee Documents tab: only this kind (AADHAAR, SALARY_SLIP...). */
  docType?: string
}

function DocumentListSkeleton() {
  return (
    <div className="flex flex-col gap-3">
      {Array.from({ length: 4 }).map((_, i) => (
        <div key={i} className="bg-card flex items-center gap-4 rounded-sm border p-4">
          <Skeleton className="h-10 w-10 rounded-sm" />
          <div className="flex flex-1 flex-col gap-2">
            <Skeleton className="h-4 w-48" />
            <Skeleton className="h-3 w-32" />
          </div>
          <div className="flex items-center gap-2">
            <Skeleton className="h-8 w-8 rounded-sm" />
            <Skeleton className="h-8 w-8 rounded-sm" />
          </div>
        </div>
      ))}
    </div>
  )
}

function EmployeeDocumentListInner({
  employeeId,
  scope,
  canDelete,
  canUpload,
  onUploadClick,
}: {
  employeeId: string
  scope?: EmployeeDocumentScope
  canDelete?: boolean
  canUpload?: boolean
  onUploadClick?: () => void
}) {
  const { data: documents, isLoading } = useEmployeeDocuments(employeeId, scope)
  const deleteMutation = useDeleteEmployeeDocument(employeeId)

  if (isLoading) return <DocumentListSkeleton />

  if (!documents || documents.length === 0) {
    return (
      <EmptyState
        icon={FolderOpen}
        title={scope === "hr" ? "No HR documents uploaded yet" : "No documents uploaded yet"}
        description={
          scope === "hr"
            ? "Only HR and admins can view documents uploaded here."
            : "Upload identity, academic, or employment documents for this employee."
        }
        action={
          canUpload && onUploadClick
            ? { label: "Upload Document", onClick: onUploadClick }
            : undefined
        }
      />
    )
  }

  return (
    <div className="flex flex-col gap-3">
      {documents.map((doc) => (
        <DocumentCard
          key={doc.id}
          document={doc}
          employeeId={employeeId}
          canDelete={canDelete}
          onDelete={(id) => deleteMutation.mutate(id)}
        />
      ))}
    </div>
  )
}

function CompanyDocumentListInner({
  category,
  canDelete,
  canUpload,
  onUploadClick,
  page = 1,
  onPageChange,
  scope = "company",
  docType,
}: {
  category?: string
  canDelete?: boolean
  canUpload?: boolean
  onUploadClick?: () => void
  page?: number
  onPageChange?: (page: number) => void
  scope?: DocumentScope
  docType?: string
}) {
  const { data, isLoading } = useCompanyDocuments(category, page, 10, scope, docType)
  const deleteMutation = useDeleteDocument()

  const documents = data?.data ?? []
  const pagination = data?.pagination

  if (isLoading) return <DocumentListSkeleton />

  if (documents.length === 0) {
    return (
      <EmptyState
        icon={FolderOpen}
        title={scope === "job-description" ? "No job descriptions yet" : "No documents uploaded yet"}
        description={
          scope === "admin"
            ? "Upload documents that only admins and HR should see."
            : scope === "company"
              ? "Upload company policies, templates, and compliance documents."
              : undefined
        }
        action={
          canUpload && onUploadClick
            ? { label: "Upload Document", onClick: onUploadClick }
            : undefined
        }
      />
    )
  }

  return (
    <div className="flex flex-col gap-3">
      {documents.map((doc) => (
        <DocumentCard
          key={doc.id}
          document={doc}
          canDelete={canDelete}
          onDelete={(id) => deleteMutation.mutate(id)}
        />
      ))}

      {pagination && onPageChange && (
        <Pagination
          page={pagination.page}
          totalPages={pagination.totalPages}
          total={pagination.total}
          onPageChange={onPageChange}
          itemLabel="document"
          pageSize={pagination.limit}
          className="pt-1"
        />
      )}
    </div>
  )
}

export function DocumentList({
  employeeId,
  employeeScope,
  canUpload,
  canDelete,
  selectedCategory,
  onUploadClick,
  page,
  onPageChange,
  scope,
  docType,
}: DocumentListProps) {
  if (employeeId) {
    return (
      <EmployeeDocumentListInner
        employeeId={employeeId}
        scope={employeeScope}
        canDelete={canDelete}
        canUpload={canUpload}
        onUploadClick={onUploadClick}
      />
    )
  }

  return (
    <CompanyDocumentListInner
      category={selectedCategory}
      canDelete={canDelete}
      canUpload={canUpload}
      onUploadClick={onUploadClick}
      page={page}
      onPageChange={onPageChange}
      scope={scope}
      docType={docType}
    />
  )
}
