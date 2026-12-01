"use client"

import type { DocTag } from "../lib/doc-tag"

import type { ReactionGroup } from "@/components/shared/message-reactions"
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import type { Attachment } from "@/components/shared/message-attachments"
import type {
  PollCardData,
  EventCardData,
  ContactCardData,
} from "@/components/shared/message-cards"
import { toast } from "sonner"
import { apiFetch } from "@/lib/api-fetch"
import { mutationWithToast } from "@/lib/query/mutation-with-toast"
import { useFollowUpConflictStore } from "@/stores/follow-up-conflict-store"
import { afterTaskPatch } from "../lib/after-task-patch"
import { followUpConflictFrom } from "../lib/follow-up-conflict"
import type { ServiceOwner } from "../lib/project-services"

export interface ProjectListItem {
  id: string
  name: string
  code: string
  /** e.g. "DN"; null until someone sets it. */
  shortName: string | null
  /** Service codes (PROJECT_SERVICES). */
  services: string[]
  /** The services switched off (a subset of `services`); the rest are active. */
  inactiveServices?: string[]
  /** Who owns each service; a service with no row has no owner yet. */
  serviceOwners: ServiceOwner[]
  /** URL identifier. Null on rows created before slugs existed - fall back to id. */
  slug: string | null
  description: string | null
  /** Stable route URL for the project logo; null when none has been uploaded. */
  logo: string | null
  status: string
  priority: string
  /** Lifecycle "Phase" (LAUNCH…DECLINE), or null when not set. */
  stage: string | null
  startDate: string | null
  endDate: string | null
  budget: number | null
  /** The PRIMARY Account Manager (`owner` below); see lib/project-leads.ts. */
  ownerId: string
  owner: LeadPerson
  secondaryAccountManagerId: string | null
  secondaryAccountManager: LeadPerson | null
  /** The company this is delivered for. Null for internal projects. */
  client: { id: string; name: string; slug: string | null } | null
  members: {
    employee: { id: string; firstName: string; lastName: string; profilePhoto: string | null }
  }[]
  _count: { tasks: number }
  /** Kickoff must-haves progress; only sent to people who can manage the project. */
  kickoff?: { done: number; total: number } | null
}

export interface LeadPerson {
  id: string
  firstName: string
  lastName: string
  profilePhoto?: string | null
}

export interface EmployeeSnippet {
  id: string
  firstName: string
  lastName: string
  employeeNo?: string
  profilePhoto?: string | null
  designation?: { title: string } | null
}

export interface TeamMember {
  id: string
  teamId: string
  projectId: string
  employeeId: string
  joinedAt: string
  employee: EmployeeSnippet
}

export interface ProjectTeam {
  id: string
  projectId: string
  name: string
  description: string | null
  managerId: string | null
  manager: EmployeeSnippet | null
  members: TeamMember[]
  _count: { tasks: number }
  createdAt: string
}

export interface ProjectTask {
  id: string
  projectId: string
  teamId: string | null
  title: string
  description: string | null
  status: "TODO" | "IN_PROGRESS" | "IN_REVIEW" | "DONE" | "CANCELLED" | "ON_HOLD" | "DISCARDED"
  priority: "LOW" | "MEDIUM" | "HIGH" | "URGENT"
  approvalStatus: "APPROVED" | "PENDING_APPROVAL" | "REJECTED"
  isManagerCreated: boolean
  isMilestone: boolean
  rejectionReason: string | null
  holdReason: string | null
  holdExpectedDate: string | null
  discardReason: string | null
  assigneeId: string | null
  creatorId: string
  startDate: string | null
  dueDate: string | null
  completedAt: string | null
  estimatedHours: number | null
  loggedHours: number
  /** Non-null while the task sits In Progress and its clock is running. */
  inProgressSince: string | null
  tags: string[]
  /** The sheet's Resources column: the brief, the doc, the published page. */
  links: string[]
  createdAt: string
  assignee: EmployeeSnippet | null
  creator?: EmployeeSnippet
  /** Set while this task is waiting on a requirement; cleared when it resolves. */
  requirementId?: string | null
  requirement?: { id: string; title: string; status: string } | null
  /** The goal this work serves. Null = unlinked, which the manager is shown. */
  goalId?: string | null
  goal?: { id: string; title: string } | null
  /** Is something expected to come out of it? Drives the capture prompt. */
  producesOutput?: boolean
  /** Set when someone answered "nothing came out of this" - the prompt stops. */
  outputSkippedAt?: string | null
  /** deliverables = logged against it so far; drives the "no output" nudge. */
  _count?: { comments?: number; checklistItems?: number; deliverables?: number }
}

export interface TaskComment {
  id: string
  taskId: string
  authorId: string
  content: string
  createdAt: string
  updatedAt: string
  author: EmployeeSnippet
}

