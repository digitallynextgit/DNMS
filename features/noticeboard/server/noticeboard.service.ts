// Noticeboard: announcements, gallery and birthdays. Reads are open to every signed-in
// employee; writes need announcement:write / gallery:write.

import "server-only"

import { db } from "@/server/db"
import { createAuditLog } from "@/lib/audit"
import { hasPermission } from "@/lib/permissions"
import { PERMISSIONS } from "@/lib/constants"
import { ok, fail, runAction, serialize, type ActionResult } from "@/server/action-result"
import {
  announcementSchema,
  albumSchema,
  type AnnouncementInput,
  type AlbumInput,
} from "../schemas/noticeboard.schema"
import { generateAlbumSlug, resolveAlbumId } from "./album-slug"
import { isImportActive } from "../lib/gallery-import"
import { VISIBLE_EMPLOYEE_FILTER } from "@/server/selects"
import type { Session } from "next-auth"

const AUTHOR = { select: { id: true, firstName: true, lastName: true, profilePhoto: true } }

const ANNOUNCEMENT_SELECT = {
  id: true,
  title: true,
  body: true,
  category: true,
  priority: true,
  isPublished: true,
  publishedAt: true,
  expiresAt: true,
  createdAt: true,
  createdBy: AUTHOR,
} as const

/** Published and not expired - expiry is enforced in the query, not by a job that could fail. */
function visibleWhere(canManage: boolean) {
  if (canManage) return {}
  return {
    isPublished: true,
    OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
  }
}

export async function listAnnouncements(
  canManage: boolean,
  opts: { category?: string; month?: number; year?: number; limit?: number } = {},
): Promise<ActionResult<unknown>> {
  return runAction(async () => {
    const where: Record<string, unknown> = { ...visibleWhere(canManage) }
    if (opts.category) where.category = opts.category
    if (opts.month && opts.year) {
      // Month is 1-12 from the UI; Date's month is 0-indexed.
      const from = new Date(opts.year, opts.month - 1, 1)
      const to = new Date(opts.year, opts.month, 1)
      where.publishedAt = { gte: from, lt: to }
    }

    const visible = visibleWhere(canManage)
    const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60_000)

    const [items, byCategory, total, newThisWeek, highPriority] = await Promise.all([
      db.announcement.findMany({
        where,
        select: ANNOUNCEMENT_SELECT,
        // Priority first so an urgent notice isn't pushed down by newer routine ones.
        orderBy: [{ priority: "desc" }, { publishedAt: "desc" }],
        take: Math.min(opts.limit ?? 100, 200),
      }),
      db.announcement.groupBy({ by: ["category"], where: visible, _count: true }),
      db.announcement.count({ where: visible }),
      db.announcement.count({ where: { ...visible, publishedAt: { gte: weekAgo } } }),
      db.announcement.count({ where: { ...visible, priority: "HIGH" } }),
    ])

    return ok(
      serialize({
        data: {
          items,
          categories: byCategory.map((g) => g.category).sort(),
          stats: {
            total,
            newThisWeek,
            highPriority,
            categoriesActive: byCategory.length,
          },
        },
      }),
    )
  })
}

/** Tells every active employee but the author about a published announcement: an in-app
 *  notification plus web and mobile push. Never throws (createNotifications swallows failures). */
async function notifyEveryone(
  announcement: { title: string; body: string; priority: string },
  authorId: string,
  kind: "new" | "updated" = "new",
): Promise<void> {
  const recipients = await db.employee.findMany({
    where: { isActive: true, id: { not: authorId }, ...VISIBLE_EMPLOYEE_FILTER },
    select: { id: true },
  })
  if (recipients.length === 0) return

  const preview = announcement.body.replace(/\s+/g, " ").trim()
  const { createNotifications } = await import("@/lib/notifications")
  // force: an announcement is addressed to everyone, so it goes out even when the poster is the
  // silent admin_ account (which otherwise suppresses every notification it triggers).
  await createNotifications(
    recipients.map((r) => ({
      employeeId: r.id,
      title: `${kind === "new" ? "New" : "Updated"} announcement: ${announcement.title}`,
      message: preview.length > 160 ? `${preview.slice(0, 157)}...` : preview,
      type: announcement.priority === "HIGH" ? ("warning" as const) : ("info" as const),
      link: "/announcements",
    })),
    { force: true },
  )
}

