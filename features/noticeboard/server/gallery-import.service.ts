// Google Drive folder -> new gallery album. Starting an import reads the folder and queues one item
// per photo; the scheduler (server/scheduler.ts) copies a few per tick. Each item is claimed
// PENDING -> SENDING conditionally, so overlapping ticks never copy a file twice and a deploy
// mid-import just resumes. Everything here reads Drive as the company's connected Google account,
// which is why every entry point needs gallery:write.

import "server-only"

import type { Prisma } from "@prisma/client"
import type { Session } from "next-auth"
import { db } from "@/server/db"
import { createAuditLog, actorStampId } from "@/lib/audit"
import { isB2Configured } from "@/lib/storage"
import { currentTenant } from "@/server/tenant-context"
import { ok, fail, runAction, serialize, type ActionResult } from "@/server/action-result"
import { parseDriveFolderUrl, DriveLinkError, type DriveFolderRef } from "@/lib/google-drive-link"
import {
  DriveFolderError,
  assertNotDnmsStorage,
  downloadFolderFile,
  folderDrive,
  getFolderMeta,
  listFolderImages,
  type DriveFolderMeta,
  type DriveImageFile,
  type FolderDrive,
  type FolderImageListing,
} from "@/lib/google-drive-folder"
import { albumSchema } from "../schemas/noticeboard.schema"
import { driveImportSchema, drivePreviewSchema } from "../schemas/gallery-import.schema"
import { GALLERY_IMAGE_TYPES, normalizeImageType, sniffImageType } from "../lib/gallery-files"
import {
  ACTIVE_IMPORT_STATUSES,
  MAX_ATTEMPTS,
  MAX_FOLDER_DEPTH,
  MAX_IMPORT_BYTES,
  MAX_IMPORT_FILES,
  RETRY_AFTER_MS,
  countsFromGroups,
  finalImportStatus,
  isImportActive,
  itemUpdateFor,
  type ImportCounts,
  type ItemOutcome,
} from "../lib/gallery-import"
import { addPhotoToAlbum } from "./gallery-photo.service"
import { newAlbumRow } from "./noticeboard.service"

/** Files of one import looked at per pass, before the next import gets a turn. */
const BATCH_SIZE = 6
/** One tick keeps copying this long, then hands back to the scheduler. */
const TICK_BUDGET_MS = 40_000
/** A SENDING item older than this belongs to a worker that died (deploy, crash). */
const STUCK_AFTER_MS = 10 * 60_000
/** One file may take this long (download, resize, upload) before this try is given up. */
const ITEM_TIMEOUT_MS = 3 * 60_000
/** After an outage-like run of failures, a company's queue rests this long before trying again. */
const OUTAGE_REST_MS = 2 * 60_000
/** "Check folder" results the import right after it reuses instead of reading Drive again. */
const SCAN_TTL_MS = 10 * 60_000
const SCAN_CACHE_MAX = 20
/** Failed and skipped files listed on the status route. */
const PROBLEMS_LIMIT = 200
/** photos.size and items.size are INT. */
const MAX_INT = 2_147_483_647

const STATUS_SELECT = {
  id: true,
  albumId: true,
  status: true,
  sourceUrl: true,
  folderName: true,
  includeSubfolders: true,
  total: true,
  imported: true,
  skipped: true,
  failed: true,
  unsupported: true,
  truncated: true,
  error: true,
  createdAt: true,
  startedAt: true,
  finishedAt: true,
} as const

const isImportableImage = (mimeType: string) =>
  GALLERY_IMAGE_TYPES.includes(normalizeImageType(mimeType))

/** Link and Drive problems become the person's message; anything else stays a logged 500. */
async function driveAction<T>(fn: () => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  return runAction(async () => {
    try {
      return await fn()
    } catch (e) {
      if (e instanceof DriveLinkError) return fail(e.message, { code: "INVALID_LINK" }, 422)
      if (e instanceof DriveFolderError) return fail(e.message, { code: e.code }, e.status)
      throw e
    }
  })
}