export interface TaskChecklistItem {
  id: string
  taskId: string
  text: string
  isChecked: boolean
  displayOrder: number
  createdAt: string
}

export interface ProjectActivity {
  id: string
  projectId: string
  actorId: string
  type: string
  entityType: string | null
  entityId: string | null
  meta: Record<string, unknown> | null
  createdAt: string
  actor: EmployeeSnippet
}

export type MessageAttachment = Attachment

export interface ProjectMessage {
  id: string
  projectId: string
  authorId: string
  title: string
  content: string
  isPinned: boolean
  mentionedIds: string[]
  createdAt: string
  updatedAt: string
  author: EmployeeSnippet
  _count?: { replies: number }
  // Chat-list decorations added by the messages list endpoint.
  lastReply?: { content: string; createdAt: string; authorName: string } | null
  lastActivityAt?: string
  /** Emoji reactions on the OPENING post, grouped per viewer by the server. */
  reactions?: ReactionGroup[]
}

export interface MessageSearchHit extends ProjectMessage {
  titleMatch: boolean
  contentMatch: boolean
  /** Replies whose text contains the query, oldest first (capped server-side). */
  matchedReplies: { id: string; content: string; createdAt: string; authorName: string }[]
}

export interface ProjectMessageReply {
  id: string
  messageId: string
  authorId: string
  content: string
  mentionedIds: string[]
  createdAt: string
  updatedAt: string
  author: EmployeeSnippet
  /** Pictures, voice notes and files. Same shape personal chat uses. */
  attachments?: MessageAttachment[]
  /** Poll / event / contact, if this reply carries one. */
  poll?: PollCardData | null
  event?: EventCardData | null
  contact?: ContactCardData | null
  reactions?: ReactionGroup[]
  /** The quoted line (opening post or reply); null if none, or since deleted. */
  replyTo?: { id: string; content: string; authorName: string; fromMe: boolean } | null
}

/** A project member's "last opened Messages" mark - what read receipts read from. */
export interface MessageReader {
  id: string
  firstName: string
  lastName: string
  profilePhoto: string | null
  lastSeenAt: string
}

export type { ReactionGroup }

export interface ProjectMember {
  id: string
  firstName: string
  lastName: string
  profilePhoto: string | null
  designation?: { title: string } | null
  isManager?: boolean
}

export interface ProjectResource {
  id: string
  projectId: string
  teamId: string | null
  category: "BRIEFS" | "ASSETS" | "DELIVERABLES" | "REFERENCES" | "OTHER"
  /** Document kind. Null on rows uploaded before tagging existed. */
  tag: DocTag | null
  fileName: string
  fileSize: number
  mimeType: string
  description: string | null
  /** Null when the file came from the client portal - see uploadedByClient. */
  uploadedById: string | null
  createdAt: string
  uploadedBy: EmployeeSnippet | null
  team: { id: string; name: string } | null
  /** Set when the file came from the client portal rather than a staff member. */
  uploadedByClient?: { id: string; name: string } | null
  /** Published to the client portal. */
  isClientVisible?: boolean
  /** Where a shared file stands in the client's review. */
  reviewStatus?: "IN_REVIEW" | "APPROVED" | "CHANGES_REQUESTED" | null
  /** Set when the bytes live in Google Drive rather than Backblaze. */
  driveFileId?: string | null
  /** Drive's own viewer, for team members (others get a request-access page). */
  driveWebViewLink?: string | null
}

// `enabled: false` skips the fetch when the list is rendered conditionally.
export function useProjects(opts?: { enabled?: boolean }) {
  return useQuery({
    queryKey: ["projects"],
    queryFn: () => apiFetch<{ data: ProjectListItem[] }>("/api/projects?limit=100"),
    staleTime: 30_000,
    enabled: opts?.enabled ?? true,
  })
}

export function useProject(id: string | undefined) {
  return useQuery({
    queryKey: ["project", id],
    queryFn: () =>
      apiFetch<{ data: ProjectListItem & { teams: ProjectTeam[]; tasks: ProjectTask[] } }>(
        `/api/projects/${id}`,
      ),
    enabled: !!id,
    staleTime: 30_000,
  })
}

