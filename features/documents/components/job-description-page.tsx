"use client"

import { PageHeader } from "@/components/shared/page-header"
import { useUrlPage } from "@/hooks/use-url-state"
import { DocumentList } from "./document-list"

export function JobDescriptionPage() {
  const [page, setPage] = useUrlPage()

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Job Description" />
      <DocumentList scope="job-description" page={page} onPageChange={setPage} />
    </div>
  )
}