export async function createAnnouncement(
  body: AnnouncementInput,
  session: Session,
): Promise<ActionResult<unknown>> {
  return runAction(async () => {
    const input = announcementSchema.parse(body)
    const row = await db.announcement.create({
      data: {
        title: input.title,
        body: input.body,
        category: input.category,
        priority: input.priority,
        isPublished: input.isPublished,
        expiresAt: input.expiresAt ? new Date(input.expiresAt) : null,
        createdById: session.user.id,
      },
      select: ANNOUNCEMENT_SELECT,
    })
    await createAuditLog(session, {
      action: "announcement:create",
      module: "company",
      entityType: "Announcement",
      entityId: row.id,
      changes: { title: input.title, category: input.category, priority: input.priority },
    })
    // Drafts stay quiet until they are published.
    if (input.isPublished) await notifyEveryone(input, session.user.id)
    return ok(serialize({ data: row }))
  })
}

export async function updateAnnouncement(
  id: string,
  body: AnnouncementInput,
  session: Session,
): Promise<ActionResult<unknown>> {
  return runAction(async () => {
    const input = announcementSchema.parse(body)
    const existing = await db.announcement.findUnique({
      where: { id },
      select: { id: true, isPublished: true },
    })
    if (!existing) return fail("Announcement not found", undefined, 404)

    const row = await db.announcement.update({
      where: { id },
      data: {
        title: input.title,
        body: input.body,
        category: input.category,
        priority: input.priority,
        isPublished: input.isPublished,
        expiresAt: input.expiresAt ? new Date(input.expiresAt) : null,
      },
      select: ANNOUNCEMENT_SELECT,
    })
    await createAuditLog(session, {
      action: "announcement:update",
      module: "company",
      entityType: "Announcement",
      entityId: id,
      changes: { title: input.title, category: input.category, priority: input.priority },
    })
    // Publishing a draft always notifies. An edit to a live one does too unless the editor chose
    // "save quietly" (notify: false); a missing flag notifies, so a tab still running pre-deploy
    // code doesn't silently skip it.
    if (input.isPublished && !existing.isPublished) await notifyEveryone(input, session.user.id)
    else if (input.isPublished && input.notify !== false)
      await notifyEveryone(input, session.user.id, "updated")
    return ok(serialize({ data: row }))
  })
}

export async function deleteAnnouncement(
  id: string,
  session: Session,
): Promise<ActionResult<unknown>> {
  return runAction(async () => {
    const existing = await db.announcement.findUnique({ where: { id }, select: { title: true } })
    if (!existing) return fail("Announcement not found", undefined, 404)
    await db.announcement.delete({ where: { id } })
    await createAuditLog(session, {
      action: "announcement:delete",
      module: "company",
      entityType: "Announcement",
      entityId: id,
      changes: { title: existing.title },
    })
    return ok(serialize({ data: { id } }))
  })
}