export interface ProgressBucket {
  total: number
  todo: number
  inProgress: number
  inReview: number
  done: number
  onHold: number
  discarded: number
  overdue: number
  onTime: number
  late: number
  /** null when there is nothing to measure, which is not the same as 0. */
  completionRate: number | null
  onTimeRate: number | null
  estimatedHours: number
  loggedHours: number
}
export interface TeamProgress extends ProgressBucket {
  id: string
  name: string
  members: number
}
export interface MemberProgress extends ProgressBucket {
  id: string
  name: string
  profilePhoto: string | null
  /** Every team they are on, catalogue order. */
  teamNames: string[]
  /** Their tasks split by each task's team (`id` "__no_team__" for none); adds up to their totals. */
  byTeam: (ProgressBucket & { id: string; name: string })[]
}
export interface UpcomingTask {
  id: string
  title: string
  status: string
  priority: string
  dueDate: string
  assigneeId: string | null
  assigneeName: string | null
  teamName: string | null
  overdue: boolean
}
export interface SeoSiteProgress {
  id: string
  label: string
  domain: string
  clicks: number
  clicksChange: number | null
  impressions: number
  position: number
  score: number | null
  coverage: number | null
  band: string | null
  openTasks: number
  overdueTasks: number
  criticalAlerts: number
}
export interface ProjectProgress {
  summary: ProgressBucket
  byTeam: TeamProgress[]
  byMember: MemberProgress[]
  trend: { weekStart: string; completed: number; due: number }[]
  upcoming: UpcomingTask[]
  seo: SeoSiteProgress[]
  seoTotals: { clicks: number; clicksChange: number | null; impressions: number } | null
}

/** One project's delivery + search progress. `range` (tasks DUE inside it) is part of the key. */
export function useProjectProgress(
  projectId: string | undefined,
  range?: { from?: string | null; to?: string | null },
) {
  const params = new URLSearchParams()
  if (range?.from) params.set("from", range.from)
  if (range?.to) params.set("to", range.to)
  const qs = params.toString()

  return useQuery({
    queryKey: ["project-progress", projectId, qs],
    queryFn: () =>
      apiFetch<{ data: ProjectProgress }>(
        `/api/projects/${projectId}/progress${qs ? `?${qs}` : ""}`,
      ).then((r) => r.data),
    enabled: !!projectId,
    staleTime: 30_000,
  })
}

export function useProjectTeams(projectId: string | undefined) {
  return useQuery({
    queryKey: ["project-teams", projectId],
    queryFn: () => apiFetch<{ data: ProjectTeam[] }>(`/api/projects/${projectId}/teams`),
    enabled: !!projectId,
    staleTime: 30_000,
  })
}

// Teams are fixed (lib/project-teams.ts); only staffing changes.

export function useAddTeamMember(projectId: string, teamId: string) {
  const qc = useQueryClient()
  return useMutation(
    mutationWithToast(qc, {
      mutationFn: (employeeId: string) =>
        apiFetch(`/api/projects/${projectId}/teams/${teamId}/members`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ employeeId }),
        }),
      invalidate: [["project-teams", projectId]],
      success: "Member added",
    }),
  )
}

/** Add several people: one call each (the API takes one), but one toast and one invalidation. */
export function useAddTeamMembers(projectId: string, teamId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (employeeIds: string[]) => {
      let added = 0
      const failed: string[] = []
      // Keep the first real reason - a bare count says nothing actionable.
      let reason: string | undefined
      for (const employeeId of employeeIds) {
        try {
          await apiFetch(`/api/projects/${projectId}/teams/${teamId}/members`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ employeeId }),
          })
          added++
        } catch (e) {
          failed.push(employeeId)
          reason ??= e instanceof Error ? e.message : undefined
        }
      }
      return { added, failed, reason }
    },
    onSuccess: ({ added, failed, reason }) => {
      if (added > 0) toast.success(`${added} ${added === 1 ? "person" : "people"} added`)
      if (failed.length) toast.error(`${failed.length} could not be added`, { description: reason })
      qc.invalidateQueries({ queryKey: ["project-teams", projectId] })
      // New people can now own a service.
      qc.invalidateQueries({ queryKey: ["project-members", projectId] })
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not add members"),
  })
}

export function useRemoveTeamMember(projectId: string, teamId: string) {
  const qc = useQueryClient()
  return useMutation(
    mutationWithToast(qc, {
      mutationFn: (memberId: string) =>
        apiFetch(`/api/projects/${projectId}/teams/${teamId}/members/${memberId}`, {
          method: "DELETE",
        }),
      // Removal also clears their seats on this team's calendar rows, and their services if they
      // are now off the project.
      invalidate: [
        ["project-teams", projectId],
        ["project-workbook", projectId],
        ["project-members", projectId],
        ["project", projectId],
      ],
      success: "Member removed",
    }),
  )
}

export function usePromoteTeamMember(projectId: string, teamId: string) {
  const qc = useQueryClient()
  return useMutation(
    mutationWithToast(qc, {
      mutationFn: (memberId: string) =>
        apiFetch(`/api/projects/${projectId}/teams/${teamId}/members/${memberId}/promote`, {
          method: "PATCH",
        }),
      invalidate: [["project-teams", projectId]],
      success: "Promoted to manager",
    }),
  )
}

export function useTeamTasks(projectId: string, teamId: string | undefined) {
  return useQuery({
    queryKey: ["team-tasks", projectId, teamId],
    queryFn: () =>
      apiFetch<{ data: ProjectTask[] }>(`/api/projects/${projectId}/teams/${teamId}/tasks`),
    enabled: !!teamId,
    staleTime: 15_000,
  })
}

