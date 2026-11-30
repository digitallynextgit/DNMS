import "server-only"

import type { drive_v3 } from "googleapis"
import { DRIVE_FOLDER_MIME, driveCompany, isDriveNotFound } from "@/lib/google-drive"
import { connectedDrive, connectedDriveAccount, isRevokedGrant } from "@/lib/google-drive-oauth"

// Reading a folder that was shared (or link-shared) with the company's connected Google account,
// for the Photo Gallery's Drive import. Read-only: nothing here writes to Drive.

const SHORTCUT_MIME = "application/vnd.google-apps.shortcut"
/** Per Drive call; a hung request must never stall the import queue. */
const REQUEST_TIMEOUT_MS = 60_000
const DOWNLOAD_TIMEOUT_MS = 120_000
/** Folders listed at once while walking subfolders. */
const LIST_CONCURRENCY = 4
/** Hard stops on a huge tree, whatever is in it. */
const MAX_FOLDERS = 300
const MAX_ENTRIES = 20_000
/** appProperties lib/google-drive.ts stamps on the company's DNMS root and on project folders. */
const STORAGE_KEYS = ["dnmsRoot", "dnmsProjectId"]
/** Parent folders checked for those stamps. */
const MAX_ANCESTORS = 10

export type DriveFolderErrorCode =
  | "NOT_AVAILABLE"
  | "NOT_CONNECTED"
  | "RECONNECT"
  | "NOT_FOUND"
  | "NOT_A_FOLDER"
  | "DNMS_STORAGE"
  | "BLOCKED"
  | "TOO_LARGE"
  | "RATE_LIMITED"
  /** A download Drive turned down although the file can be read and downloaded: its limits. */
  | "REFUSED"
  | "UNAVAILABLE"

/** A Drive problem with a message fit to show the person, and the HTTP status to answer with. */
export class DriveFolderError extends Error {
  constructor(
    public readonly code: DriveFolderErrorCode,
    message: string,
    public readonly status: number,
  ) {
    super(message)
    this.name = "DriveFolderError"
  }
}

export interface FolderDrive {
  drive: drive_v3.Drive
  /** The connected account, named in every "share it with" hint. */
  email: string
}

/** The company's connected Drive account, or a DriveFolderError saying why there is none. */
export async function folderDrive(): Promise<FolderDrive> {
  if (!(await driveCompany())) {
    throw new DriveFolderError(
      "NOT_AVAILABLE",
      "Importing from Google Drive isn't available for this company.",
      403,
    )
  }
  const [account, drive] = await Promise.all([connectedDriveAccount(), connectedDrive()])
  if (!account || !drive) {
    throw new DriveFolderError(
      "NOT_CONNECTED",
      "Google Drive isn't connected. An admin can connect it in Admin > Integrations.",
      400,
    )
  }
  return { drive, email: account.email }
}

export function noAccessMessage(email: string): string {
  return `DNMS can't open that folder. Share it with ${email} (Viewer is enough) or set it to "Anyone with the link", then try again.`
}

type Keyed = { id: string; resourceKey?: string | null }

/** Link-shared items with a resource key are only readable when the key rides along. */
function keyHeaders(items: Keyed[]): Record<string, string> {
  const keys = items.filter((i) => i.resourceKey).map((i) => `${i.id}/${i.resourceKey}`)
  return keys.length > 0 ? { "X-Goog-Drive-Resource-Keys": keys.join(",") } : {}
}

function httpStatus(e: unknown): number | null {
  const err = e as { code?: unknown; status?: unknown; response?: { status?: unknown } }
  for (const v of [err?.response?.status, err?.status, err?.code]) {
    if (typeof v === "number") return v
    if (typeof v === "string" && /^\d{3}$/.test(v)) return Number(v)
  }
  return null
}

function driveReason(e: unknown): string | null {
  const err = e as {
    errors?: { reason?: string }[]
    response?: { data?: { error?: { errors?: { reason?: string }[] } } }
  }
  return err?.errors?.[0]?.reason ?? err?.response?.data?.error?.errors?.[0]?.reason ?? null
}

const RATE_REASONS = new Set(["rateLimitExceeded", "userRateLimitExceeded"])
/** The owner (or Google) stops this file being downloaded at all. */
const BLOCKED_REASONS = new Set([
  "cannotDownloadFile",
  "cannotDownloadAbusiveFile",
  "fileNotDownloadable",
  "cannotCopyFile",
])

