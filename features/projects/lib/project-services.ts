import type { ProjectTeamName } from "./project-teams"

/**
 * Services a project can include, in the order they are listed everywhere. Each ticked service gets
 * its own monthly calendar (`calendar`), managed by the service's owner.
 */
export const PROJECT_SERVICES = [
  {
    code: "SMO",
    label: "SMO",
    name: "SMO",
    calendar: { name: "SMO Calendar", tabs: ["Meta", "LinkedIn", "YouTube", "X"] },
  },
  {
    code: "SEO",
    label: "Organic",
    name: "Organic: SEO | AEO | GEO",
    calendar: { name: "Organic Calendar", tabs: ["Calendar"] },
  },
  {
    code: "PM",
    label: "Paid",
    name: "Paid Ads",
    calendar: { name: "Paid Ads Calendar", tabs: ["Calendar"] },
  },
  {
    code: "WEB",
    label: "Web",
    name: "Website and Sub Domains + Lead Forms",
    calendar: { name: "Website Calendar", tabs: ["Calendar"] },
  },
  {
    code: "ALL",
    label: "All.",
    name: "Alliances and Partners",
    calendar: { name: "Alliances & Partnerships Calendar", tabs: ["Calendar"] },
  },
  {
    code: "MSG",
    label: "Email/WA/SMS",
    name: "Email, WhatsApp & SMS",
    calendar: { name: "Email / WhatsApp / SMS Calendar", tabs: ["Calendar"] },
  },
  {
    code: "DPR",
    label: "PR",
    name: "Media and PR",
    calendar: { name: "Media and PR Calendar", tabs: ["Calendar"] },
  },
  {
    code: "BD",
    label: "BD/Off.",
    name: "BD/Offline",
    calendar: { name: "BD / Offline Calendar", tabs: ["Calendar"] },
  },
  {
    code: "ECOM",
    label: "E-com",
    name: "E-commerce/Q-commerce/Marketplaces",
    calendar: { name: "E-commerce Calendar", tabs: ["Calendar"] },
  },
  {
    code: "INF",
    label: "Inf.",
    name: "Influencers & Collaborations",
    calendar: { name: "Influencers & Collabs Calendar", tabs: ["Calendar"] },
  },
  {
    code: "DA",
    label: "Data",
    name: "Data & Analytics",
    calendar: { name: "Data & Analytics Calendar", tabs: ["Calendar"] },
  },
] as const

/**
 * No longer offered when picking a project's services, but still valid: projects already on these
 * codes keep their calendars, owners and goals. CAMP also drives the Planner, so it never goes.
 */
export const LEGACY_SERVICES = [
  {
    code: "CAMP",
    label: "Camp.",
    name: "Campaign Planning",
    calendar: { name: "Campaign Planning Calendar", tabs: ["Calendar"] },
  },
  {
    code: "BRAND",
    label: "Brand",
    name: "Branding Kit",
    calendar: { name: "Branding Kit Calendar", tabs: ["Calendar"] },
  },
] as const

/** Everything a stored service code may be: the eleven on offer, then the retired ones. */
export const SERVICE_CATALOGUE = [...PROJECT_SERVICES, ...LEGACY_SERVICES] as const

/** Campaign Planning sets the direction every other calendar follows. */
export const LEAD_SERVICE = "CAMP"

export type ProjectServiceCode = (typeof SERVICE_CATALOGUE)[number]["code"]
/** One of the eleven a project can be given. */
export type OfferedServiceCode = (typeof PROJECT_SERVICES)[number]["code"]

const ORDER = new Map<string, number>(SERVICE_CATALOGUE.map((s, i) => [s.code, i]))

export function isProjectService(code: unknown): code is ProjectServiceCode {
  return typeof code === "string" && ORDER.has(code)
}