export async function listAlbums(search?: string): Promise<ActionResult<unknown>> {
  return runAction(async () => {
    const albums = await db.photoAlbum.findMany({
      where: search ? { title: { contains: search, mode: "insensitive" } } : {},
      select: {
        id: true,
        slug: true,
        title: true,
        description: true,
        eventDate: true,
        createdAt: true,
        createdBy: AUTHOR,
        _count: { select: { photos: true } },
        // One photo for the cover tile (contentType decides <img> vs <video> poster).
        photos: {
          select: { id: true, contentType: true },
          orderBy: { createdAt: "asc" },
          take: 1,
        },
      },
      orderBy: [{ eventDate: "desc" }, { createdAt: "desc" }],
      take: 200,
    })

    // Photos and videos share one table; videos are counted with one groupBy, images are the rest.
    const [videoGroups, totalFiles, totalVideos, recentUploads] = await Promise.all([
      db.photo.groupBy({
        by: ["albumId"],
        where: { contentType: { startsWith: "video/" } },
        _count: { _all: true },
      }),
      db.photo.count(),
      db.photo.count({ where: { contentType: { startsWith: "video/" } } }),
      db.photo.count({
        where: { createdAt: { gte: new Date(Date.now() - 7 * 24 * 60 * 60_000) } },
      }),
    ])
    const videosByAlbum = new Map(videoGroups.map((g) => [g.albumId, g._count._all]))

    return ok(
      serialize({
        data: {
          albums: albums.map((a) => {
            const videoCount = videosByAlbum.get(a.id) ?? 0
            return {
              ...a,
              photoCount: a._count.photos - videoCount,
              videoCount,
              coverPhotoId: a.photos[0]?.id ?? null,
              coverIsVideo: a.photos[0]?.contentType.startsWith("video/") ?? false,
            }
          }),
          stats: {
            totalAlbums: albums.length,
            totalPhotos: totalFiles - totalVideos,
            totalVideos,
            recentUploads,
          },
        },
      }),
    )
  })
}

/** How long a finished Drive import's summary stays on its album. */
const IMPORT_SUMMARY_MS = 7 * 24 * 60 * 60_000

/** An album's most recent Google Drive import, counters only: the album page shows its progress
 *  to everyone, while failed file names stay behind gallery:write (the import's own route). */
const LATEST_IMPORT_SELECT = {
  id: true,
  status: true,
  folderName: true,
  total: true,
  imported: true,
  skipped: true,
  failed: true,
  unsupported: true,
  truncated: true,
  error: true,
  createdAt: true,
  finishedAt: true,
} as const

export async function getAlbum(ref: string): Promise<ActionResult<unknown>> {
  return runAction(async () => {
    const id = await resolveAlbumId(ref)
    if (!id) return fail("Album not found", undefined, 404)
    const album = await db.photoAlbum.findUnique({
      where: { id },
      select: {
        id: true,
        slug: true,
        title: true,
        description: true,
        eventDate: true,
        createdBy: AUTHOR,
        photos: {
          select: {
            id: true,
            caption: true,
            fileName: true,
            contentType: true,
            width: true,
            height: true,
            createdAt: true,
            uploadedBy: AUTHOR,
          },
          orderBy: { createdAt: "asc" },
        },
        driveImports: { select: LATEST_IMPORT_SELECT, orderBy: { createdAt: "desc" }, take: 1 },
      },
    })
    if (!album) return fail("Album not found", undefined, 404)
    const { driveImports, ...rest } = album
    // While it runs, and for a week after it ends: the album page shows its summary that long.
    const latest = driveImports[0]
    const latestImport =
      latest &&
      (isImportActive(latest.status) ||
        !latest.finishedAt ||
        Date.now() - latest.finishedAt.getTime() < IMPORT_SUMMARY_MS)
        ? latest
        : null
    return ok(serialize({ data: { ...rest, latestImport } }))
  })
}

/** The row createAlbum writes; the Google Drive import makes its album the same way. */
export async function newAlbumRow(input: AlbumInput, createdById: string) {
  const id = crypto.randomUUID()
  return {
    id,
    slug: await generateAlbumSlug(input.title, id),
    title: input.title,
    description: input.description || null,
    eventDate: input.eventDate ? new Date(input.eventDate) : null,
    createdById,
  }
}

export async function createAlbum(
  body: AlbumInput,
  session: Session,
): Promise<ActionResult<unknown>> {
  return runAction(async () => {
    const input = albumSchema.parse(body)
    const album = await db.photoAlbum.create({
      data: await newAlbumRow(input, session.user.id),
      select: { id: true, slug: true, title: true },
    })
    await createAuditLog(session, {
      action: "album:create",
      module: "company",
      entityType: "PhotoAlbum",
      entityId: album.id,
      changes: { title: input.title },
    })
    return ok(serialize({ data: album }))
  })
}

