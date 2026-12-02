// Analytics > Growth metrics: the weekly scorecard. The standard metric set every project starts
// with, and the small rules the table, the API and the seeding share. PURE.

export const CHANNELS = [
  "Overall",
  "SEO",
  "SMO",
  "Email / WhatsApp / SMS",
  "Ecommerce",
  "PR",
  "AEO",
  "GEO",
] as const
export type Channel = (typeof CHANNELS)[number]

/** CURRENCY ₹, PERCENT %, COUNT whole things, RATIO a multiple (3.5x), NUMBER anything else. */
export const UNITS = ["CURRENCY", "PERCENT", "COUNT", "RATIO", "NUMBER"] as const
export type Unit = (typeof UNITS)[number]

/** Which direction is an improvement when there is no healthy band to judge against. */
export const GOOD_WHEN = ["UP", "DOWN"] as const
export type GoodWhen = (typeof GOOD_WHEN)[number]

export interface MetricSeed {
  channel: Channel
  name: string
  unit: Unit
  howTo: string
  healthyMin?: number
  healthyMax?: number
  goodWhen?: GoodWhen
  healthyNote?: string
  /**
   * Where it sits in the sheet. Fixed per metric (not its index here), so a metric added to the
   * set later slots into place on projects that were seeded before it existed.
   */
  order: number
  /** Names it had before, so a project seeded under an old name is not given a second copy. */
  formerNames?: string[]
}

/**
 * The standard set, from the agency's weekly review sheet (the H2S Growth Metrics review). Rows
 * that held two numbers in one cell ("59438 / 12 Orders", "CTR / Average Position") are split, so
 * every metric carries one number and can be trended and compared against its band.
 */