export function useCreateTask(projectId: string, teamId: string) {
  const qc = useQueryClient()
  return useMutation(
    mutationWithToast(qc, {
      mutationFn: (body: Record<string, unknown>) =>
        apiFetch<{ data: ProjectTask }>(`/api/projects/${projectId}/teams/${teamId}/tasks`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }),
      invalidate: [
        ["team-tasks", projectId, teamId],
        ["my-tasks"],
        ["project-all-tasks", projectId],
      ],
      success: "Task created",
    }),
  )
}

export function useUpdateTask() {
  const qc = useQueryClient()
  const askFollowUp = useFollowUpConflictStore((s) => s.ask)

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["team-tasks"] })
    qc.invalidateQueries({ queryKey: ["my-tasks"] })
    qc.invalidateQueries({ queryKey: ["project-all-tasks"] })
    // Task changes move goal progress (Goals tab and portfolio card).
    qc.invalidateQueries({ queryKey: ["project-goals"] })
    qc.invalidateQueries({ queryKey: ["goals-portfolio"] })
  }

  return useMutation({
    mutationFn: ({
      taskId,
      body,
      silent,
    }: {
      taskId: string
      body: Record<string, unknown>
      silent?: boolean
    }) =>
      apiFetch(`/api/tasks/${taskId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
    onSuccess: (data, variables) => {
      invalidate()
      afterTaskPatch(data, { silent: variables.silent })
    },
    onError: (e: Error, variables) => {
      // A hold follow-up whose original was picked up again: ask the user, don't show an error.
      const conflict = followUpConflictFrom(e)
      if (conflict) {
        askFollowUp({
          ...conflict,
          // "Keep it" is the same request again, this time confirmed.
          keep: async () => {
            const kept = await apiFetch(`/api/tasks/${variables.taskId}`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ ...variables.body, keepFollowUp: true }),
            })
            invalidate()
            // The confirmed re-send raises the same prompts.
            afterTaskPatch(kept, { silent: variables.silent })
          },
        })
        return
      }
      toast.error(e.message)
    },
  })
}

export function useDeleteTask() {
  const qc = useQueryClient()
  return useMutation(
    mutationWithToast(qc, {
      mutationFn: (taskId: string) => apiFetch(`/api/tasks/${taskId}`, { method: "DELETE" }),
      invalidate: [["team-tasks"], ["my-tasks"], ["project-all-tasks"]],
      success: "Task deleted",
    }),
  )
}

export function useProjectResources(
  projectId: string | undefined,
  filters?: { teamId?: string; category?: string },
) {
  const params = new URLSearchParams()
  if (filters?.teamId !== undefined) params.set("teamId", filters.teamId)
  if (filters?.category) params.set("category", filters.category)
  return useQuery({
    queryKey: ["project-resources", projectId, filters],
    queryFn: () =>
      apiFetch<{ data: ProjectResource[] }>(`/api/projects/${projectId}/resources?${params}`),
    enabled: !!projectId,
    staleTime: 30_000,
  })
}

export function useUploadResource(projectId: string) {
  const qc = useQueryClient()
  return useMutation(
    mutationWithToast(qc, {
      mutationFn: async ({
        file,
        teamId,
        category,
        description,
        folderId,
      }: {
        file: File
        teamId?: string | null
        category: string
        description?: string
        /** Files-tab folder to land in; omit/null for the project's top level. */
        folderId?: string | null
      }) => {
        const fd = new FormData()
        fd.append("file", file)
        if (teamId) fd.append("teamId", teamId)
        fd.append("category", category)
        if (description) fd.append("description", description)
        if (folderId) fd.append("folderId", folderId)
        const res = await fetch(`/api/projects/${projectId}/resources`, {
          method: "POST",
          body: fd,
        })
        if (!res.ok) {
          // The API sends `{ error: "<message>" }` (a string). A non-JSON body means a proxy page
          // (e.g. nginx 413/504), so fall back to the status code.
          const body = await res.json().catch(() => null)
          const msg =
            typeof body?.error === "string"
              ? body.error
              : typeof body?.error?.message === "string"
                ? body.error.message
                : null
          throw new Error(msg ?? `Upload failed (HTTP ${res.status})`)
        }
        return res.json()
      },
      invalidate: [
        ["project-resources", projectId],
        ["project-files", projectId],
      ],
      // No per-file toast: uploads are batched and the caller shows one summary.
    }),
  )
}

/** Share with / unshare from the client portal (managers only, audited). Also opens/closes review. */
export function useShareResource(projectId: string) {
  const qc = useQueryClient()
  return useMutation(
    mutationWithToast(qc, {
      mutationFn: (vars: { fileId: string; isClientVisible: boolean }) =>
        apiFetch(`/api/projects/${projectId}/resources/${vars.fileId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ isClientVisible: vars.isClientVisible }),
        }),
      invalidate: [
        ["project-resources", projectId],
        ["project-files", projectId],
      ],
      success: (_d, vars) =>
        vars.isClientVisible ? "Shared with the client" : "No longer shared with the client",
    }),
  )
}

