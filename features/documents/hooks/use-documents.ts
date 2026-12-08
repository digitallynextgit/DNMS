"use client"

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { apiFetch } from "@/lib/api-fetch"
import { mutationWithToast } from "@/lib/query/mutation-with-toast"
import { EMPLOYEE_DOCUMENT_CATEGORY } from "../lib/employee-document-types"
import type { DocumentScope, EmployeeDocumentScope } from "../types"

export interface DocumentRecord {
  id: string
  title: string
  description: string | null
  category: string
  fileName: string
  fileSize: number
  mimeType: string
  objectKey: string
  version: number
  employeeId: string | null
  uploadedById: string
  isCompanyDoc: boolean
  adminOnly: boolean
  /** Employee Documents only: which paper it is (AADHAAR, SALARY_SLIP...). */
  docType?: string | null
  expiresAt: string | null
  createdAt: string
  updatedAt: string
  uploaderName?: string
}

export interface DocumentUrlData {
  url: string
  document: DocumentRecord
}

export interface PaginationMeta {
  total: number
  page: number
  limit: number
  totalPages: number
}

export interface CompanyDocumentsResult {
  data: DocumentRecord[]
  pagination: PaginationMeta
}

export const documentKeys = {
  all: ["documents"] as const,
  employee: (employeeId: string) => ["documents", "employee", employeeId] as const,
  company: (category?: string, page?: number, scope: DocumentScope = "company", docType?: string) =>
    ["documents", "company", scope, category ?? "all", page ?? 1, docType ?? "all"] as const,
  url: (id: string) => ["documents", "url", id] as const,
}

export function useEmployeeDocuments(employeeId: string, scope: EmployeeDocumentScope = "employee") {
  const key = documentKeys.employee(employeeId)
  return useQuery<DocumentRecord[]>({
    queryKey: scope === "hr" ? [...key, scope] : key,
    queryFn: async () =>
      (
        await apiFetch<{ data: { data: DocumentRecord[] } }>(
          `/api/employees/${employeeId}/documents${scope === "hr" ? "?scope=hr" : ""}`,
        )
      ).data.data,
    enabled: Boolean(employeeId),
  })
}

export function useCompanyDocuments(
  category?: string,
  page = 1,
  limit = 10,
  scope: DocumentScope = "company",
  docType?: string,
) {
  return useQuery<CompanyDocumentsResult>({
    queryKey: documentKeys.company(category, page, scope, docType),
    queryFn: async () => {
      const params = new URLSearchParams()
      if (category) params.set("category", category)
      if (docType) params.set("docType", docType)
      if (scope !== "company") params.set("scope", scope)
      params.set("page", String(page))
      params.set("limit", String(limit))
      return (await apiFetch<{ data: CompanyDocumentsResult }>(`/api/documents?${params}`)).data
    },
  })
}

export function useUploadDocument() {
  const qc = useQueryClient()

  return useMutation<DocumentRecord, Error, FormData>(
    mutationWithToast(qc, {
      mutationFn: async (formData: FormData) =>
        (
          await apiFetch<{ data: { data: DocumentRecord } }>("/api/documents", {
            method: "POST",
            body: formData,
          })
        ).data.data,
      invalidate: [["documents", "company"]],
      success: "Document uploaded successfully",
      onSuccess: (doc) => {
        if (doc.employeeId) {
          qc.invalidateQueries({ queryKey: documentKeys.employee(doc.employeeId) })
        }
      },
      onError: (error) => {
        toast.error(error.message ?? "Failed to upload document")
      },
    }),
  )
}

/** One paper picked in "Add employee documents": its kind, the file and what it is filed as. */
export interface EmployeeDocUpload {
  docType: string
  file: File
  title: string
  description?: string
}

export type EmployeeDocUploadOutcome =
  | { docType: string; ok: true }
  | { docType: string; ok: false; error: string }

/**
 * Several Employee Documents at once (HR Documents): each file is its own upload through the same
 * route, one after another, so every rule there applies and each row gets its own answer.
 */
export function useUploadEmployeeDocuments() {
  const qc = useQueryClient()
  return useMutation<EmployeeDocUploadOutcome[], Error, EmployeeDocUpload[]>({
    mutationFn: async (items) => {
      const outcomes: EmployeeDocUploadOutcome[] = []
      for (const item of items) {
        const formData = new FormData()
        formData.append("file", item.file)
        formData.append("title", item.title)
        formData.append("category", EMPLOYEE_DOCUMENT_CATEGORY)
        formData.append("docType", item.docType)
        formData.append("adminOnly", "1")
        if (item.description) formData.append("description", item.description)
        try {
          await apiFetch("/api/documents", { method: "POST", body: formData })
          outcomes.push({ docType: item.docType, ok: true })
        } catch (e) {
          const error = e instanceof Error && e.message ? e.message : "Couldn't upload this file"
          outcomes.push({ docType: item.docType, ok: false, error })
        }
      }
      return outcomes
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ["documents", "company"] }),
  })
}

export function useDeleteDocument() {
  const qc = useQueryClient()

  return useMutation<void, Error, string>(
    mutationWithToast(qc, {
      mutationFn: async (id: string) => {
        await apiFetch(`/api/documents/${id}`, { method: "DELETE" })
      },
      invalidate: [documentKeys.all],
      success: "Document deleted",
      onError: (error) => {
        toast.error(error.message ?? "Failed to delete document")
      },
    }),
  )
}

/** Personal locker documents live in the EmployeeDocument table, not Document. */
export function useUploadEmployeeDocument(employeeId: string) {
  const qc = useQueryClient()
  return useMutation<unknown, Error, FormData>(
    mutationWithToast(qc, {
      mutationFn: async (formData: FormData) =>
        apiFetch(`/api/employees/${employeeId}/documents`, {
          method: "POST",
          body: formData,
        }),
      invalidate: [documentKeys.employee(employeeId)],
      success: "Document uploaded successfully",
      onError: (error) => {
        toast.error(error.message ?? "Failed to upload document")
      },
    }),
  )
}

export function useDeleteEmployeeDocument(employeeId: string) {
  const qc = useQueryClient()
  return useMutation<void, Error, string>(
    mutationWithToast(qc, {
      mutationFn: async (docId: string) => {
        await apiFetch(`/api/employees/${employeeId}/documents/${docId}`, {
          method: "DELETE",
        })
      },
      invalidate: [documentKeys.employee(employeeId)],
      success: "Document deleted",
      onError: (error) => {
        toast.error(error.message ?? "Failed to delete document")
      },
    }),
  )
}

export function useDocumentUrl(id: string | null) {
  return useQuery<DocumentUrlData>({
    queryKey: documentKeys.url(id ?? ""),
    queryFn: async () =>
      (await apiFetch<{ data: { data: DocumentUrlData } }>(`/api/documents/${id}`)).data.data,
    enabled: Boolean(id),
    staleTime: 10 * 60 * 1000, // 10 min - URL valid for 15 min
    gcTime: 12 * 60 * 1000,
  })
}