// ---------------------------------------------------------------------------------------------
// Reading the folder

interface FolderScan {
  meta: DriveFolderMeta
  listing: FolderImageListing
  email: string
}

const scanCache = new Map<string, { scan: FolderScan; at: number }>()

/** The folder and its photos. `reuse` takes a recent "Check folder" result when there is one. */
async function scanFolder(
  ref: DriveFolderRef,
  recursive: boolean,
  opts: { reuse: boolean },
): Promise<FolderScan> {
  const fd = await folderDrive()
  const key = [
    currentTenant()?.tenantId ?? "",
    fd.email,
    ref.folderId,
    ref.resourceKey ?? "",
    recursive ? "all" : "top",
  ].join("|")
  const hit = scanCache.get(key)
  if (opts.reuse && hit && Date.now() - hit.at < SCAN_TTL_MS) return hit.scan

  const meta = await getFolderMeta(fd, ref.folderId, ref.resourceKey)
  await assertNotDnmsStorage(fd, meta)
  const listing = await listFolderImages(fd, meta.id, {
    resourceKey: meta.resourceKey,
    recursive,
    maxImages: MAX_IMPORT_FILES,
    maxDepth: MAX_FOLDER_DEPTH,
    isImage: isImportableImage,
  })
  const scan: FolderScan = { meta, listing, email: fd.email }
  scanCache.delete(key)
  scanCache.set(key, { scan, at: Date.now() })
  // Map keeps insertion order, so the first key is the oldest.
  if (scanCache.size > SCAN_CACHE_MAX) {
    const oldest = scanCache.keys().next().value
    if (oldest !== undefined) scanCache.delete(oldest)
  }
  return scan
}

/** Photos the import copies, and those over the size cap that it leaves out. */
function splitBySize(images: DriveImageFile[]): {
  queued: DriveImageFile[]
  tooLarge: number
} {
  const queued = images.filter((i) => i.size === null || i.size <= MAX_IMPORT_BYTES)
  return { queued, tooLarge: images.length - queued.length }
}

export interface DrivePreview {
  folderId: string
  folderName: string
  /** Photos the import would copy. */
  imageCount: number
  /** Files left out: not JPG/PNG/WEBP/GIF (HEIC, RAW, videos...) or photos over 25 MB. */
  skippedCount: number
  /** The part of skippedCount that is photos over 25 MB. */
  tooLargeCount: number
  /** Folders directly inside, so the dialog only offers "Include subfolders" when there are any. */
  subfolderCount: number
  includeSubfolders: boolean
  truncated: boolean
  /** The account the folder must be shared with. */
  connectedEmail: string
}

/** Whether Drive import can be offered here, and which account folders must be shared with. */
export async function getDriveImportAvailability(): Promise<ActionResult<unknown>> {
  return runAction(async () => {
    try {
      const fd = await folderDrive()
      return ok(
        serialize({
          data: { available: true, connected: true, connectedEmail: fd.email, message: null },
        }),
      )
    } catch (e) {
      if (!(e instanceof DriveFolderError)) throw e
      return ok(
        serialize({
          data: {
            // Another company: no Drive at all, so the button stays hidden.
            available: e.code !== "NOT_AVAILABLE",
            connected: false,
            connectedEmail: null,
            message: e.message,
          },
        }),
      )
    }
  })
}

/** "Check folder": what an import of this link would copy. Always reads Drive afresh. */
export async function previewDriveFolder(body: unknown): Promise<ActionResult<unknown>> {
  return driveAction(async () => {
    const input = drivePreviewSchema.parse(body)
    const ref = parseDriveFolderUrl(input.url)
    const scan = await scanFolder(ref, input.includeSubfolders, { reuse: false })
    const { queued, tooLarge } = splitBySize(scan.listing.images)
    const preview: DrivePreview = {
      folderId: scan.meta.id,
      folderName: scan.meta.name,
      imageCount: queued.length,
      skippedCount: scan.listing.unsupported + tooLarge,
      tooLargeCount: tooLarge,
      subfolderCount: scan.listing.subfolders,
      includeSubfolders: input.includeSubfolders,
      truncated: scan.listing.truncated,
      connectedEmail: scan.email,
    }
    return ok(serialize({ data: preview }))
  })
}

