"use client"

import { useState, useEffect } from "react"
import { useQuery, useMutation, useQueryClient, keepPreviousData } from "@tanstack/react-query"
import { toast } from "sonner"
import { useDebounce } from "@/hooks/use-debounce"
import { apiFetch } from "@/lib/api-fetch"
import { mutationWithToast } from "@/lib/query/mutation-with-toast"
import { flattenDepartmentTree } from "../lib/department-tree"
import type { PersonOption } from "../server/people-options.queries"

export type { PersonOption }

export interface EmployeeCodeItem {
  id: string
  firstName: string
  lastName: string
  employeeNo: string
  profilePhoto: string | null
}

export interface EmployeeListItem {
  id: string
  employeeNo: string
  deviceId: string | null
  firstName: string
  lastName: string
  email: string
  phone: string | null
  personalEmail: string | null
  personalPhone: string | null
  dateOfBirth: string | null
  gender: string | null
  nationality: string | null
  bloodGroup: string | null
  profilePhoto: string | null
  status: string
  employmentType: string
  dateOfJoining: string | null
  probationEndDate: string | null
  onProbation: boolean
  probationMonths: number
  workLocation: string | null
  isActive: boolean
  createdAt: string
  department: { id: string; name: string } | null
  designation: { id: string; title: string; code?: string | null; level?: number } | null
  jobRole: { id: string; name: string } | null
  manager: { id: string; firstName: string; lastName: string; employeeNo?: string | null } | null
  /** Shares every manager power with the reporting manager. */
  dottedManager?: {
    id: string
    firstName: string
    lastName: string
    employeeNo?: string | null
  } | null
  /** Live projects they run as primary / secondary account manager (directory list only). */
  ownedProjects?: ProjectLabel[]
  secondaryAmProjects?: ProjectLabel[]
  /** What they do on live projects: teams they are on or lead, services they own. */
  projectTeamMemberships?: { team: { name: string; project: ProjectLabel } }[]
  managedTeams?: { name: string; project: ProjectLabel }[]
  ownedProjectServices?: { service: string; project: ProjectLabel }[]
  secondaryServiceOwnerships?: { service: string; project: ProjectLabel }[]
}

export interface ProjectLabel {
  id: string
  name: string
  shortName: string | null
  slug: string | null
}

export interface EmployeeDetail extends EmployeeListItem {
  currentAddress: Record<string, string> | null
  permanentAddress: Record<string, string> | null
  emergencyContact: Record<string, string> | null
  hasGmailAppPassword?: boolean
  _count: { subordinates: number; documents: number }
  employeeRoles: Array<{
    id: string
    role: { id: string; name: string; displayName: string }
  }>
  department: { id: string; name: string; code: string } | null
  designation: { id: string; title: string; level: number } | null
  manager: {
    id: string
    firstName: string
    lastName: string
    email: string
    profilePhoto: string | null
    employeeNo?: string | null
  } | null
  dottedManager?: {
    id: string
    firstName: string
    lastName: string
    email: string
    profilePhoto: string | null
    employeeNo?: string | null
  } | null
}

export interface Department {
  id: string
  name: string
  parentId: string | null
  headId: string | null
}

export interface Designation {
  id: string
  title: string
  level: number
}

export interface EmployeeFilters {
  search?: string
  departmentId?: string
  designationId?: string
  status?: string
  employmentType?: string
  excludeEmploymentType?: string
  page?: number
  limit?: number
}

interface PaginatedResponse<T> {
  data: T[]
  pagination: {
    total: number
    page: number
    limit: number
    totalPages: number
  }
}

async function fetchEmployees(
  filters: EmployeeFilters,
): Promise<PaginatedResponse<EmployeeListItem>> {
  const qs = new URLSearchParams()
  if (filters.search) qs.set("search", filters.search)
  if (filters.departmentId) qs.set("departmentId", filters.departmentId)
  if (filters.designationId) qs.set("designationId", filters.designationId)
  if (filters.status) qs.set("status", filters.status)
  if (filters.employmentType) qs.set("employmentType", filters.employmentType)
  if (filters.excludeEmploymentType) qs.set("excludeEmploymentType", filters.excludeEmploymentType)
  if (filters.page !== undefined) qs.set("page", String(filters.page))
  if (filters.limit !== undefined) qs.set("limit", String(filters.limit))
  const query = qs.toString()
  return (
    await apiFetch<{ data: PaginatedResponse<EmployeeListItem> }>(
      `/api/employees${query ? `?${query}` : ""}`,
    )
  ).data as PaginatedResponse<EmployeeListItem>
}