/** A googleapis failure as a DriveFolderError. Unknown failures are logged, never shown raw. */
export function toDriveFolderError(e: unknown, email: string): DriveFolderError {
  if (e instanceof DriveFolderError) return e
  const status = httpStatus(e)
  if (isRevokedGrant(e) || status === 401) {
    return new DriveFolderError(
      "RECONNECT",
      "The Google Drive connection has stopped working. An admin needs to reconnect it in Admin > Integrations.",
      400,
    )
  }
  const reason = driveReason(e)
  if (status === 429 || (status === 403 && reason && RATE_REASONS.has(reason))) {
    return new DriveFolderError(
      "RATE_LIMITED",
      "Google Drive is busy right now. Try again in a minute.",
      429,
    )
  }
  if (status === 403 && reason && BLOCKED_REASONS.has(reason)) {
    return new DriveFolderError("BLOCKED", "Its owner doesn't allow downloading it.", 403)
  }
  if (isDriveNotFound(e) || status === 403) {
    return new DriveFolderError("NOT_FOUND", noAccessMessage(email), 404)
  }
  console.error("[drive-folder] unexpected Drive error:", e)
  return new DriveFolderError(
    "UNAVAILABLE",
    "Google Drive didn't answer. Try again in a minute.",
    503,
  )
}

export interface DriveFolderMeta {
  id: string
  name: string
  resourceKey: string | null
}

/** The folder a link points at (following a shortcut to a folder). Files, bins and misses throw. */
export async function getFolderMeta(
  fd: FolderDrive,
  folderId: string,
  resourceKey?: string | null,
): Promise<DriveFolderMeta> {
  let f: drive_v3.Schema$File
  try {
    const res = await fd.drive.files.get(
      {
        fileId: folderId,
        supportsAllDrives: true,
        fields:
          "id,name,mimeType,trashed,resourceKey,shortcutDetails(targetId,targetMimeType,targetResourceKey)",
      },
      { headers: keyHeaders([{ id: folderId, resourceKey }]), timeout: REQUEST_TIMEOUT_MS },
    )
    f = res.data
  } catch (e) {
    throw toDriveFolderError(e, fd.email)
  }

  const target = f.shortcutDetails
  if (f.mimeType === SHORTCUT_MIME && target?.targetMimeType === DRIVE_FOLDER_MIME) {
    if (target.targetId) return getFolderMeta(fd, target.targetId, target.targetResourceKey)
  }
  if (f.trashed) {
    throw new DriveFolderError(
      "NOT_FOUND",
      "That folder is in the Google Drive bin. Restore it first.",
      404,
    )
  }
  if (f.mimeType !== DRIVE_FOLDER_MIME) {
    throw new DriveFolderError(
      "NOT_A_FOLDER",
      "That link opens a file, not a folder. Open the folder in Drive and copy its link.",
      422,
    )
  }
  return {
    id: f.id ?? folderId,
    name: f.name?.trim() || "Untitled folder",
    resourceKey: f.resourceKey ?? resourceKey ?? null,
  }
}

/**
 * Refuse a folder in DNMS's own Drive storage (the company's DNMS root or a project folder, or
 * anything below them): project files belong to their project's members, and the connected
 * account can read them all. Walks up the parents; one it can't see ends the walk.
 */
export async function assertNotDnmsStorage(
  fd: FolderDrive,
  folder: { id: string; resourceKey?: string | null },
): Promise<void> {
  let current: Keyed | null = folder
  for (let depth = 0; current && depth <= MAX_ANCESTORS; depth++) {
    let f: drive_v3.Schema$File
    try {
      const res = await fd.drive.files.get(
        { fileId: current.id, supportsAllDrives: true, fields: "id,parents,appProperties" },
        { headers: keyHeaders([current]), timeout: REQUEST_TIMEOUT_MS },
      )
      f = res.data
    } catch (e) {
      const status = httpStatus(e)
      if (depth > 0 && (isDriveNotFound(e) || status === 403)) return
      throw toDriveFolderError(e, fd.email)
    }
    const stamps = f.appProperties ?? {}
    if (STORAGE_KEYS.some((k) => k in stamps)) {
      throw new DriveFolderError(
        "DNMS_STORAGE",
        "That folder is part of DNMS's project file storage, which can't be imported into the gallery. Copy the photos to a separate Drive folder and import that.",
        403,
      )
    }
    const parent = f.parents?.[0]
    current = parent ? { id: parent } : null
  }
}