/** Known codes only, each once, in catalogue order. Anything else is dropped. */
export function normaliseServices(input: unknown): ProjectServiceCode[] {
  if (!Array.isArray(input)) return []
  const codes = [...new Set(input.filter(isProjectService))]
  return codes.sort((a, b) => ORDER.get(a)! - ORDER.get(b)!)
}

export function serviceInfo(code: string) {
  return SERVICE_CATALOGUE.find((s) => s.code === code)
}

/** Names services were called before the Nov 2026 rename, so tabs made back then still match. */
const FORMER_NAMES: Record<string, string> = {
  "Social Media": "SMO",
  "SEO / AEO / GEO": "SEO",
  "Paid Performance": "PM",
  Website: "WEB",
  "Alliances & Partnerships": "ALL",
  "Digital PR": "DPR",
  "BD / Sales": "BD",
  "Offline Marketing": "BD",
  "Influencers & Collabs": "INF",
}

/** The service a tab named after one is for - by today's name or the one it had when it was made. */
export function serviceByName(tab: string) {
  const byName = SERVICE_CATALOGUE.find((s) => s.name === tab)
  if (byName) return byName
  const code = FORMER_NAMES[tab]
  return code ? serviceInfo(code) : undefined
}

/** The teams (PROJECT_TEAMS names) that usually make a service's work - suggestions, not rules. */
export const SERVICE_TEAMS: Record<ProjectServiceCode, readonly ProjectTeamName[]> = {
  SMO: ["SMO", "DESIGN", "VIDEO", "CONTENT"],
  SEO: ["ORGANIC PROMOTION", "CONTENT", "WEB"],
  PM: ["PAID PROMOTION", "DESIGN", "VIDEO"],
  WEB: ["WEB", "DESIGN", "CONTENT"],
  ALL: ["ALLIANCES & PARTNERSHIPS"],
  MSG: ["CONTENT", "DESIGN"],
  DPR: ["PR", "CONTENT"],
  BD: ["AM", "DESIGN"],
  ECOM: ["WEB", "DESIGN", "CONTENT", "PAID PROMOTION"],
  INF: ["SMO", "VIDEO", "CONTENT"],
  DA: ["DATA ANALYTICS", "WEB"],
  CAMP: ["AM", "DESIGN", "CONTENT"],
  BRAND: ["DESIGN"],
}

export function serviceTeams(code: string | null | undefined): readonly string[] {
  return isProjectService(code) ? SERVICE_TEAMS[code] : []
}

/** The person answering for one service on a project. */
export interface ServiceOwner {
  service: string
  employee: { id: string; firstName: string; lastName: string; profilePhoto: string | null }
  /** Always-on cover for the owner: the same powers on the service's calendars. */
  secondaryEmployee?: {
    id: string
    firstName: string
    lastName: string
    profilePhoto: string | null
  } | null
}

/** "SEO (Priya Sharma), Web" - for exports and other plain-text places. */
export function servicesText(services: readonly string[], owners: readonly ServiceOwner[] = []) {
  return normaliseServices(services)
    .map((code) => {
      const label = serviceInfo(code)?.label ?? code
      const owner = owners.find((o) => o.service === code)?.employee
      return owner ? `${label} (${`${owner.firstName} ${owner.lastName}`.trim()})` : label
    })
    .join(", ")
}

export const SHORT_NAME_MAX = 24

/** Trimmed, inner spaces collapsed; empty means "no short name". */
export function normaliseShortName(raw: unknown): string | null {
  if (typeof raw !== "string") return null
  const s = raw.trim().replace(/\s+/g, " ")
  return s || null
}

/** Why a short name can't be used, or null when it's fine. */
export function shortNameProblem(shortName: string): string | null {
  if (shortName.length > SHORT_NAME_MAX)
    return `Keep the short name to ${SHORT_NAME_MAX} characters.`
  if (!/^[\p{L}\p{N}][\p{L}\p{N} &.+-]*$/u.test(shortName))
    return "Use letters and numbers (spaces, &, ., + and - are fine), starting with a letter or number."
  return null
}
