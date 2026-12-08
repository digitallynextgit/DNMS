import "server-only"

import { db } from "@/server/db"
import { canAccessEmployee, canManageHrDocuments, hasPermission } from "@/lib/permissions"
import { isB2Configured, uploadFile, getObjectKey, getSignedUrl, deleteFile } from "@/lib/storage"
import { ADMIN_DOCUMENT_ROLES, PERMISSIONS, ALLOWED_FILE_TYPES, MAX_FILE_SIZE } from "@/lib/constants"
import { createAuditLog } from "@/lib/audit"
import type { DocumentCategory } from "@prisma/client"
import { requireAnyRole, requireSession, getAuditMeta } from "@/server/action-guard"
import { ok, fail, runAction, serialize, type ActionResult } from "@/server/action-result"
import type { EmployeeDocumentScope } from "../types"

export async function getEmployeeDocuments(
  employeeId: string,
  scope: EmployeeDocumentScope = "employee",
): Promise<ActionResult<unknown>> {
  return runAction(async () => {
    const hrOnly = scope === "hr"
    if (hrOnly) {
      await requireAnyRole([...ADMIN_DOCUMENT_ROLES])
    } else {
      const session = await requireSession()
      if (!canManageHrDocuments(session.user.roles) && !canAccessEmployee(session, employeeId)) {
        return fail("Forbidden")
      }
    }

    const documents = await db.employeeDocument.findMany({
      where: { employeeId, hrOnly },
      orderBy: { createdAt: "desc" },
    })
    return ok(serialize({ data: documents }))
  })
}

export async function uploadEmployeeDocument(
  employeeId: string,
  formData: FormData,
): Promise<ActionResult<unknown>> {
  return runAction(async () => {
    const session = await requireSession()
    const hrOnly = formData.get("hrOnly") === "1"
    const canManageHr = canManageHrDocuments(session.user.roles)
    const allowed = hrOnly
      ? canManageHr
      : canManageHr || hasPermission(session, PERMISSIONS.DOCUMENT_WRITE) || session.user.id === employeeId
    if (!allowed) return fail("Forbidden", undefined, 403)

    if (!(await isB2Configured()))
      return fail("Backblaze B2 storage is not configured. Set it in Admin → Integrations.")

    const employee = await db.employee.findUnique({
      where: { id: employeeId },
      select: { id: true },
    })
    if (!employee) return fail("Employee not found")

    const file = formData.get("file") as File | null
    if (!file) return fail("No file provided")
    if (file.size > MAX_FILE_SIZE)
      return fail(`File size exceeds the ${MAX_FILE_SIZE / (1024 * 1024)}MB limit`)
    if (!ALLOWED_FILE_TYPES.includes(file.type))
      return fail(`File type '${file.type}' is not allowed`)

    const title = (formData.get("title") as string)?.trim()
    if (!title) return fail("Title is required")

    const category = ((formData.get("category") as string) ?? "OTHER") as DocumentCategory
    // Employee papers filed by HR live in Admin Documents, not in a person's locker.
    if (category === "EMPLOYEE_DOCUMENT")
      return fail("Employee documents can only be uploaded in HR Documents")
    const expiresAtRaw = formData.get("expiresAt") as string | null

    const docId = crypto.randomUUID()
    const objectKey = getObjectKey(`employee-documents/${employeeId}`, file.name, docId)
    const buffer = Buffer.from(await file.arrayBuffer())
    await uploadFile(objectKey, buffer, file.type)

    const document = await db.employeeDocument.create({
      data: {
        id: docId,
        employeeId,
        title,
        category,
        hrOnly,
        fileName: file.name,
        fileSize: file.size,
        mimeType: file.type,
        objectKey,
        uploadedById: session.user.id,
        expiresAt: expiresAtRaw ? new Date(expiresAtRaw) : null,
      },
    }).catch(async (error: unknown) => {
      await deleteFile(objectKey).catch(() => {
        console.error("[employee-document] Unable to remove file after a failed upload")
      })
      throw error
    })

    const meta = await getAuditMeta()
    await createAuditLog(session, {
      action: "employee_document.upload",
      module: "document",
      entityType: "EmployeeDocument",
      entityId: document.id,
      changes: hrOnly
        ? { employeeId, hrOnly }
        : { employeeId, title, category, fileName: file.name, fileSize: file.size },
      ...meta,
    })

    return ok(serialize({ data: document }))
  })
}

export async function getEmployeeDocumentUrl(
  employeeId: string,
  docId: string,
  opts?: { download?: boolean },
): Promise<ActionResult<unknown>> {
  return runAction(async () => {
    const session = await requireSession()
    const canManageHr = canManageHrDocuments(session.user.roles)
    if (!canManageHr && !canAccessEmployee(session, employeeId)) {
      return fail("Forbidden", undefined, 403)
    }
    const document = await db.employeeDocument.findFirst({
      where: { id: docId, employeeId, ...(canManageHr ? {} : { hrOnly: false }) },
    })
    if (!document) return fail("Document not found")

    // Files are private; return a short-lived presigned URL (forced download if requested).
    const url = await getSignedUrl(
      document.objectKey,
      3600,
      opts?.download ? { downloadFileName: document.fileName } : undefined,
    )
    return ok(serialize({ data: { ...document, url } }))
  })
}

export async function deleteEmployeeDocument(
  employeeId: string,
  docId: string,
): Promise<ActionResult<{ data: { id: string } }>> {
  return runAction(async () => {
    const session = await requireSession()
    const canManageHr = canManageHrDocuments(session.user.roles)
    const canDelete = hasPermission(session, PERMISSIONS.DOCUMENT_DELETE)
    if (!canManageHr && !canDelete) return fail("Forbidden", undefined, 403)

    const document = await db.employeeDocument.findFirst({
      where: { id: docId, employeeId, ...(canManageHr ? {} : { hrOnly: false }) },
    })
    if (!document) return fail("Document not found")
    if (!document.hrOnly && !canDelete) return fail("Forbidden", undefined, 403)

    // Best-effort storage delete; never block the DB cleanup if it fails.
    if (await isB2Configured()) {
      await deleteFile(document.objectKey).catch((err) =>
        console.error("[employee-document] B2 delete failed:", err),
      )
    }
    await db.employeeDocument.delete({ where: { id: docId } })

    const meta = await getAuditMeta()
    await createAuditLog(session, {
      action: "employee_document.delete",
      module: "document",
      entityType: "EmployeeDocument",
      entityId: docId,
      changes: document.hrOnly
        ? { employeeId, hrOnly: true }
        : { employeeId, title: document.title, fileName: document.fileName },
      ...meta,
    })
    return ok({ data: { id: docId } })
  })
}