/** Staff decision on a client upload - the client can't approve their own. */
export function useReviewResource(projectId: string) {
  const qc = useQueryClient()
  return useMutation(
    mutationWithToast(qc, {
      mutationFn: (vars: {
        fileId: string
        reviewStatus: "APPROVED" | "CHANGES_REQUESTED"
        reviewNote?: string
      }) =>
        apiFetch(`/api/projects/${projectId}/resources/${vars.fileId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            reviewStatus: vars.reviewStatus,
            reviewNote: vars.reviewNote ?? "",
          }),
        }),
      invalidate: [
        ["project-resources", projectId],
        ["project-files", projectId],
      ],
      success: (_d, vars) =>
        vars.reviewStatus === "APPROVED" ? "Asset accepted" : "Changes requested",
    }),
  )
}

export function useDeleteResource(projectId: string) {
  const qc = useQueryClient()
  return useMutation(
    mutationWithToast(qc, {
      mutationFn: (fileId: string) =>
        apiFetch(`/api/projects/${projectId}/resources/${fileId}`, { method: "DELETE" }),
      invalidate: [
        ["project-resources", projectId],
        ["project-files", projectId],
      ],
      success: "File deleted",
    }),
  )
}

/** Short-lived signed URL; `download` signs it as an attachment so the browser saves it. */
export async function getResourceDownloadUrl(
  projectId: string,
  fileId: string,
  opts?: { download?: boolean },
): Promise<string> {
  const res = await apiFetch<{ data: { signedUrl: string } }>(
    `/api/projects/${projectId}/resources/${fileId}${opts?.download ? "?download=1" : ""}`,
  )
  return res.data.signedUrl
}

/** Retag a stored file. The tag is a guess on upload, so it has to be fixable. */
export function useUpdateResourceTag(projectId: string) {
  const qc = useQueryClient()
  return useMutation(
    mutationWithToast(qc, {
      mutationFn: ({ fileId, tag }: { fileId: string; tag: DocTag | null }) =>
        apiFetch(`/api/projects/${projectId}/resources/${fileId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ tag }),
        }),
      invalidate: [
        ["project-resources", projectId],
        ["project-files", projectId],
      ],
      success: "Tag updated",
    }),
  )
}

export function useProjectAllTasks(projectId: string | undefined) {
  return useQuery({
    queryKey: ["project-all-tasks", projectId],
    queryFn: () => apiFetch<{ data: ProjectTask[] }>(`/api/projects/${projectId}/tasks`),
    enabled: !!projectId,
    staleTime: 15_000,
  })
}

export interface PasswordEntry {
  id: string
  label: string
  username: string | null
  url: string | null
  notes: string | null
  createdAt: string
  updatedAt: string
  createdBy: EmployeeSnippet
}

export function useProjectPasswords(projectId: string | undefined) {
  return useQuery({
    queryKey: ["project-passwords", projectId],
    queryFn: () => apiFetch<{ data: PasswordEntry[] }>(`/api/projects/${projectId}/passwords`),
    enabled: !!projectId,
    staleTime: 60_000,
  })
}

export function useRevealPassword(projectId: string) {
  return useMutation({
    mutationFn: (entryId: string) =>
      apiFetch<{ data: { password: string } }>(`/api/projects/${projectId}/passwords/${entryId}`),
  })
}

export function useCreatePassword(projectId: string) {
  const qc = useQueryClient()
  return useMutation(
    mutationWithToast(qc, {
      mutationFn: (body: {
        label: string
        password: string
        username?: string
        url?: string
        notes?: string
      }) =>
        apiFetch<{ data: PasswordEntry }>(`/api/projects/${projectId}/passwords`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }),
      invalidate: [["project-passwords", projectId]],
      success: "Entry saved",
    }),
  )
}

