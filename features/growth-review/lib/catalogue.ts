// The Growth review sheet (the H2S weekly review, first built as a stand-alone app): the standard
// metrics every project can use, and the small rules the table, the API and the tests share. PURE.
//
// Differences from the stand-alone app, on purpose:
// - Rows that ask for two numbers ("Revenue / orders", "CTR / Average Position", ...) take two
//   numbers; the old box only took one.
// - MER is a multiple ("3.5x"), not a percentage, and the rates are marked as rates.
// - Keys are stable words, not serial ids, so a project's choice survives any reordering.

/** "₹" in front, "%" or "x" after, or nothing. */
export type GrowthUnit = "₹" | "%" | "x" | ""

export interface GrowthPart {
  /** What the number is, shown when a metric has two ("Revenue", "Orders"). */
  label: string
  unit: GrowthUnit
  /** A fall is the good direction (COD share, average position). */
  lowerIsBetter?: boolean
}

export interface GrowthMetric {
  key: string
  channel: string
  name: string
  howTo: string
  healthy: string
  parts: readonly GrowthPart[]
}

const one = (unit: GrowthUnit, lowerIsBetter = false): readonly GrowthPart[] => [
  { label: "", unit, ...(lowerIsBetter ? { lowerIsBetter } : {}) },
]

/** In the sheet's order: Sr. no is the position here (or in the project's own selection). */
export const GROWTH_METRICS: readonly GrowthMetric[] = [
  {
    key: "revenue-orders",
    channel: "Overall",
    name: "Revenue / orders",
    howTo: "Sum of net sales; count of orders in the week",
    healthy: "Trend up",
    parts: [
      { label: "Revenue", unit: "₹" },
      { label: "Orders", unit: "" },
    ],
  },
  {
    key: "mer",
    channel: "Overall",
    name: "MER (marketing efficiency ratio)",
    howTo: "Total revenue / total marketing spend",
    healthy: "3-5x or higher",
    parts: one("x"),
  },
  {
    key: "site-conversion",
    channel: "Overall",
    name: "Site conversion rate",
    howTo: "Orders / sessions",
    healthy: "1.5-3%",
    parts: one("%"),
  },
  {
    key: "aov",
    channel: "Overall",
    name: "AOV (average order value)",
    howTo: "Revenue / orders",
    healthy: "Trend up",
    parts: one("₹"),
  },
  {
    key: "prepaid-share",
    channel: "Overall",
    name: "Prepaid share (India)",
    howTo: "Prepaid orders / total orders",
    healthy: "50% or higher",
    parts: one("%"),
  },
  {
    key: "cod-share",
    channel: "Overall",
    name: "COD share",
    howTo: "COD orders shipped / total orders",
    healthy: "Under 15-20% overall",
    parts: one("%", true),
  },
  {
    key: "repeat-rate",
    channel: "Overall",
    name: "Repeat purchase rate (12 months)",
    howTo: "Customers with 2+ orders / total customers in the period",
    healthy: "2-10%",
    parts: one("%"),
  },
  {
    key: "non-brand-clicks",
    channel: "SEO",
    name: "Non-brand clicks",
    howTo: "Filter out queries containing the brand name, then read totals",
    healthy: "Trend up",
    parts: one(""),
  },
  {
    key: "impressions",
    channel: "SEO",
    name: "Impressions",
    howTo: "Total impressions",
    healthy: "Trend up",
    parts: one(""),
  },
  {
    key: "ctr-position",
    channel: "SEO",
    name: "CTR / Average Position",
    howTo: "CTR / Average position of website",
    healthy: "Trend up",
    parts: [
      { label: "CTR", unit: "%" },
      { label: "Avg. position", unit: "", lowerIsBetter: true },
    ],
  },
  {
    key: "organic-revenue-share",
    channel: "SEO",
    name: "Organic revenue share",
    howTo: "Revenue from Organic Search / total revenue",
    healthy: "20-30% for mature stores",
    parts: one("%"),
  },
  {
    key: "reach-engagement",
    channel: "SMO",
    name: "Reach and engagement rate",
    howTo: "(Likes + comments + saves + shares) / reach",
    healthy: "Engagement 1-3% (Instagram)",
    parts: [
      { label: "Reach", unit: "" },
      { label: "Engagement", unit: "%" },
    ],
  },
  {
    key: "social-sessions",
    channel: "SMO",
    name: "Social sessions and conversion rate",
    howTo: "Purchases from social sessions / social sessions",
    healthy: "About 1%",
    parts: [
      { label: "Sessions", unit: "" },
      { label: "Conversion", unit: "%" },
    ],
  },
  {
    key: "email-sessions",
    channel: "Email / WhatsApp / SMS",
    name: "Email Sessions",
    howTo: "Sessions through Emails",
    healthy: "Trend up",
    parts: one(""),
  },
  {
    key: "add-to-cart",
    channel: "Ecommerce (store + marketplaces)",
    name: "Product page to add-to-cart",
    howTo: "Add-to-cart sessions / product page view sessions",
    healthy: "Trend up",
    parts: one("%"),
  },
  {
    key: "branded-search-lift",
    channel: "PR",
    name: "Branded search lift",
    howTo: "This week's brand-query clicks and impressions",
    healthy: "About +10% month over month",
    parts: [
      { label: "Clicks", unit: "" },
      { label: "Impressions", unit: "" },
    ],
  },
  {
    key: "question-queries",
    channel: "AEO",
    name: "Question-query clicks and impressions",
    howTo: "Clicks and impressions from question-style queries",
    healthy: "Trend up",
    parts: [
      { label: "Clicks", unit: "" },
      { label: "Impressions", unit: "" },
    ],
  },
  {
    key: "ai-referral-sessions",
    channel: "GEO",
    name: "AI referral sessions",
    howTo: "Sessions from AI sources",
    healthy: "Trend up",
    parts: one(""),
  },
]

