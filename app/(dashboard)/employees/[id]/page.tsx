"use client"

import { use, useState } from "react"
import {
  Mail,
  Phone,
  Building2,
  Briefcase,
  Users,
  FileText,
  ShieldCheck,
  History,
  CalendarDays,
  Wallet,
  Upload,
  Pencil,
  CalendarCheck,
  ClipboardCheck,
  ListChecks,
  ClipboardList,
  Calculator,
} from "lucide-react"
import { Link } from "@/components/tenant-link"
import { MyCostPanel, useMyCost } from "@/features/cost"
import { EmployeeLeaveTab } from "@/features/employees"
import { EmployeeSalaryTab } from "@/features/employees"
import { EmployeeTaskAccess } from "@/features/employees"
// Direct import, not the projects barrel, which would pull every project component into this bundle.
import { EmployeeWorkView } from "@/features/projects/components/employee-work"
import { DocumentList } from "@/features/documents"
import { JoineeScorecard, WeeklyReview } from "@/features/joinee-scorecard"
import { QuizScorecard } from "@/features/quiz-scorecard"
import { DocumentUploadDialog } from "@/features/documents"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Tabs, TabsContent } from "@/components/ui/tabs"
import { TabsBar } from "@/components/shared/tabs-bar"
import { AvatarDisplay } from "@/components/shared/avatar-display"
import { EmptyState } from "@/components/shared/empty-state"
import { PageHeader } from "@/components/shared/page-header"
import { EmployeeAdminActions } from "@/features/employees"
import { ManageRolesDialog } from "@/features/employees"
import {
  EditPersonalInfo,
  EditEmploymentDetails,
  EditAddress,
  EditEmergencyContact,
} from "@/features/employees"
import { Skeleton } from "@/components/ui/skeleton"
import { InfoRow, SectionHeader } from "@/components/shared/info-row"
import { StatusBadge } from "@/components/shared/status-badge"
import { useEmployee } from "@/features/employees"
import { usePermissions } from "@/features/admin/hooks/use-permissions"
import { getProbationStatus } from "@/features/employees"
import { formatDate } from "@/lib/utils"
import {
  EMPLOYEE_STATUS_COLORS,
  EMPLOYEE_STATUS_LABELS,
  EMPLOYMENT_TYPE_LABELS,
  PERMISSIONS,
  PROBATION_BADGE,
} from "@/lib/constants"

/** Mirrors the real profile layout, so opening a profile never blanks the screen. */
function ProfileSkeleton() {
  return (
    <div className="space-y-6">
      <PageHeader
        backHref="/employees/employee-directory"
        backLabel="Back to Employees"
        leading={<Skeleton className="h-12 w-12 shrink-0 rounded-sm" />}
        title={<Skeleton className="h-6 w-48" />}
        description={<Skeleton className="h-4 w-64" />}
      />
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardContent className="space-y-4 p-5">
            <Skeleton className="h-4 w-32" />
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="flex items-center justify-between gap-4">
                <Skeleton className="h-3.5 w-28" />
                <Skeleton className="h-3.5 w-40" />
              </div>
            ))}
          </CardContent>
        </Card>
        <Card>
          <CardContent className="space-y-4 p-5">
            <Skeleton className="h-4 w-24" />
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="space-y-1.5">
                <Skeleton className="h-3 w-20" />
                <Skeleton className="h-4 w-32" />
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