export function useUpdatePassword(projectId: string) {
  const qc = useQueryClient()
  return useMutation(
    mutationWithToast(qc, {
      mutationFn: ({
        entryId,
        body,
      }: {
        entryId: string
        body: Partial<{
          label: string
          password: string
          username: string
          url: string
          notes: string
        }>
      }) =>
        apiFetch(`/api/projects/${projectId}/passwords/${entryId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }),
      invalidate: [["project-passwords", projectId]],
      success: "Entry updated",
    }),
  )
}

export function useDeletePassword(projectId: string) {
  const qc = useQueryClient()
  return useMutation(
    mutationWithToast(qc, {
      mutationFn: (entryId: string) =>
        apiFetch(`/api/projects/${projectId}/passwords/${entryId}`, { method: "DELETE" }),
      invalidate: [["project-passwords", projectId]],
      success: "Entry deleted",
    }),
  )
}

export function useTaskComments(taskId: string | undefined) {
  return useQuery({
    queryKey: ["task-comments", taskId],
    queryFn: () => apiFetch<{ data: TaskComment[] }>(`/api/tasks/${taskId}/comments`),
    enabled: !!taskId,
    staleTime: 15_000,
  })
}

export function useAddComment(taskId: string) {
  const qc = useQueryClient()
  return useMutation(
    mutationWithToast(qc, {
      mutationFn: (content: string) =>
        apiFetch<{ data: TaskComment }>(`/api/tasks/${taskId}/comments`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ content }),
        }),
      invalidate: [["task-comments", taskId]],
    }),
  )
}

export function useDeleteComment(taskId: string) {
  const qc = useQueryClient()
  return useMutation(
    mutationWithToast(qc, {
      mutationFn: (commentId: string) =>
        apiFetch(`/api/tasks/${taskId}/comments/${commentId}`, { method: "DELETE" }),
      invalidate: [["task-comments", taskId]],
    }),
  )
}

export function useTaskChecklist(taskId: string | undefined) {
  return useQuery({
    queryKey: ["task-checklist", taskId],
    queryFn: () => apiFetch<{ data: TaskChecklistItem[] }>(`/api/tasks/${taskId}/checklist`),
    enabled: !!taskId,
    staleTime: 15_000,
  })
}

export function useAddChecklistItem(taskId: string) {
  const qc = useQueryClient()
  return useMutation(
    mutationWithToast(qc, {
      mutationFn: (text: string) =>
        apiFetch<{ data: TaskChecklistItem }>(`/api/tasks/${taskId}/checklist`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text }),
        }),
      invalidate: [["task-checklist", taskId]],
    }),
  )
}

export function useToggleChecklistItem(taskId: string) {
  const qc = useQueryClient()
  return useMutation(
    mutationWithToast(qc, {
      mutationFn: ({ itemId, isChecked }: { itemId: string; isChecked: boolean }) =>
        apiFetch(`/api/tasks/${taskId}/checklist/${itemId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ isChecked }),
        }),
      invalidate: [["task-checklist", taskId]],
    }),
  )
}

export function useDeleteChecklistItem(taskId: string) {
  const qc = useQueryClient()
  return useMutation(
    mutationWithToast(qc, {
      mutationFn: (itemId: string) =>
        apiFetch(`/api/tasks/${taskId}/checklist/${itemId}`, { method: "DELETE" }),
      invalidate: [["task-checklist", taskId]],
    }),
  )
}

export function useProjectActivity(projectId: string | undefined, keyOnly = false) {
  return useQuery({
    // keyOnly gives a different result set, so it is part of the key.
    queryKey: ["project-activity", projectId, keyOnly],
    queryFn: () =>
      apiFetch<{ data: ProjectActivity[] }>(
        `/api/projects/${projectId}/activity${keyOnly ? "?key=1" : ""}`,
      ),
    enabled: !!projectId,
    staleTime: 15_000,
  })
}

export function useProjectMessages(projectId: string | undefined) {
  return useQuery({
    queryKey: ["project-messages", projectId],
    queryFn: () => apiFetch<{ data: ProjectMessage[] }>(`/api/projects/${projectId}/messages`),
    enabled: !!projectId,
    staleTime: 10_000,
    // No poll: messages-tab.tsx's SSE stream invalidates this key on every project-message frame.
    refetchOnWindowFocus: true,
  })
}

export interface ProjectRequirement {
  id: string
  projectId: string
  teamId: string | null
  type: string
  status: "OPEN" | "IN_PROGRESS" | "PROVIDED" | "REJECTED" | "CLOSED"
  title: string
  details: string | null
  neededBy: string | null
  resolvedAt: string | null
  resolutionNote: string | null
  createdAt: string
  team: { id: string; name: string } | null
  raisedBy: EmployeeSnippet
  requestedFrom: EmployeeSnippet
  blockedTasks: { id: string; title: string; status: string }[]
}

export function useProjectRequirements(projectId: string | undefined) {
  return useQuery({
    queryKey: ["project-requirements", projectId],
    queryFn: () =>
      apiFetch<{ data: ProjectRequirement[] }>(`/api/projects/${projectId}/requirements`),
    enabled: !!projectId,
    staleTime: 15_000,
  })
}

export function useCreateRequirement(projectId: string) {
  const qc = useQueryClient()
  return useMutation(
    mutationWithToast(qc, {
      mutationFn: (body: {
        type: string
        title: string
        details?: string | null
        requestedFromId?: string
        neededBy?: string | null
        teamId?: string | null
        blockedTaskIds?: string[]
      }) =>
        apiFetch<{ data: ProjectRequirement }>(`/api/projects/${projectId}/requirements`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }),
      // Tasks carry a "blocked" flag from this, so their caches refresh too.
      invalidate: [
        ["project-requirements", projectId],
        ["project-all-tasks", projectId],
        ["my-tasks"],
      ],
      success: "Requirement raised",
    }),
  )
}

