// Reading a pasted Google Drive folder link. Pure, so the import dialog and the server share it
// and it is unit-tested without Drive.

export interface DriveFolderRef {
  folderId: string
  /** Older "anyone with the link" folders need it on every request (?resourcekey=...). */
  resourceKey?: string
}

/** The link can't be used; `message` is shown to the person as is. */
export class DriveLinkError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "DriveLinkError"
  }
}

const ID = /^[A-Za-z0-9_-]{10,}$/
const KEY = /^[A-Za-z0-9_-]+$/

const NOT_DRIVE =
  "Paste a Google Drive folder link, like https://drive.google.com/drive/folders/..."
const FILE_LINK =
  "That is a link to a single file. Open the folder that holds the photos in Drive and copy its link."
const DOCS_LINK =
  "That is a Google Docs link. Paste the link of the Drive folder that holds the photos."
const PHOTOS_LINK =
  "Google Photos albums can't be imported. Put the photos in a Google Drive folder and paste the folder's link."
const NO_FOLDER =
  "That Drive link doesn't point to a folder. Open the folder in Drive and copy its link."

/** Drive paths that are always a single file, even with ?id=. */
const FILE_PATH = /^\/(file\/|uc$|thumbnail$|u\/\d+\/uc$)/

function ref(id: string, key: string | null | undefined): DriveFolderRef {
  if (!ID.test(id)) throw new DriveLinkError(NO_FOLDER)
  return key && KEY.test(key) ? { folderId: id, resourceKey: key } : { folderId: id }
}

/**
 * Folder id (and resource key) from a Drive link: /drive/folders/<id>, /drive/u/<n>/folders/<id>,
 * open?id=<id>, folderview?id=<id>, an old #folders/<id> link, or a bare folder id. Anything else
 * throws a DriveLinkError that says what to paste instead.
 */
export function parseDriveFolderUrl(input: string): DriveFolderRef {
  const raw = (input ?? "").trim()
  if (!raw) throw new DriveLinkError("Paste the link of a Google Drive folder")
  if (ID.test(raw)) return { folderId: raw }

  let url: URL
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`)
  } catch {
    throw new DriveLinkError(NOT_DRIVE)
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new DriveLinkError(NOT_DRIVE)

  const host = url.hostname.toLowerCase()
  if (host === "photos.google.com" || host === "photos.app.goo.gl")
    throw new DriveLinkError(PHOTOS_LINK)
  if (host === "docs.google.com") throw new DriveLinkError(DOCS_LINK)
  if (host === "drive.usercontent.google.com") throw new DriveLinkError(FILE_LINK)
  if (host !== "drive.google.com") throw new DriveLinkError(NOT_DRIVE)

  // Drive writes it as "resourcekey"; accept any casing.
  let key: string | null = null
  for (const [k, v] of url.searchParams) if (k.toLowerCase() === "resourcekey") key = v

  const path = url.pathname.replace(/\/+$/, "")
  const folder = path.match(/\/folders\/([^/]+)/)
  if (folder?.[1]) return ref(folder[1], key)

  if (FILE_PATH.test(path)) throw new DriveLinkError(FILE_LINK)

  const id = url.searchParams.get("id")
  if (id) return ref(id, key)

  // Very old links kept the folder in the hash: drive.google.com/#folders/<id>.
  const hashed = url.hash.match(/folders\/([A-Za-z0-9_-]+)/)
  if (hashed?.[1]) return ref(hashed[1], key)

  throw new DriveLinkError(NO_FOLDER)
}
