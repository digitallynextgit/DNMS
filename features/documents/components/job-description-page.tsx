"use client"

import { useState } from "react"
import { Upload } from "lucide-react"

import { usePermissions } from "@/features/admin/hooks/use-permissions"
import { PageHeader } from "@/components/shared/page-header"
import { Button } from "@/components/ui/button"
import { useUrlPage } from "@/hooks/use-url-state"
import { DocumentList } from "./document-list"
import { DocumentUploadDialog } from "./document-upload-dialog"
import { canManageHrDocuments } from "@/lib/permissions"

const JOB_DESCRIPTION_CATEGORIES = ["JOB_DESCRIPTION"] as const

export function JobDescriptionPage() {
  const [page, setPage] = useUrlPage()
  const [uploadOpen, setUploadOpen] = useState(false)
  const { roles } = usePermissions()
  const canManage = canManageHrDocuments(roles)
  const openUpload = () => setUploadOpen(true)

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Job Description"
        actions={
          canManage && (
            <Button onClick={openUpload}>
              <Upload className="mr-2 size-4" />
              Upload Job Description
            </Button>
          )
        }
      />
      <DocumentList
        scope="job-description"
        page={page}
        onPageChange={setPage}
        canUpload={canManage}
        canDelete={canManage}
        onUploadClick={openUpload}
      />
      {canManage && uploadOpen && (
        <DocumentUploadDialog
          open
          onOpenChange={setUploadOpen}
          categories={JOB_DESCRIPTION_CATEGORIES}
          defaultCategory="JOB_DESCRIPTION"
        />
      )}
    </div>
  )
}
