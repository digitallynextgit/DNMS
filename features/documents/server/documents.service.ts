import "server-only"

import { db } from "@/server/db"
import { canManageHrDocuments, hasPermission } from "@/lib/permissions"
import { uploadFile, getObjectKey, getSignedUrl, deleteFile } from "@/lib/storage"
import { uploadDocumentSchema } from "@/features/documents/schemas/document.schema"
import {
  ADMIN_DOCUMENT_ROLES,
  PERMISSIONS,
  ALLOWED_FILE_TYPES,
  MAX_FILE_SIZE,
} from "@/lib/constants"
import { createAuditLog } from "@/lib/audit"
import type { DocumentCategory, Prisma } from "@prisma/client"
import type { DocumentScope } from "../types"
import {
  requireSession,
  requirePermission,
  requireAnyRole,
  getAuditMeta,
} from "@/server/action-guard"
import { ok, fail, runAction, serialize, type ActionResult } from "@/server/action-result"
import {
  EMPLOYEE_DOCUMENT_CATEGORY,
  EMPLOYEE_DOC_HEAD_BYTES,
  employeeDocFileProblem,
  isEmployeeDocType,
} from "../lib/employee-document-types"
import { resolvePagination, paginationMeta } from "@/lib/pagination"

/** The type to store for an employee paper whose browser reported none (the content check passed). */
function contentTypeOf(name: string): string {
  const ext = name.slice(name.lastIndexOf(".")).toLowerCase()
  if (ext === ".pdf") return "application/pdf"
  if (ext === ".png") return "image/png"
  return "image/jpeg"
}

const companyJobDescription = {
  isCompanyDoc: true,
  employeeId: null,
  category: "JOB_DESCRIPTION",
} as const satisfies Prisma.DocumentWhereInput

function isCompanyJobDescription(document: {
  isCompanyDoc: boolean
  employeeId: string | null
  category: DocumentCategory
}): boolean {
  return document.isCompanyDoc &&
    document.employeeId === null &&
    document.category === companyJobDescription.category
}

export async function getCompanyDocuments(
  category?: string,
  filters: { page?: number; limit?: number; docType?: string } = {},
  scope: DocumentScope = "company",
): Promise<ActionResult<unknown>> {
  return runAction(async () => {
    if (scope === "admin") await requireAnyRole([...ADMIN_DOCUMENT_ROLES])
    else if (scope === "job-description") await requireSession()
    else await requirePermission(PERMISSIONS.DOCUMENT_READ)

    const { page, limit, skip, take } = resolvePagination(filters, 10)

    const where: Prisma.DocumentWhereInput =
      scope === "job-description"
        ? companyJobDescription
        : {
            isCompanyDoc: true,
            adminOnly: scope === "admin",
            ...(category && { category: category as DocumentCategory }),
            ...(category === EMPLOYEE_DOCUMENT_CATEGORY &&
              isEmployeeDocType(filters.docType) && { docType: filters.docType }),
          }

    const [documents, total] = await Promise.all([
      db.document.findMany({ where, orderBy: { createdAt: "desc" }, skip, take }),
      db.document.count({ where }),
    ])

    const uploaderIds = [...new Set(documents.map((d) => d.uploadedById))]
    const uploaders = await db.employee.findMany({
      where: { id: { in: uploaderIds } },
      select: { id: true, firstName: true, lastName: true },
    })
    const uploaderMap = new Map(uploaders.map((u) => [u.id, `${u.firstName} ${u.lastName}`]))

    const enriched = documents.map((doc) => ({
      ...doc,
      uploaderName: uploaderMap.get(doc.uploadedById) ?? "Unknown",
    }))

    return ok(
      serialize({
        data: enriched,
        pagination: paginationMeta(total, page, limit),
      }),
    )
  })
}

