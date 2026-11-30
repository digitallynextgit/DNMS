import { withAuth, respond } from "@/server/api-handler"
import { PERMISSIONS } from "@/lib/constants"
import { cancelImport, getImportStatus } from "@/features/noticeboard/server/gallery-import.service"

// The album page polls this while an import runs. Everyone else sees the counters through
// GET /api/gallery/albums/[albumId] (latestImport); failed file names stay with gallery:write.
export const GET = withAuth(PERMISSIONS.GALLERY_WRITE, async (_req, ctx) =>
  respond(await getImportStatus(ctx.params.importId)),
)

/** Stops the import: photos already copied stay, the rest are skipped. */
export const DELETE = withAuth(PERMISSIONS.GALLERY_WRITE, async (_req, ctx, session) =>
  respond(await cancelImport(ctx.params.importId, session)),
)
