import { z } from "zod"

export const uploadDocumentSchema = z.object({
  title: z.string().min(1, "Document title is required").max(200),
  description: z.string().max(500).optional(),
  category: z
    .enum([
      "IDENTITY",
      "ACADEMIC",
      "PROFESSIONAL",
      "EMPLOYMENT",
      "TAX",
      "COMPANY_POLICY",
      "TEMPLATE",
      "JOB_DESCRIPTION",
      "EMPLOYEE_DOCUMENT",
      "OTHER",
    ])
    .default("OTHER"),
  /** EMPLOYEE_DOCUMENT only: which paper it is. */
  docType: z.string().max(40).optional(),
  employeeId: z.string().uuid().optional(),
  expiresAt: z.string().optional(),
})

export type UploadDocumentInput = z.infer<typeof uploadDocumentSchema>
