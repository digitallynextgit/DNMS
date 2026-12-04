"use client"

import { Link, useTenantPath, useAppPathname } from "@/components/tenant-link"
import Image from "next/image"
import { useRouter } from "next/navigation"
import { useEffect, useRef, useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { Session } from "next-auth"
import { ChevronDown } from "lucide-react"
import { cn } from "@/lib/utils"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { useSidebarStore } from "@/stores/sidebar-store"
import { PERMISSIONS } from "@/lib/constants"
import {
  EMPLOYEE_ITEMS,
  COMPANY_ITEMS,
  HRMS_ITEMS,
  ADMIN_ITEMS,
  projectItems,
  canAccess,
  isItemVisible,
  type NavItem,
} from "@/lib/nav"
import { usePendingResignationCount } from "@/features/resignations"
import { useMyClearanceCount } from "@/features/hr-checklists"
// The hook alone, not the cost barrel, which would pull the cost board into every page's sidebar.
import { useHasSalaryStructure } from "@/features/cost/hooks/use-cost"
import { useUnreadNotificationCount } from "@/hooks/use-unread-notifications"
import { useUnreadChatCount } from "@/hooks/use-unread-chat"

// Also toasts on new requests and refreshes any open resignations list.
function ResignationCountBadge({ collapsed }: { collapsed: boolean }) {
  const router = useRouter()
  const tp = useTenantPath()
  const qc = useQueryClient()
  const { data } = usePendingResignationCount()
  const prev = useRef<number | null>(null)

  useEffect(() => {
    if ("Notification" in window && Notification.permission === "default") {
      Notification.requestPermission().catch(() => {})
    }
  }, [])

  useEffect(() => {
    // Wait for a real value, or every reload looks like a 0 -> N "new request".
    if (data === undefined) return

    if (prev.current !== null && prev.current !== data) {
      qc.invalidateQueries({ queryKey: ["resignations-review"] })

      // Only a genuine increase (a new request) notifies.
      if (data > prev.current) {
        const delta = data - prev.current
        const msg = `${delta} new resignation request${delta > 1 ? "s" : ""} to review`
        toast.info(msg, {
          action: { label: "View", onClick: () => router.push(tp("/resignations")) },
        })
        if ("Notification" in window && Notification.permission === "granted") {
          const note = new Notification("New resignation request", {
            body: msg,
            icon: "/logo_dark_bg.webp",
          })
          note.onclick = () => {
            window.focus()
            router.push(tp("/resignations"))
          }
        }
      }
    }
    prev.current = data
  }, [data, qc, router])

  return <CountBadge collapsed={collapsed} count={data ?? 0} />
}

function NotificationCountBadge({ collapsed }: { collapsed: boolean }) {
  const { data: count = 0 } = useUnreadNotificationCount()
  return <CountBadge collapsed={collapsed} count={count} />
}

function ChatCountBadge({ collapsed }: { collapsed: boolean }) {
  const { data: count = 0 } = useUnreadChatCount()
  return <CountBadge collapsed={collapsed} count={count} />
}

function CountBadge({ collapsed, count }: { collapsed: boolean; count: number }) {
  if (count <= 0) return null
  const label = count > 99 ? "99+" : String(count)
  return (
    <span
      className={cn(
        "bg-destructive flex items-center justify-center rounded-sm font-semibold text-white",
        collapsed
          ? "absolute -top-1 -right-1 h-4 min-w-4 px-1 text-[9px] leading-none"
          : "ml-auto h-5 min-w-5 px-1.5 text-[11px] leading-none",
      )}
    >
      {label}
    </span>
  )
}

/** Clearance sign-offs and checklist items waiting on this user. */
function ClearanceCountBadge({ collapsed }: { collapsed: boolean }) {
  const { data: count = 0 } = useMyClearanceCount()
  if (count <= 0) return null
  return <CountBadge collapsed={collapsed} count={count} />
}

function NavBadge({
  badge,
  collapsed,
}: {
  badge: NonNullable<NavItem["badge"]>
  collapsed: boolean
}) {
  if (badge === "pending-resignations") return <ResignationCountBadge collapsed={collapsed} />
  if (badge === "pending-clearances") return <ClearanceCountBadge collapsed={collapsed} />
  if (badge === "unread-chat") return <ChatCountBadge collapsed={collapsed} />
  return <NotificationCountBadge collapsed={collapsed} />
}

/** Identifies an expandable group across sections (labels repeat between sections). */
function groupKey(section: string, item: NavItem): string {
  return `${section}:${item.label}`
}

/** The group holding the current page, if any. */
function activeGroupKey(sections: Array<{ label: string; items: NavItem[] }>, pathname: string) {
  for (const section of sections) {
    for (const item of section.items) {
      if (item.children?.some((c) => pathname.startsWith(c.href)))
        return groupKey(section.label.toLowerCase(), item)
    }
  }
  return null
}

interface SidebarNavItemProps {
  item: NavItem
  isCollapsed: boolean
  permissions: string[]
  roles: string[]
  /** "employee", "project"...: the group's hue under Module Colours. */
  group: string
  /** The one expanded group (accordion); toggling another closes this one. */
  openKey: string | null
  onToggle: (key: string) => void
}

function SidebarNavItem({
  item,
  isCollapsed,
  permissions,
  roles,
  group,
  openKey,
  onToggle,
}: SidebarNavItemProps) {
  const pathname = useAppPathname()

  if (!canAccess(item, permissions, roles)) return null

  if (item.children) {
    const visibleChildren = item.children.filter((c) => canAccess(c, permissions, roles))
    if (visibleChildren.length === 0) return null
    const isActive = visibleChildren.some((c) => pathname.startsWith(c.href))
    const key = groupKey(group, item)
    const open = openKey === key

    if (isCollapsed) {
      return (
        <TooltipProvider delayDuration={0}>
          <Tooltip>
            <TooltipTrigger asChild>
              <div
                data-nav-group={group}
                data-active={isActive || undefined}
                className={cn(
                  "mx-auto flex h-8 w-8 cursor-pointer items-center justify-center rounded-sm transition-colors",
                  isActive
                    ? "bg-accent text-foreground"
                    : "text-muted-foreground hover:text-foreground hover:bg-accent",
                )}
              >
                <item.icon className="h-4 w-4" data-nav-icon="" />
              </div>
            </TooltipTrigger>
            <TooltipContent side="right" className="text-xs font-medium">
              {item.label}
            </TooltipContent>
          </Tooltip>
        </TooltipProvider>
      )
    }

    return (
      <div>
        <button
          onClick={() => onToggle(key)}
          data-nav-group={group}
          className={cn(
            "flex h-8 w-full items-center gap-2.5 rounded-sm px-2.5 text-sm transition-colors",
            isActive
              ? "text-foreground font-medium"
              : "text-muted-foreground hover:text-foreground hover:bg-accent",
          )}
        >
          <item.icon className="h-4 w-4 shrink-0" data-nav-icon="" />
          <span className="flex-1 text-left">{item.label}</span>
          <ChevronDown
            className={cn(
              "h-3.5 w-3.5 opacity-50 transition-transform duration-150",
              open && "rotate-180",
            )}
          />
        </button>
        {open && (
          <div className="border-border mt-0.5 ml-6.5 space-y-0.5 border-l pl-3">
            {visibleChildren.map((child) => {
              const childActive = pathname === child.href || pathname.startsWith(child.href + "/")
              return (
                <Link
                  key={child.href}
                  href={child.href}
                  data-nav-group={group}
                  data-active={childActive || undefined}
                  className={cn(
                    "block rounded-sm px-2 py-1.5 text-[13px] transition-colors",
                    childActive
                      ? "text-foreground font-medium"
                      : "text-muted-foreground hover:text-foreground hover:bg-accent",
                  )}
                >
                  {child.label}
                </Link>
              )
            })}
          </div>
        )}
      </div>
    )
  }

  const isActive = item.href
    ? pathname === item.href || (item.href !== "/dashboard" && pathname.startsWith(item.href + "/"))
    : false

  if (isCollapsed) {
    return (
      <TooltipProvider delayDuration={0}>
        <Tooltip>
          <TooltipTrigger asChild>
            <Link
              href={item.href!}
              data-nav-group={group}
              data-active={isActive || undefined}
              className={cn(
                "relative mx-auto flex h-8 w-8 items-center justify-center rounded-sm transition-colors",
                isActive
                  ? "bg-accent text-foreground"
                  : "text-muted-foreground hover:text-foreground hover:bg-accent",
              )}
            >
              <item.icon className="h-4 w-4" data-nav-icon="" />
              {item.badge && <NavBadge badge={item.badge} collapsed />}
            </Link>
          </TooltipTrigger>
          <TooltipContent side="right" className="text-xs font-medium">
            {item.label}
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>
    )
  }

  return (
    <Link
      href={item.href!}
      data-nav-group={group}
      data-active={isActive || undefined}
      className={cn(
        "flex h-8 items-center gap-2.5 rounded-sm px-2.5 text-sm transition-colors",
        isActive
          ? "bg-accent text-foreground font-medium"
          : "text-muted-foreground hover:text-foreground hover:bg-accent",
      )}
    >
      <item.icon className="h-4 w-4 shrink-0" data-nav-icon="" />
      <span>{item.label}</span>
      {item.badge && <NavBadge badge={item.badge} collapsed={false} />}
    </Link>
  )
}

interface SidebarSectionProps {
  label: string
  items: NavItem[]
  isCollapsed: boolean
  permissions: string[]
  roles: string[]
  first?: boolean
  openKey: string | null
  onToggle: (key: string) => void
}

// When collapsed, the label becomes a thin divider (except for the first section).
function SidebarSection({
  label,
  items: allItems,
  isCollapsed,
  permissions,
  roles,
  first,
  openKey,
  onToggle,
}: SidebarSectionProps) {
  // Per-person links (My Project Cost): asked about only in a section that has one.
  const hasSalary = useHasSalaryStructure(allItems.some((i) => i.requires === "salary-structure"))
  const items = allItems.filter((i) => i.requires !== "salary-structure" || hasSalary)
  if (!items.some((item) => isItemVisible(item, permissions, roles))) return null
  const group = label.toLowerCase()

  return (
    <>
      {isCollapsed
        ? !first && <div className="border-border mx-1 my-2 border-t" />
        : !first && <div aria-hidden className="h-2" />}
      {!isCollapsed && (
        <p
          data-nav-group={group}
          className="text-muted-foreground px-2.5 pb-1 text-[10px] font-medium tracking-widest uppercase"
        >
          {label}
        </p>
      )}
      {items.map((item) => (
        <SidebarNavItem
          key={item.label}
          item={item}
          isCollapsed={isCollapsed}
          permissions={permissions}
          roles={roles}
          group={group}
          openKey={openKey}
          onToggle={onToggle}
        />
      ))}
    </>
  )
}

export function Sidebar({ session }: { session: Session }) {
  const { isCollapsed, toggle } = useSidebarStore()
  const permissions = session.user.permissions
  const roles = session.user.roles
  const pathname = useAppPathname()

  const sections = [
    { label: "Employee", items: EMPLOYEE_ITEMS, first: true },
    { label: "HRMS", items: HRMS_ITEMS },
    { label: "Project", items: projectItems(permissions.includes(PERMISSIONS.PROJECT_WRITE)) },
    { label: "Admin", items: ADMIN_ITEMS },
    { label: "Company", items: COMPANY_ITEMS },
  ]

  // One group expanded at a time. The current page's group is open by default; a click elsewhere
  // (toggle) only lasts until the next navigation, so opening a page in another group closes it.
  const activeKey = activeGroupKey(sections, pathname)
  const [choice, setChoice] = useState<{ key: string | null; pathname: string } | null>(null)
  const openKey = choice && choice.pathname === pathname ? choice.key : activeKey
  const toggleGroup = (key: string) => setChoice({ key: openKey === key ? null : key, pathname })

  // Ctrl+B (Windows/Linux) and Cmd+B (macOS) toggle the sidebar.
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "b") {
        const target = e.target as HTMLElement | null
        const tag = target?.tagName
        const isEditable =
          tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target?.isContentEditable
        if (isEditable) return
        e.preventDefault()
        toggle()
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [toggle])

  return (
    <aside
      className={cn(
        // transition-[width], not -all, so other inherited properties don't animate too.
        "bg-background border-border flex h-full min-h-0 shrink-0 flex-col border-r transition-[width] duration-200 motion-reduce:transition-none",
        isCollapsed ? "w-14" : "w-56",
      )}
    >
      {/* Theme-aware wordmark; the collapsed rail clips it to the X mark. */}
      <div
        className={cn(
          "border-border flex h-14.25 shrink-0 items-center overflow-hidden border-b",
          isCollapsed ? "justify-center px-2" : "px-4",
        )}
      >
        <div className={cn("flex items-center overflow-hidden", isCollapsed ? "w-9" : "w-auto")}>
          {/* No `priority`: CSS always hides one of the two, so a preload would be wasted. */}
          <Image
            src="/logo_white_bg-96.png"
            alt="Digitally Next"
            width={370}
            height={96}
            className="h-10 w-auto max-w-none dark:hidden"
          />
          <Image
            src="/logo_dark_bg-96.webp"
            alt="Digitally Next"
            width={370}
            height={96}
            className="hidden h-10 w-auto max-w-none dark:block"
          />
        </div>
      </div>

      <nav className="flex-1 space-y-0.5 overflow-y-auto px-2 py-3">
        {sections.map((section) => (
          <SidebarSection
            key={section.label}
            label={section.label}
            items={section.items}
            isCollapsed={isCollapsed}
            permissions={permissions}
            roles={roles}
            first={section.first}
            openKey={openKey}
            onToggle={toggleGroup}
          />
        ))}
      </nav>
    </aside>
  )
}