// ---------------------------------------------------------------------------------------------
// Starting, watching and stopping an import

/**
 * Create the album (same rules as createAlbum: slug, audit log), the import and one item per photo,
 * in one transaction. The copying happens in the background; the caller kicks the queue.
 */
export async function startDriveImport(
  body: unknown,
  session: Session,
): Promise<ActionResult<unknown>> {
  return driveAction(async () => {
    const input = driveImportSchema.parse(body)
    const ref = parseDriveFolderUrl(input.url)
    if (!(await isB2Configured())) {
      return fail("Backblaze B2 storage is not configured.", undefined, 500)
    }

    const scan = await scanFolder(ref, input.includeSubfolders, { reuse: true })
    const { queued, tooLarge } = splitBySize(scan.listing.images)
    if (queued.length === 0) {
      const hint =
        !input.includeSubfolders && scan.listing.subfolders > 0
          ? " Turn on Include subfolders to look inside its folders."
          : ""
      return fail(
        tooLarge > 0
          ? `Every photo in "${scan.meta.name}" is larger than 25 MB, the most an import copies.`
          : `"${scan.meta.name}" has no JPG, PNG, WEBP or GIF photos.${hint}`,
        undefined,
        422,
      )
    }

    const album = albumSchema.parse({
      title: input.title || scan.meta.name.slice(0, 150),
      description: input.description,
      eventDate: input.eventDate,
    })
    const row = await newAlbumRow(album, session.user.id)
    const importId = crypto.randomUUID()

    await db.$transaction(
      async (tx) => {
        await tx.photoAlbum.create({ data: row, select: { id: true } })
        await tx.galleryImport.create({
          data: {
            id: importId,
            albumId: row.id,
            sourceUrl: input.url,
            folderId: scan.meta.id,
            resourceKey: scan.meta.resourceKey,
            folderName: scan.meta.name.slice(0, 300),
            includeSubfolders: input.includeSubfolders,
            total: queued.length,
            unsupported: scan.listing.unsupported + tooLarge,
            truncated: scan.listing.truncated,
            createdById: actorStampId(session),
          },
          select: { id: true },
        })
        // Top-level createMany, not a nested create: the tenant guard only stamps top-level writes.
        await tx.galleryImportItem.createMany({
          data: queued.map((img, position) => ({
            importId,
            driveFileId: img.id,
            resourceKey: img.resourceKey,
            name: img.name.slice(0, 300),
            mimeType: normalizeImageType(img.mimeType),
            size: img.size === null ? null : Math.min(img.size, MAX_INT),
            position,
          })),
        })
      },
      { timeout: 30_000 },
    )

    await createAuditLog(session, {
      action: "album:create",
      module: "company",
      entityType: "PhotoAlbum",
      entityId: row.id,
      changes: { title: row.title, source: "google-drive" },
    })
    await createAuditLog(session, {
      action: "gallery-import:start",
      module: "company",
      entityType: "GalleryImport",
      entityId: importId,
      changes: {
        albumId: row.id,
        folderId: scan.meta.id,
        folderName: scan.meta.name,
        includeSubfolders: input.includeSubfolders,
        photos: queued.length,
      },
    })

    return ok(
      serialize({ data: { albumId: row.id, slug: row.slug, importId, total: queued.length } }),
    )
  })
}

/** Counters plus the files that didn't come in (failed, or skipped with a reason), failed first. */
export async function getImportStatus(importId: string): Promise<ActionResult<unknown>> {
  return runAction(async () => {
    const row = await db.galleryImport.findUnique({
      where: { id: importId },
      select: STATUS_SELECT,
    })
    if (!row) return fail("Import not found", undefined, 404)
    const problems = await db.galleryImportItem.findMany({
      // Skipped without a reason = the import was stopped before reaching it; not a problem.
      where: { importId, status: { in: ["FAILED", "SKIPPED"] }, error: { not: null } },
      select: { name: true, status: true, error: true },
      orderBy: [{ status: "asc" }, { position: "asc" }],
      take: PROBLEMS_LIMIT,
    })
    const settled = row.imported + row.skipped + row.failed
    return ok(
      serialize({ data: { ...row, remaining: Math.max(0, row.total - settled), problems } }),
    )
  })
}