export const STANDARD_METRICS: MetricSeed[] = [
  {
    channel: "Overall",
    name: "Revenue",
    unit: "CURRENCY",
    howTo: "Sum of net sales in the week.",
    healthyNote: "Trend up",
    order: 0,
  },
  {
    channel: "Overall",
    name: "Orders",
    unit: "COUNT",
    howTo: "Count of orders in the week.",
    healthyNote: "Trend up",
    order: 10,
  },
  {
    channel: "Overall",
    name: "MER (marketing efficiency ratio)",
    unit: "RATIO",
    howTo: "Total revenue / total marketing spend.",
    healthyMin: 3,
    healthyNote: "3-5x or higher",
    order: 20,
  },
  {
    channel: "Overall",
    name: "Site conversion rate",
    unit: "PERCENT",
    howTo: "Orders / sessions.",
    healthyMin: 1.5,
    healthyMax: 3,
    order: 30,
  },
  {
    channel: "Overall",
    name: "AOV (average order value)",
    unit: "CURRENCY",
    howTo: "Revenue / orders.",
    healthyNote: "Trend up",
    order: 40,
  },
  {
    channel: "Overall",
    name: "Prepaid share (India)",
    unit: "PERCENT",
    howTo: "Prepaid orders / total orders.",
    healthyMin: 50,
    healthyNote: "50% or higher",
    order: 50,
  },
  {
    channel: "Overall",
    name: "COD share",
    unit: "PERCENT",
    howTo: "COD orders shipped / total orders.",
    healthyMax: 20,
    goodWhen: "DOWN",
    healthyNote: "Under 15-20% overall",
    order: 60,
  },
  {
    channel: "Overall",
    name: "Repeat purchase rate (12 months)",
    unit: "PERCENT",
    howTo: "Customers with 2+ orders / total customers in the period.",
    healthyMin: 2,
    healthyMax: 10,
    order: 70,
  },
  {
    channel: "SEO",
    name: "Non-brand clicks",
    unit: "COUNT",
    howTo: "Filter out queries containing the brand name, then read total clicks.",
    healthyNote: "Trend up",
    order: 80,
  },
  {
    channel: "SEO",
    name: "Impressions",
    unit: "COUNT",
    howTo: "Total impressions.",
    healthyNote: "Trend up",
    order: 90,
  },
  {
    channel: "SEO",
    name: "CTR",
    unit: "PERCENT",
    howTo: "Clicks / impressions.",
    healthyNote: "Trend up",
    order: 100,
  },
  {
    channel: "SEO",
    name: "Average position",
    unit: "NUMBER",
    howTo: "Average position of the website across queries.",
    goodWhen: "DOWN",
    healthyNote: "Lower is better",
    order: 110,
  },
  {
    channel: "SEO",
    name: "Organic revenue share",
    unit: "PERCENT",
    howTo: "Revenue from organic search / total revenue.",
    healthyMin: 20,
    healthyMax: 30,
    healthyNote: "20-30% for mature stores",
    order: 120,
  },
  {
    channel: "SMO",
    name: "Reach",
    unit: "COUNT",
    howTo: "Accounts reached across social in the week.",
    healthyNote: "Trend up",
    order: 130,
  },
  {
    channel: "SMO",
    name: "Engagement rate",
    unit: "PERCENT",
    howTo: "(Likes + comments + saves + shares) / reach.",
    healthyMin: 1,
    healthyMax: 3,
    healthyNote: "1-3% (Instagram)",
    order: 140,
  },
  {
    channel: "SMO",
    name: "Social sessions",
    unit: "COUNT",
    howTo: "Sessions from social sources in the week.",
    healthyNote: "Trend up",
    order: 145,
  },
  {
    channel: "SMO",
    name: "Social conversion rate",
    unit: "PERCENT",
    howTo: "Purchases from social sessions / social sessions.",
    healthyMin: 1,
    healthyNote: "About 1%",
    order: 150,
  },
  {
    channel: "Email / WhatsApp / SMS",
    name: "Email sessions",
    unit: "COUNT",
    howTo: "Sessions that came through emails.",
    healthyNote: "Trend up",
    order: 155,
  },
  {
    channel: "Email / WhatsApp / SMS",
    name: "Revenue per recipient session",
    unit: "CURRENCY",
    howTo: "Attributed revenue / recipient sessions.",
    healthyNote: "Trend up",
    order: 160,
  },
  {
    channel: "Ecommerce",
    name: "Product page to add-to-cart",
    unit: "PERCENT",
    howTo: "Add-to-cart sessions / product page view sessions.",
    healthyNote: "Trend up",
    order: 170,
  },
  {
    channel: "PR",
    name: "Branded search clicks",
    unit: "COUNT",
    howTo: "This week's brand-query clicks.",
    healthyNote: "About +10% month over month",
    order: 180,
    formerNames: ["Branded search lift"],
  },
  {
    channel: "PR",
    name: "Branded search impressions",
    unit: "COUNT",
    howTo: "This week's brand-query impressions.",
    healthyNote: "About +10% month over month",
    order: 185,
  },
  {
    channel: "AEO",
    name: "Question-query clicks",
    unit: "COUNT",
    howTo: "Clicks from question-style queries (who, what, how, why, is, can...).",
    healthyNote: "Trend up",
    order: 190,
  },
  {
    channel: "AEO",
    name: "Question-query impressions",
    unit: "COUNT",
    howTo: "Impressions from question-style queries.",
    healthyNote: "Trend up",
    order: 195,
  },
  {
    channel: "GEO",
    name: "AI referral sessions",
    unit: "COUNT",
    howTo: "Sessions from AI sources.",
    healthyNote: "Trend up",
    order: 200,
  },
]

/** How far back the comparison column looks, in weeks. 1 = the week before. */
export const COMPARE_WEEKS = [1, 2, 4] as const

/** The longest number a box takes, like the old review sheet's box. */
export const MAX_NUMBER_LENGTH = 15

/** Keep only digits and one dot, so a box never holds letters or a second dot. */
export function sanitizeNumber(raw: string): string {
  let s = raw.replace(/[^\d.]/g, "")
  const dot = s.indexOf(".")
  if (dot !== -1) s = s.slice(0, dot + 1) + s.slice(dot + 1).replace(/\./g, "")
  return s.slice(0, MAX_NUMBER_LENGTH)
}

/** What a box shows around its number: "₹" in front, "%" or "x" after. */
export function unitAffix(unit: string): { prefix?: string; suffix?: string } {
  switch (unit) {
    case "CURRENCY":
      return { prefix: "₹" }
    case "PERCENT":
      return { suffix: "%" }
    case "RATIO":
      return { suffix: "x" }
    default:
      return {}
  }
}

