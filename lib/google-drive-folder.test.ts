import { describe, expect, it, vi } from "vitest"

vi.mock("server-only", () => ({}))
vi.mock("@/lib/google-drive", () => ({
  DRIVE_FOLDER_MIME: "application/vnd.google-apps.folder",
  driveCompany: async () => ({ tenantId: "t1", slug: "t1", test: false }),
  isDriveNotFound: (e: { status?: number; response?: { status?: number } }) =>
    e?.status === 404 || e?.response?.status === 404,
}))
vi.mock("@/lib/google-drive-oauth", () => ({
  connectedDrive: async () => null,
  connectedDriveAccount: async () => null,
  isRevokedGrant: () => false,
}))

import { downloadFolderFile, listFolderImages, type FolderDrive } from "./google-drive-folder"

/** A googleapis error as a streamed download gives it: a status and no body to read a reason from. */
const httpError = (status: number, reason?: string) =>
  Object.assign(new Error(`Request failed with status code ${status}`), {
    status,
    response: { status, data: reason ? { error: { errors: [{ reason }] } } : undefined },
  })

function fakeDrive(files: {
  list?: (params: { pageToken?: string }) => unknown
  get?: (params: { alt?: string; fields?: string }) => unknown
}): FolderDrive {
  return {
    email: "drive@example.com",
    drive: {
      files: {
        list: async (params: { pageToken?: string }) => ({ data: files.list?.(params) }),
        get: async (params: { alt?: string; fields?: string }) => ({ data: files.get?.(params) }),
      },
    } as unknown as FolderDrive["drive"],
  }
}

describe("listFolderImages", () => {
  it("reports a folder cut off by the entry budget as truncated, even the last one", async () => {
    // One folder of RAW files, page after page: the 20,000-entry budget ends it mid-listing.
    let pages = 0
    const fd = fakeDrive({
      list: ({ pageToken }) => {
        pages++
        const start = Number(pageToken ?? 0)
        return {
          files: Array.from({ length: 1000 }, (_, i) => ({
            id: `f${start + i}`,
            name: `IMG_${start + i}.CR2`,
            mimeType: "image/x-canon-cr2",
          })),
          nextPageToken: String(start + 1000),
        }
      },
    })
    const listing = await listFolderImages(fd, "root", {
      recursive: false,
      maxImages: 2000,
      maxDepth: 5,
    })
    expect(pages).toBe(20)
    expect(listing.images).toEqual([])
    expect(listing.unsupported).toBe(20_000)
    expect(listing.truncated).toBe(true)
  })

  it("is not truncated when every page was read", async () => {
    const fd = fakeDrive({
      list: () => ({
        files: [{ id: "a", name: "a.jpg", mimeType: "image/jpeg", size: "10" }],
      }),
    })
    const listing = await listFolderImages(fd, "root", {
      recursive: false,
      maxImages: 2000,
      maxDepth: 5,
    })
    expect(listing.images.map((i) => i.id)).toEqual(["a"])
    expect(listing.truncated).toBe(false)
  })
})

describe("downloadFolderFile", () => {
  const download = (meta: () => unknown) =>
    downloadFolderFile(
      fakeDrive({
        get: (params) => {
          if (params.alt === "media") throw httpError(403)
          return meta()
        },
      }),
      { id: "file1" },
      { maxBytes: 1024 },
    ).then(
      () => null,
      (e: { code?: string }) => e.code,
    )

  it("reads a bare 403's cause from the file: downloads turned off by its owner", async () => {
    expect(await download(() => ({ id: "file1", capabilities: { canDownload: false } }))).toBe(
      "BLOCKED",
    )
  })

  it("treats a bare 403 on a downloadable file as Drive's limits, worth a later try", async () => {
    expect(await download(() => ({ id: "file1", capabilities: { canDownload: true } }))).toBe(
      "REFUSED",
    )
  })

  it("treats a bare 403 on a file it can't read, or one in the bin, as not found", async () => {
    expect(
      await download(() => {
        throw httpError(404)
      }),
    ).toBe("NOT_FOUND")
    expect(await download(() => ({ id: "file1", trashed: true }))).toBe("NOT_FOUND")
  })

  it("still sees a rate limit when the file's metadata read names one", async () => {
    expect(
      await download(() => {
        throw httpError(403, "userRateLimitExceeded")
      }),
    ).toBe("RATE_LIMITED")
  })
})