/** Stop an import: files not started are skipped; a file mid-copy still lands. */
export async function cancelImport(
  importId: string,
  session: Session,
): Promise<ActionResult<unknown>> {
  return runAction(async () => {
    const row = await db.galleryImport.findUnique({
      where: { id: importId },
      select: { status: true, albumId: true, folderName: true },
    })
    if (!row) return fail("Import not found", undefined, 404)
    if (!isImportActive(row.status)) return fail("This import has already finished", undefined, 409)

    await stopImport(importId, "CANCELLED", null)
    await createAuditLog(session, {
      action: "gallery-import:cancel",
      module: "company",
      entityType: "GalleryImport",
      entityId: importId,
      changes: { albumId: row.albumId, folderName: row.folderName },
    })
    const fresh = await db.galleryImport.findUnique({
      where: { id: importId },
      select: STATUS_SELECT,
    })
    return ok(serialize({ data: fresh }))
  })
}

// ---------------------------------------------------------------------------------------------
// The queue

async function refreshCounts(importId: string): Promise<ImportCounts> {
  const groups = await db.galleryImportItem.groupBy({
    by: ["status"],
    where: { importId },
    _count: { _all: true },
  })
  const counts = countsFromGroups(groups.map((g) => ({ status: g.status, count: g._count._all })))
  await db.galleryImport.updateMany({
    where: { id: importId },
    data: { imported: counts.imported, skipped: counts.skipped, failed: counts.failed },
  })
  return counts
}

/** Close the import once nothing is pending or mid-copy. Never reopens a stopped one. */
async function finishIfDrained(importId: string): Promise<void> {
  const counts = await refreshCounts(importId)
  if (counts.remaining > 0) return
  await db.galleryImport.updateMany({
    where: { id: importId, status: { in: ACTIVE_IMPORT_STATUSES } },
    data: { status: finalImportStatus(counts), finishedAt: new Date() },
  })
}

/**
 * End an import early. The status goes first so a worker draining it can't mark it DONE; at worst
 * one file it already claimed still lands.
 */
async function stopImport(
  importId: string,
  status: "CANCELLED" | "FAILED",
  error: string | null,
): Promise<void> {
  await db.galleryImport.updateMany({
    where: { id: importId, status: { in: ACTIVE_IMPORT_STATUSES } },
    data: { status, error, finishedAt: new Date() },
  })
  // No reason: stopped, not a problem (an earlier failed try's reason would list it as one).
  await db.galleryImportItem.updateMany({
    where: { importId, status: "PENDING" },
    data: { status: "SKIPPED", error: null },
  })
  await refreshCounts(importId)
}

/**
 * Items left SENDING by a worker that died. Back to PENDING while tries remain; a file that has used
 * them is failed, so one that keeps killing the worker can't loop forever. A stopped import's
 * leftovers are skipped.
 */
export async function requeueStuckImportItems(): Promise<number> {
  const cutoff = new Date(Date.now() - STUCK_AFTER_MS)
  const stuck = await db.galleryImportItem.findMany({
    where: { status: "SENDING", claimedAt: { lt: cutoff } },
    select: {
      id: true,
      importId: true,
      attempts: true,
      galleryImport: { select: { status: true } },
    },
    take: 500,
  })
  let requeued = 0
  for (const item of stuck) {
    const live = isImportActive(item.galleryImport.status)
    const data = !live
      ? { status: "SKIPPED", error: null, claimedAt: null }
      : item.attempts >= MAX_ATTEMPTS
        ? { status: "FAILED", error: "The import stopped while copying this file", claimedAt: null }
        : { status: "PENDING", claimedAt: null }
    // Conditional, in case the worker finishes it right now after all.
    const { count } = await db.galleryImportItem.updateMany({
      where: { id: item.id, status: "SENDING", claimedAt: { lt: cutoff } },
      data,
    })
    if (count > 0 && data.status === "PENDING") requeued++
  }
  for (const importId of new Set(stuck.map((s) => s.importId))) await finishIfDrained(importId)
  return requeued
}

