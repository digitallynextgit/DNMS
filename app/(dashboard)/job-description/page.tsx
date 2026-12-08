import type { Metadata } from "next"
import { JobDescriptionPage } from "@/features/documents"

export const metadata: Metadata = { title: "Job Description" }

export default function Page() {
  return <JobDescriptionPage />
}
