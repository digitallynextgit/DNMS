import { withAuth, respond } from "@/server/api-handler"
import { PERMISSIONS } from "@/lib/constants"
import { previewDriveFolder } from "@/features/noticeboard/server/gallery-import.service"

export const runtime = "nodejs"

// "Check folder" before an import: the folder's name and how many photos it would copy. Reads
// Drive as the company's account, so gallery:write only (see ../route.ts).
export const POST = withAuth(PERMISSIONS.GALLERY_WRITE, async (req) =>
  respond(await previewDriveFolder(await req.json().catch(() => ({})))),
)