export interface DriveImageFile {
  id: string
  name: string
  /** As Drive reports it, lower-cased. */
  mimeType: string
  /** Bytes; null when Drive gives none. */
  size: number | null
  resourceKey: string | null
  /** Subfolder path under the pasted folder ("" for the folder itself), e.g. "Day 1/Stage". */
  path: string
}

export interface FolderImageListing {
  /** Sorted by subfolder path, then name, numbers in natural order (IMG_2 before IMG_10). */
  images: DriveImageFile[]
  /** Files that are not accepted images (HEIC, RAW, videos, documents, shortcuts...). */
  unsupported: number
  /** Folders directly inside the pasted one, read or not. */
  subfolders: number
  /** Folders read, the pasted one included. */
  foldersRead: number
  /** Stopped at a cap (images, subfolder depth or tree size), so the folder holds more. */
  truncated: boolean
}

const DEFAULT_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"])

interface FolderToRead extends Keyed {
  path: string
  depth: number
}

/** A folder's entries; `more` when the entry budget ran out with pages still to read. */
async function listChildren(
  fd: FolderDrive,
  folder: FolderToRead,
  budget: { entries: number },
): Promise<{ files: drive_v3.Schema$File[]; more: boolean }> {
  const out: drive_v3.Schema$File[] = []
  const id = folder.id.replace(/\\/g, "\\\\").replace(/'/g, "\\'")
  let pageToken: string | undefined
  do {
    const res = await fd.drive.files.list(
      {
        q: `'${id}' in parents and trashed = false`,
        fields: "nextPageToken,files(id,name,mimeType,size,resourceKey,appProperties)",
        pageSize: 1000,
        supportsAllDrives: true,
        includeItemsFromAllDrives: true,
        pageToken,
      },
      { headers: keyHeaders([folder]), timeout: REQUEST_TIMEOUT_MS },
    )
    const files = res.data.files ?? []
    out.push(...files)
    budget.entries -= files.length
    pageToken = res.data.nextPageToken ?? undefined
  } while (pageToken && budget.entries > 0)
  return { files: out, more: pageToken !== undefined }
}

/**
 * Every accepted image in a folder (and, with `recursive`, its subfolders up to `maxDepth` levels),
 * in a stable order. Stops at `maxImages` and reports `truncated`. Folders are read a few at a time.
 */
export async function listFolderImages(
  fd: FolderDrive,
  folderId: string,
  opts: {
    resourceKey?: string | null
    recursive: boolean
    maxImages: number
    maxDepth: number
    /** Defaults to JPEG, PNG, WEBP and GIF. */
    isImage?: (mimeType: string) => boolean
  },
): Promise<FolderImageListing> {
  const isImage = opts.isImage ?? ((t: string) => DEFAULT_IMAGE_TYPES.has(t))
  const images: DriveImageFile[] = []
  const seenFiles = new Set<string>()
  const seenFolders = new Set<string>([folderId])
  const queue: FolderToRead[] = [
    { id: folderId, resourceKey: opts.resourceKey ?? null, path: "", depth: 0 },
  ]
  const budget = { entries: MAX_ENTRIES }
  let unsupported = 0
  let subfolders = 0
  let foldersRead = 0
  let truncated = false

  try {
    while (queue.length > 0) {
      if (images.length >= opts.maxImages || budget.entries <= 0) {
        truncated = true
        break
      }
      const wave = queue.splice(0, LIST_CONCURRENCY)
      const listed = await Promise.all(wave.map((f) => listChildren(fd, f, budget)))
      foldersRead += wave.length
      // A folder cut off mid-listing holds more, even when it was the last one to read.
      if (listed.some((l) => l.more)) truncated = true

      wave.forEach((folder, i) => {
        for (const c of listed[i]?.files ?? []) {
          if (!c.id) continue
          const mimeType = (c.mimeType ?? "").toLowerCase()
          if (mimeType === DRIVE_FOLDER_MIME) {
            if (folder.depth === 0) subfolders++
            if (!opts.recursive || seenFolders.has(c.id)) continue
            // Never into DNMS's own storage (see assertNotDnmsStorage), even when nested here.
            if (STORAGE_KEYS.some((k) => k in (c.appProperties ?? {}))) continue
            if (folder.depth + 1 > opts.maxDepth || seenFolders.size >= MAX_FOLDERS) {
              truncated = true
              continue
            }
            seenFolders.add(c.id)
            const name = c.name?.trim() || "Untitled folder"
            queue.push({
              id: c.id,
              resourceKey: c.resourceKey ?? null,
              path: folder.path ? `${folder.path}/${name}` : name,
              depth: folder.depth + 1,
            })
            continue
          }
          // A file can sit in two folders of the tree; it is still one photo.
          if (seenFiles.has(c.id)) continue
          seenFiles.add(c.id)
          if (!isImage(mimeType)) {
            unsupported++
            continue
          }
          if (images.length >= opts.maxImages) {
            truncated = true
            continue
          }
          images.push({
            id: c.id,
            name: c.name?.trim() || "photo",
            mimeType,
            size: c.size ? Number(c.size) : null,
            resourceKey: c.resourceKey ?? null,
            path: folder.path,
          })
        }
      })
    }
  } catch (e) {
    throw toDriveFolderError(e, fd.email)
  }

  const collator = new Intl.Collator("en", { numeric: true, sensitivity: "base" })
  images.sort((a, b) => collator.compare(a.path, b.path) || collator.compare(a.name, b.name))
  return { images, unsupported, subfolders, foldersRead, truncated }
}

/**
 * Why a download got a 403 that names no reason. A streamed response's error body is dropped, so
 * the rate limit, "downloads disabled" and "no access" can't be told apart from it; the file's
 * metadata, read as JSON, can.
 */
async function refusedDownloadError(
  fd: FolderDrive,
  file: Keyed,
  opts: { parents?: Keyed[]; signal?: AbortSignal },
): Promise<DriveFolderError> {
  let f: drive_v3.Schema$File
  try {
    const res = await fd.drive.files.get(
      { fileId: file.id, supportsAllDrives: true, fields: "id,trashed,capabilities(canDownload)" },
      {
        headers: keyHeaders([file, ...(opts.parents ?? [])]),
        timeout: REQUEST_TIMEOUT_MS,
        signal: opts.signal,
      },
    )
    f = res.data
  } catch (e) {
    // Its own reason when it has one (a rate limit included); a 403/404 means no access.
    return toDriveFolderError(e, fd.email)
  }
  if (f.trashed) return new DriveFolderError("NOT_FOUND", noAccessMessage(fd.email), 404)
  if (f.capabilities?.canDownload === false) {
    return new DriveFolderError("BLOCKED", "Its owner doesn't allow downloading it.", 403)
  }
  // Readable and downloadable, so the refusal was Google's limits: worth another try later.
  return new DriveFolderError(
    "REFUSED",
    "Google Drive turned the download down for now. Try again later.",
    503,
  )
}

/**
 * A file's bytes, refusing anything over `maxBytes` mid-download (Drive's reported size can be
 * missing). `parents` adds the folders' resource keys for link-shared trees.
 */
export async function downloadFolderFile(
  fd: FolderDrive,
  file: Keyed,
  opts: { maxBytes: number; parents?: Keyed[]; signal?: AbortSignal },
): Promise<Buffer> {
  try {
    const res = await fd.drive.files.get(
      { fileId: file.id, alt: "media", supportsAllDrives: true },
      {
        responseType: "stream",
        headers: keyHeaders([file, ...(opts.parents ?? [])]),
        timeout: DOWNLOAD_TIMEOUT_MS,
        signal: opts.signal,
      },
    )
    const stream = res.data as unknown as AsyncIterable<Buffer | Uint8Array | string>
    const chunks: Buffer[] = []
    let total = 0
    for await (const chunk of stream) {
      const buf = typeof chunk === "string" ? Buffer.from(chunk) : Buffer.from(chunk)
      total += buf.length
      // Leaving the loop early closes the stream, so the rest is never downloaded.
      if (total > opts.maxBytes) {
        throw new DriveFolderError(
          "TOO_LARGE",
          `Larger than ${Math.round(opts.maxBytes / 1024 / 1024)} MB`,
          413,
        )
      }
      chunks.push(buf)
    }
    return Buffer.concat(chunks, total)
  } catch (e) {
    if (!(e instanceof DriveFolderError) && httpStatus(e) === 403 && !driveReason(e)) {
      throw await refusedDownloadError(fd, file, opts)
    }
    throw toDriveFolderError(e, fd.email)
  }
}
