import {
  LayoutDashboard,
  Users,
  FileText,
  FileLock2,
  Bell,
  Shield,
  ScrollText,
  Mail,
  Clock,
  CalendarDays,
  CalendarRange,
  DollarSign,
  FolderKanban,
  TrendingUp,
  Star,
  Flag,
  Briefcase,
  BarChart3,
  Laptop,
  Network,
  ListChecks,
  UserMinus,
  Plug,
  HardDrive,
  UserPlus,
  Megaphone,
  Images,
  MessageSquare,
  Building2,
  ClipboardCheck,
  DoorOpen,
  Package,
  Bot,
  LifeBuoy,
  Wrench,
  Sparkles,
  Vote,
  Calculator,
} from "lucide-react"

import { ADMIN_DOCUMENT_ROLES, PERMISSIONS, VOTE_MANAGER_ROLES } from "@/lib/constants"

// The one nav list, shared by the desktop sidebar and the mobile tab bar / More menu.

export interface NavChild {
  label: string
  href: string
  permission?: string
}

export interface NavItem {
  label: string
  href?: string
  icon: React.ElementType
  permission?: string
  /** Shown to any of these roles (as well as needing `permission`, when set). */
  roles?: readonly string[]
  children?: NavChild[]
  badge?: "pending-resignations" | "unread-notifications" | "unread-chat" | "pending-clearances"
  /** Shown only to people who have this (checked per user in the sidebar, not by permission). */
  requires?: "salary-structure"
}