export async function deleteAlbum(ref: string, session: Session): Promise<ActionResult<unknown>> {
  return runAction(async () => {
    const id = await resolveAlbumId(ref)
    if (!id) return fail("Album not found", undefined, 404)
    // tenantId from the row the tenant guard just scoped: the raw SQL below skips the guard, and
    // the async tenant context is not always there in a route handler (only the guard's header
    // fallback is), which made every delete fail with "No tenant context".
    const album = await db.photoAlbum.findUnique({
      where: { id },
      select: { title: true, tenantId: true },
    })
    if (!album) return fail("Album not found", undefined, 404)

    // A Drive import still filling the album must claim nothing more (its rows go with the album).
    await db.galleryImportItem.updateMany({
      where: { galleryImport: { albumId: id }, status: "PENDING" },
      data: { status: "SKIPPED" },
    })

    // Rows first (photos and imports cascade with the album), files after: a failure leaves
    // orphaned objects, never rows pointing at missing files. The album row is locked meanwhile,
    // so a photo an import is adding right now either lands before the list is read or fails on
    // the deleted album and removes its own files.
    const tenantId = album.tenantId
    const photos = await db.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM photo_albums
          WHERE id = ${id} AND tenant_id = ${tenantId} FOR UPDATE`
        const rows = await tx.photo.findMany({
          where: { albumId: id },
          select: { objectKey: true, thumbKey: true },
        })
        await tx.photoAlbum.delete({ where: { id } })
        return rows
      },
      { timeout: 30_000 },
    )
    // Masters and thumbnails both go. A big import's thousands of deletes take minutes, so they
    // run after the answer; each failure is logged.
    const { deleteGalleryObjects } = await import("./gallery-photo.service")
    void deleteGalleryObjects(photos.flatMap((p) => [p.objectKey, p.thumbKey])).catch((e) =>
      console.error("[gallery] album file cleanup failed:", e),
    )

    await createAuditLog(session, {
      action: "album:delete",
      module: "company",
      entityType: "PhotoAlbum",
      entityId: id,
      changes: { title: album.title, photos: photos.length },
    })
    return ok(serialize({ data: { id } }))
  })
}

export async function deletePhoto(id: string, session: Session): Promise<ActionResult<unknown>> {
  return runAction(async () => {
    const photo = await db.photo.findUnique({
      where: { id },
      select: {
        objectKey: true,
        thumbKey: true,
        fileName: true,
        albumId: true,
        uploadedById: true,
      },
    })
    if (!photo) return fail("Photo not found", undefined, 404)

    // Anyone can delete their own upload; someone else's needs gallery:write.
    if (
      !hasPermission(session, PERMISSIONS.GALLERY_WRITE) &&
      photo.uploadedById !== session.user.id
    )
      return fail("You can only delete files you uploaded", undefined, 403)

    // The thumbnail too, or it is left behind in the bucket.
    const { deleteGalleryObjects } = await import("./gallery-photo.service")
    await deleteGalleryObjects([photo.objectKey, photo.thumbKey])
    await db.photo.delete({ where: { id } })

    await createAuditLog(session, {
      action: "photo:delete",
      module: "company",
      entityType: "Photo",
      entityId: id,
      changes: { fileName: photo.fileName, albumId: photo.albumId },
    })
    return ok(serialize({ data: { id } }))
  })
}

export interface BirthdayPerson {
  id: string
  firstName: string
  lastName: string
  profilePhoto: string | null
  designation: string | null
  /** "17 Aug" - the day itself, never the birth year. */
  dayLabel: string
  /** 0 = today, 1 = tomorrow, ... */
  inDays: number
}

/** Today's and the next `days` days of birthdays. Month and day only - the birth year is never
 *  returned. 29 Feb falls on 1 Mar in non-leap years. */
export async function listUpcomingBirthdays(days = 30): Promise<ActionResult<unknown>> {
  return runAction(async () => {
    const people = await db.employee.findMany({
      where: { isActive: true, dateOfBirth: { not: null }, ...VISIBLE_EMPLOYEE_FILTER },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        profilePhoto: true,
        dateOfBirth: true,
        designation: { select: { title: true } },
      },
    })

    const now = new Date()
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
    const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0

    const upcoming: BirthdayPerson[] = []
    for (const p of people) {
      if (!p.dateOfBirth) continue
      // A DATE column: read it in UTC so no timezone shifts the day.
      const bornMonth = p.dateOfBirth.getUTCMonth()
      const bornDay = p.dateOfBirth.getUTCDate()

      // This year first, then next, so a birthday already passed is "in N days", not missing.
      for (const year of [today.getFullYear(), today.getFullYear() + 1]) {
        let month = bornMonth
        let day = bornDay
        if (bornMonth === 1 && bornDay === 29 && !isLeap(year)) {
          month = 2
          day = 1
        }
        const next = new Date(year, month, day)
        const inDays = Math.round((next.getTime() - today.getTime()) / 86_400_000)
        if (inDays < 0 || inDays > days) continue
        upcoming.push({
          id: p.id,
          firstName: p.firstName,
          lastName: p.lastName,
          profilePhoto: p.profilePhoto,
          designation: p.designation?.title ?? null,
          dayLabel: next.toLocaleDateString("en-GB", { day: "numeric", month: "short" }),
          inDays,
        })
        break
      }
    }

    upcoming.sort((a, b) => a.inDays - b.inDays)
    return ok(serialize({ data: upcoming }))
  })
}

/** Every birthday in `year`, for the Birthday Calendar (same rules as above). */
export async function listBirthdaysForYear(year: number): Promise<ActionResult<unknown>> {
  return runAction(async () => {
    if (!Number.isInteger(year) || year < 1900 || year > 2200) return fail("Invalid year")
    const people = await db.employee.findMany({
      where: { isActive: true, dateOfBirth: { not: null }, ...VISIBLE_EMPLOYEE_FILTER },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        profilePhoto: true,
        dateOfBirth: true,
        designation: { select: { title: true } },
      },
    })
    const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0
    const pad2 = (n: number) => String(n).padStart(2, "0")

    const days = people.flatMap((p) => {
      if (!p.dateOfBirth) return []
      let month = p.dateOfBirth.getUTCMonth()
      let day = p.dateOfBirth.getUTCDate()
      if (month === 1 && day === 29 && !isLeap(year)) {
        month = 2
        day = 1
      }
      return [
        {
          id: p.id,
          name: `${p.firstName} ${p.lastName ?? ""}`.trim(),
          firstName: p.firstName,
          lastName: p.lastName ?? "",
          profilePhoto: p.profilePhoto,
          designation: p.designation?.title ?? null,
          date: `${year}-${pad2(month + 1)}-${pad2(day)}`,
        },
      ]
    })
    days.sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name))
    return ok(serialize({ data: days }))
  })
}

/** Send a birthday wish as an in-app notification, from one employee to another. */
export async function sendBirthdayWish(
  toEmployeeId: string,
  session: Session,
): Promise<ActionResult<unknown>> {
  return runAction(async () => {
    if (toEmployeeId === session.user.id) {
      return fail("You cannot send yourself birthday wishes", undefined, 400)
    }
    const target = await db.employee.findFirst({
      where: { id: toEmployeeId, isActive: true },
      select: { id: true, firstName: true },
    })
    if (!target) return fail("Employee not found", undefined, 404)

    const { createNotification } = await import("@/lib/notifications")
    await createNotification({
      employeeId: target.id,
      title: "Happy Birthday! 🎉",
      message: `${session.user.firstName} ${session.user.lastName} sent you birthday wishes`,
      type: "success",
      link: "/dashboard",
    })
    return ok(serialize({ data: { sent: true, to: target.firstName } }))
  })
}