export async function uploadDocument(formData: FormData): Promise<ActionResult<unknown>> {
  return runAction(async () => {
    const adminOnly = formData.get("adminOnly") === "1"
    const isJobDescription =
      formData.get("category") === companyJobDescription.category && !formData.get("employeeId")
    const session = adminOnly || isJobDescription
      ? await requireAnyRole([...ADMIN_DOCUMENT_ROLES])
      : await requirePermission(PERMISSIONS.DOCUMENT_WRITE)

    const file = formData.get("file") as File | null
    if (!file) return fail("No file provided")
    if (file.size > MAX_FILE_SIZE)
      return fail(`File size exceeds the ${MAX_FILE_SIZE / (1024 * 1024)}MB limit`)

    const rawMeta = {
      title: formData.get("title") as string,
      description: (formData.get("description") as string) || undefined,
      category: (formData.get("category") as string) || "OTHER",
      docType: (formData.get("docType") as string) || undefined,
      employeeId: (formData.get("employeeId") as string) || undefined,
      expiresAt: (formData.get("expiresAt") as string) || undefined,
    }
    const metaResult = uploadDocumentSchema.safeParse(rawMeta)
    if (!metaResult.success) return fail("Invalid metadata", metaResult.error.flatten())
    const meta = metaResult.data

    const isEmployeeDoc = meta.category === EMPLOYEE_DOCUMENT_CATEGORY
    const buffer = Buffer.from(await file.arrayBuffer())
    if (isEmployeeDoc) {
      // Employee papers are Admin Documents only, and each kind takes only its own formats -
      // checked against the file's first bytes, not just its name or reported type.
      if (!adminOnly || meta.employeeId)
        return fail("Employee documents can only be uploaded in HR Documents")
      const problem = employeeDocFileProblem(meta.docType ?? "", {
        name: file.name,
        type: file.type,
        head: buffer.subarray(0, EMPLOYEE_DOC_HEAD_BYTES),
      })
      if (problem) return fail(problem, undefined, 422)
    } else if (!ALLOWED_FILE_TYPES.includes(file.type)) {
      return fail(`File type '${file.type}' is not allowed`)
    }

    const id = crypto.randomUUID()
    const objectKey = getObjectKey(`documents/${meta.employeeId || "company"}`, file.name, id)
    // A browser that reports no type: store the one the content check proved.
    const contentType = file.type || (isEmployeeDoc ? contentTypeOf(file.name) : file.type)
    await uploadFile(objectKey, buffer, contentType, file.size)

    const isCompanyDoc = !meta.employeeId
    const document = await db.document.create({
      data: {
        id,
        title: meta.title,
        description: meta.description,
        category: meta.category as DocumentCategory,
        fileName: file.name,
        fileSize: file.size,
        mimeType: contentType,
        objectKey,
        employeeId: meta.employeeId ?? null,
        uploadedById: session.user.id,
        isCompanyDoc,
        // Only a company-wide document can be admin-only; a locker document has its own rules.
        adminOnly: (adminOnly || isJobDescription) && isCompanyDoc,
        docType: isEmployeeDoc ? (meta.docType ?? null) : null,
        expiresAt: meta.expiresAt ? new Date(meta.expiresAt) : null,
      },
    })

    const auditMeta = await getAuditMeta()
    await createAuditLog(session, {
      action: "document.upload",
      module: "document",
      entityType: "Document",
      entityId: document.id,
      changes: {
        title: document.title,
        category: document.category,
        docType: document.docType,
        fileName: document.fileName,
        fileSize: document.fileSize,
        employeeId: document.employeeId,
        isCompanyDoc: document.isCompanyDoc,
        adminOnly: document.adminOnly,
      },
      ...auditMeta,
    })

    return ok(serialize({ data: document }))
  })
}

export async function getDocumentUrl(
  id: string,
  opts?: { download?: boolean },
): Promise<ActionResult<unknown>> {
  return runAction(async () => {
    const session = await requireSession()

    const document = await db.document.findUnique({ where: { id } })
    if (!document) return fail("Document not found")

    const isJobDescription = isCompanyJobDescription(document)
    if (document.adminOnly && !isJobDescription) {
      if (!canManageHrDocuments(session.user.roles)) return fail("Forbidden")
    } else if (document.employeeId !== null) {
      // Only the owner or HR (employee:read); document:read is held by every employee.
      const canReadAny = hasPermission(session, PERMISSIONS.EMPLOYEE_READ)
      const isOwner = session.user.id === document.employeeId
      if (!canReadAny && !isOwner) return fail("Forbidden")
    } else if (!isJobDescription && !hasPermission(session, PERMISSIONS.DOCUMENT_READ)) {
      // Company-wide document (no employee): the general document:read is fine.
      return fail("Forbidden")
    }

    const url = await getSignedUrl(
      document.objectKey,
      900,
      opts?.download ? { downloadFileName: document.fileName } : undefined,
    )
    return ok(serialize({ data: { url, document } }))
  })
}

export async function deleteDocument(
  id: string,
): Promise<ActionResult<{ data: { success: true } }>> {
  return runAction(async () => {
    const session = await requireSession()

    const document = await db.document.findUnique({ where: { id } })
    if (!document) return fail("Document not found")
    const allowed = document.adminOnly || isCompanyJobDescription(document)
      ? canManageHrDocuments(session.user.roles)
      : hasPermission(session, PERMISSIONS.DOCUMENT_DELETE)
    if (!allowed) return fail("Forbidden")

    await deleteFile(document.objectKey)
    await db.document.delete({ where: { id } })

    const auditMeta = await getAuditMeta()
    await createAuditLog(session, {
      action: "document.delete",
      module: "document",
      entityType: "Document",
      entityId: id,
      changes: {
        title: document.title,
        fileName: document.fileName,
        category: document.category,
        employeeId: document.employeeId,
        adminOnly: document.adminOnly,
      },
      ...auditMeta,
    })

    return ok({ data: { success: true } as const })
  })
}
