import { NextRequest } from "next/server"
import { withErrorHandler, respond } from "@/server/api-handler"
import { getCompanyDocuments, uploadDocument } from "@/features/documents/server/documents.service"

export const GET = withErrorHandler(async (req: NextRequest) => {
  const sp = req.nextUrl.searchParams
  const category = sp.get("category") ?? undefined
  // scope=admin: the Admin Documents (admins and HR only); default: the company list.
  const scope = sp.get("scope") === "admin" ? "admin" : "company"

  const filters: { page?: number; limit?: number; docType?: string } = {}
  if (sp.has("page")) filters.page = Number(sp.get("page"))
  if (sp.has("limit")) filters.limit = Number(sp.get("limit"))
  // Employee Documents tab: one kind (AADHAAR, SALARY_SLIP...).
  if (sp.get("docType")) filters.docType = sp.get("docType")!

  return respond(await getCompanyDocuments(category, filters, scope))
})

export const POST = withErrorHandler(async (req: NextRequest) => {
  const formData = await req.formData()
  return respond(await uploadDocument(formData))
})
