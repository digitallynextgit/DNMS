import { respond } from "@/server/api-handler"
import { withProjectManager } from "@/features/projects/server/project-access"
import {
  deleteVoiceContact,
  updateVoiceContact,
} from "@/features/voice-agent/server/voice-agent.service"

export const PATCH = withProjectManager(async (req, { params }, session) =>
  respond(await updateVoiceContact(params.id!, params.contactId!, await req.json(), session)),
)

export const DELETE = withProjectManager(async (_req, { params }) =>
  respond(await deleteVoiceContact(params.id!, params.contactId!)),
)