// Self-service links with no permission gate: every user sees their own view.
export const EMPLOYEE_ITEMS: NavItem[] = [
  { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
  { label: "My Attendance", href: "/attendance/me", icon: Clock },
  { label: "My Leave", href: "/leave", icon: CalendarDays },
  { label: "My Payslips", href: "/payroll/me", icon: DollarSign },
  // Their own By person card from Project cost. Hidden until HR adds their salary structure.
  {
    label: "My Project Cost",
    href: "/cost/me",
    icon: Calculator,
    requires: "salary-structure",
  },
  { label: "My Performance", href: "/performance/me", icon: Star },
  // Ungated: anyone can raise a flag; the page shows each person only what they may see.
  { label: "Own Your Deadline", href: "/oyd", icon: Flag },
  { label: "Work From Home", href: "/wfh", icon: Laptop },
  { label: "Calendar", href: "/calendar", icon: CalendarRange },
  { label: "My Referrals", href: "/referrals", icon: UserPlus },
  // Ungated on purpose: Finance/IT heads hold no HR scope. Hides itself when empty.
  {
    label: "Waiting on you",
    href: "/clearances",
    icon: ClipboardCheck,
    badge: "pending-clearances",
  },
  { label: "Notifications", href: "/notifications", icon: Bell, badge: "unread-notifications" },
  // The AI only ever gets the connecting person's own permissions.
  { label: "AI Connections", href: "/ai-connections", icon: Bot },
  // Sign the mobile app in from this browser. Ungated: it mints a code for the caller only,
  // and for the many staff who sign in with Google and have no DNMS password it is the only
  // way into the app at all.
]

export const COMPANY_ITEMS: NavItem[] = [
  { label: "Chat", href: "/chat", icon: MessageSquare, badge: "unread-chat" },
  { label: "Announcements", href: "/announcements", icon: Megaphone },
  { label: "Photo Gallery", href: "/gallery", icon: Images },
  // Ungated: every employee votes; admins see results only (the page says so).
  { label: "Votes", href: "/votes", icon: Vote },
  { label: "Documents", href: "/documents", icon: FileText },
  { label: "Organisation Chart", href: "/employees/org-chart", icon: Network },
  // A single tool can still be limited by permission.
  { label: "Tools", href: "/tools", icon: Wrench },
  // Each reader only sees guides for pages in their own sidebar.
  { label: "Help & Guides", href: "/help", icon: LifeBuoy },
]

const PROJECT_ITEMS: NavItem[] = [
  // No gate: the pages are scoped to the user's own (owned + member) projects.
  {
    label: "Projects",
    href: "/projects/my-projects",
    icon: FolderKanban,
  },
  // Tasks, plus the services and calendars you own, in two tabs.
  {
    label: "My Work",
    href: "/projects/my-work",
    icon: ListChecks,
  },
]

/** The progress label says what the reader actually gets (the page is scoped server-side). */
export function projectItems(canManageProjects: boolean): NavItem[] {
  return [
    ...PROJECT_ITEMS,
    {
      // Progress and Team Performance, as two tabs; scoped server-side (a member sees their own).
      // Short, so it fits the sidebar on one line.
      label: canManageProjects ? "Progress" : "My Progress",
      href: "/projects/progress",
      icon: TrendingUp,
    },
    {
      label: "Clients",
      href: "/projects/clients",
      icon: Building2,
      permission: PERMISSIONS.CLIENT_READ,
    },
  ]
}

// Manage-level permissions only; regular employees use the Employee links above.
export const HRMS_ITEMS: NavItem[] = [
  {
    label: "Employees",
    icon: Users,
    permission: PERMISSIONS.EMPLOYEE_READ,
    children: [
      { label: "Employee Directory", href: "/employees/employee-directory" },
      { label: "Intern Directory", href: "/employees/intern-directory" },
      { label: "Departments", href: "/employees/departments" },
      { label: "Designations", href: "/employees/designations" },
      { label: "Job Roles", href: "/employees/job-roles" },
    ],
  },
  // Admins and the HR team only; the server refuses everyone else too. (The URL keeps its
  // old name, /admin-documents.)
  {
    label: "HR Documents",
    href: "/admin-documents",
    icon: FileLock2,
    roles: ADMIN_DOCUMENT_ROLES,
  },
  {
    label: "Onboarding",
    href: "/onboarding",
    icon: ClipboardCheck,
    permission: PERMISSIONS.ONBOARDING_WRITE,
  },
  {
    label: "Exit Clearance",
    href: "/exit-clearance",
    icon: DoorOpen,
    permission: PERMISSIONS.EXIT_READ,
  },
  {
    label: "Resignations",
    href: "/resignations",
    icon: UserMinus,
    permission: PERMISSIONS.RESIGNATION_READ,
    badge: "pending-resignations",
  },
  {
    label: "Attendance",
    icon: Clock,
    permission: PERMISSIONS.ATTENDANCE_WRITE,
    children: [
      { label: "Attendance Directory", href: "/attendance/attendance-directory" },
      { label: "Devices", href: "/attendance/devices" },
    ],
  },
  {
    label: "Calendar",
    href: "/holidays",
    icon: CalendarRange,
    permission: PERMISSIONS.HOLIDAY_WRITE,
  },
  {
    label: "Leave",
    icon: CalendarDays,
    permission: PERMISSIONS.LEAVE_APPROVE,
    children: [
      { label: "Leave Directory", href: "/leave/leave-directory" },
      { label: "Leave Types & Policy", href: "/leave/types" },
    ],
  },
  {
    label: "Work From Home",
    href: "/wfh/requests",
    icon: Laptop,
    permission: PERMISSIONS.WFH_APPROVE,
  },
  {
    label: "Stock Register",
    href: "/stock",
    icon: Package,
    permission: PERMISSIONS.EMPLOYEE_READ,
  },
  {
    label: "Payroll",
    icon: DollarSign,
    permission: PERMISSIONS.PAYROLL_WRITE,
    children: [
      { label: "Payroll Directory", href: "/payroll/payroll-directory" },
      { label: "Salary Structures", href: "/payroll/salary-structures" },
      { label: "Project Cost", href: "/cost" },
    ],
  },
  {
    label: "Performance",
    icon: Star,
    permission: PERMISSIONS.PERFORMANCE_REVIEW,
    children: [
      { label: "Evaluations", href: "/performance/evaluations" },
      { label: "KPI Profiles", href: "/performance/kpi-profiles" },
    ],
  },
  {
    label: "Recruitment",
    icon: Briefcase,
    permission: PERMISSIONS.RECRUITMENT_READ,
    children: [
      { label: "Careers", href: "/admin/careers" },
      { label: "Applications", href: "/recruitment/applications" },
      { label: "Referrals", href: "/admin/referrals" },
    ],
  },
  {
    label: "Analytics",
    href: "/analytics",
    icon: BarChart3,
    permission: PERMISSIONS.ANALYTICS_READ,
  },
]

export const ADMIN_ITEMS: NavItem[] = [
  {
    label: "Roles & Permissions",
    href: "/admin/roles",
    icon: Shield,
    permission: PERMISSIONS.ROLE_READ,
  },
  {
    label: "Audit Log",
    href: "/admin/audit-log",
    icon: ScrollText,
    permission: PERMISSIONS.AUDIT_READ,
  },
  {
    label: "Email Templates",
    href: "/admin/email-templates",
    icon: Mail,
    permission: PERMISSIONS.EMAIL_TEMPLATE_READ,
  },
  {
    label: "Integrations",
    href: "/admin/integrations",
    icon: Plug,
    permission: PERMISSIONS.SETTINGS_WRITE,
  },
  {
    label: "Storage",
    href: "/admin/storage",
    icon: HardDrive,
    permission: PERMISSIONS.SETTINGS_WRITE,
  },
  {
    label: "AI Models",
    href: "/admin/ai-models",
    icon: Sparkles,
    permission: PERMISSIONS.SETTINGS_WRITE,
  },
  // Admins and the HR team run the events; the page and the API refuse everyone else too.
  {
    label: "Votes & Events",
    href: "/admin/votes",
    icon: Vote,
    roles: VOTE_MANAGER_ROLES,
  },
]

export function canAccess(
  item: { permission?: string; roles?: readonly string[] },
  permissions: string[],
  roles: string[],
): boolean {
  if (roles.includes("admin_")) return true
  if (item.roles && !item.roles.some((r) => roles.includes(r))) return false
  if (!item.permission) return true
  return permissions.includes(item.permission)
}

// Groups also need at least one visible child, or the row would be empty.
export function isItemVisible(item: NavItem, permissions: string[], roles: string[]): boolean {
  if (!canAccess(item, permissions, roles)) return false
  if (item.children) return item.children.some((c) => canAccess(c, permissions, roles))
  return true
}
