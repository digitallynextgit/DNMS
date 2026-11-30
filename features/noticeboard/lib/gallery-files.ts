// Which files the gallery stores, shared by the upload route and the Google Drive import. Pure.

export const GALLERY_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"]
/** Phone cameras record .mov (quicktime); mp4/webm cover everything else. */
export const GALLERY_VIDEO_TYPES = ["video/mp4", "video/webm", "video/quicktime"]

export const MAX_IMAGE_BYTES = 15 * 1024 * 1024
// Videos are stored as uploaded, so this is the real cap. Keep it below proxyClientMaxBodySize
// (260 MB, next.config.mjs) or formData() fails instead of returning a clean "too large".
export const MAX_VIDEO_BYTES = 200 * 1024 * 1024

export const VIDEO_EXT: Record<string, string> = {
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/quicktime": "mov",
}

export const isGalleryImage = (contentType: string) => GALLERY_IMAGE_TYPES.includes(contentType)
export const isGalleryVideo = (contentType: string) => GALLERY_VIDEO_TYPES.includes(contentType)

/** Why an uploaded file is refused, or null when it can go in. */
export function uploadRejection(contentType: string, size: number): string | null {
  const isVideo = isGalleryVideo(contentType)
  if (!isVideo && !isGalleryImage(contentType)) {
    return "Not an image (JPG, PNG, WEBP, GIF) or video (MP4, WEBM, MOV)"
  }
  const cap = isVideo ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES
  return size > cap ? `Larger than ${cap / 1024 / 1024} MB` : null
}

/** Spellings some apps write for JPEG, folded into the standard one. */
export function normalizeImageType(mimeType: string): string {
  const t = mimeType.trim().toLowerCase()
  return t === "image/jpg" || t === "image/pjpeg" ? "image/jpeg" : t
}

/**
 * The image type the bytes really are (JPEG, PNG, GIF or WEBP), or null. A Drive file's type comes
 * from its name, so a HEIC photo renamed .jpg would otherwise be stored as a broken JPEG.
 */
export function sniffImageType(bytes: Uint8Array): string | null {
  const b = bytes
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg"
  if (
    b.length >= 8 &&
    b[0] === 0x89 &&
    b[1] === 0x50 &&
    b[2] === 0x4e &&
    b[3] === 0x47 &&
    b[4] === 0x0d &&
    b[5] === 0x0a &&
    b[6] === 0x1a &&
    b[7] === 0x0a
  )
    return "image/png"
  const ascii = (from: number, to: number) => String.fromCharCode(...b.subarray(from, to))
  if (b.length >= 6 && (ascii(0, 6) === "GIF87a" || ascii(0, 6) === "GIF89a")) return "image/gif"
  if (b.length >= 12 && ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "image/webp"
  return null
}
