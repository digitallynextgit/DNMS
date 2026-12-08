"use client"

import { useState } from "react"
import { FileLock2, FileText, Upload } from "lucide-react"

import { TabsBar } from "@/components/shared/tabs-bar"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Tabs, TabsContent } from "@/components/ui/tabs"
import { DocumentList } from "./document-list"
import { DocumentUploadDialog } from "./document-upload-dialog"
import type { EmployeeDocumentScope } from "../types"

interface ProfileDocumentsProps {
  employeeId: string
  canUpload: boolean
  canDelete: boolean
  canManageHr: boolean
  isOwnProfile?: boolean
}

const DOCUMENT_TABS = [
  { value: "employee", label: "Employee Documents", icon: FileText },
  { value: "hr", label: "HR Documents", icon: FileLock2 },
] as const

export function ProfileDocuments({
  employeeId,
  canUpload,
  canDelete,
  canManageHr,
  isOwnProfile,
}: ProfileDocumentsProps) {
  const employeeDocuments = (
    <EmployeeDocumentSection
      employeeId={employeeId}
      scope="employee"
      canUpload={canUpload || canManageHr}
      canDelete={canDelete}
      primaryUpload={isOwnProfile}
    />
  )

  if (!canManageHr) return employeeDocuments

  return (
    <Tabs defaultValue="employee">
      <TabsBar items={DOCUMENT_TABS} variant="underline" />
      <TabsContent value="employee">{employeeDocuments}</TabsContent>
      <TabsContent value="hr">
        <EmployeeDocumentSection employeeId={employeeId} scope="hr" canUpload canDelete />
      </TabsContent>
    </Tabs>
  )
}

function EmployeeDocumentSection({
  employeeId,
  scope,
  canUpload,
  canDelete,
  primaryUpload,
}: {
  employeeId: string
  scope: EmployeeDocumentScope
  canUpload: boolean
  canDelete: boolean
  primaryUpload?: boolean
}) {
  const [uploadOpen, setUploadOpen] = useState(false)
  const openUpload = () => setUploadOpen(true)
  const hrOnly = scope === "hr"
  const Icon = hrOnly ? FileLock2 : FileText

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Icon className="size-4" />
            {hrOnly ? "HR Documents" : "Employee Documents"}
          </CardTitle>
          {canUpload && (
            <Button variant={primaryUpload ? "default" : "outline"} onClick={openUpload}>
              <Upload className="mr-1.5 size-3.5" />
              {hrOnly ? "Upload HR Document" : "Upload Document"}
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent>
        <DocumentList
          employeeId={employeeId}
          employeeScope={scope}
          canUpload={canUpload}
          canDelete={canDelete}
          onUploadClick={openUpload}
        />
      </CardContent>
      {canUpload && uploadOpen && (
        <DocumentUploadDialog
          open
          onOpenChange={setUploadOpen}
          employeeId={employeeId}
          hrOnly={hrOnly}
        />
      )}
    </Card>
  )
}
