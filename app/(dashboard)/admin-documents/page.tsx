"use client"

import { useState } from "react"
import { useUrlPage } from "@/hooks/use-url-state"
import { FileLock2, Upload } from "lucide-react"

import { PageHeader } from "@/components/shared/page-header"
import { EmptyState } from "@/components/shared/empty-state"
import { Button } from "@/components/ui/button"
import { Tabs } from "@/components/ui/tabs"
import { TabsBar } from "@/components/shared/tabs-bar"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  DocumentList,
  DocumentUploadDialog,
  EmployeeDocumentsUploadDialog,
  EMPLOYEE_DOCUMENT_CATEGORY,
  EMPLOYEE_DOCUMENT_TYPES,
} from "@/features/documents"
import { usePermissions } from "@/features/admin/hooks/use-permissions"
import { ADMIN_DOCUMENT_ROLES } from "@/lib/constants"

const CATEGORY_TABS = [
  { label: "All", value: "" },
  { label: "Job Description", value: "JOB_DESCRIPTION" },
  { label: "Employee Documents", value: EMPLOYEE_DOCUMENT_CATEGORY },
] as const

/** What an Admin Document can be filed as. */
const ADMIN_CATEGORIES = ["JOB_DESCRIPTION", EMPLOYEE_DOCUMENT_CATEGORY, "OTHER"] as const

/** The type filter's "everything" value (a Select item can't have an empty value). */
const ALL_TYPES = "all"

export default function AdminDocumentsPage() {
  const { roles, isAdmin_, isLoading } = usePermissions()
  // Admins and the HR team; the server refuses everyone else as well.
  const allowed = isAdmin_ || roles.some((r) => ADMIN_DOCUMENT_ROLES.includes(r))

  const [uploadOpen, setUploadOpen] = useState(false)
  // Employee Documents: every kind at once, each with its own drop area.
  const [employeeUploadOpen, setEmployeeUploadOpen] = useState(false)
  const [selectedCategory, setSelectedCategory] = useState<string>("")
  const [docType, setDocType] = useState<string>(ALL_TYPES)
  const [page, setPage] = useUrlPage()

  const onEmployeeTab = selectedCategory === EMPLOYEE_DOCUMENT_CATEGORY
  const openUpload = () => (onEmployeeTab ? setEmployeeUploadOpen(true) : setUploadOpen(true))

  function handleCategoryChange(val: string) {
    setSelectedCategory(val)
    setDocType(ALL_TYPES)
    setPage(1)
  }

  function handleDocTypeChange(val: string) {
    setDocType(val)
    setPage(1)
  }

  if (isLoading) return null
  if (!allowed) {
    return (
      <EmptyState
        icon={FileLock2}
        title="HR Documents"
        description="Only admins and HR can see these documents."
      />
    )
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="HR Documents"
        description="Manage HR documents. Company job descriptions are visible to all employees."
        actions={
          <Button onClick={openUpload}>
            <Upload className="mr-2 h-4 w-4" />
            {onEmployeeTab ? "Add Employee Documents" : "Upload Document"}
          </Button>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs value={selectedCategory} onValueChange={handleCategoryChange}>
          <TabsBar items={CATEGORY_TABS} />
        </Tabs>
        {onEmployeeTab && (
          <Select value={docType} onValueChange={handleDocTypeChange}>
            <SelectTrigger className="w-full sm:w-64" aria-label="Document type">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_TYPES}>All document types</SelectItem>
              {EMPLOYEE_DOCUMENT_TYPES.map((t) => (
                <SelectItem key={t.value} value={t.value}>
                  {t.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>

      <DocumentList
        scope="admin"
        canUpload
        canDelete
        selectedCategory={selectedCategory || undefined}
        docType={onEmployeeTab && docType !== ALL_TYPES ? docType : undefined}
        onUploadClick={openUpload}
        page={page}
        onPageChange={setPage}
      />

      {/* Mounted while open, so each upload starts fresh from the tab (and type) being looked at. */}
      {uploadOpen && (
        <DocumentUploadDialog
          open
          onOpenChange={setUploadOpen}
          adminOnly
          categories={ADMIN_CATEGORIES}
          defaultCategory="JOB_DESCRIPTION"
          onEmployeeDocuments={() => {
            setUploadOpen(false)
            setEmployeeUploadOpen(true)
          }}
        />
      )}
      {employeeUploadOpen && (
        <EmployeeDocumentsUploadDialog
          open
          onOpenChange={setEmployeeUploadOpen}
          defaultDocType={onEmployeeTab && docType !== ALL_TYPES ? docType : undefined}
        />
      )}
    </div>
  )
}