export function useUpdateRequirement(projectId: string) {
  const qc = useQueryClient()
  return useMutation(
    mutationWithToast(qc, {
      mutationFn: ({
        requirementId,
        status,
        resolutionNote,
      }: {
        requirementId: string
        status: ProjectRequirement["status"]
        resolutionNote?: string | null
      }) =>
        apiFetch<{ data: ProjectRequirement }>(
          `/api/projects/${projectId}/requirements/${requirementId}`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ status, resolutionNote }),
          },
        ),
      invalidate: [
        ["project-requirements", projectId],
        ["project-all-tasks", projectId],
        ["my-tasks"],
      ],
      success: "Requirement updated",
    }),
  )
}

export function useDeleteRequirement(projectId: string) {
  const qc = useQueryClient()
  return useMutation(
    mutationWithToast(qc, {
      mutationFn: (requirementId: string) =>
        apiFetch(`/api/projects/${projectId}/requirements/${requirementId}`, { method: "DELETE" }),
      invalidate: [
        ["project-requirements", projectId],
        ["project-all-tasks", projectId],
      ],
      success: "Requirement removed",
    }),
  )
}

/** Full-text search across chats and replies; its own cache, only runs while a query is typed. */
export function useProjectMessageSearch(projectId: string | undefined, q: string) {
  const query = q.trim()
  return useQuery({
    queryKey: ["project-messages-search", projectId, query],
    queryFn: () =>
      apiFetch<{ data: MessageSearchHit[] }>(
        `/api/projects/${projectId}/messages?q=${encodeURIComponent(query)}`,
      ),
    // One character matches nearly everything and costs a round trip per keystroke.
    enabled: !!projectId && query.length >= 2,
    staleTime: 10_000,
  })
}

/** "Add member" picker list. Project-scoped: /api/employees needs employee:read, AMs lack it. */
export function useAssignableEmployees(projectId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: ["project-assignable-employees", projectId],
    queryFn: () =>
      apiFetch<{ data: EmployeeSnippet[] }>(`/api/projects/${projectId}/assignable-employees`),
    enabled: enabled && !!projectId,
    staleTime: 60_000,
  })
}

/** Set (or with null, clear) who owns one of the project's services. */
export function useSetServiceOwner(projectId: string) {
  const qc = useQueryClient()
  return useMutation(
    mutationWithToast(qc, {
      // A key left out stays as it is; null clears.
      mutationFn: (body: {
        service: string
        employeeId?: string | null
        secondaryEmployeeId?: string | null
      }) =>
        apiFetch<{ data: ServiceOwner[] }>(`/api/projects/${projectId}/service-owners`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }),
      // The owner also becomes the service calendar's manager.
      invalidate: [["project"], ["projects"], ["project-sheets"], ["project-workbook"]],
      success: (_d, vars) =>
        vars.secondaryEmployeeId !== undefined
          ? vars.secondaryEmployeeId
            ? "Secondary owner set"
            : "Secondary owner removed"
          : vars.employeeId
            ? "Owner set"
            : "Owner removed",
    }),
  )
}

/** Tick or untick a project's services: new ones get their calendar, removed ones lose their owner. */
export function useSetProjectServices(projectId: string) {
  const qc = useQueryClient()
  return useMutation(
    mutationWithToast(qc, {
      mutationFn: (services: string[]) =>
        apiFetch(`/api/projects/${projectId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ services }),
        }),
      invalidate: [["project"], ["projects"], ["project-sheets", projectId]],
      success: "Services updated",
    }),
  )
}

/** Switch one of a project's services on or off; sends the full list of switched-off services. */
export function useSetInactiveServices(projectId: string) {
  const qc = useQueryClient()
  return useMutation(
    mutationWithToast(qc, {
      mutationFn: (vars: { inactiveServices: string[]; name: string; active: boolean }) =>
        apiFetch(`/api/projects/${projectId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ inactiveServices: vars.inactiveServices }),
        }),
      invalidate: [["project"], ["projects"]],
      success: (_d, vars) => `${vars.name} marked ${vars.active ? "active" : "inactive"}`,
    }),
  )
}

/** Start a ticked service's calendar when it has none (e.g. it was deleted). */
export function useCreateServiceCalendar(projectId: string) {
  const qc = useQueryClient()
  return useMutation(
    mutationWithToast(qc, {
      mutationFn: (service: string) =>
        apiFetch<{ data: { created: number } }>(`/api/projects/${projectId}/service-calendars`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ service }),
        }),
      invalidate: [["project-sheets", projectId]],
      success: "Calendar created",
    }),
  )
}

