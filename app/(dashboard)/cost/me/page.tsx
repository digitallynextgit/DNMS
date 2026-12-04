import type { Metadata } from "next"

import { PageHeader } from "@/components/shared/page-header"
import { MyCostPanel } from "@/features/cost"

export const metadata: Metadata = {
  title: "My Project Cost",
  description: "What your time cost each project you worked on.",
}

export default function Page() {
  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="My Project Cost"
        description="Where your hours on My Work went, your pay for those days split across the projects, and the office's fixed cost on your project hours."
      />
      <MyCostPanel />
    </div>
  )
}