export default function EmployeeProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const { data, isLoading, error } = useEmployee(id)
  const { can, userId } = usePermissions()
  const [uploadOpen, setUploadOpen] = useState(false)
  // Their own page only: what they cost each project, once HR has added a salary structure.
  const isSelf = !!userId && userId === id
  const { data: myCost } = useMyCost(undefined, isSelf)
  const showCost = isSelf && !!myCost?.hasSalary

  if (isLoading) return <ProfileSkeleton />

  if (error || !data?.data) {
    return (
      <EmptyState
        title="Employee not found."
        action={{ label: "Back to Employees", href: "/employees/employee-directory" }}
      />
    )
  }

  const emp = data.data
  const fullName = `${emp.firstName} ${emp.lastName}`
  const statusLabel = EMPLOYEE_STATUS_LABELS[emp.status] ?? emp.status
  const probation = getProbationStatus(emp)
  const canUploadDocs = can(PERMISSIONS.DOCUMENT_WRITE)
  const canDeleteDocs = can(PERMISSIONS.DOCUMENT_DELETE)
  const canEdit = can(PERMISSIONS.EMPLOYEE_WRITE)
  const canSeeScorecard = can(PERMISSIONS.ONBOARDING_READ) || can(PERMISSIONS.ONBOARDING_WRITE)
  // HR, and the reporting manager who fills it in.
  const canSeeWeeklyReview = canSeeScorecard || (!!userId && emp.manager?.id === userId)

  const ca = (emp.currentAddress ?? {}) as Record<string, string>
  const pa = (emp.permanentAddress ?? {}) as Record<string, string>
  const ec = (emp.emergencyContact ?? {}) as Record<string, string>

  return (
    <div className="space-y-6">
      {/* Mirrors /profile, so viewing a colleague and yourself look like the same page. */}
      <PageHeader
        backHref="/employees/employee-directory"
        backLabel="Back to Employees"
        title="Employee Profile"
        description="View and manage this employee's profile"
        actions={
          (can(PERMISSIONS.EMPLOYEE_WRITE) || userId === emp.id) && (
            <div className="flex flex-wrap items-center gap-2">
              {canEdit && (
                <Button className="gap-1.5" asChild variant="outline">
                  <Link href={`/employees/${emp.id}/edit`}>
                    <Pencil className="h-3.5 w-3.5" /> Edit full profile
                  </Link>
                </Button>
              )}
              <EmployeeAdminActions
                employeeId={emp.id}
                status={emp.status}
                hasPhoto={!!emp.profilePhoto}
                profilePhoto={emp.profilePhoto}
              />
            </div>
          )
        }
      />

      <Card>
        <CardContent className="pt-6 pb-6">
          <div className="flex flex-col items-start gap-6 sm:flex-row">
            <AvatarDisplay
              src={emp.profilePhoto}
              firstName={emp.firstName}
              lastName={emp.lastName}
              size="2xl"
              className="shrink-0"
            />

            <div className="min-w-0 flex-1">
              <h2 className="text-2xl font-bold tracking-tight">{fullName}</h2>

              <div className="text-muted-foreground mt-1 flex flex-wrap items-center gap-2 text-sm">
                {emp.designation?.title && (
                  <span className="flex items-center gap-1">
                    <Briefcase className="h-3.5 w-3.5" />
                    {emp.designation.title}
                  </span>
                )}
                {emp.department?.name && (
                  <span className="flex items-center gap-1">
                    <Building2 className="h-3.5 w-3.5" />
                    {emp.department.name}
                  </span>
                )}
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Badge variant="outline" className="font-mono text-xs">
                  {emp.employeeNo}
                </Badge>
                <StatusBadge
                  status={emp.status}
                  colorMap={EMPLOYEE_STATUS_COLORS}
                  labelMap={EMPLOYEE_STATUS_LABELS}
                />
                {probation.onProbation && (
                  <StatusBadge
                    status="Probation"
                    label={`On Probation${
                      probation.endDate
                        ? ` · until ${formatDate(probation.endDate.toISOString())}`
                        : ""
                    }`}
                    colorMap={{ Probation: PROBATION_BADGE }}
                  />
                )}
              </div>

              <div className="text-muted-foreground mt-3 flex flex-wrap items-center gap-4 text-sm">
                <a
                  href={`mailto:${emp.email}`}
                  className="hover:text-foreground flex items-center gap-1.5 transition-colors"
                >
                  <Mail className="h-3.5 w-3.5 shrink-0" />
                  {emp.email}
                </a>
                {emp.phone && (
                  <a
                    href={`tel:${emp.phone}`}
                    className="hover:text-foreground flex items-center gap-1.5 transition-colors"
                  >
                    <Phone className="h-3.5 w-3.5 shrink-0" />
                    {emp.phone}
                  </a>
                )}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      <Tabs defaultValue="info">
        <TabsBar
          items={[
            { value: "info", label: "Info", icon: Users },
            // Their services, calendars and projects; the API limits it to HR/admin and their managers.
            { value: "work", label: "Work", icon: ClipboardList },
            { value: "documents", label: "Documents", icon: FileText },
            { value: "leave", label: "Leave", icon: CalendarDays },
            { value: "salary", label: "Salary", icon: Wallet },
            { value: "roles", label: "Roles", icon: ShieldCheck },
            // HR only: the API behind it is employee:write.
            canEdit && { value: "access", label: "Task Access", icon: History },
            // Onboarding HR: the scorecard reads on onboarding:read, edits on :write.
            canSeeScorecard && {
              value: "scorecard",
              label: "15-Day Scorecard",
              icon: ClipboardCheck,
            },
            // Right of the 15-day card: the recurring quiz, for everyone rather than new joinees.
            canSeeScorecard && {
              value: "quiz",
              label: "Quiz Scorecard",
              icon: ListChecks,
            },
            canSeeWeeklyReview && {
              value: "weekly-review",
              label: "Weekly Review",
              icon: CalendarCheck,
            },
            showCost && { value: "project-cost", label: "Project cost", icon: Calculator },
          ]}
        />

        <TabsContent value="info" className="space-y-6">
          <Card>
            <CardContent className="pt-6">
              <SectionHeader action={canEdit && <EditPersonalInfo emp={emp} />}>
                Personal Information
              </SectionHeader>
              <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
                <InfoRow label="First Name" value={emp.firstName} />
                <InfoRow label="Last Name" value={emp.lastName} />
                <InfoRow label="Work Email" value={emp.email} />
                <InfoRow label="Personal Email" value={emp.personalEmail} />
                <InfoRow label="Work Phone" value={emp.phone} />
                <InfoRow label="Personal Phone" value={emp.personalPhone} />
                <InfoRow label="Date of Birth" value={formatDate(emp.dateOfBirth)} />
                <InfoRow label="Gender" value={emp.gender ?? undefined} />
                <InfoRow label="Nationality" value={emp.nationality} />
                <InfoRow label="Blood Group" value={emp.bloodGroup} />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="pt-6">
              <SectionHeader action={canEdit && <EditEmploymentDetails emp={emp} />}>
                Employment Details
              </SectionHeader>
              <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
                <InfoRow label="Employee No" value={emp.employeeNo} />
                <InfoRow label="Department" value={emp.department?.name} />
                <InfoRow label="Designation" value={emp.designation?.title} />
                <InfoRow label="Job Role" value={emp.jobRole?.name} />
                <InfoRow
                  label="Employment Type"
                  value={EMPLOYMENT_TYPE_LABELS[emp.employmentType] ?? emp.employmentType}
                />
                <InfoRow label="Status" value={statusLabel} />
                <InfoRow label="Work Location" value={emp.workLocation} />
                <InfoRow label="Device ID" value={emp.deviceId} />
                <InfoRow label="Date of Joining" value={formatDate(emp.dateOfJoining)} />
                <InfoRow
                  label="Probation End"
                  value={
                    probation.endDate ? formatDate(probation.endDate.toISOString()) : undefined
                  }
                />
                <InfoRow
                  label="Manager"
                  value={
                    emp.manager ? `${emp.manager.firstName} ${emp.manager.lastName}` : undefined
                  }
                />
                <InfoRow
                  label="Dotted manager"
                  value={
                    emp.dottedManager
                      ? `${emp.dottedManager.firstName} ${emp.dottedManager.lastName}`
                      : undefined
                  }
                />
                <InfoRow label="Subordinates" value={String(emp._count?.subordinates ?? 0)} />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="pt-6">
              <SectionHeader action={canEdit && <EditAddress emp={emp} />}>Address</SectionHeader>
              {ca.line1 || pa.line1 ? (
                <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
                  <div className="space-y-0.5">
                    <p className="text-muted-foreground text-xs tracking-wide uppercase">
                      Current Address
                    </p>
                    <p className="text-sm font-medium">
                      {[ca.line1, ca.line2, ca.city, ca.state, ca.zip].filter(Boolean).join(", ") ||
                        "-"}
                    </p>
                  </div>
                  <div className="space-y-0.5">
                    <p className="text-muted-foreground text-xs tracking-wide uppercase">
                      Permanent Address
                    </p>
                    <p className="text-sm font-medium">
                      {[pa.line1, pa.line2, pa.city, pa.state, pa.zip].filter(Boolean).join(", ") ||
                        "-"}
                    </p>
                  </div>
                </div>
              ) : (
                <p className="text-muted-foreground text-sm">No address on file.</p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardContent className="pt-6">
              <SectionHeader action={canEdit && <EditEmergencyContact emp={emp} />}>
                Emergency Contact
              </SectionHeader>
              {ec.name ? (
                <div className="grid grid-cols-1 gap-6 sm:grid-cols-3">
                  <InfoRow label="Name" value={ec.name} />
                  <InfoRow label="Relation" value={ec.relation} />
                  <InfoRow label="Phone" value={ec.phone} />
                </div>
              ) : (
                <p className="text-muted-foreground text-sm">No emergency contact on file.</p>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="documents">
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle className="flex items-center gap-2 text-base">
                  <FileText className="h-4 w-4" />
                  Documents
                </CardTitle>
                {canUploadDocs && (
                  <Button variant="outline" onClick={() => setUploadOpen(true)}>
                    <Upload className="mr-2 h-3.5 w-3.5" />
                    Upload
                  </Button>
                )}
              </div>
            </CardHeader>
            <CardContent>
              <DocumentList
                employeeId={emp.id}
                canUpload={canUploadDocs}
                canDelete={canDeleteDocs}
                onUploadClick={() => setUploadOpen(true)}
              />
            </CardContent>
          </Card>
          <DocumentUploadDialog
            open={uploadOpen}
            onOpenChange={setUploadOpen}
            employeeId={emp.id}
          />
        </TabsContent>

        <TabsContent value="work">
          <EmployeeWorkView employeeId={emp.id} />
        </TabsContent>

        <TabsContent value="leave">
          <EmployeeLeaveTab employeeId={emp.id} />
        </TabsContent>

        <TabsContent value="salary">
          <EmployeeSalaryTab employeeId={emp.id} />
        </TabsContent>

        <TabsContent value="roles">
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle className="flex items-center gap-2 text-base">
                  <ShieldCheck className="h-4 w-4" />
                  Assigned Roles
                </CardTitle>
                {can(PERMISSIONS.ROLE_WRITE) && (
                  <ManageRolesDialog
                    employeeId={emp.id}
                    employeeName={`${emp.firstName} ${emp.lastName}`}
                    currentRoleIds={(emp.employeeRoles ?? []).map((er) => er.role.id)}
                  />
                )}
              </div>
            </CardHeader>
            <CardContent>
              {emp.employeeRoles && emp.employeeRoles.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {emp.employeeRoles.map((er) => (
                    <Badge key={er.id} variant="secondary" className="px-3 py-1 text-sm">
                      {er.role.displayName}
                    </Badge>
                  ))}
                </div>
              ) : (
                <p className="text-muted-foreground text-sm">No roles assigned.</p>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {canEdit && (
          <TabsContent value="access">
            <EmployeeTaskAccess employeeId={emp.id} employeeName={fullName} />
          </TabsContent>
        )}

        {canSeeScorecard && (
          <TabsContent value="scorecard">
            <JoineeScorecard employeeId={emp.id} />
          </TabsContent>
        )}
        {canSeeScorecard && (
          <TabsContent value="quiz">
            <QuizScorecard employeeId={emp.id} />
          </TabsContent>
        )}
        {canSeeWeeklyReview && (
          <TabsContent value="weekly-review">
            <WeeklyReview employeeId={emp.id} />
          </TabsContent>
        )}
        {showCost && (
          <TabsContent value="project-cost">
            <MyCostPanel />
          </TabsContent>
        )}
      </Tabs>
    </div>
  )
}