interface ImportWork {
  id: string
  albumId: string
  folderId: string
  resourceKey: string | null
  createdById: string | null
  status: string
}

interface ItemWork {
  id: string
  driveFileId: string
  resourceKey: string | null
  name: string
  attempts: number
}

/** Beyond ItemOutcome: the album (and so this import) was deleted, or Drive is unusable for all. */
type CopyResult = ItemOutcome | { kind: "album-gone" } | { kind: "fatal"; message: string }

function outcomeForDownloadError(e: unknown): CopyResult {
  if (!(e instanceof DriveFolderError)) {
    console.error("[gallery-import] download failed:", e)
    return { kind: "retry", reason: "Could not download it from Google Drive" }
  }
  switch (e.code) {
    case "TOO_LARGE":
      return { kind: "skipped", reason: e.message }
    case "NOT_FOUND":
      return { kind: "failed", reason: "No longer in the folder, or DNMS can't open it" }
    case "BLOCKED":
      return { kind: "failed", reason: e.message }
    case "RATE_LIMITED":
      return { kind: "rate-limited" }
    case "REFUSED":
      return { kind: "retry", reason: "Google Drive turned the download down for now" }
    case "RECONNECT":
    case "NOT_CONNECTED":
    case "NOT_AVAILABLE":
      return { kind: "fatal", message: e.message }
    default:
      return { kind: "retry", reason: "Google Drive didn't answer" }
  }
}

async function importedPhotoId(albumId: string, driveFileId: string): Promise<string | null> {
  const photo = await db.photo.findFirst({
    where: { albumId, sourceDriveFileId: driveFileId },
    select: { id: true },
  })
  return photo?.id ?? null
}

/** Download one file and add it to the album. Never throws. */
async function copyItem(
  fd: FolderDrive,
  imp: ImportWork,
  item: ItemWork,
  signal: AbortSignal,
): Promise<CopyResult> {
  try {
    // An earlier try may have saved the photo and died before marking the item: count it, copy nothing.
    const existing = await importedPhotoId(imp.albumId, item.driveFileId)
    if (existing) return { kind: "done", photoId: existing }

    let bytes: Buffer
    try {
      bytes = await downloadFolderFile(
        fd,
        { id: item.driveFileId, resourceKey: item.resourceKey },
        {
          maxBytes: MAX_IMPORT_BYTES,
          parents: [{ id: imp.folderId, resourceKey: imp.resourceKey }],
          signal,
        },
      )
    } catch (e) {
      return outcomeForDownloadError(e)
    }
    if (signal.aborted) return { kind: "retry", reason: "Took too long to copy" }

    // Drive's type comes from the file name; the bytes decide.
    const contentType = sniffImageType(bytes)
    if (!contentType)
      return { kind: "skipped", reason: "Not a readable JPG, PNG, WEBP or GIF image" }

    try {
      const photo = await addPhotoToAlbum({
        albumId: imp.albumId,
        buffer: bytes,
        contentType,
        fileName: item.name,
        uploadedById: imp.createdById,
        sourceDriveFileId: item.driveFileId,
      })
      return { kind: "done", photoId: photo.id }
    } catch (e) {
      // Another worker got there first (the unique album + Drive file index).
      if ((e as { code?: string })?.code === "P2002") {
        const winner = await importedPhotoId(imp.albumId, item.driveFileId)
        if (winner) return { kind: "done", photoId: winner }
      }
      // The album was deleted mid-import; addPhotoToAlbum already removed the uploaded files.
      if ((await db.photoAlbum.count({ where: { id: imp.albumId } })) === 0) {
        return { kind: "album-gone" }
      }
      throw e
    }
  } catch (e) {
    console.error("[gallery-import] could not copy", item.driveFileId, e)
    return { kind: "retry", reason: "Could not save the photo" }
  }
}