export interface PeopleOptionsFilters {
  search?: string
  limit?: number
}

async function fetchPeopleOptions(filters: PeopleOptionsFilters): Promise<PersonOption[]> {
  const qs = new URLSearchParams()
  if (filters.search) qs.set("search", filters.search)
  if (filters.limit !== undefined) qs.set("limit", String(filters.limit))
  const query = qs.toString()
  return (
    await apiFetch<{ data: PersonOption[] }>(`/api/people/options${query ? `?${query}` : ""}`)
  ).data
}

async function fetchEmployee(id: string): Promise<{ data: EmployeeDetail }> {
  return (await apiFetch<{ data: { data: EmployeeDetail } }>(`/api/employees/${id}`)).data as {
    data: EmployeeDetail
  }
}

async function createEmployee(body: Record<string, unknown>): Promise<{ data: EmployeeListItem }> {
  return (
    await apiFetch<{ data: { data: EmployeeListItem } }>("/api/employees", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })
  ).data as { data: EmployeeListItem }
}

async function updateEmployee({
  id,
  body,
}: {
  id: string
  body: Record<string, unknown>
}): Promise<{ data: EmployeeListItem }> {
  return (
    await apiFetch<{ data: { data: EmployeeListItem } }>(`/api/employees/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })
  ).data as { data: EmployeeListItem }
}

async function deleteEmployee(id: string): Promise<{ message: string }> {
  return (
    await apiFetch<{ data: { message: string } }>(`/api/employees/${id}/deactivate`, {
      method: "POST",
    })
  ).data
}

async function activateEmployee(id: string): Promise<{ message: string }> {
  await apiFetch<{ data: unknown }>(`/api/employees/${id}/activate`, { method: "POST" })
  return { message: "Employee reactivated" }
}

async function hardDeleteEmployee(id: string): Promise<{ message: string }> {
  return (
    await apiFetch<{ data: { message: string } }>(`/api/employees/${id}`, { method: "DELETE" })
  ).data
}

async function fetchOrgChart(): Promise<{ data: import("@/types").OrgNode[] }> {
  return (
    await apiFetch<{ data: { data: import("@/types").OrgNode[] } }>("/api/employees/org-chart")
  ).data
}

async function fetchDepartments(): Promise<{ data: Department[] }> {
  return { data: (await apiFetch<{ data: Department[] }>("/api/departments")).data }
}

async function fetchDesignations(): Promise<{ data: Designation[] }> {
  return { data: (await apiFetch<{ data: Designation[] }>("/api/designations")).data }
}

/** `enabled: false` skips the fetch until needed (e.g. a closed dialog) - the endpoint needs
 *  employee:read, so an eager fetch is a 403 for non-HR project owners. */
export function useEmployees(filters: EmployeeFilters = {}, opts?: { enabled?: boolean }) {
  return useQuery({
    queryKey: ["employees", filters],
    queryFn: () => fetchEmployees(filters),
    staleTime: 30_000,
    enabled: opts?.enabled ?? true,
    // Keep the previous page on screen while the next one loads.
    placeholderData: keepPreviousData,
  })
}

/** Active colleagues for the project, client, campaign and lead pickers. Unlike useEmployees it
 *  needs no employee:read - project:write, project:view_all or client:write will do. */
export function usePeopleOptions(filters: PeopleOptionsFilters = {}, opts?: { enabled?: boolean }) {
  return useQuery({
    queryKey: ["people-options", filters],
    queryFn: () => fetchPeopleOptions(filters),
    staleTime: 30_000,
    enabled: opts?.enabled ?? true,
    placeholderData: keepPreviousData,
  })
}

export function useEmployee(id: string | null | undefined) {
  return useQuery({
    queryKey: ["employee", id],
    queryFn: () => fetchEmployee(id!),
    enabled: !!id,
    staleTime: 30_000,
  })
}

export function useEmployeeCodes() {
  return useQuery({
    queryKey: ["employee-codes"],
    queryFn: async () =>
      (await apiFetch<{ data: { data: EmployeeCodeItem[] } }>("/api/employees/codes")).data as {
        data: EmployeeCodeItem[]
      },
    staleTime: 60_000,
  })
}

export function useCreateEmployee() {
  const qc = useQueryClient()

  return useMutation(
    mutationWithToast(qc, {
      mutationFn: createEmployee,
      invalidate: [["employees"]],
      success: "Employee created successfully",
      onError: (error) => {
        toast.error(error.message || "Failed to create employee")
      },
    }),
  )
}

export function useUpdateEmployee() {
  const qc = useQueryClient()

  return useMutation(
    mutationWithToast(qc, {
      mutationFn: updateEmployee,
      invalidate: [["employees"]],
      success: "Employee updated successfully",
      // Prefix match: the profile page caches under the URL slug, the dialogs pass the id.
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: ["employee"] })
      },
      onError: (error) => {
        toast.error(error.message || "Failed to update employee")
      },
    }),
  )
}

export function useDeleteEmployee() {
  const qc = useQueryClient()

  return useMutation(
    mutationWithToast(qc, {
      mutationFn: deleteEmployee,
      invalidate: [["employees"]],
      success: "Employee deactivated",
      onError: (error) => {
        toast.error(error.message || "Failed to deactivate employee")
      },
    }),
  )
}

export function useActivateEmployee() {
  const qc = useQueryClient()

  return useMutation(
    mutationWithToast(qc, {
      mutationFn: activateEmployee,
      invalidate: [["employees"]],
      success: "Employee reactivated",
      onError: (error) => {
        toast.error(error.message || "Failed to reactivate employee")
      },
    }),
  )
}

export function useHardDeleteEmployee() {
  const qc = useQueryClient()

  return useMutation(
    mutationWithToast(qc, {
      mutationFn: hardDeleteEmployee,
      invalidate: [["employees"]],
      success: "Employee deleted permanently",
      onError: (error) => {
        toast.error(error.message || "Failed to delete employee")
      },
    }),
  )
}

export function useOrgChart() {
  return useQuery({
    queryKey: ["org-chart"],
    queryFn: fetchOrgChart,
    staleTime: 60_000,
  })
}

/** Active departments in tree order; `label` is the full path ("SMG › MSG › Content"). */
export function useDepartments() {
  return useQuery({
    queryKey: ["departments"],
    queryFn: fetchDepartments,
    select: (res) => ({ data: flattenDepartmentTree(res.data) }),
    staleTime: 300_000,
  })
}

export function useDesignations() {
  return useQuery({
    queryKey: ["designations"],
    queryFn: fetchDesignations,
    staleTime: 300_000,
  })
}

export type EmailAvailability = "idle" | "invalid" | "checking" | "available" | "taken"

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** Debounced "is this email used by another employee?" check; `excludeId` skips the edited one. */
export function useEmailAvailability(
  rawValue: string | undefined,
  excludeId?: string,
): EmailAvailability {
  const value = (rawValue ?? "").trim()
  const debounced = useDebounce(value, 500)
  // The answer for the current request; cleared when it is superseded, so a new one reads "checking".
  const [checked, setChecked] = useState<EmailAvailability | null>(null)

  useEffect(() => {
    if (!debounced || !EMAIL_RE.test(debounced)) return
    let active = true
    const qs = new URLSearchParams({ email: debounced })
    if (excludeId) qs.set("excludeId", excludeId)
    apiFetch<{ data: { available: boolean } }>(`/api/employees/check-email?${qs.toString()}`)
      .then((body) => {
        if (!active) return
        setChecked(body.data.available ? "available" : "taken")
      })
      .catch(() => active && setChecked("idle"))
    return () => {
      active = false
      setChecked(null)
    }
  }, [debounced, excludeId])

  if (!debounced) return "idle"
  if (!EMAIL_RE.test(debounced)) return "invalid"
  return checked ?? "checking"
}