/** A box's text as a number, or null when it is empty or not a number. */
export function parseMetricInput(raw: string): number | null {
  const t = raw.trim()
  if (t === "" || t === ".") return null
  const n = Number(t)
  return Number.isFinite(n) ? n : null
}

/** The healthy band in words, for the column. */
export function bandText(m: {
  healthyNote?: string | null
  healthyMin?: number | null
  healthyMax?: number | null
}): string {
  if (m.healthyNote) return m.healthyNote
  if (m.healthyMin != null && m.healthyMax != null) return `${m.healthyMin}-${m.healthyMax}`
  if (m.healthyMin != null) return `${m.healthyMin} or more`
  if (m.healthyMax != null) return `${m.healthyMax} or less`
  return "-"
}

/** The Monday of a date's week, as "yyyy-MM-dd". Weeks run Monday-Sunday, like the work digest. */
export function weekStartOf(value: Date | string): string {
  const d = typeof value === "string" ? new Date(`${value.slice(0, 10)}T00:00:00.000Z`) : value
  const utc = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()))
  // getUTCDay: 0 = Sunday, so Sunday steps back 6 days rather than 0.
  const back = (utc.getUTCDay() + 6) % 7
  utc.setUTCDate(utc.getUTCDate() - back)
  return utc.toISOString().slice(0, 10)
}

/** `shift` weeks away from a given Monday: -1 is the week before. */
export function shiftWeek(weekStart: string, shift: number): string {
  const d = new Date(`${weekStart}T00:00:00.000Z`)
  d.setUTCDate(d.getUTCDate() + shift * 7)
  return d.toISOString().slice(0, 10)
}

/** "10 - 16 Nov 2026", the label above a week's column. */
export function weekLabel(weekStart: string): string {
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
  const a = new Date(`${weekStart}T00:00:00.000Z`)
  const b = new Date(a)
  b.setUTCDate(b.getUTCDate() + 6)
  const sameMonth = a.getUTCMonth() === b.getUTCMonth()
  const left = sameMonth ? `${a.getUTCDate()}` : `${a.getUTCDate()} ${months[a.getUTCMonth()]}`
  return `${left} - ${b.getUTCDate()} ${months[b.getUTCMonth()]} ${b.getUTCFullYear()}`
}

/** How a number is written in the table. */
export function formatMetricValue(value: number | null | undefined, unit: string): string {
  if (value == null) return "-"
  const round = (n: number, dp: number) =>
    n.toLocaleString("en-IN", { minimumFractionDigits: 0, maximumFractionDigits: dp })
  switch (unit) {
    case "CURRENCY":
      return `₹${round(value, 0)}`
    case "PERCENT":
      return `${round(value, 2)}%`
    case "RATIO":
      return `${round(value, 2)}x`
    case "COUNT":
      return round(value, 0)
    default:
      return round(value, 2)
  }
}

/** The change between two weeks, as a percentage of the earlier one. Null when it cannot be read. */
export function changePercent(
  current: number | null | undefined,
  previous: number | null | undefined,
): number | null {
  if (current == null || previous == null || previous === 0) return null
  return ((current - previous) / Math.abs(previous)) * 100
}

export type Health = "good" | "warn" | "bad" | "unknown"

/** Judge a value against its band. Without a band there is nothing to judge, so "unknown". */
export function healthOf(
  value: number | null | undefined,
  metric: { healthyMin?: number | null; healthyMax?: number | null; goodWhen?: string | null },
): Health {
  if (value == null) return "unknown"
  const { healthyMin, healthyMax } = metric
  if (healthyMin == null && healthyMax == null) return "unknown"
  const low = healthyMin != null && value < healthyMin
  const high = healthyMax != null && value > healthyMax
  if (!low && !high) return "good"
  // Only one end set means the other side is open, so missing it is a real miss, not a near miss.
  if (healthyMin != null && healthyMax != null) return "warn"
  return "bad"
}

/** Did this week move the right way? Used for the arrow's colour, not its direction. */
export function movedWell(
  current: number | null | undefined,
  previous: number | null | undefined,
  goodWhen: string | null | undefined,
): boolean | null {
  if (current == null || previous == null || current === previous) return null
  return goodWhen === "DOWN" ? current < previous : current > previous
}