/** copyItem with a time limit; a hung file must not hold the queue. */
async function copyWithTimeout(
  fd: FolderDrive,
  imp: ImportWork,
  item: ItemWork,
): Promise<CopyResult> {
  const controller = new AbortController()
  let timer: NodeJS.Timeout | undefined
  const timedOut = new Promise<CopyResult>((resolve) => {
    timer = setTimeout(() => {
      controller.abort()
      resolve({ kind: "retry", reason: "Took too long to copy" })
    }, ITEM_TIMEOUT_MS)
  })
  try {
    return await Promise.race([copyItem(fd, imp, item, controller.signal), timedOut])
  } finally {
    clearTimeout(timer)
  }
}

interface BatchResult {
  claimed: number
  imported: number
  skipped: number
  failed: number
  /** End this tick: Google asked us to slow down, or files keep failing one after another. */
  paused: "rate-limited" | "outage" | null
  /** Drive can't be used at all: every import stops with this message. */
  fatal: string | null
}

/** Shared by the batches of one tick. */
interface TickState {
  /** Files in a row, across imports, that failed for a reason that may pass. */
  streak: number
}

/**
 * PENDING files that may be claimed now: never tried, requeued, or past the wait after a failed try
 * (which keeps its claim time), so a short outage doesn't use up a file's retry seconds later.
 */
function readyToClaim(): Prisma.GalleryImportItemWhereInput {
  return {
    status: "PENDING",
    OR: [{ claimedAt: null }, { claimedAt: { lt: new Date(Date.now() - RETRY_AFTER_MS) } }],
  }
}

/** Up to BATCH_SIZE files of one import, in folder order, each claimed just before it is copied. */
async function runImportBatch(
  fd: FolderDrive,
  imp: ImportWork,
  deadline: number,
  tick: TickState,
): Promise<BatchResult> {
  const r: BatchResult = {
    claimed: 0,
    imported: 0,
    skipped: 0,
    failed: 0,
    paused: null,
    fatal: null,
  }
  const candidates = await db.galleryImportItem.findMany({
    where: { importId: imp.id, ...readyToClaim() },
    orderBy: { position: "asc" },
    take: BATCH_SIZE,
    select: { id: true, driveFileId: true, resourceKey: true, name: true, attempts: true },
  })
  if (candidates.length === 0) {
    await finishIfDrained(imp.id)
    return r
  }
  if (imp.status === "QUEUED") {
    await db.galleryImport.updateMany({
      where: { id: imp.id, status: "QUEUED" },
      data: { status: "RUNNING", startedAt: new Date() },
    })
  }

  for (const item of candidates) {
    if (Date.now() >= deadline) break
    // Claim first: the PENDING condition stops two overlapping ticks copying the same file.
    const claim = await db.galleryImportItem.updateMany({
      where: { id: item.id, ...readyToClaim() },
      // requeueStuckImportItems measures staleness from claimedAt.
      data: { status: "SENDING", claimedAt: new Date(), attempts: { increment: 1 } },
    })
    if (claim.count === 0) continue
    r.claimed++

    const result = await copyWithTimeout(fd, imp, item)
    // Its rows went with the album; nothing left to update.
    if (result.kind === "album-gone") return r
    if (result.kind === "fatal") {
      // Not this file's fault: back in the queue without using a try.
      await db.galleryImportItem.updateMany({
        where: { id: item.id, status: "SENDING" },
        data: { status: "PENDING", claimedAt: null, attempts: { decrement: 1 } },
      })
      r.fatal = result.message
      return r
    }

    const update = itemUpdateFor(result, item.attempts + 1, tick.streak)
    tick.streak = result.kind === "retry" ? tick.streak + 1 : 0
    await db.galleryImportItem.updateMany({
      where: { id: item.id, status: "SENDING" },
      data: {
        status: update.status,
        error: update.error,
        photoId: update.photoId,
        // Kept for a retry: readyToClaim waits RETRY_AFTER_MS from it.
        ...(update.waitBeforeRetry ? {} : { claimedAt: null }),
        ...(update.refundAttempt ? { attempts: { decrement: 1 } } : {}),
      },
    })
    if (update.status === "DONE") r.imported++
    else if (update.status === "SKIPPED") r.skipped++
    else if (update.status === "FAILED") r.failed++
    // Live counters, so the album page's progress moves file by file.
    await refreshCounts(imp.id)

    if (update.pause) {
      r.paused = result.kind === "rate-limited" ? "rate-limited" : "outage"
      break
    }
  }
  await finishIfDrained(imp.id)
  return r
}

