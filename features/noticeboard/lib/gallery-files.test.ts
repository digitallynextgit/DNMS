import { describe, expect, it } from "vitest"
import { normalizeImageType, sniffImageType, uploadRejection } from "./gallery-files"

const MB = 1024 * 1024

describe("uploadRejection", () => {
  it("lets supported photos and videos in under their caps", () => {
    expect(uploadRejection("image/jpeg", 15 * MB)).toBeNull()
    expect(uploadRejection("image/gif", 1)).toBeNull()
    expect(uploadRejection("video/quicktime", 200 * MB)).toBeNull()
  })

  it("names the cap that was exceeded", () => {
    expect(uploadRejection("image/png", 15 * MB + 1)).toBe("Larger than 15 MB")
    expect(uploadRejection("video/mp4", 200 * MB + 1)).toBe("Larger than 200 MB")
  })

  it("refuses other types", () => {
    expect(uploadRejection("image/heic", 10)).toBe(
      "Not an image (JPG, PNG, WEBP, GIF) or video (MP4, WEBM, MOV)",
    )
    expect(uploadRejection("application/pdf", 10)).not.toBeNull()
  })
})

describe("normalizeImageType", () => {
  it("folds JPEG spellings and casing", () => {
    expect(normalizeImageType("image/jpg")).toBe("image/jpeg")
    expect(normalizeImageType("image/pjpeg")).toBe("image/jpeg")
    expect(normalizeImageType(" IMAGE/PNG ")).toBe("image/png")
    expect(normalizeImageType("image/heic")).toBe("image/heic")
  })
})

describe("sniffImageType", () => {
  const bytes = (...b: number[]) => Uint8Array.from(b)
  const ascii = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0))

  it("recognises JPEG, PNG, GIF and WEBP", () => {
    expect(sniffImageType(bytes(0xff, 0xd8, 0xff, 0xe0, 0x00))).toBe("image/jpeg")
    expect(sniffImageType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00))).toBe(
      "image/png",
    )
    expect(sniffImageType(ascii("GIF89a...."))).toBe("image/gif")
    expect(sniffImageType(ascii("GIF87a"))).toBe("image/gif")
    expect(sniffImageType(ascii("RIFF\u0000\u0000\u0000\u0000WEBPVP8 "))).toBe("image/webp")
  })

  it("refuses HEIC, other files and short input", () => {
    // HEIC: an ISO-BMFF "ftyp" box, even when the file is named .jpg.
    expect(sniffImageType(ascii("\u0000\u0000\u0000\u0018ftypheic"))).toBeNull()
    expect(sniffImageType(ascii("%PDF-1.7"))).toBeNull()
    expect(sniffImageType(ascii("RIFF\u0000\u0000\u0000\u0000WAVE"))).toBeNull()
    expect(sniffImageType(bytes(0xff, 0xd8))).toBeNull()
    expect(sniffImageType(bytes())).toBeNull()
  })
})
