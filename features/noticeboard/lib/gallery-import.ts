// Google Drive import rules and state, shared by the importer and the album page. Pure.

/** Largest Drive photo copied. Bigger than the upload cap (15 MB): camera originals run large. */
export const MAX_IMPORT_BYTES = 25 * 1024 * 1024
/** Photos one import takes; the rest of a bigger folder is reported as truncated. */
export const MAX_IMPORT_FILES = 2000
/** Subfolder levels read below the pasted folder. */
export const MAX_FOLDER_DEPTH = 5
/** Claims per file: the first try plus one retry. */
export const MAX_ATTEMPTS = 2
/** A try that failed for a reason that may pass is retried no sooner than this after its claim. */
export const RETRY_AFTER_MS = 5 * 60_000
/** Files in a row failing for a passing reason: Drive or storage is down, not one file bad. */
export const OUTAGE_STREAK = 2

export type ImportStatus = "QUEUED" | "RUNNING" | "DONE" | "FAILED" | "CANCELLED"
export type ImportItemStatus = "PENDING" | "SENDING" | "DONE" | "SKIPPED" | "FAILED"

export const ACTIVE_IMPORT_STATUSES: ImportStatus[] = ["QUEUED", "RUNNING"]

export function isImportActive(status: string | null | undefined): boolean {
  return status === "QUEUED" || status === "RUNNING"
}

export interface ImportCounts {
  imported: number
  skipped: number
  failed: number
  /** PENDING + SENDING: not settled yet. */
  remaining: number
}

/** Counters from a groupBy of an import's items by status. */
export function countsFromGroups(groups: { status: string; count: number }[]): ImportCounts {
  const out: ImportCounts = { imported: 0, skipped: 0, failed: 0, remaining: 0 }
  for (const g of groups) {
    if (g.status === "DONE") out.imported += g.count
    else if (g.status === "SKIPPED") out.skipped += g.count
    else if (g.status === "FAILED") out.failed += g.count
    else out.remaining += g.count
  }
  return out
}

/** How the import ends once nothing is left: FAILED only when files failed and none came in. */
export function finalImportStatus(c: { imported: number; failed: number }): ImportStatus {
  return c.imported === 0 && c.failed > 0 ? "FAILED" : "DONE"
}

/** What happened to one claimed file. */
export type ItemOutcome =
  | { kind: "done"; photoId: string }
  | { kind: "skipped"; reason: string }
  /** Permanent: no retry would help (deleted from Drive, no access). */
  | { kind: "failed"; reason: string }
  /** Possibly temporary (network, Google or storage hiccup): retried while attempts remain. */
  | { kind: "retry"; reason: string }
  /** Google asked us to slow down: back in the queue, and this try doesn't count. */
  | { kind: "rate-limited" }

export interface ItemUpdate {
  status: ImportItemStatus
  error: string | null
  photoId: string | null
  /** Hand back the attempt the claim took. */
  refundAttempt: boolean
  /** Keep the claim time, so the retry waits RETRY_AFTER_MS instead of coming straight back. */
  waitBeforeRetry: boolean
  /** End this pass: Google asked us to slow down, or every file is failing just now. */
  pause: boolean
}

function settledUpdate(
  status: ImportItemStatus,
  error: string | null,
  photoId: string | null,
): ItemUpdate {
  return { status, error, photoId, refundAttempt: false, waitBeforeRetry: false, pause: false }
}

/** Back in the queue without using a try, and the pass ends. */
function paused(): ItemUpdate {
  return {
    status: "PENDING",
    error: null,
    photoId: null,
    refundAttempt: true,
    waitBeforeRetry: false,
    pause: true,
  }
}

/**
 * The row update for a claimed file, `attempts` already counting this claim. `streak` is how many
 * files just before it in this pass failed for a passing reason: with this one that makes an outage,
 * which pauses the queue instead of using up every file's retry.
 */
export function itemUpdateFor(outcome: ItemOutcome, attempts: number, streak = 0): ItemUpdate {
  switch (outcome.kind) {
    case "done":
      return settledUpdate("DONE", null, outcome.photoId)
    case "skipped":
      return settledUpdate("SKIPPED", outcome.reason, null)
    case "failed":
      return settledUpdate("FAILED", outcome.reason, null)
    case "retry": {
      if (streak + 1 >= OUTAGE_STREAK) return paused()
      const again = attempts < MAX_ATTEMPTS
      return {
        ...settledUpdate(again ? "PENDING" : "FAILED", outcome.reason, null),
        waitBeforeRetry: again,
      }
    }
    case "rate-limited":
      return paused()
  }
}

/** Share of the queued files settled, 0-100. */
export function importPercent(c: {
  total: number
  imported: number
  skipped: number
  failed: number
}): number {
  if (c.total <= 0) return 0
  return Math.min(100, Math.round(((c.imported + c.skipped + c.failed) / c.total) * 100))
}

/** "1 photo", "2,000 photos". */
export function pluralize(n: number, one: string, many = `${one}s`): string {
  return `${n.toLocaleString("en-IN")} ${n === 1 ? one : many}`
}

/** "480 photos imported · 3 skipped · 2 failed", dropping zero parts. */
export function importResultLine(c: { imported: number; skipped: number; failed: number }): string {
  const parts = [`${pluralize(c.imported, "photo")} imported`]
  if (c.skipped) parts.push(`${c.skipped.toLocaleString("en-IN")} skipped`)
  if (c.failed) parts.push(`${c.failed.toLocaleString("en-IN")} failed`)
  return parts.join(" · ")
}
