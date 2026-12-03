import type { Metadata } from "next"

import { PageHeader } from "@/components/shared/page-header"
import { CostBoard } from "@/features/cost"

export const metadata: Metadata = {
  title: "Project cost",
  description: "What each project costs in people, from the hours logged against it.",
}

export default function Page() {
  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Project cost"
        description="Pay split across the projects each person worked on, from the hours on their My Work sheet. Refreshes every 15 minutes."
      />
      <CostBoard />
    </div>
  )
}
