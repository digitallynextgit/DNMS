import { NextRequest, NextResponse } from "next/server"
import { withSession } from "@/server/api-handler"
import { isB2Configured } from "@/lib/storage"
import { resolveAlbumId } from "@/features/noticeboard/server/album-slug"
import { addPhotoToAlbum } from "@/features/noticeboard/server/gallery-photo.service"
import { uploadRejection } from "@/features/noticeboard/lib/gallery-files"

export const runtime = "nodejs"

// Open to every employee: the people at the event hold the photos. Deleting stays privileged.
export const POST = withSession(async (req: NextRequest, ctx, session) => {
  if (!(await isB2Configured())) {
    return NextResponse.json({ error: "Backblaze B2 storage is not configured." }, { status: 500 })
  }
  // Resolve the slug first: albumId goes into every photo row (FK) and into the object key.
  const albumId = await resolveAlbumId(ctx.params.albumId)
  if (!albumId) return NextResponse.json({ error: "Album not found" }, { status: 404 })

  const form = await req.formData()
  const files = form.getAll("files").filter((f): f is File => f instanceof File)
  if (files.length === 0) return NextResponse.json({ error: "No files uploaded" }, { status: 400 })

  const created: { id: string; fileName: string }[] = []
  const skipped: { fileName: string; reason: string }[] = []

  for (const file of files) {
    const reason = uploadRejection(file.type, file.size)
    if (reason) {
      skipped.push({ fileName: file.name, reason })
      continue
    }

    const photo = await addPhotoToAlbum({
      albumId,
      buffer: Buffer.from(await file.arrayBuffer()),
      contentType: file.type,
      fileName: file.name,
      uploadedById: session.user.id,
    })
    created.push(photo)
  }

  // Report partial success rather than silently dropping files.
  return NextResponse.json(
    { data: { uploaded: created.length, created, skipped } },
    { status: 201 },
  )
})
