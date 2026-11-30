import { withAuth, respond } from "@/server/api-handler"
import { PERMISSIONS } from "@/lib/constants"
import { kickGalleryImportQueue } from "@/server/scheduler"
import {
  getDriveImportAvailability,
  startDriveImport,
} from "@/features/noticeboard/server/gallery-import.service"

export const runtime = "nodejs"

// gallery:write only: the import reads Drive as the company's connected account, so an open route
// would let anyone copy a private company folder into the gallery everyone can see.

/** Whether Drive import is offered here, and the account folders must be shared with. */
export const GET = withAuth(PERMISSIONS.GALLERY_WRITE, async () =>
  respond(await getDriveImportAvailability()),
)

/** Creates the album and queues the photos; the scheduler copies them in the background. */
export const POST = withAuth(PERMISSIONS.GALLERY_WRITE, async (req, _ctx, session) => {
  const result = await startDriveImport(await req.json().catch(() => ({})), session)
  if (result.ok) kickGalleryImportQueue()
  return respond(result, 201)
})
