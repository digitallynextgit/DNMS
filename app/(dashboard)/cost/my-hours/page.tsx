import type { Metadata } from "next"

import { PageHeader } from "@/components/shared/page-header"
import { HoursSheet } from "@/features/cost"

export const metadata: Metadata = {
  title: "My hours",
  description: "Log how many hours you gave each project, day by day.",
}

export default function Page() {
  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="My hours"
        description="How many hours you gave each project, day by day. This is what project cost is built from."
      />
      <HoursSheet />
    </div>
  )
}
