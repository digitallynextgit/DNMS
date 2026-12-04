import type { Metadata } from "next"

import { PageHeader } from "@/components/shared/page-header"
import { CostPage } from "@/features/cost"

export const metadata: Metadata = {
  title: "Project cost",
  description: "What each project costs in people and office, from the hours logged against it.",
}

export default function Page() {
  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Project cost"
        description="Pay split across the projects each person worked on, from the hours on their My Work sheet, plus the office's fixed cost on every hour of an active project. Refreshes every 15 minutes."
      />
      <CostPage />
    </div>
  )
}
