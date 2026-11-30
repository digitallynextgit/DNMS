// Storing one gallery file (master, WebP thumb, row) and removing stored ones. Used by the upload
// route and the Google Drive import, so both store exactly the same way.

import "server-only"

import { db } from "@/server/db"
import { uploadFile, deleteFile, getObjectKey } from "@/lib/storage"
import { resizeImage, makeThumb } from "@/lib/image-resize"
import { isGalleryImage, isGalleryVideo, VIDEO_EXT } from "../lib/gallery-files"

/** Viewed full-screen, so larger than email images. */
const MAX_DIM = 2000
const QUALITY = 82
/** B2 deletes in flight at once when an album goes. */
const DELETE_CONCURRENCY = 8

interface StoredFile {
  bytes: Buffer
  contentType: string
  ext: string
  width: number | null
  height: number | null
}

export interface NewGalleryFile {
  /** A real album id, never a slug: it goes into the row (FK) and the object key. */
  albumId: string
  buffer: Buffer
  /** One of GALLERY_IMAGE_TYPES or GALLERY_VIDEO_TYPES; callers check type and size first. */
  contentType: string
  fileName: string
  uploadedById: string | null
  /** Drive file id for an imported photo; (albumId, sourceDriveFileId) is unique. */
  sourceDriveFileId?: string | null
}

/**
 * Store one file and add it to the album. Images are downscaled and get a thumbnail; videos go up
 * byte-for-byte. If the row can't be written (a duplicate import, a deleted album), the uploaded
 * objects are removed again and the error is rethrown.
 */
export async function addPhotoToAlbum(
  input: NewGalleryFile,
): Promise<{ id: string; fileName: string }> {
  const isVideo = isGalleryVideo(input.contentType)
  const isImage = isGalleryImage(input.contentType)
  if (!isImage && !isVideo) throw new Error(`Not a gallery file type: ${input.contentType}`)

  // Videos go up byte-for-byte; transcoding here would hold a 200 MB buffer for minutes.
  const stored: StoredFile = isVideo
    ? {
        bytes: input.buffer,
        contentType: input.contentType,
        ext: VIDEO_EXT[input.contentType] ?? "mp4",
        width: null,
        height: null,
      }
    : await resizeImage(input.buffer, input.contentType, { maxDim: MAX_DIM, quality: QUALITY })

  const objectKey = getObjectKey(
    `gallery/${input.albumId}`,
    `${isVideo ? "video" : "photo"}.${stored.ext}`,
    crypto.randomUUID(),
  )
  await uploadFile(objectKey, stored.bytes, stored.contentType)

  let thumbKey: string | null = null
  try {
    // Best-effort WebP thumbnail for grid/covers; on failure the grid falls back to the master.
    if (isImage) {
      const thumb = await makeThumb(input.buffer)
      if (thumb) {
        thumbKey = getObjectKey(
          `gallery/${input.albumId}/thumbs`,
          `thumb.${thumb.ext}`,
          crypto.randomUUID(),
        )
        await uploadFile(thumbKey, thumb.bytes, thumb.contentType)
      }
    }

    return await db.photo.create({
      data: {
        albumId: input.albumId,
        objectKey,
        thumbKey,
        fileName: input.fileName.slice(0, 200),
        contentType: stored.contentType,
        size: stored.bytes.length,
        width: stored.width,
        height: stored.height,
        uploadedById: input.uploadedById,
        sourceDriveFileId: input.sourceDriveFileId ?? null,
      },
      select: { id: true, fileName: true },
    })
  } catch (e) {
    // No row points at them, so they would only be orphans.
    await deleteGalleryObjects([objectKey, thumbKey])
    throw e
  }
}

/** Delete stored objects (masters and thumbs), a few at a time. Failures are logged, not thrown. */
export async function deleteGalleryObjects(keys: (string | null | undefined)[]): Promise<void> {
  const queue = keys.filter((k): k is string => !!k)
  const worker = async () => {
    for (let key = queue.shift(); key; key = queue.shift()) {
      await deleteFile(key).catch((e) => console.error("[gallery] could not delete", key, e))
    }
  }
  await Promise.all(Array.from({ length: Math.min(DELETE_CONCURRENCY, queue.length) }, worker))
}