/** Company -> until when its queue rests after an outage. Per process, which is enough to space
 *  the probes out; a restart simply probes once more. */
const restingUntil = new Map<string, number>()

export interface GalleryImportTickResult {
  imports: number
  imported: number
  skipped: number
  failed: number
  requeued: number
}

/**
 * One scheduler pass for the current tenant: requeue stuck files, then copy files round-robin
 * across running imports (oldest first) until the time budget is used or nothing is left. Files
 * failing one after another end the pass and rest the queue, so an outage costs a try now and
 * then instead of failing every file it reaches.
 */
export async function runGalleryImportTick(
  budgetMs = TICK_BUDGET_MS,
): Promise<GalleryImportTickResult> {
  const summary: GalleryImportTickResult = {
    imports: 0,
    imported: 0,
    skipped: 0,
    failed: 0,
    requeued: await requeueStuckImportItems(),
  }
  const tenantKey = currentTenant()?.tenantId ?? ""
  if ((restingUntil.get(tenantKey) ?? 0) > Date.now()) return summary
  restingUntil.delete(tenantKey)

  const deadline = Date.now() + budgetMs
  const touched = new Set<string>()
  const tick: TickState = { streak: 0 }
  let fd: FolderDrive | null = null

  const stopAll = async (message: string) => {
    const live = await db.galleryImport.findMany({
      where: { status: { in: ACTIVE_IMPORT_STATUSES } },
      select: { id: true },
    })
    for (const imp of live) await stopImport(imp.id, "FAILED", message)
    console.error(`[gallery-import] stopped ${live.length} import(s): ${message}`)
  }

  while (Date.now() < deadline) {
    const active: ImportWork[] = await db.galleryImport.findMany({
      where: { status: { in: ACTIVE_IMPORT_STATUSES } },
      orderBy: { createdAt: "asc" },
      take: 5,
      select: {
        id: true,
        albumId: true,
        folderId: true,
        resourceKey: true,
        createdById: true,
        status: true,
      },
    })
    if (active.length === 0) break

    // Only once there is work: without Drive or storage, nothing can move.
    if (!fd) {
      try {
        if (!(await isB2Configured())) {
          throw new DriveFolderError(
            "UNAVAILABLE",
            "File storage (Backblaze B2) is not configured.",
            500,
          )
        }
        fd = await folderDrive()
      } catch (e) {
        if (!(e instanceof DriveFolderError)) throw e
        await stopAll(e.message)
        break
      }
    }

    let progressed = false
    for (const imp of active) {
      if (Date.now() >= deadline) break
      const r = await runImportBatch(fd, imp, deadline, tick)
      summary.imported += r.imported
      summary.skipped += r.skipped
      summary.failed += r.failed
      if (r.claimed > 0) {
        progressed = true
        touched.add(imp.id)
      }
      if (r.fatal) {
        await stopAll(r.fatal)
        summary.imports = touched.size
        return summary
      }
      if (r.paused) {
        if (r.paused === "outage") {
          restingUntil.set(tenantKey, Date.now() + OUTAGE_REST_MS)
          console.warn(
            `[gallery-import] files keep failing (Drive or storage down?); resting ${OUTAGE_REST_MS / 60_000} min`,
          )
        }
        summary.imports = touched.size
        return summary
      }
    }
    if (!progressed) break
  }

  summary.imports = touched.size
  return summary
}