// Everyone on the project (Account Manager + all team members) - powers @mentions.
export function useProjectMembers(projectId: string | undefined) {
  return useQuery({
    queryKey: ["project-members", projectId],
    queryFn: () => apiFetch<{ data: ProjectMember[] }>(`/api/projects/${projectId}/members`),
    enabled: !!projectId,
    staleTime: 60_000,
  })
}

export function useCreateMessage(projectId: string) {
  const qc = useQueryClient()
  return useMutation(
    mutationWithToast(qc, {
      mutationFn: (body: { title: string; content: string; mentionedIds?: string[] }) =>
        apiFetch<{ data: ProjectMessage }>(`/api/projects/${projectId}/messages`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }),
      invalidate: [
        ["project-messages", projectId],
        ["project-activity", projectId],
      ],
      // No default toast: the caller shows a custom "posted + Undo" toast instead.
    }),
  )
}

export function useUpdateMessage(projectId: string) {
  const qc = useQueryClient()
  return useMutation(
    mutationWithToast(qc, {
      mutationFn: ({
        messageId,
        body,
      }: {
        messageId: string
        body: Partial<{ title: string; content: string; isPinned: boolean; mentionedIds: string[] }>
      }) =>
        apiFetch(`/api/projects/${projectId}/messages/${messageId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }),
      invalidate: [["project-messages", projectId]],
    }),
  )
}

export function useDeleteMessage(projectId: string) {
  const qc = useQueryClient()
  return useMutation(
    mutationWithToast(qc, {
      mutationFn: (messageId: string) =>
        apiFetch(`/api/projects/${projectId}/messages/${messageId}`, { method: "DELETE" }),
      invalidate: [["project-messages", projectId]],
      success: "Message deleted",
    }),
  )
}

// Count of messages/replies posted by others since this user last opened the tab.
export function useUnreadMessageCount(projectId: string | undefined) {
  return useQuery({
    queryKey: ["project-unread-messages", projectId],
    queryFn: () =>
      apiFetch<{ data: { count: number } }>(`/api/projects/${projectId}/messages/unread`).then(
        (r) => r.data.count,
      ),
    enabled: !!projectId,
    staleTime: 10_000,
    // Polls (60s): the SSE subscription that would invalidate it usually isn't mounted here.
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  })
}

export function useMarkMessagesSeen(projectId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => apiFetch(`/api/projects/${projectId}/messages/unread`, { method: "POST" }),
    onSuccess: () => {
      qc.setQueryData(["project-unread-messages", projectId], 0)
    },
  })
}

export function useMessageReplies(projectId: string, messageId: string, enabled: boolean) {
  return useQuery({
    queryKey: ["project-message-replies", projectId, messageId],
    queryFn: () =>
      apiFetch<{ data: ProjectMessageReply[]; readers: MessageReader[] }>(
        `/api/projects/${projectId}/messages/${messageId}/replies`,
      ),
    enabled: enabled && !!messageId,
    staleTime: 10_000,
    // No poll - the SSE handler in messages-tab.tsx invalidates this key.
    refetchOnWindowFocus: true,
  })
}

export function useCreateReply(projectId: string, messageId: string) {
  const qc = useQueryClient()
  return useMutation(
    mutationWithToast(qc, {
      mutationFn: (body: {
        content: string
        mentionedIds?: string[]
        /** A reply id, or "root" for the opening post. */
        replyToId?: string
      }) =>
        apiFetch<{ data: ProjectMessageReply }>(
          `/api/projects/${projectId}/messages/${messageId}/replies`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          },
        ),
      // Refresh the thread + the list (its reply count) + activity feed.
      invalidate: [
        ["project-message-replies", projectId, messageId],
        ["project-messages", projectId],
        ["project-activity", projectId],
      ],
    }),
  )
}

/** Edit an own reply. Rejected server-side once the 15 minute window closes. */
export function useUpdateReply(projectId: string, messageId: string) {
  const qc = useQueryClient()
  return useMutation(
    mutationWithToast(qc, {
      mutationFn: ({
        replyId,
        content,
        mentionedIds,
      }: {
        replyId: string
        content: string
        mentionedIds: string[]
      }) =>
        apiFetch<{ data: ProjectMessageReply }>(
          `/api/projects/${projectId}/messages/${messageId}/replies/${replyId}`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ content, mentionedIds }),
          },
        ),
      invalidate: [
        ["project-message-replies", projectId, messageId],
        ["project-messages", projectId],
      ],
      success: "Message updated",
    }),
  )
}

export function useDeleteReply(projectId: string, messageId: string) {
  const qc = useQueryClient()
  return useMutation(
    mutationWithToast(qc, {
      mutationFn: (replyId: string) =>
        apiFetch(`/api/projects/${projectId}/messages/${messageId}/replies/${replyId}`, {
          method: "DELETE",
        }),
      invalidate: [
        ["project-message-replies", projectId, messageId],
        ["project-messages", projectId],
      ],
      success: "Reply deleted",
    }),
  )
}