const BY_KEY = new Map(GROWTH_METRICS.map((m) => [m.key, m]))

export function growthMetric(key: string): GrowthMetric | undefined {
  return BY_KEY.get(key)
}

/** Channels in the sheet's order. */
export const GROWTH_CHANNELS: readonly string[] = [...new Set(GROWTH_METRICS.map((m) => m.channel))]

/** The metrics a project uses, in sheet order. An empty or stale choice means all of them. */
export function selectedMetrics(keys: readonly string[]): GrowthMetric[] {
  const chosen = GROWTH_METRICS.filter((m) => keys.includes(m.key))
  return chosen.length > 0 ? chosen : [...GROWTH_METRICS]
}

/** The longest a single number may be, like the stand-alone app's box. */
export const MAX_NUMBER_LENGTH = 15

/** Keep only digits and one dot, so a box never holds letters. */
export function sanitizeNumber(raw: string): string {
  let s = raw.replace(/[^\d.]/g, "")
  const dot = s.indexOf(".")
  if (dot !== -1) s = s.slice(0, dot + 1) + s.slice(dot + 1).replace(/\./g, "")
  return s.slice(0, MAX_NUMBER_LENGTH)
}

/** "59438/12" -> ["59438", "12"], padded to the metric's number of parts. */
export function splitValue(value: string, parts: number): string[] {
  const pieces = value === "" ? [] : value.split("/")
  return Array.from({ length: parts }, (_, i) => pieces[i] ?? "")
}

/** The parts back into one stored value; all empty -> "". */
export function joinValue(pieces: readonly string[]): string {
  return pieces.every((p) => p === "") ? "" : pieces.join("/")
}

/** A stored value the metric accepts: one number per part (each may be empty), "/" between. */
export function isValidValue(value: string, parts: number): boolean {
  if (value === "") return true
  const pieces = value.split("/")
  if (pieces.length !== parts) return false
  return pieces.every((p) => p.length <= MAX_NUMBER_LENGTH && /^\d*\.?\d*$/.test(p))
}

/** Percent change from previous to current, or null when either is missing or previous is 0. */
export function changePercent(previous: string, current: string): number | null {
  if (previous === "" || current === "") return null
  const a = Number(previous)
  const b = Number(current)
  if (!Number.isFinite(a) || !Number.isFinite(b) || a === 0) return null
  return ((b - a) / Math.abs(a)) * 100
}
